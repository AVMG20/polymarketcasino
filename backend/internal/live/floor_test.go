package live

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/rules"
)

func quiet() *slog.Logger { return slog.New(slog.DiscardHandler) }

type floorFixture struct {
	*testing.T
	*floors
	house  *fakeHouse
	tables []Occupancy
}

func newFloorFixture(t *testing.T) *floorFixture {
	f := &floorFixture{T: t, house: newFakeHouse()}
	f.floors = newFloors(f.house, func() []Occupancy { return f.tables }, quiet())
	return f
}

type guest struct {
	*visitor
	*inbox
	t *testing.T
}

func (f *floorFixture) join(playerID, casinoID string) guest {
	k := &inbox{}
	return guest{f.floors.open(k, casinoID, Player{ID: playerID, Name: strings.ToUpper(playerID)}), k, f.T}
}

func (f *floorFixture) ids(casinoID string) (ids []string) {
	if r := f.rooms[casinoID]; r != nil {
		for _, m := range r.members {
			ids = append(ids, m.ID)
		}
	}
	return ids
}

// heard is what the socket was sent since the last look, each message as compact JSON.
func (k *inbox) heard() (out []string) {
	for _, payload := range k.take() {
		out = append(out, string(payload))
	}
	return out
}

func (g guest) says(format string, args ...any) { g.message(fmt.Appendf(nil, format, args...)) }

func (g guest) expect(want ...string) {
	g.t.Helper()
	if got := g.heard(); !slices.Equal(got, want) {
		g.t.Errorf("heard\n  %s\nwant\n  %s", strings.Join(got, "\n  "), strings.Join(want, "\n  "))
	}
}

func moveTo(x, y int) string { return fmt.Sprintf(`{"t":"move","x":%d,"y":%d,"walk":true}`, x, y) }

func movedTo(id string, x, y int) string {
	return fmt.Sprintf(`{"t":"move","id":%q,"x":%d,"y":%d,"walk":true}`, id, x, y)
}

var plainLook = string(encode(rules.DefaultAvatar))

func TestFloorJoinAndMove(t *testing.T) {
	f := newFloorFixture(t)
	owner := f.join("owner", "owner")
	owner.expect(`{"t":"snapshot","you":"owner","members":[]}`)
	owner.says(`{"t":"move","x":3,"y":4,"walk":false}`)

	// A late joiner sees people where they stand; the owner is flagged.
	a := f.join("a", "owner")
	a.expect(`{"t":"snapshot","you":"a","members":[{"id":"owner","name":"OWNER","image":null,"avatar":` + plainLook + `,"owner":true,"x":3,"y":4,"walk":false}]}`)
	owner.expect(`{"t":"join","member":{"id":"a","name":"A","image":null,"avatar":` + plainLook + `,"owner":false,"x":null,"y":null,"walk":false}}`)

	elsewhere := f.join("b", "other")
	elsewhere.take()
	a.says("%s", moveTo(2, 7))
	a.expect()
	owner.expect(movedTo("a", 2, 7))
	elsewhere.expect()
}

func TestFloorDropsJunk(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f := newFloorFixture(t)
		a, b := f.join("a", "owner"), f.join("b", "owner")
		a.says("%s", moveTo(2, 7))
		b.take()
		for _, junk := range []string{
			moveTo(5, 5), moveTo(-1, 0), moveTo(10, 0), moveTo(0, 10), // blocked, off the grid
			`{"t":"move","x":1.5,"y":2,"walk":true}`, `{"t":"move","x":"1","y":2,"walk":true}`, `{"t":"move","x":null,"y":2,"walk":true}`,
			`{"t":"move","x":1e300,"y":2,"walk":true}`, `{"t":"move","x":1,"y":2,"walk":"yes"}`, `{"t":"move","x":1,"y":2}`,
			moveTo(2, 7), // nothing changed
			`not json`, `[]`, `null`, `42`, ``, `{"t":"teleport","x":1,"y":1,"walk":true}`,
		} {
			time.Sleep(time.Second)
			a.says("%s", junk)
			if heard := b.heard(); heard != nil {
				t.Errorf("%q was passed on: %v", junk, heard)
			}
		}
	})
}

func TestFloorRateLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f := newFloorFixture(t)
		a, b := f.join("a", "owner"), f.join("b", "owner")
		b.take()
		for i := range 30 {
			a.says("%s", moveTo(i%2, 0))
		}
		if n := len(b.take()); n != floorBurst {
			t.Errorf("a burst of 30 got %d moves through, want %d", n, floorBurst)
		}
		time.Sleep(time.Second)
		for i := range 30 {
			a.says("%s", moveTo(3+i%2, 1))
		}
		if n := len(b.take()); n != floorRate {
			t.Errorf("a second later %d moves got through, want %d", n, floorRate)
		}
	})
}

func TestFloorLookComesFromTheProfile(t *testing.T) {
	f := newFloorFixture(t)
	a, b := f.join("a", "owner"), f.join("b", "owner")
	b.take()
	a.says(`{"t":"look","avatar":{"hat":"crown"}}`)
	b.expect()
	crowned := rules.DefaultAvatar
	crowned.Hat = "crown"
	f.house.looks["a"] = crowned
	a.says(`{"t":"look"}`)
	b.expect(`{"t":"look","id":"a","avatar":` + string(encode(crowned)) + `}`)

	c := f.join("c", "owner")
	var hello snapshotMessage
	if err := json.Unmarshal(c.take()[0], &hello); err != nil || hello.Members[0].Avatar != crowned {
		t.Errorf("a joiner sees %+v (%v), want the crown", hello.Members, err)
	}
}

func TestFloorTabsShareAMember(t *testing.T) {
	f := newFloorFixture(t)
	w := f.join("w", "owner")
	tab1, tab2 := f.join("a", "owner"), f.join("a", "owner")
	if n := len(w.take()); n != 2 {
		t.Errorf("two tabs gave %d messages, want the snapshot and one join", n)
	}
	tab1.take()
	tab2.says("%s", moveTo(1, 1))
	w.expect(movedTo("a", 1, 1))
	tab1.expect()
	tab1.visitor.close()
	w.expect()
	tab2.visitor.close()
	w.expect(`{"t":"leave","id":"a"}`)
	w.visitor.close()
	if len(f.rooms) != 0 {
		t.Errorf("%d rooms left behind", len(f.rooms))
	}
}

func TestFloorCap(t *testing.T) {
	f := newFloorFixture(t)
	for i := range roomCap {
		f.join(fmt.Sprint("p", i), "owner")
	}
	late := f.join("late", "owner")
	if late.visitor != nil || !slices.Equal(late.closed, []int{closeRoomFull}) || late.take() != nil {
		t.Errorf("a full room let someone in, or closed with %v", late.closed)
	}
	// A second tab of someone inside is no new player, and the owner always gets in.
	if f.join("p0", "owner").visitor == nil || f.join("owner", "owner").visitor == nil {
		t.Error("a second tab or the owner was turned away")
	}
	if n := len(f.ids("owner")); n != roomCap+1 {
		t.Errorf("%d members, want %d", n, roomCap+1)
	}
}

func TestFloorGrid(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f := newFloorFixture(t)
		a := f.join("a", "owner")
		step := func(x int, want int, why string) {
			t.Helper()
			a.says("%s", moveTo(x, 1))
			if f.house.gridReads != want {
				t.Errorf("%s: read %d times, want %d", why, f.house.gridReads, want)
			}
		}
		step(1, 1, "first move")
		step(2, 1, "cached")
		time.Sleep((gridTTLMs + 1) * time.Millisecond)
		step(3, 2, "old")
		f.invalidate("elsewhere")
		step(4, 2, "another floor changed")
		f.invalidate("owner")
		step(5, 3, "this floor changed")
	})
}

func TestFloorHearsTheTables(t *testing.T) {
	f := newFloorFixture(t)
	f.tables = []Occupancy{{Slug: "blackjack", Seated: []Seated{}, Seats: 5}}
	f.tablesChanged() // nobody there
	a, b := f.join("a", "one"), f.join("b", "two")
	a.expect(`{"t":"snapshot","you":"a","members":[],"tables":[{"slug":"blackjack","seated":[],"seats":5,"watching":0}]}`)
	b.take()
	f.tables[0].Seated = []Seated{{Name: "A", Avatar: rules.DefaultAvatar}}
	f.tablesChanged()
	news := `{"t":"tables","tables":[{"slug":"blackjack","seated":[{"name":"A","image":null,"avatar":` + plainLook + `}],"seats":5,"watching":0}]}`
	a.expect(news)
	b.expect(news)
}

// A visitor's rakeback is news for the owner's own tabs in their own room only.
func TestFloorRakeback(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		f := newFloorFixture(t)
		f.house.add("guest", 0, 0)
		guest, elsewhere := f.join("guest", "owner"), f.join("owner", "other")
		event := app.VisitorRakeback{Host: "owner", PlayerID: "guest", Game: "dice", Amount: 1.5, Pot: 3}
		f.rakeback(event)
		f.wait()
		tab1, tab2 := f.join("owner", "owner"), f.join("owner", "owner")
		for _, k := range []*inbox{guest.inbox, elsewhere.inbox, tab1.inbox, tab2.inbox} {
			k.take()
		}
		f.rakeback(event)
		f.wait()
		news := fmt.Sprintf(`{"t":"rakeback","amount":1.5,"pot":3,"from":"Player guest","game":"dice","at":%d}`, nowMs())
		tab1.expect(news)
		tab2.expect(news)
		guest.expect()
		elsewhere.expect()
	})
}

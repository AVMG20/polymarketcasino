package live

import (
	"encoding/json"
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"polynuxcasino/internal/rng"
)

// What a seat goes through between hands, on every table. The hands are in the transcripts.

// slugs is each table with its main bet's spot.
var slugs = map[string]string{"blackjack": "main", "baccarat": "player", "casino-holdem": "ante", "three-card-poker": "ante"}

type tableFixture struct {
	*testing.T
	table liveTable
	house *fakeHouse
	spot  string
}

type sitter struct {
	*inbox
	f   *tableFixture
	who Player
}

// onEveryTable runs test on a fresh table of each game, in fake time.
func onEveryTable(t *testing.T, test func(f *tableFixture)) {
	for slug, spot := range slugs {
		t.Run(slug, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				f := &tableFixture{T: t, house: newFakeHouse(), spot: spot}
				f.table = newTable(slug, environment{house: f.house, log: quiet(), seated: func() {}}, rng.NewSeeded(7))
				test(f)
				f.table.shut("done")
				f.table.wait()
			})
		})
	}
}

func (f *tableFixture) seat(id string, at int) *sitter {
	f.house.add(id, 10_000, 0)
	s := &sitter{&inbox{}, f, Player{ID: id, Name: id}}
	f.table.open(s.inbox, s.who)
	s.say(`{"t":"sit","seat":%d}`, at)
	return s
}

func (s *sitter) say(format string, args ...any) {
	s.f.table.message(s.inbox, s.who, fmt.Appendf(nil, format, args...))
}

func (s *sitter) bet() { s.say(`{"t":"action","action":{"t":"bet","spot":%q,"amount":100}}`, s.f.spot) }

type seen struct {
	Phase       string
	PhaseEndsAt *int64
	RoundID     int
	Seats       []*struct {
		Name         string
		SittingOut   bool
		SessionNet   float64
		RoundsPlayed int
		Connected    bool
	}
	errors []string
}

// state is the table as the socket saw it last, with the refusals since the last look.
func (s *sitter) state() (out seen) {
	s.f.Helper()
	var errors []string
	for _, payload := range s.take() {
		var m struct {
			T, Message string
			State      json.RawMessage
		}
		if err := json.Unmarshal(payload, &m); err != nil {
			s.f.Fatal(err)
		}
		switch m.T {
		case "state":
			out = seen{}
			if err := json.Unmarshal(m.State, &out); err != nil {
				s.f.Fatal(err)
			}
		case "error":
			errors = append(errors, m.Message)
		}
	}
	out.errors = errors
	return out
}

// past sleeps until the round now running is over and the next one takes bets.
func (s *sitter) past() seen {
	s.f.Helper()
	before := s.state().RoundID
	for range 200 {
		time.Sleep(time.Second)
		synctest.Wait()
		if now := s.state(); now.Phase == phaseBetting && now.RoundID > before {
			return now
		}
	}
	s.f.Fatal("the round never ends")
	return seen{}
}

func TestNoClockWithoutABet(t *testing.T) {
	onEveryTable(t, func(f *tableFixture) {
		ann := f.seat("ann", 0)
		if now := ann.state(); now.Phase != phaseBetting || now.PhaseEndsAt != nil {
			f.Errorf("an empty layout: %s, ends at %v", now.Phase, now.PhaseEndsAt)
		}
		time.Sleep(2 * time.Minute)
		ann.say(`{"t":"voteStart"}`)
		if now := ann.state(); len(now.errors) != 1 {
			f.Errorf("a vote without a bet: %v", now.errors)
		}
		ann.bet()
		if now := ann.state(); now.PhaseEndsAt == nil || *now.PhaseEndsAt > nowMs()+bettingTime.Milliseconds() {
			f.Errorf("the first bet starts no clock: %v", now.PhaseEndsAt)
		}
		ann.say(`{"t":"action","action":{"t":"clear"}}`)
		time.Sleep(bettingTime)
		synctest.Wait()
		if now := ann.state(); now.Phase != phaseBetting || now.PhaseEndsAt != nil || now.Seats[0] == nil {
			f.Errorf("a cleared layout: %+v", now)
		}
		ann.bet()
		ann.say(`{"t":"voteStart"}`)
		if now := ann.state(); now.Phase == phaseBetting {
			f.Error("everyone voted and nothing was dealt")
		}
	})
}

// Someone who skips a round keeps the seat and the session, and holds nobody up.
func TestSittingOut(t *testing.T) {
	onEveryTable(t, func(f *tableFixture) {
		ann, bob := f.seat("ann", 0), f.seat("bob", 3)
		ann.bet()
		ann.say(`{"t":"voteStart"}`)
		if now := ann.state(); now.Phase != phaseBetting {
			f.Error("bob just sat down and wasn't waited for")
		}
		now := ann.past()
		if len(f.house.settled) != 1 || now.Seats[3] == nil || !now.Seats[3].SittingOut || now.Seats[0].SittingOut {
			f.Fatalf("%d settled, bob is %+v", len(f.house.settled), now.Seats[3])
		}
		net := now.Seats[0].SessionNet
		ann.bet()
		ann.say(`{"t":"voteStart"}`)
		if now := ann.state(); now.Phase == phaseBetting {
			f.Error("bob sat out and is still waited for")
		}
		if now = ann.past(); now.Seats[0].RoundsPlayed != 2 || now.Seats[3].RoundsPlayed != 0 {
			f.Errorf("rounds played: %+v and %+v", now.Seats[0], now.Seats[3])
		}
		// Bob plays along again; ann stands up and comes back to the same session.
		net = now.Seats[0].SessionNet
		ann.say(`{"t":"leave"}`)
		bob.state()
		ann.say(`{"t":"sit","seat":1}`)
		if back := bob.state().Seats[1]; back == nil || back.SessionNet != net || back.RoundsPlayed != 2 {
			f.Errorf("ann is back as %+v, want a net of %v", back, net)
		}
		bob.bet()
		if now := bob.past(); now.Seats[3].SittingOut || now.Seats[3].RoundsPlayed != 1 || !now.Seats[1].SittingOut {
			f.Errorf("bob played: %+v, ann didn't: %+v", now.Seats[3], now.Seats[1])
		}
	})
}

func TestIdleSeatsAreFreed(t *testing.T) {
	onEveryTable(t, func(f *tableFixture) {
		ann, bob := f.seat("ann", 0), f.seat("bob", 1)
		time.Sleep(seatIdle / 2)
		bob.bet()
		bob.past()
		time.Sleep(seatIdle / 2)
		synctest.Wait()
		now := ann.state()
		if now.Seats[0] != nil || now.Seats[1] == nil || len(now.errors) != 1 {
			f.Errorf("ann did nothing for %v: %+v, bob %+v, told %v", seatIdle, now.Seats[0], now.Seats[1], now.errors)
		}
		time.Sleep(seatIdle)
		synctest.Wait()
		if now := bob.state(); now.Phase != phaseIdle || now.Seats[1] != nil {
			f.Errorf("bob left too: %+v", now)
		}
	})
}

// A phone that locks for half a minute keeps the seat; an hour doesn't.
func TestDroppedSockets(t *testing.T) {
	onEveryTable(t, func(f *tableFixture) {
		ann, bob := f.seat("ann", 0), f.seat("bob", 1)
		f.table.closed(ann.inbox)
		bob.bet()
		bob.say(`{"t":"voteStart"}`)
		if now := bob.state(); now.Phase == phaseBetting {
			f.Error("a player without a socket is waited for")
		}
		time.Sleep(30 * time.Second)
		f.table.open(ann.inbox, ann.who)
		if now := ann.state(); now.Seats[0] == nil || !now.Seats[0].Connected {
			f.Error("the seat was gone after 30 seconds")
		}
		f.table.closed(ann.inbox)
		time.Sleep(disconnectGrace)
		synctest.Wait()
		if now := bob.state(); now.Seats[0] != nil {
			f.Error("the seat is held forever")
		}
	})
}

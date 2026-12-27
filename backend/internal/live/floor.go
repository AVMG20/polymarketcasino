package live

import (
	"encoding/json"
	"log/slog"
	"slices"
	"sync"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/js"
)

const (
	roomCap = 40
	// A client message's limits: its length, and a burst refilled at a rate per second
	// (a click to walk is one).
	floorMessageMax = 256
	floorBurst      = 12
	floorRate       = 4
	// How long a room trusts its walkable tiles before reading the casino again (a build that finished).
	gridTTLMs = 15_000

	// closeRoomFull tells the client not to hurry back.
	closeRoomFull = 4429
)

// floors is who walks around each casino's floor right now: one room per casino, keyed
// by its owner's player id. Nothing here moves money or writes.
//
// A player is one member per room. A second tab shares the member (both tabs get the
// room's news, either one moves the figure); the member leaves when its last tab
// closes. A room takes roomCap players; the casino's owner always gets in.
type floors struct {
	house   House
	seating func() []Occupancy
	log     *slog.Logger

	// news is held while a socket joins or the tables' seating goes out, so a joiner
	// can't miss a change between the seating it was sent and its first news. See the
	// package's lock order.
	news sync.Mutex

	// mu guards everything below, members included. Nothing is called while it is held.
	mu    sync.Mutex
	rooms map[string]*room
	// owed is the rakeback news still to send; telling: something is sending it.
	owed    []owedNews
	telling bool
	sending sync.WaitGroup
}

type room struct {
	id      string
	members []*member // in order of arrival
	// grid is the walkable tiles as read at gridAt; nil: read them again. gridSeq counts
	// how often they were thrown away, so a slow read can't bring back an old floor.
	grid    func(x, y int) bool
	gridAt  int64
	gridSeq int
}

type member struct {
	floorMember
	peers []peer
	// looks numbers the requests to read the avatar again, look is the one shown now.
	looks, look int
}

// visitor is one socket in a room.
type visitor struct {
	floors *floors
	peer   peer
	room   *room
	member *member
	bucket *bucket
}

func newFloors(house House, seating func() []Occupancy, log *slog.Logger) *floors {
	return &floors{house: house, seating: seating, log: log, rooms: map[string]*room{}}
}

// tell sends message to everyone in the room but except's own tabs.
func (r *room) tell(except *member, message any) {
	var payload []byte
	for _, m := range r.members {
		if m == except {
			continue
		}
		if payload == nil {
			payload = encode(message)
		}
		for _, p := range m.peers {
			p.send(payload)
		}
	}
}

func (r *room) member(playerID string) *member {
	if i := slices.IndexFunc(r.members, func(m *member) bool { return m.ID == playerID }); i >= 0 {
		return r.members[i]
	}
	return nil
}

// open joins a room; nil (and a closed socket) when it is full.
func (f *floors) open(p peer, casinoID string, who Player) *visitor {
	avatar := f.house.Avatar(who.ID)
	f.news.Lock()
	defer f.news.Unlock()
	tables := f.seating()

	f.mu.Lock()
	defer f.mu.Unlock()
	r := f.rooms[casinoID]
	if r == nil {
		r = &room{id: casinoID}
	}
	m := r.member(who.ID)
	if m == nil {
		if len(r.members) >= roomCap && who.ID != casinoID {
			p.close(closeRoomFull, "This casino is full")
			return nil
		}
		m = &member{floorMember: floorMember{ID: who.ID, Name: who.Name, Image: who.Image, Avatar: avatar, Owner: who.ID == casinoID}}
		r.members = append(r.members, m)
		f.rooms[casinoID] = r
		r.tell(m, joinMessage{"join", m.floorMember})
	}
	m.peers = append(m.peers, p)
	others := make([]floorMember, 0, len(r.members)-1)
	for _, other := range r.members {
		if other != m {
			others = append(others, other.floorMember)
		}
	}
	p.send(encode(snapshotMessage{"snapshot", who.ID, others, tables}))
	return &visitor{floors: f, peer: p, room: r, member: m, bucket: newBucket(floorBurst)}
}

// message hears the socket: a move to a whole, walkable tile, or a changed look. Anything else is dropped.
func (v *visitor) message(text []byte) {
	if !v.bucket.take(floorBurst, floorRate) {
		return
	}
	// X and Y as numbers of any kind: a tile that isn't whole is dropped, not rounded.
	var m struct {
		T    string
		X, Y *float64
		Walk *bool
	}
	if json.Unmarshal(text, &m) != nil {
		return
	}
	switch {
	case m.T == "look":
		v.changeLook()
	case m.T == "move" && m.X != nil && m.Y != nil && m.Walk != nil:
		// Far off the grid is no tile either; the bound keeps the conversion to int sound.
		if js.IsInteger(*m.X) && js.IsInteger(*m.Y) && max(*m.X, *m.Y) < 1e6 && min(*m.X, *m.Y) >= 0 {
			v.move(int(*m.X), int(*m.Y), *m.Walk)
		}
	}
}

func (v *visitor) move(x, y int, walk bool) {
	if grid := v.floors.grid(v.room); grid == nil || !grid(x, y) {
		return
	}
	v.floors.mu.Lock()
	defer v.floors.mu.Unlock()
	m := v.member
	if m.X != nil && *m.X == x && *m.Y == y && m.Walk == walk {
		return
	}
	m.X, m.Y, m.Walk = &x, &y, walk
	v.room.tell(m, moveMessage{"move", m.ID, x, y, walk})
}

// grid is the room's walkable tiles, read again when they are old or were thrown away.
func (f *floors) grid(r *room) func(x, y int) bool {
	f.mu.Lock()
	grid, seq := r.grid, r.gridSeq
	if nowMs()-r.gridAt > gridTTLMs {
		grid = nil
	}
	f.mu.Unlock()
	if grid != nil {
		return grid
	}
	grid, err := f.house.Walkable(r.id)
	if err != nil {
		f.log.Error("could not read a floor's walkable tiles", "casino", r.id, "error", err)
		return nil
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.gridSeq == seq {
		r.grid, r.gridAt = grid, nowMs()
	}
	return grid
}

// changeLook reads the player's avatar again (from their profile, never from the
// message) and tells the others when it changed. Every change of profile is followed
// by such a message, so of two reads at once the later request wins.
func (v *visitor) changeLook() {
	f, m := v.floors, v.member
	f.mu.Lock()
	m.looks++
	request := m.looks
	f.mu.Unlock()
	avatar := f.house.Avatar(m.ID)
	f.mu.Lock()
	defer f.mu.Unlock()
	if request < m.look {
		return
	}
	m.look = request
	if avatar != m.Avatar {
		m.Avatar = avatar
		v.room.tell(m, lookMessage{"look", m.ID, avatar})
	}
}

// close: only the player's last tab leaving counts.
func (v *visitor) close() {
	f, r, m := v.floors, v.room, v.member
	f.mu.Lock()
	defer f.mu.Unlock()
	m.peers = slices.DeleteFunc(m.peers, func(p peer) bool { return p == v.peer })
	if len(m.peers) > 0 {
		return
	}
	r.members = slices.DeleteFunc(r.members, func(other *member) bool { return other == m })
	r.tell(nil, leaveMessage{"leave", m.ID})
	if len(r.members) == 0 {
		delete(f.rooms, r.id)
	}
}

// invalidate has the room read its walkable tiles again on the next move.
func (f *floors) invalidate(casinoID string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r := f.rooms[casinoID]; r != nil {
		r.grid = nil
		r.gridSeq++
	}
}

// tablesChanged tells every open floor who sits at the live tables now. Never call it
// with a table's lock held: it reads every table.
func (f *floors) tablesChanged() {
	f.news.Lock()
	defer f.news.Unlock()
	f.mu.Lock()
	nobody := len(f.rooms) == 0
	f.mu.Unlock()
	if nobody {
		return
	}
	payload := encode(tablesMessage{"tables", f.seating()})
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, r := range f.rooms {
		for _, m := range r.members {
			for _, p := range m.peers {
				p.send(payload)
			}
		}
	}
}

type owedNews struct {
	app.VisitorRakeback
	at int64
}

// owner is the casino's owner in their own room, nil when they aren't there. With mu held.
func (f *floors) owner(casinoID string) *member {
	if r := f.rooms[casinoID]; r != nil {
		return r.member(casinoID)
	}
	return nil
}

// rakeback tells a host's own open floor that a visitor's settled bet put coins in the
// cage. The settling table is locked right now, so it only takes note; the news goes
// out on its own.
func (f *floors) rakeback(event app.VisitorRakeback) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.owner(event.Host) == nil {
		return
	}
	f.owed = append(f.owed, owedNews{event, nowMs()})
	if !f.telling {
		f.telling = true
		f.sending.Go(f.tellOwners)
	}
}

func (f *floors) tellOwners() {
	for {
		f.mu.Lock()
		owed := f.owed
		f.owed = nil
		f.telling = len(owed) > 0
		f.mu.Unlock()
		if len(owed) == 0 {
			return
		}
		for _, news := range owed {
			from := "A visitor"
			if p, err := f.house.Player(news.PlayerID); err == nil && p != nil {
				from = p.Name
			}
			payload := encode(rakebackMessage{"rakeback", news.Amount, news.Pot, from, news.Game, news.at})
			f.mu.Lock()
			if owner := f.owner(news.Host); owner != nil {
				for _, p := range owner.peers {
					p.send(payload)
				}
			}
			f.mu.Unlock()
		}
	}
}

func (f *floors) wait() { f.sending.Wait() }

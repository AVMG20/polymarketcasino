// Package live is everything that happens over a socket: the four multiplayer
// tables and who walks around each casino floor. All of it is in memory (the
// casino runs as one process); accounts, money and casinos come from the House.
//
// # Locks
//
// Each table has one mutex. Every message, timer and socket event holds it for its
// whole run, store calls included, so a table changes one event at a time. The
// floors have two: news serializes what every floor hears about the tables, mu
// guards the rooms. The order is
//
//	floors.news → one table.mu → the store's locks and floors.mu → a socket's mu
//
// floors.mu and a socket's mu are leaves: nothing is called while they are held. No
// table is ever locked while another one is, and whoever holds a table's lock may
// not touch floors.news: a table that seated or lost a player tells the floors
// after it has unlocked (table.with).
package live

import (
	"context"
	"log/slog"
	"net/http"
	"regexp"
	"runtime/debug"
	"sync"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/rules"
)

// House is the casino as the tables and floors need it (*app.App). The money calls
// run with a table's lock held, so nothing in it may call back into this package
// except for FloorChanged and visitorRakeback, which only take note.
type House interface {
	Balances(playerID string) (app.Balances, error)
	// StakeWagers escrows every stake or none, each paid from coins first, then chips. A
	// player who can't cover them gets an apierr with status 400.
	StakeWagers(playerID, game string, round int, stakes []app.TableStake) (app.StakedWagers, error)
	SettleWagers(s app.Settlement) (app.SettledWagers, error)
	RefundWagers(playerID, game string, wagerIDs []string) (app.RefundedWagers, error)
	// OwnStarChange is the star change to show the player now, nil when there is none.
	// Claimed, no other response carries it: only call it when the player will get it.
	OwnStarChange(playerID string, reported []app.StarChange) *app.StarChange

	// MaySit: the player built this game, or it stands on the floor of the host they
	// are visiting ("" when not); via says it is the host's.
	MaySit(playerID, slug, host string) (may, via bool, err error)
	// EnsureCasino makes the player's casino if they never opened one: chips need it.
	EnsureCasino(playerID string) error
	CasinoExists(casinoID string) (bool, error)
	// Walkable is which tiles of a casino's floor can be walked on now.
	Walkable(casinoID string) (func(x, y int) bool, error)

	// PlayerFromCookie is the signed-in player behind a request, nil without a valid session.
	PlayerFromCookie(r *http.Request) (*app.Player, error)
	// Player reads a player, nil when there is none.
	Player(playerID string) (*app.Player, error)
	Avatar(playerID string) rules.AvatarLook
}

// Player is who sits behind a socket.
type Player struct {
	ID, Name string
	Image    *string
}

// Occupancy is who sits at a live table and how many watch, for the casino floor.
type Occupancy struct {
	Slug     string   `json:"slug"`
	Seated   []Seated `json:"seated"`
	Seats    int      `json:"seats"`
	Watching int      `json:"watching"`
}

// Seated is one player at a table.
type Seated struct {
	Name   string           `json:"name"`
	Image  *string          `json:"image"`
	Avatar rules.AvatarLook `json:"avatar"`
}

// Server holds the tables, the floors and their sockets.
type Server struct {
	house     House
	publicURL string
	log       *slog.Logger
	// tables is one of each, in the order the floor lists them.
	tables []liveTable
	floors *floors

	mu      sync.Mutex
	sockets map[*socket]struct{}
	closed  bool
	// running counts the sockets' read loops.
	running sync.WaitGroup
}

// New sets up the tables and floors of a, and hears from it what moves on a floor.
// Call it before a serves anything.
func New(a *app.App) *Server {
	s := newServer(a, a.Config.PublicURL, a.Rng, a.Log)
	a.OnFloorChange = s.FloorChanged
	a.OnVisitorRakeback = s.floors.rakeback
	return s
}

// r decides the shuffles; every table draws from it on its own, so it must be safe for
// concurrent use (rng.Crypto). Sockets are accepted from publicURL's pages only.
func newServer(house House, publicURL string, r rng.Rng, log *slog.Logger) *Server {
	s := &Server{house: house, publicURL: publicURL, log: log, sockets: map[*socket]struct{}{}}
	s.floors = newFloors(house, s.TablesOccupancy, log)
	env := environment{house: house, log: log, seated: s.floors.tablesChanged}
	s.tables = []liveTable{newBlackjack(env, r), newBaccarat(env, r), newThreeCard(env, r), newHoldem(env, r)}
	return s
}

func (s *Server) table(slug string) liveTable {
	for _, t := range s.tables {
		if t.slug() == slug {
			return t
		}
	}
	return nil
}

// TablesOccupancy is who sits at each live table and how many watch (GET /api/tables).
func (s *Server) TablesOccupancy() []Occupancy {
	out := make([]Occupancy, len(s.tables))
	for i, t := range s.tables {
		out[i] = t.occupancy()
	}
	return out
}

// HeldWagerIDs is every escrow row some table still holds, for the sweep to leave alone.
func (s *Server) HeldWagerIDs() []string {
	var held []string
	for _, t := range s.tables {
		held = append(held, t.heldWagers()...)
	}
	return held
}

// FloorChanged tells the casino's floor that what stands on it may have changed: it
// reads its walkable tiles again on the next move. Only takes note, so it is safe
// anywhere, inside a transaction too.
func (s *Server) FloorChanged(casinoID string) { s.floors.invalidate(casinoID) }

// Close refunds every open hand, stops the tables and closes every socket. The House
// must still work; after Close returns, nothing here calls it any more. message is
// what the tables show meanwhile.
func (s *Server) Close(message string) {
	for _, t := range s.tables {
		t.shut(message)
	}
	s.mu.Lock()
	s.closed = true
	for k := range s.sockets {
		k.close(1001, message)
	}
	s.mu.Unlock()

	done := make(chan struct{})
	go func() {
		s.running.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		// Sockets that don't answer the close.
		s.mu.Lock()
		for k := range s.sockets {
			go k.conn.CloseNow()
		}
		s.mu.Unlock()
		<-done
	}
	for _, t := range s.tables {
		t.wait()
	}
	s.floors.wait()
}

// ─── the sockets' HTTP side ──────────────────────────────────────────────────

var (
	tablePath = regexp.MustCompile(`/api/tables/([a-z0-9-]+)/ws$`)
	floorPath = regexp.MustCompile(`/api/floor/([\w-]{1,128})/ws$`)
)

// refuse answers an upgrade with plain text, as the browser's console shows it.
func refuse(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "text/plain;charset=UTF-8")
	w.WriteHeader(status)
	w.Write([]byte(message))
}

// authorize decides an upgrade: the casino's own pages only (the Origin header must
// be the public URL exactly; SameSite=Lax alone would let any page on the platform's
// domain open a socket with the player's cookie), something that exists behind the
// URL, and a valid session. It answers the refusal itself and returns nil.
func (s *Server) authorize(w http.ResponseWriter, r *http.Request, found bool, missing string) *Player {
	if origin := r.Header.Get("Origin"); origin == "" || origin != s.publicURL {
		refuse(w, http.StatusForbidden, "Cross-site socket refused")
		return nil
	}
	if !found {
		refuse(w, http.StatusNotFound, missing)
		return nil
	}
	player, err := s.house.PlayerFromCookie(r)
	if err != nil {
		s.log.Error("could not read a socket's session", "error", err)
		refuse(w, http.StatusInternalServerError, "Server Error")
		return nil
	}
	if player == nil {
		refuse(w, http.StatusUnauthorized, "Unauthorized")
		return nil
	}
	return &Player{ID: player.ID, Name: player.Name, Image: player.Image}
}

// pathID is what a socket URL names, "" when it names nothing valid.
func pathID(pattern *regexp.Regexp, r *http.Request) string {
	if match := pattern.FindStringSubmatch(r.URL.EscapedPath()); match != nil {
		return match[1]
	}
	return ""
}

// upgrading answers a request that is no WebSocket handshake.
func upgrading(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("Upgrade") != "" {
		return true
	}
	refuse(w, http.StatusUpgradeRequired, "Upgrade Required")
	return false
}

// ServeTable is a live table's socket: /api/tables/<slug>/ws.
func (s *Server) ServeTable(w http.ResponseWriter, r *http.Request) {
	if !upgrading(w, r) {
		return
	}
	table := s.table(pathID(tablePath, r))
	player := s.authorize(w, r, table != nil, "Unknown table")
	if player == nil {
		return
	}
	s.serve(w, r, tableMessageMax, func(k *socket) (func([]byte), func()) {
		table.open(k, *player)
		limit := newBucket(tableBurst)
		message := func(text []byte) {
			if limit.take(tableBurst, tableRate) {
				table.message(k, *player, text)
			}
		}
		return message, func() { table.closed(k) }
	})
}

// ServeFloor is the presence on a casino's floor: /api/floor/<casinoId>/ws.
func (s *Server) ServeFloor(w http.ResponseWriter, r *http.Request) {
	if !upgrading(w, r) {
		return
	}
	casinoID := pathID(floorPath, r)
	player := s.authorize(w, r, casinoID != "", "Unknown casino")
	if player == nil {
		return
	}
	exists, err := s.house.CasinoExists(casinoID)
	if err != nil {
		s.log.Error("could not look up a floor", "casino", casinoID, "error", err)
		refuse(w, http.StatusInternalServerError, "Server Error")
		return
	}
	if !exists {
		refuse(w, http.StatusNotFound, "Unknown casino")
		return
	}
	s.serve(w, r, floorMessageMax, func(k *socket) (func([]byte), func()) {
		visitor := s.floors.open(k, casinoID, *player)
		if visitor == nil {
			return nil, nil
		}
		return visitor.message, visitor.close
	})
}

// serve upgrades the request and runs the socket until it closes. The handler
// returns at once: the socket keeps none of the HTTP server's buffers. open joins
// the socket and returns what hears its messages and its end (nil: turned away).
func (s *Server) serve(w http.ResponseWriter, r *http.Request, maxMessage int, open func(*socket) (func([]byte), func())) {
	k, err := accept(w, r, s.log)
	if err != nil {
		return
	}
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		k.hangUp()
		return
	}
	s.sockets[k] = struct{}{}
	s.running.Add(1)
	s.mu.Unlock()

	go func() {
		defer s.running.Done()
		defer func() {
			s.mu.Lock()
			delete(s.sockets, k)
			s.mu.Unlock()
		}()
		defer func() {
			if p := recover(); p != nil {
				s.log.Error("a socket panicked", "error", p, "stack", string(debug.Stack()))
				k.hangUp()
			}
		}()
		message, closed := open(k)
		if message == nil {
			return
		}
		defer closed()
		k.read(context.Background(), maxMessage, message)
	}()
}

func nowMs() int64 { return time.Now().UnixMilli() }

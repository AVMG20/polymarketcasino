package live

import "polynuxcasino/internal/rules"

// The wire protocol (shared/tables/protocol.ts and shared/floor-presence.ts on the
// client's side). T names the message.

// seatView is a taken seat.
type seatView struct {
	Index     int     `json:"index"`
	PlayerID  string  `json:"playerId"`
	Name      string  `json:"name"`
	Image     *string `json:"image"`
	Connected bool    `json:"connected"`
	// Leaving: asked to stand up while a stake was live; the seat frees once it settles.
	Leaving bool `json:"leaving"`
	// VotedStart: asked to start the round rather than wait out the betting clock.
	VotedStart bool `json:"votedStart"`
	// LastNet and LastPayout are the round that just settled.
	LastNet    *float64 `json:"lastNet"`
	LastPayout *float64 `json:"lastPayout"`
	// SessionNet is profit or loss at this table: standing up and coming back keeps it while someone else stays.
	SessionNet float64 `json:"sessionNet"`
	// WinStreak is winning rounds in a row. A push holds it.
	WinStreak    int `json:"winStreak"`
	RoundsPlayed int `json:"roundsPlayed"`
	// SittingOut: had no bet on the last round.
	SittingOut bool `json:"sittingOut"`
	Game       any  `json:"game"`
}

type scoreEntry struct {
	PlayerID  string  `json:"playerId"`
	Name      string  `json:"name"`
	Image     *string `json:"image"`
	Net       float64 `json:"net"`
	WinStreak int     `json:"winStreak"`
	Seated    bool    `json:"seated"`
}

// tableState is a table as one viewer may see it.
type tableState struct {
	Slug    string `json:"slug"`
	Version int    `json:"version"`
	RoundID int    `json:"roundId"`
	Phase   string `json:"phase"`
	// PhaseEndsAt is when the phase's timer runs out (Unix ms), nil when untimed.
	PhaseEndsAt   *int64 `json:"phaseEndsAt"`
	PhaseDuration *int64 `json:"phaseDuration"`
	// NextRoundAt is when the next round's betting opens, once the hand is over.
	NextRoundAt *int64 `json:"nextRoundAt"`
	// Now is the server's clock, so a client can correct for drift.
	Now        int64        `json:"now"`
	Seats      []*seatView  `json:"seats"`
	Message    string       `json:"message"`
	Scoreboard []scoreEntry `json:"scoreboard"`
	// Watching counts the sockets, seated or not.
	Watching int     `json:"watching"`
	MinBet   float64 `json:"minBet"`
	MaxBet   float64 `json:"maxBet"`
	Game     any     `json:"game"`
}

type stateMessage struct {
	T     string     `json:"t"` // "state"
	State tableState `json:"state"`
}

// youMessage greets a socket. Balance is coins.
type youMessage struct {
	T        string  `json:"t"` // "you"
	PlayerID string  `json:"playerId"`
	Seat     *int    `json:"seat"`
	Balance  float64 `json:"balance"`
	Chips    float64 `json:"chips"`
}

// balanceMessage follows every stake, payout and refund.
type balanceMessage struct {
	T       string  `json:"t"` // "balance"
	Balance float64 `json:"balance"`
	Chips   float64 `json:"chips"`
	// RakebackPot is the player's own pot after a settle that raised it.
	RakebackPot *float64 `json:"rakebackPot,omitempty"`
}

// starChange is a star level change the hub confirmed.
type starChange struct {
	Level    int `json:"level"`
	Previous int `json:"previous"`
	// Bounty is the gems the hub paid for it.
	Bounty int `json:"bounty"`
	// Goals are the casino goals done when the level was reported.
	Goals []string `json:"goals"`
	// Late: reported before this message; its bounty is in a gem count read since.
	Late bool `json:"late,omitempty"`
}

type starsMessage struct {
	T     string     `json:"t"` // "stars"
	Stars starChange `json:"stars"`
}

type errorMessage struct {
	T       string `json:"t"` // "error"
	Message string `json:"message"`
}

func newError(message string) errorMessage { return errorMessage{"error", message} }

// Table events, all with T "event".

type sitEvent struct {
	T    string `json:"t"`
	Kind string `json:"kind"` // "sit", "leave"
	Name string `json:"name"`
	Seat int    `json:"seat"`
}

type watchEvent struct {
	T      string `json:"t"`
	Kind   string `json:"kind"` // "watch"
	Name   string `json:"name"`
	Joined bool   `json:"joined"`
}

type settledEvent struct {
	T      string  `json:"t"`
	Kind   string  `json:"kind"` // "settled"
	Seat   int     `json:"seat"`
	Name   string  `json:"name"`
	Net    float64 `json:"net"`
	Payout float64 `json:"payout"`
}

type chatEvent struct {
	T    string `json:"t"`
	Kind string `json:"kind"` // "chat"
	Name string `json:"name"`
	// Seat is -1 for a watcher.
	Seat int    `json:"seat"`
	Text string `json:"text"`
}

type gameEvent struct {
	T       string `json:"t"`
	Kind    string `json:"kind"` // "game"
	Payload any    `json:"payload"`
}

type shuffleEvent struct {
	Type string `json:"type"` // "shuffle"
}

// ─── floors ──────────────────────────────────────────────────────────────────

// floorMember is someone on the floor. X and Y are nil until they sent where they stand.
type floorMember struct {
	ID     string           `json:"id"`
	Name   string           `json:"name"`
	Image  *string          `json:"image"`
	Avatar rules.AvatarLook `json:"avatar"`
	// Owner: the casino is theirs.
	Owner bool `json:"owner"`
	X     *int `json:"x"`
	Y     *int `json:"y"`
	// Walk: walking to X, Y; else standing there already.
	Walk bool `json:"walk"`
}

// snapshotMessage greets a socket with everyone else in the room and the tables' seating.
type snapshotMessage struct {
	T       string        `json:"t"` // "snapshot"
	You     string        `json:"you"`
	Members []floorMember `json:"members"`
	Tables  []Occupancy   `json:"tables,omitempty"`
}

type joinMessage struct {
	T      string      `json:"t"` // "join"
	Member floorMember `json:"member"`
}

type moveMessage struct {
	T    string `json:"t"` // "move"
	ID   string `json:"id"`
	X    int    `json:"x"`
	Y    int    `json:"y"`
	Walk bool   `json:"walk"`
}

type lookMessage struct {
	T      string           `json:"t"` // "look"
	ID     string           `json:"id"`
	Avatar rules.AvatarLook `json:"avatar"`
}

type leaveMessage struct {
	T  string `json:"t"` // "leave"
	ID string `json:"id"`
}

type tablesMessage struct {
	T      string      `json:"t"` // "tables"
	Tables []Occupancy `json:"tables"`
}

// rakebackMessage goes to the casino's owner only. Display only: the next casino read is the truth.
type rakebackMessage struct {
	T string `json:"t"` // "rakeback"
	// Amount is the coins a visitor's settled bet put in the visitors pot, Pot that pot after.
	Amount float64 `json:"amount"`
	Pot    float64 `json:"pot"`
	From   string  `json:"from"`
	Game   string  `json:"game"`
	At     int64   `json:"at"`
}

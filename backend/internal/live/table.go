package live

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"time"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/app"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/tablerules"
)

const (
	// A client message's limits: its length, and a burst refilled at a rate per second.
	tableMessageMax = 2_048
	tableBurst      = 20
	tableRate       = 10

	chatMaxLength = 120
	chatGapMs     = 800
	// scoreboardAlumni is how many players who left stay on the scoreboard.
	scoreboardAlumni = 12

	bettingTime = 15 * time.Second
	// How long a disconnected player's seat is held, and that of one who does nothing.
	disconnectGrace = 45 * time.Second
	seatIdle        = 3 * time.Minute

	phaseIdle    = "idle"
	phaseBetting = "betting"
	phasePayout  = "payout"
)

// environment is what every table shares.
type environment struct {
	house House
	log   *slog.Logger
	// seated is told, with no table locked, that someone sat down or left a seat somewhere.
	seated func()
}

// liveTable is a table whatever its game. Its methods are safe for concurrent use.
type liveTable interface {
	slug() string
	open(p peer, player Player)
	message(p peer, player Player, text []byte)
	closed(p peer)
	occupancy() Occupancy
	heldWagers() []string
	// shut refunds the round and stops the table for good; wait returns once nothing of it runs.
	shut(message string)
	wait()
}

// refusal is the error of an action the table doesn't allow; the client shows it as is.
type refusal string

func (r refusal) Error() string { return string(r) }

func refusef(format string, args ...any) error { return refusal(fmt.Sprintf(format, args...)) }

var errCancelled = newError("This round was cancelled; your bets came back")

const (
	errNotEnough      = refusal("Not enough coins or chips")
	errUnknownAction  = refusal("Unknown action")
	errBettingClosed  = refusal("Betting is closed")
	errChip           = refusal("Invalid chip")
	errSpot           = refusal("Invalid bet spot")
	errMaximum        = refusal("Table maximum reached")
	errScale          = refusal("Invalid scale")
	errNoLastBet      = refusal("No previous bet")
	errNothingToScale = refusal("No bet to scale")
	errDecided        = refusal("You already decided")
	errNotDeciding    = refusal("Not the time to decide")
	errNotInHand      = refusal("You are not in this hand")
)

// action is a game action as the client sent it; nothing in it is checked yet.
type action map[string]any

func (a action) text(key string) string {
	s, _ := a[key].(string)
	return s
}

func (a action) yes(key string) bool { return a[key] == true }

// chip is the action's chip, checked against the ladder.
func (a action) chip() (float64, error) {
	if v, ok := a["amount"].(float64); ok && tablerules.IsChip(v) {
		return v, nil
	}
	return 0, errChip
}

// factor is ½ or 2.
func (a action) factor() (float64, error) {
	if v, ok := a["factor"].(float64); ok && (v == 0.5 || v == 2) {
		return v, nil
	}
	return 0, errScale
}

// tableConfig is what sets one table's game apart from another's.
type tableConfig struct {
	slug, name string
	seats      int
	// secret: a seat holds cards only its own player may see.
	secret bool
}

// game is the half of a table each game supplies. It never touches money itself: it
// stakes through table.stake and hands table.settle a payout per player. S is what
// the game keeps per seat, and sends when nothing in it is secret.
type game[S any] interface {
	newSeat() S
	// shared is the table-wide half of the snapshot.
	shared() any
	// seat is p's seat as another player sees it, or (own) as p does.
	seat(p *player[S], own bool) any
	act(p *player[S], a action) error
	// phaseEnd: the phase clock ran out.
	phaseEnd(phase string)
	// start: the first player sat down at an idle table.
	start()
	// hasBet: p has the bet on the layout that a round needs.
	hasBet(p *player[S]) bool
	// again is p's seat for the next round: empty but for the last bets.
	again(p *player[S]) S
	// deal closes the betting: stake every layout, then table.closeBetting.
	deal()
}

// player is someone in a seat.
type player[S any] struct {
	Player
	index int
	// host is the casino they sat down in when visiting, else "".
	host      string
	connected bool
	leaving   bool
	voted     bool
	// out: they had no bet on the last round, so nobody waits for them now.
	out bool
	// activeAt is when they last did something at the table.
	activeAt int64

	lastNet, lastPayout *float64
	sessionNet          float64
	winStreak, rounds   int

	// balance is what they can stake (coins and chips) as last seen: advisory only, for
	// the games' "can you cover it" checks. The debit is the guard.
	balance float64
	// wagers are the open escrow rows of this round, staked what they add up to.
	// Non-empty means real money rides on it.
	wagers []string
	staked float64
	// grace frees the seat of a player who doesn't come back.
	grace *time.Timer
	// at is the game's side of the seat.
	at S
}

func (p *player[S]) saw(b app.Balances) { p.balance = rules.Bankroll(b.Coins, b.Chips) }

type scoreRecord struct {
	playerID, name string
	image          *string
	net            float64
	winStreak      int
	rounds         int
	seated         bool
	leftAt         int64
}

// payout is what a game hands the table to settle.
type payout struct {
	playerID string
	// staked is everything the player put up this round; it must equal their open escrow.
	staked float64
	// paid is everything returned, stakes included; 0 on a total loss.
	paid     float64
	multiple float64
	summary  map[string]any
}

// table is the half of a live table that is the same in every game: seats, the phase
// clock, escrow, settlement, chat, the scoreboard and the snapshots. The unexported
// methods below `with` run with the lock held.
type table[S any] struct {
	environment
	cfg  tableConfig
	game game[S]

	// mu is held for the whole of every message, timer and socket event.
	mu      sync.Mutex
	bus     bus
	players []*player[S] // by seat, nil when free
	scores  []*scoreRecord
	chatted map[string]int64 // when each player last chatted

	round         int
	phase         string
	phaseEndsAt   int64 // 0: untimed
	phaseDuration time.Duration
	nextRoundAt   int64 // 0: not known
	text          string
	version       int
	// timer is the one running; a callback that finds another in its place came too late.
	timer *time.Timer
	// moved: someone sat down or left since the last publish.
	moved  bool
	stop   bool
	claims sync.WaitGroup
}

func (t *table[S]) init(env environment, cfg tableConfig, g game[S]) {
	t.environment, t.cfg, t.game = env, cfg, g
	t.players = make([]*player[S], cfg.seats)
	t.phase, t.text = phaseIdle, "Waiting for players"
	t.chatted = map[string]int64{}
}

func (t *table[S]) slug() string { return t.cfg.slug }

// with runs fn with the table to itself, then, unlocked, tells the floors when the
// seating changed. A table that was shut runs nothing any more.
func (t *table[S]) with(fn func()) {
	moved := func() bool {
		t.mu.Lock()
		defer t.mu.Unlock()
		if t.stop {
			return false
		}
		fn()
		moved := t.moved
		t.moved = false
		return moved
	}()
	if moved {
		t.seated()
	}
}

// run is with for a change: every watcher sees the result, even when fn fails partway.
func (t *table[S]) run(fn func() error) (err error) {
	t.with(func() {
		err = t.guard(fn)
		t.publish()
	})
	return err
}

// guard turns a panic into an error: one broken hand must not take the process down.
func (t *table[S]) guard(fn func() error) (err error) {
	defer func() {
		if p := recover(); p != nil {
			err = fmt.Errorf("panic: %v\n%s", p, debug.Stack())
		}
	}()
	return fn()
}

func (t *table[S]) fault(what string, err error, args ...any) {
	t.log.Error(what, append([]any{"table", t.cfg.slug, "error", err}, args...)...)
}

// ─── the phase clock ─────────────────────────────────────────────────────────

// setPhase starts a phase, stopping the clock. d is what the client counts down, 0 for untimed.
func (t *table[S]) setPhase(phase string, d time.Duration) {
	t.phase, t.phaseDuration, t.phaseEndsAt = phase, d, 0
	if d > 0 {
		t.phaseEndsAt = nowMs() + d.Milliseconds()
	}
	t.stopClock()
}

func (t *table[S]) stopClock() {
	if t.timer != nil {
		t.timer.Stop()
		t.timer = nil
	}
}

// schedule runs fn after d, unless the phase changes or something else is scheduled first.
func (t *table[S]) schedule(d time.Duration, fn func()) {
	t.stopClock()
	var timer *time.Timer
	timer = time.AfterFunc(d, func() {
		t.with(func() {
			if t.timer != timer {
				return
			}
			t.timer = nil
			if err := t.guard(func() error { fn(); return nil }); err != nil {
				// A broken transition must not wedge the table, and the round it
				// abandons has real money on it: hand that back.
				t.fault("a phase failed", err, "phase", t.phase)
				t.abort("Round cancelled, bets returned")
			}
			t.publish()
		})
	})
	t.timer = timer
}

func (t *table[S]) advance(phase string, d time.Duration) {
	t.setPhase(phase, d)
	t.schedule(d, func() { t.game.phaseEnd(phase) })
}

// shorten cuts a running clock short, but never lengthens it.
func (t *table[S]) shorten(d time.Duration) {
	if t.phaseEndsAt != 0 && t.phaseEndsAt-nowMs() > d.Milliseconds() {
		t.advance(t.phase, d)
	}
}

// showResult holds on a settled round until the next one opens.
func (t *table[S]) showResult(d time.Duration) {
	t.nextRoundAt = nowMs() + d.Milliseconds()
	t.advance(phasePayout, d)
}

// newRound opens the next round: leavers go, and every seat but its last bets is
// cleared. False when that leaves nobody.
func (t *table[S]) newRound() bool {
	t.releaseLeavers()
	if t.empty() {
		return false
	}
	t.round++
	t.nextRoundAt = 0
	for _, p := range t.inSeats() {
		p.voted = false
		p.at = t.game.again(p)
	}
	return true
}

// openBetting waits for a first bet, without a clock: that bet starts it (table.act).
// Whoever does nothing for seatIdle meanwhile gives up their seat.
func (t *table[S]) openBetting() {
	t.setPhase(phaseBetting, 0)
	next := nowMs() + seatIdle.Milliseconds()
	for _, p := range t.inSeats() {
		next = min(next, p.activeAt+seatIdle.Milliseconds())
	}
	t.schedule(time.Duration(max(0, next-nowMs()))*time.Millisecond, func() {
		if t.releaseIdle(); !t.empty() {
			t.openBetting()
		}
	})
}

func (t *table[S]) waiting() bool { return t.phase == phaseBetting && t.phaseEndsAt == 0 }

// closeBetting sorts the seats once every layout is staked: who has money on the round
// plays it, the others sit it out in their seats. False when nobody plays; the table
// then waits for a bet again.
func (t *table[S]) closeBetting() bool {
	for _, p := range t.inSeats() {
		if p.out = len(p.wagers) == 0; p.out {
			p.voted = false
			p.at = t.game.again(p)
		}
	}
	t.releaseIdle()
	if t.empty() {
		return false
	}
	if len(t.playing()) == 0 {
		t.openBetting()
		return false
	}
	return true
}

// playing is everyone with money on this round.
func (t *table[S]) playing() []*player[S] {
	return slices.DeleteFunc(t.inSeats(), func(p *player[S]) bool { return len(p.wagers) == 0 })
}

// allIn is whether everyone has a bet down (and voted, if asked) who is likely to: a
// player who sat the last round out, or whose socket is gone, isn't waited for.
func (t *table[S]) allIn(voted bool) bool {
	in := false
	for _, p := range t.inSeats() {
		switch {
		case p.leaving || !p.connected:
		case t.game.hasBet(p) && (p.voted || !voted):
			in = true
		case t.game.hasBet(p) || !p.out:
			return false
		}
	}
	return in
}

// ─── players and seats ───────────────────────────────────────────────────────

// inSeats is every seated player, by seat. It is a copy: seats may free up while it is walked.
func (t *table[S]) inSeats() []*player[S] {
	out := make([]*player[S], 0, len(t.players))
	for _, p := range t.players {
		if p != nil {
			out = append(out, p)
		}
	}
	return out
}

// alone is whether nobody else at the table is playing along.
func (t *table[S]) alone(p *player[S]) bool {
	return !slices.ContainsFunc(t.inSeats(), func(o *player[S]) bool { return o != p && !o.leaving && !o.out && o.connected })
}

func (t *table[S]) player(playerID string) *player[S] {
	for _, p := range t.players {
		if p != nil && p.ID == playerID {
			return p
		}
	}
	return nil
}

func (t *table[S]) empty() bool {
	return !slices.ContainsFunc(t.players, func(p *player[S]) bool { return p != nil })
}

var hostID = regexp.MustCompile(`^[\w-]{1,128}$`)

// sit takes a seat. host is the casino the player is visiting, whose tables they may
// sit at too. Anyone may watch; sitting down needs the game built.
func (t *table[S]) sit(who Player, seat, host any) error {
	index, ok := seat.(float64)
	if !ok || !js.IsInteger(index) || index < 0 || index >= float64(t.cfg.seats) {
		return refusal("Invalid seat")
	}
	at := int(index)
	if p := t.player(who.ID); p != nil {
		if p.index != at {
			return refusal("You are already seated")
		}
		// Tapping your own seat again takes back a pending stand-up.
		p.leaving = false
		return nil
	}
	if t.players[at] != nil {
		return refusal("Seat is taken")
	}
	visiting, _ := host.(string)
	if visiting == who.ID || !hostID.MatchString(visiting) {
		visiting = ""
	}
	may, via, err := t.house.MaySit(who.ID, t.cfg.slug, visiting)
	if err != nil {
		return err
	}
	if !may {
		return refusef("Build %s in your casino first", t.cfg.name)
	}
	if !via {
		visiting = ""
	}
	// Every payout is chips, which need a casino profile: a visitor who never opened their own gets one now.
	if err := t.house.EnsureCasino(who.ID); err != nil {
		return err
	}
	// Advisory: the debit is what really refuses a player who can't pay.
	held, err := t.house.Balances(who.ID)
	if err != nil {
		return err
	}
	p := &player[S]{Player: who, index: at, host: visiting, connected: t.bus.connected(who.ID), activeAt: nowMs(), at: t.game.newSeat()}
	if p.saw(held); p.balance < tablerules.MinBet {
		return refusef("You need %d coins or chips to sit", tablerules.MinBet)
	}
	score := t.score(who.ID)
	if score == nil {
		score = &scoreRecord{playerID: who.ID}
		t.scores = append(t.scores, score)
	}
	score.name, score.image, score.seated = who.Name, who.Image, true
	// Back at the same table: the session goes on.
	p.sessionNet, p.winStreak, p.rounds = score.net, score.winStreak, score.rounds
	t.players[at] = p
	t.moved = true
	t.bus.broadcast(sitEvent{"event", "sit", who.Name, at})
	if t.phase == phaseIdle {
		t.game.start()
	}
	return nil
}

// leave stands the player up; with money on the round, once it settles.
func (t *table[S]) leave(p *player[S]) {
	if len(p.wagers) > 0 {
		p.leaving = true
		return
	}
	t.release(p)
}

func (t *table[S]) release(p *player[S]) {
	if p.grace != nil {
		p.grace.Stop()
		p.grace = nil
	}
	if t.players[p.index] == p {
		t.players[p.index] = nil
		t.moved = true
	}
	if score := t.score(p.ID); score != nil {
		score.seated, score.leftAt = false, nowMs()
	}
	t.pruneScores()
	t.bus.broadcast(sitEvent{"event", "leave", p.Name, p.index})
	if t.empty() {
		// The last player left: the table session and its scoreboard end.
		t.scores = nil
		t.nextRoundAt = 0
		t.setPhase(phaseIdle, 0)
		t.text = "Waiting for players"
	}
}

// releaseIdle frees the seats of players who aren't playing and did nothing for seatIdle.
func (t *table[S]) releaseIdle() {
	now := nowMs()
	for _, p := range t.inSeats() {
		if len(p.wagers) == 0 && now-p.activeAt >= seatIdle.Milliseconds() {
			t.bus.sendTo(p.ID, newError("You gave up your seat: no bet in a while"))
			t.release(p)
		}
	}
}

// releaseLeavers frees the seats of players who asked to go and have no money on the table.
func (t *table[S]) releaseLeavers() {
	for _, p := range t.inSeats() {
		if p.leaving && len(p.wagers) == 0 {
			t.release(p)
		}
	}
}

func (t *table[S]) setConnected(p *player[S], connected bool) {
	p.connected = connected
	if p.grace != nil {
		p.grace.Stop()
		p.grace = nil
	}
	if connected {
		return
	}
	// With money on the round the seat stays until it settles (the clocks act for them).
	var timer *time.Timer
	timer = time.AfterFunc(disconnectGrace, func() {
		t.with(func() {
			if p.grace == timer {
				t.leave(p)
				t.publish()
			}
		})
	})
	p.grace = timer
}

// ─── money ───────────────────────────────────────────────────────────────────

// stake escrows bets for p, all or nothing: errNotEnough when they can't cover the lot.
func (t *table[S]) stake(p *player[S], stakes ...app.TableStake) error {
	total := []float64{p.staked}
	for _, s := range stakes {
		if !money.IsAmount(s.Amount) || s.Amount <= 0 {
			return refusal("Invalid bet")
		}
		total = append(total, s.Amount)
	}
	taken, err := t.house.StakeWagers(p.ID, t.cfg.slug, t.round, stakes)
	if err != nil {
		if apierr.StatusOf(err) == 400 {
			return errNotEnough
		}
		return err
	}
	p.wagers = append(p.wagers, taken.WagerIDs...)
	p.staked = money.Sum(total...)
	t.pushBalance(p, taken.Balances, nil, taken.Stars)
	return nil
}

// sitOut tells p that their bets did not go through.
func (t *table[S]) sitOut(p *player[S], err error) {
	if _, refused := err.(refusal); !refused {
		t.fault("could not take a stake", err, "player", p.ID)
	}
	t.bus.sendTo(p.ID, newError(string(errNotEnough)+": you sit this one out"))
}

// settle closes the round for every player in payouts, each in its own transaction.
// A player whose settlement fails is refunded instead; if that fails too their rows
// are left for the sweep.
func (t *table[S]) settle(payouts []payout) {
	for _, r := range payouts {
		p := t.player(r.playerID)
		if p == nil || len(p.wagers) == 0 {
			continue
		}
		if !money.Same(p.staked, r.staked) {
			t.log.Error("the escrow and the game disagree", "table", t.cfg.slug, "player", p.ID, "escrow", p.staked, "game", r.staked)
		}
		r.summary["round"] = t.round
		done, err := t.house.SettleWagers(app.Settlement{
			PlayerID: p.ID, Game: t.cfg.slug, WagerIDs: p.wagers, Host: p.host,
			Staked: money.Normalize(r.staked), Payout: money.Normalize(r.paid), Multiple: r.multiple, Summary: r.summary,
		})
		if err != nil {
			t.fault("could not settle", err, "player", p.ID)
			t.bus.sendTo(p.ID, errCancelled)
			t.refund(p)
			continue
		}
		p.wagers, p.staked = nil, 0
		switch done.Outcome {
		case app.SettleReturned:
			t.bus.sendTo(p.ID, errCancelled)
			t.pushBalance(p, done.Balances, nil, done.Stars)
		case app.SettlePaid:
			t.pushBalance(p, done.Balances, done.RakebackPot, done.Stars)
			t.recordResult(p, money.Normalize(r.paid-r.staked), money.Normalize(r.paid))
		}
	}
	t.releaseLeavers()
}

func (t *table[S]) recordResult(p *player[S], net, paid float64) {
	p.lastNet, p.lastPayout = &net, &paid
	p.sessionNet = money.Normalize(p.sessionNet + net)
	p.rounds++
	// A push holds the streak.
	if net > 0 {
		p.winStreak++
	} else if net < 0 {
		p.winStreak = 0
	}
	if score := t.score(p.ID); score != nil {
		score.net = money.Normalize(score.net + net)
		score.winStreak, score.rounds = p.winStreak, p.rounds
	}
	t.bus.broadcast(settledEvent{"event", "settled", p.index, p.Name, net, paid})
}

// refund hands back everything p has open on this round.
func (t *table[S]) refund(p *player[S]) {
	wagers := p.wagers
	p.wagers, p.staked = nil, 0
	if len(wagers) == 0 {
		return
	}
	back, err := t.house.RefundWagers(p.ID, t.cfg.slug, wagers)
	if err != nil {
		// The rows stay open and no table holds them: the sweep refunds them.
		t.fault("could not refund", err, "player", p.ID)
		return
	}
	if back.Amount > 0 {
		t.pushBalance(p, back.Balances, nil, back.Stars)
	}
}

// abort tears down a round that can't finish: every stake comes back.
func (t *table[S]) abort(message string) {
	for _, p := range t.inSeats() {
		t.refund(p)
		p.at = t.game.again(p)
	}
	t.text = message
	t.nextRoundAt = 0
	t.setPhase(phaseIdle, 0)
	t.releaseLeavers()
	if !t.empty() {
		t.game.start()
	}
}

// pushBalance tells the player's sockets both balances, then any star change once the
// hub has heard about it.
func (t *table[S]) pushBalance(p *player[S], held app.Balances, pot *float64, stars *app.Reports) {
	p.saw(held)
	t.bus.sendTo(p.ID, balanceMessage{"balance", held.Coins, held.Chips, pot})
	playerID := p.ID
	t.claims.Go(func() {
		reported := stars.Wait()
		t.with(func() {
			// Claimed as seen only while the player has a socket here; else their next read celebrates it.
			if !t.bus.connected(playerID) {
				return
			}
			if c := t.house.OwnStarChange(playerID, reported); c != nil {
				t.bus.sendTo(playerID, starsMessage{"stars", starChange{c.Level, c.Previous, c.Bounty, c.Goals, c.Late}})
			}
		})
	})
}

// ─── votes, chat, actions ────────────────────────────────────────────────────

func (t *table[S]) vote(playerID string) error {
	p := t.player(playerID)
	if p == nil {
		return refusal("Take a seat first")
	}
	if t.phase != phaseBetting {
		return nil
	}
	if !t.game.hasBet(p) {
		return refusal("Place a bet first")
	}
	p.voted, p.activeAt = true, nowMs()
	if t.allIn(true) {
		t.game.deal()
	}
	return nil
}

// isSpace is JavaScript's \s.
func isSpace(r rune) bool {
	switch r {
	case ' ', '\t', '\n', '\v', '\f', '\r', 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff:
		return true
	}
	return r >= 0x2000 && r <= 0x200a
}

func (t *table[S]) chat(who Player, message any) error {
	text, _ := message.(string)
	clean := js.Slice(strings.Join(strings.FieldsFunc(text, isSpace), " "), chatMaxLength)
	if clean == "" {
		return nil
	}
	now := nowMs()
	if now-t.chatted[who.ID] < chatGapMs {
		return refusal("Slow down")
	}
	if len(t.chatted) > 100 {
		for id, at := range t.chatted {
			if now-at >= chatGapMs {
				delete(t.chatted, id)
			}
		}
	}
	t.chatted[who.ID] = now
	seat := -1
	if p := t.player(who.ID); p != nil {
		seat = p.index
	}
	t.bus.broadcast(chatEvent{"event", "chat", who.Name, seat, clean})
	return nil
}

func (t *table[S]) act(playerID string, a any) error {
	act, ok := a.(map[string]any)
	if !ok {
		return errUnknownAction
	}
	p := t.player(playerID)
	if p == nil {
		return refusal("Take a seat first")
	}
	// Fresh balances for the game's advisory checks (solo rounds may have moved them).
	held, err := t.house.Balances(playerID)
	if err != nil {
		return err
	}
	p.saw(held)
	p.activeAt = nowMs()
	first := t.waiting()
	if first {
		// The first bet starts the clock for everyone.
		t.advance(phaseBetting, bettingTime)
	}
	err = t.game.act(p, act)
	switch {
	case first && t.phase == phaseBetting && !t.game.hasBet(p):
		t.openBetting()
	case !first && t.waiting() && t.game.hasBet(p):
		// The game opened the round for this bet.
		t.advance(phaseBetting, bettingTime)
	}
	return err
}

func (t *table[S]) event(payload any) { t.bus.broadcast(gameEvent{"event", "game", payload}) }

// ─── sockets ─────────────────────────────────────────────────────────────────

func (t *table[S]) open(p peer, who Player) {
	err := t.run(func() error {
		// Announced before this socket joins, so it is news to everyone already here.
		if !t.bus.connected(who.ID) {
			t.bus.broadcast(watchEvent{"event", "watch", who.Name, true})
		}
		t.bus.add(p, who)
		held, err := t.house.Balances(who.ID)
		you := youMessage{T: "you", PlayerID: who.ID, Balance: held.Coins, Chips: held.Chips}
		if seated := t.player(who.ID); seated != nil {
			you.Seat = &seated.index
			t.setConnected(seated, true)
		}
		p.send(encode(you))
		return err
	})
	if err != nil {
		t.fault("could not open a socket", err)
	}
}

func (t *table[S]) message(from peer, who Player, text []byte) {
	var parsed any
	if json.Unmarshal(text, &parsed) != nil {
		return
	}
	m, ok := parsed.(map[string]any)
	if !ok {
		return
	}
	var err error
	if m["t"] == "chat" {
		// Not in the snapshot: nothing to publish.
		t.with(func() { err = t.chat(who, m["text"]) })
	} else {
		err = t.change(who, m)
	}
	if err == nil {
		return
	}
	refused, ok := errors.AsType[refusal](err)
	if !ok {
		t.fault("a message failed", err)
		refused = "Something went wrong"
	}
	from.send(encode(newError(string(refused))))
}

// change is a message that may change the table.
func (t *table[S]) change(who Player, m map[string]any) error {
	switch m["t"] {
	case "sit", "leave", "voteStart", "action":
	default:
		return nil
	}
	return t.run(func() error {
		switch m["t"] {
		case "sit":
			return t.sit(who, m["seat"], m["host"])
		case "leave":
			if p := t.player(who.ID); p != nil {
				t.leave(p)
			}
		case "voteStart":
			return t.vote(who.ID)
		default:
			return t.act(who.ID, m["action"])
		}
		return nil
	})
}

// closed: only the last tab closing counts as leaving.
func (t *table[S]) closed(p peer) {
	t.with(func() {
		gone, ok := t.bus.remove(p)
		if !ok || t.bus.connected(gone.playerID) {
			return
		}
		t.bus.broadcast(watchEvent{"event", "watch", gone.name, false})
		if seated := t.player(gone.playerID); seated != nil {
			t.setConnected(seated, false)
		}
		t.publish()
	})
}

func (t *table[S]) occupancy() Occupancy {
	t.mu.Lock()
	seated := t.inSeats()
	o := Occupancy{Slug: t.cfg.slug, Seated: make([]Seated, len(seated)), Seats: t.cfg.seats, Watching: len(t.bus.watchers)}
	t.mu.Unlock()
	// Who sits where is a copy and a Player never changes: the avatars are read unlocked.
	for i, p := range seated {
		o.Seated[i] = Seated{Name: p.Name, Image: p.Image, Avatar: t.house.Avatar(p.ID)}
	}
	return o
}

func (t *table[S]) heldWagers() (held []string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, p := range t.inSeats() {
		held = append(held, p.wagers...)
	}
	return held
}

func (t *table[S]) shut(message string) {
	t.with(func() {
		if err := t.guard(func() error { t.abort(message); return nil }); err != nil {
			t.fault("could not abort the round", err)
		}
		t.publish()
		t.stopClock()
		for _, p := range t.inSeats() {
			if p.grace != nil {
				p.grace.Stop()
			}
		}
		t.moved = false
		t.stop = true
	})
}

func (t *table[S]) wait() { t.claims.Wait() }

// ─── snapshots ───────────────────────────────────────────────────────────────

func (t *table[S]) score(playerID string) *scoreRecord {
	for _, r := range t.scores {
		if r.playerID == playerID {
			return r
		}
	}
	return nil
}

// pruneScores forgets the players who left longest ago.
func (t *table[S]) pruneScores() {
	var gone []*scoreRecord
	for _, r := range t.scores {
		if !r.seated {
			gone = append(gone, r)
		}
	}
	if len(gone) <= scoreboardAlumni {
		return
	}
	slices.SortStableFunc(gone, func(a, b *scoreRecord) int { return int(b.leftAt - a.leftAt) })
	t.scores = slices.DeleteFunc(t.scores, func(r *scoreRecord) bool { return slices.Contains(gone[scoreboardAlumni:], r) })
}

func (t *table[S]) scoreboard() []scoreEntry {
	board := make([]scoreEntry, len(t.scores))
	for i, r := range t.scores {
		board[i] = scoreEntry{r.playerID, r.name, r.image, r.net, r.winStreak, r.seated}
	}
	slices.SortStableFunc(board, func(a, b scoreEntry) int {
		if a.Net == b.Net {
			return 0
		} else if a.Net > b.Net {
			return -1
		}
		return 1
	})
	return board
}

// orNil is v, nil for the zero value.
func orNil[T comparable](v T) *T {
	var zero T
	if v == zero {
		return nil
	}
	return &v
}

// snapshot is the table as viewer may see it ("": someone without a seat).
func (t *table[S]) snapshot(viewer string) tableState {
	seats := make([]*seatView, t.cfg.seats)
	for _, p := range t.inSeats() {
		seats[p.index] = &seatView{
			Index: p.index, PlayerID: p.ID, Name: p.Name, Image: p.Image,
			Connected: p.connected, Leaving: p.leaving, VotedStart: p.voted,
			LastNet: p.lastNet, LastPayout: p.lastPayout, SessionNet: p.sessionNet,
			WinStreak: p.winStreak, RoundsPlayed: p.rounds, SittingOut: p.out,
			Game: t.game.seat(p, p.ID == viewer),
		}
	}
	return tableState{
		Slug: t.cfg.slug, Version: t.version, RoundID: t.round,
		Phase: t.phase, PhaseEndsAt: orNil(t.phaseEndsAt), PhaseDuration: orNil(t.phaseDuration.Milliseconds()),
		NextRoundAt: orNil(t.nextRoundAt), Now: nowMs(),
		Seats: seats, Message: t.text, Scoreboard: t.scoreboard(), Watching: len(t.bus.watchers),
		MinBet: tablerules.MinBet, MaxBet: tablerules.MaxBet, Game: t.game.shared(),
	}
}

// publish sends every watcher the table as they may see it. Everyone who sees the same shares one message.
func (t *table[S]) publish() {
	t.version++
	var public []byte
	var private map[string][]byte
	for _, w := range t.bus.watchers {
		if t.cfg.secret && t.player(w.playerID) != nil {
			if private[w.playerID] == nil {
				if private == nil {
					private = map[string][]byte{}
				}
				private[w.playerID] = encode(stateMessage{"state", t.snapshot(w.playerID)})
			}
			w.peer.send(private[w.playerID])
			continue
		}
		if public == nil {
			public = encode(stateMessage{"state", t.snapshot("")})
		}
		w.peer.send(public)
	}
}

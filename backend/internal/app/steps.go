package app

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Multi-step rounds (Gem Dig, Card Climb): the server half of every game flagged
// `steps` in the registry. The rules are pure state machines (games.StepGame);
// this keeps their state in step_rounds and moves the money, each step one
// immediate transaction:
//
//   - start: the stake is debited in the transaction that inserts the `open` row.
//     The partial unique index (one open round per player and game) refuses a
//     second start, which rolls the debit back (409).
//   - act: reads the open round inside the transaction and writes the move back
//     guarded by `status = 'open' AND step = <read step>`. The client sends the
//     step it saw, so a repeated tap can't land on the next card (409). A bust
//     settles with nothing; a cleared board or the cap cashes out for the player.
//   - cash out: flips `open → settled` (same guard) and credits the payout in
//     chips, with its game_rounds row. The flip is the guard: a round pays once.
//
// The stake's rakeback is paid when the round settles, never at start: to the
// player's pot, or the host's stored on the row when it was started in someone
// else's casino. A refund pays none.
//
// Abandoned rounds stay open: the player finds them again and plays on. One
// nobody touched for AbandonedMS is settled by SettleAbandonedRounds.

// AbandonedMS is how long an untouched round stays open.
const AbandonedMS = 24 * 60 * 60_000

// StepRound is a multi-step round as its player may see it.
type StepRound struct {
	ID   string  `json:"id"`
	Game string  `json:"game"`
	Bet  float64 `json:"bet"`
	// StakeChips is the part of the bet paid with chips (the rest was coins).
	StakeChips float64 `json:"stakeChips"`
	// Step is the moves made; the client sends it back with the next one.
	Step   int    `json:"step"`
	Status string `json:"status"`
	// Multiplier is the cash-out value now, as a multiple of the bet (0 once lost).
	Multiplier float64 `json:"multiplier"`
	// Payout is what cashing out pays now; what it paid once the round is over.
	Payout     float64 `json:"payout"`
	CanCashOut bool    `json:"canCashOut"`
	View       any     `json:"view"`
}

// StepResponse is the round after a step, and what the step did to the player's money.
type StepResponse struct {
	Round   StepRound `json:"round"`
	Balance float64   `json:"balance"`
	Chips   float64   `json:"chips"`
	// Stars is the star level change the round caused, once the hub confirmed it.
	Stars *StarChange `json:"stars"`
	// ChipsEarned is the chips this response paid (the cash-out); 0 otherwise.
	ChipsEarned float64 `json:"chipsEarned"`
	// Rakeback is what went into the player's own cage when this response settled the round.
	Rakeback float64 `json:"rakeback"`
	// RakebackPot is the player's rakeback pot after, when this response made it grow; else null.
	RakebackPot *float64 `json:"rakebackPot"`
}

type stepRow struct {
	id, playerID, game string
	bet, stakeChips    float64
	step               int
	state              json.RawMessage
	host               string
	updatedAt          int64
}

const stepColumns = `id, player_id, game, bet, stake_chips, step, state, coalesce(host, ''), updated_at`

func (r *stepRow) dest() []any {
	return []any{&r.id, &r.playerID, &r.game, (*store.Coins)(&r.bet), (*store.Coins)(&r.stakeChips), &r.step, (*[]byte)(&r.state), &r.host, &r.updatedAt}
}

func openStepRow(q *store.Conn, playerID, slug string) (*stepRow, error) {
	r := &stepRow{}
	ok, err := q.Get(`SELECT `+stepColumns+` FROM step_rounds WHERE player_id = ? AND game = ? AND status = 'open'`, []any{playerID, slug}, r.dest()...)
	if err != nil || !ok {
		return nil, err
	}
	return r, nil
}

func requireStepGame(slug string) (games.StepGame, error) {
	if game, ok := games.Step(slug); ok {
		return game, nil
	}
	return nil, apierr.New(404, "Unknown game")
}

var (
	errMovedOn     = apierr.New(409, "The round has moved on")
	errNoOpenRound = apierr.New(409, "No open round")
)

// cashValue is what cashing out pays: bet × multiplier, rounded down, never above
// money.Max (the cap on the top bet would pass it, and the chip ledger refuses an
// amount that large, so the round could never close).
func cashValue(bet, multiplier float64) float64 {
	return math.Min(money.Max, money.PayFor(bet, multiplier))
}

func (r *stepRow) view(game games.StepGame, state games.StepState, step int) StepRound {
	multiplier := game.Multiplier(state)
	return StepRound{
		ID: r.id, Game: r.game, Bet: r.bet, StakeChips: r.stakeChips, Step: step, Status: state.Status(),
		Multiplier: multiplier, Payout: cashValue(r.bet, multiplier), CanCashOut: game.CanCashOut(state), View: game.View(state),
	}
}

// settleStep ends a round that the rules say is over (lost or cashed): it flips the
// row, pays the cash-out in chips and the stake's rakeback into a pot, and records
// the round. It fills in res.
func (u *Unit) settleStep(r *stepRow, game games.StepGame, state games.StepState, now int64, res *StepResponse) error {
	payout := 0.0
	if state.Status() == games.StepCashed {
		payout = cashValue(r.bet, game.Multiplier(state))
	}
	flipped, err := u.Q.Exec(`UPDATE step_rounds SET status = 'settled', state = ?, step = ?, payout = ?, updated_at = ?, settled_at = ? WHERE id = ? AND status = 'open' AND step = ?`,
		store.JSON[any]{V: state}, r.step+1, store.Coins(payout), now, now, r.id, r.step)
	if err != nil {
		return err
	}
	if flipped == 0 {
		return errMovedOn
	}
	if payout > 0 {
		if _, err := u.CreditChips(r.playerID, payout, "win:"+r.game); err != nil {
			return err
		}
	}
	back, err := u.PayRakeback(r.playerID, r.game, r.bet, r.host)
	if err != nil {
		return err
	}
	// A first round of a game can reach a star goal, even a lost one.
	u.CheckStars(r.playerID)
	summary := map[string]any{"bet": r.bet}
	for key, value := range game.Summary(state) {
		summary[key] = value
	}
	if err := insertRound(u.Q, round{store.NewID(), r.playerID, r.game, r.bet, r.stakeChips, payout, r.stakeChips >= r.bet, summary}); err != nil {
		return err
	}
	if err := u.app.recordMissions(u.Q, r.playerID, rules.RoundMissionEvents(rules.MissionRound{PlayerID: r.playerID, Game: r.game, Stake: r.bet, Payout: payout}), now); err != nil {
		return err
	}
	res.Round = r.view(game, state, r.step+1)
	res.Round.Payout = payout
	res.ChipsEarned, res.Rakeback, res.RakebackPot = payout, back.Own, back.Pot
	return nil
}

func (res *StepResponse) readBalances(q *store.Conn, playerID string) error {
	held, _, err := balances(q, playerID)
	res.Balance, res.Chips = held.Coins, held.Chips
	return err
}

// StartStepRound stakes the bet and deals a new round.
func (a *App) StartStepRound(ctx context.Context, playerID, slug string, body map[string]any) (*StepResponse, error) {
	game, err := requireStepGame(slug)
	if err != nil {
		return nil, err
	}
	info, _ := games.Find(slug)
	stake, err := parseBet(body["bet"], info)
	if err != nil {
		return nil, err
	}
	host, err := parseHost(body["host"])
	if err != nil {
		return nil, err
	}
	state, err := game.Start(a.Rng, js.Object(body["options"]))
	if err != nil {
		return nil, ruleError(err)
	}
	res := &StepResponse{}
	stars, err := a.Transact(ctx, playerID, func(u *Unit) error {
		now := a.Now()
		hosted, err := a.mayPlay(u.Q, playerID, slug, host, now)
		if err != nil {
			return err
		}
		paid, err := u.Stake(playerID, stake, slug)
		if err != nil {
			return err
		}
		r := &stepRow{id: store.NewID(), playerID: playerID, game: slug, bet: stake, stakeChips: paid.Chips}
		added, err := u.Q.Exec(`INSERT INTO step_rounds (id, player_id, game, bet, stake_chips, state, host, updated_at) VALUES (?, ?, ?, ?, ?, ?, nullif(?, ''), ?) ON CONFLICT DO NOTHING`,
			r.id, playerID, slug, store.Coins(stake), store.Coins(paid.Chips), store.JSON[any]{V: state}, hosted, now)
		if err != nil {
			return err
		}
		// The unique index holds one open round per player and game; the error rolls the stake back.
		if added == 0 {
			return apierr.New(409, "Finish your open round first")
		}
		// A round started in someone else's casino counts toward the visit mission.
		if host != "" && host != playerID {
			if err := a.recordMissions(u.Q, playerID, []string{"visit"}, now); err != nil {
				return err
			}
		}
		res.Round, res.Balance, res.Chips = r.view(game, state, 0), paid.Balance, paid.ChipBalance
		return nil
	})
	if err != nil {
		return nil, err
	}
	res.Stars = a.ownStarChange(playerID, stars)
	return res, nil
}

// stepOf is a `step` field: a whole number.
func stepOf(value any) (int, bool) {
	n, ok := value.(float64)
	return int(n), ok && js.IsInteger(n)
}

// ActStepRound makes one move on the open round, on the step the client saw.
func (a *App) ActStepRound(ctx context.Context, playerID, slug string, body map[string]any) (*StepResponse, error) {
	game, err := requireStepGame(slug)
	if err != nil {
		return nil, err
	}
	action, ok := body["action"].(map[string]any)
	if !ok {
		return nil, apierr.New(400, "Which move?")
	}
	seen, ok := stepOf(body["step"])
	if !ok {
		return nil, apierr.New(400, "Send the step you are on")
	}
	res := &StepResponse{}
	stars, err := a.Transact(ctx, playerID, func(u *Unit) error {
		now := a.Now()
		r, state, err := readStep(u.Q, game, playerID, slug)
		if err != nil {
			return err
		}
		if r.step != seen {
			return errMovedOn
		}
		next, err := game.Act(state, action, a.Rng)
		if err != nil {
			return ruleError(err)
		}
		if next.Status() != games.StepOpen {
			if err := u.settleStep(r, game, next, now, res); err != nil {
				return err
			}
			return res.readBalances(u.Q, playerID)
		}
		moved, err := u.Q.Exec(`UPDATE step_rounds SET state = ?, step = ?, updated_at = ? WHERE id = ? AND status = 'open' AND step = ?`,
			store.JSON[any]{V: next}, r.step+1, now, r.id, r.step)
		if err != nil {
			return err
		}
		if moved == 0 {
			return errMovedOn
		}
		res.Round = r.view(game, next, r.step+1)
		return res.readBalances(u.Q, playerID)
	})
	if err != nil {
		return nil, err
	}
	res.Stars = a.ownStarChange(playerID, stars)
	return res, nil
}

func readStep(q *store.Conn, game games.StepGame, playerID, slug string) (*stepRow, games.StepState, error) {
	r, err := openStepRow(q, playerID, slug)
	if err != nil {
		return nil, nil, err
	}
	if r == nil {
		return nil, nil, errNoOpenRound
	}
	state, err := game.Decode(r.state)
	return r, state, err
}

// CashOutStepRound ends the open round and pays its multiplier in chips.
func (a *App) CashOutStepRound(ctx context.Context, playerID, slug string, body map[string]any) (*StepResponse, error) {
	game, err := requireStepGame(slug)
	if err != nil {
		return nil, err
	}
	value, given := body["step"]
	seen, ok := stepOf(value)
	if given && !ok {
		return nil, apierr.New(400, "Bad step")
	}
	res := &StepResponse{}
	stars, err := a.Transact(ctx, playerID, func(u *Unit) error {
		r, state, err := readStep(u.Q, game, playerID, slug)
		if err != nil {
			return err
		}
		if given && r.step != seen {
			return errMovedOn
		}
		cashed, err := game.CashOut(state)
		if err != nil {
			return ruleError(err)
		}
		if err := u.settleStep(r, game, cashed, a.Now(), res); err != nil {
			return err
		}
		return res.readBalances(u.Q, playerID)
	})
	if err != nil {
		return nil, err
	}
	res.Stars = a.ownStarChange(playerID, stars)
	return res, nil
}

// CurrentStepRound is the player's open round of this game, or nil.
func (a *App) CurrentStepRound(playerID, slug string) (open *StepRound, err error) {
	game, err := requireStepGame(slug)
	if err != nil {
		return nil, err
	}
	err = a.Store.Read(func(q *store.Conn) error {
		r, err := openStepRow(q, playerID, slug)
		if err != nil || r == nil {
			return err
		}
		state, err := game.Decode(r.state)
		if err != nil {
			return err
		}
		view := r.view(game, state, r.step)
		open = &view
		return nil
	})
	return open, err
}

// SettleAbandonedRounds settles open rounds nobody touched since olderThan (ms):
// with progress they are cashed out at their current multiplier, exactly as the
// player could have; without any they are refunded, each part of the stake in its
// own currency. One transaction per round, each guarded by the step it read.
// Returns how many it closed.
func (a *App) SettleAbandonedRounds(ctx context.Context, olderThan int64) (int, error) {
	var stale []string
	err := a.Store.Read(func(q *store.Conn) (err error) {
		stale, err = store.Strings(q, `SELECT id FROM step_rounds WHERE status = 'open' AND updated_at < ?`, olderThan)
		return err
	})
	if err != nil {
		return 0, err
	}
	closed := 0
	for _, id := range stale {
		// One bad row must not hold up the rest: log it and move on (it stays open for the next sweep).
		if ok, err := a.settleAbandoned(ctx, id, olderThan); err != nil {
			a.Log.Error("settling an abandoned round failed", "round", id, "error", err)
		} else if ok {
			closed++
		}
	}
	return closed, nil
}

func (a *App) settleAbandoned(ctx context.Context, id string, olderThan int64) (closed bool, err error) {
	_, err = a.Transact(ctx, "", func(u *Unit) error {
		r := &stepRow{}
		ok, err := u.Q.Get(`SELECT `+stepColumns+` FROM step_rounds WHERE id = ? AND status = 'open'`, []any{id}, r.dest()...)
		// Played (or closed) since the scan: leave it.
		if err != nil || !ok || r.updatedAt >= olderThan {
			return err
		}
		game, ok := games.Step(r.game)
		if !ok {
			return nil
		}
		state, err := game.Decode(r.state)
		if err != nil {
			return fmt.Errorf("state: %w", err)
		}
		now := a.Now()
		if game.CanCashOut(state) {
			cashed, err := game.CashOut(state)
			if err != nil {
				return err
			}
			closed = true
			return u.settleStep(r, game, cashed, now, &StepResponse{})
		}
		flipped, err := u.Q.Exec(`UPDATE step_rounds SET status = 'refunded', step = ?, updated_at = ?, settled_at = ? WHERE id = ? AND status = 'open' AND step = ?`,
			r.step+1, now, now, r.id, r.step)
		if err != nil || flipped == 0 {
			return err
		}
		closed = true
		return u.giveBack(r.playerID, r.game, money.Normalize(r.bet-r.stakeChips), r.stakeChips)
	})
	return closed && err == nil, err
}

// giveBack hands a stake back, each part in its own currency.
func (u *Unit) giveBack(playerID, game string, coins, chips float64) error {
	if coins > 0 {
		if _, err := u.Credit(CoinChange{PlayerID: playerID, Amount: coins, Category: game, Refund: true}); err != nil {
			return err
		}
	}
	if chips > 0 {
		if _, err := u.CreditChips(playerID, chips, "refund:"+game); err != nil {
			return err
		}
	}
	return nil
}

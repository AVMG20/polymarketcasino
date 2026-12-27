package app

import (
	"context"
	"database/sql"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// The coin ledger, and the only way coins change; also the unit every chip move
// runs in. Work runs inside Transact or Commit: one immediate SQLite transaction.
// After it commits, every player the unit touched (a coin or chip move, a stake,
// or CheckStars) has their star level worked out from the casino goals (stars.go);
// a level that differs from what the hub holds is reported.
//
// Amounts are positive coins with at most four decimals. Every change writes a
// coin_transactions row.

// Unit is one open coin unit. It is only valid inside the work function.
type Unit struct {
	// Q is the open transaction, for the caller's own writes in the same unit.
	Q *store.Conn

	app     *App
	touched []string
	after   []func()
}

// CoinChange is one coin move.
type CoinChange struct {
	PlayerID string
	Amount   float64
	// Category is the game's plain lowercase name: "dice", "spinata", "convert", "cage".
	Category string
	// Refund: the player's own money coming back (a crash refund). Never counts as income.
	Refund bool
}

// CoinBalance is a player's coins after a move.
type CoinBalance struct{ Coins, PeakCoins float64 }

// StakeResult is how a stake was split, and the balances after it.
type StakeResult struct {
	// Coins and Chips are the two parts of the stake.
	Coins, Chips float64
	// Balance and ChipBalance are what the player holds after.
	Balance, ChipBalance float64
}

func (u *Unit) touch(playerID string) {
	for _, id := range u.touched {
		if id == playerID {
			return
		}
	}
	u.touched = append(u.touched, playerID)
}

// CheckStars has this player's star level checked after commit: for a unit that
// can complete a casino goal without moving their coins or chips.
func (u *Unit) CheckStars(playerID string) { u.touch(playerID) }

// AfterCommit runs fn once the unit has committed (never when it rolls back): for
// news that must not go out before the money is real. fn may read the store.
func (u *Unit) AfterCommit(fn func()) { u.after = append(u.after, fn) }

var errAmount = apierr.New(400, "Invalid amount")

func validAmount(amount float64) bool { return money.IsAmount(amount) && money.ToUnits(amount) > 0 }

// Credit adds coins. Balance and peak move in one statement, so the peak can
// never lag behind a credit that beat it.
func (u *Unit) Credit(c CoinChange) (CoinBalance, error) {
	u.touch(c.PlayerID)
	if !validAmount(c.Amount) {
		return CoinBalance{}, errAmount
	}
	units := money.ToUnits(c.Amount)
	return u.moveCoins(c, "credit", apierr.New(404, "Player not found"),
		`UPDATE players SET coins = coins + ?, peak_coins = max(peak_coins, coins + ?), updated_at = ? WHERE id = ? RETURNING coins, peak_coins`,
		units, units, u.app.Now(), c.PlayerID)
}

// Debit takes coins; a 400 when the player can't afford it, so never pre-check:
// the `coins >= amount` guard and the decrement are one statement.
func (u *Unit) Debit(c CoinChange) (CoinBalance, error) {
	u.touch(c.PlayerID)
	if !validAmount(c.Amount) {
		return CoinBalance{}, errAmount
	}
	units := money.ToUnits(c.Amount)
	return u.moveCoins(c, "debit", apierr.New(400, "Not enough coins"),
		`UPDATE players SET coins = coins - ?, updated_at = ? WHERE id = ? AND coins >= ? RETURNING coins, peak_coins`,
		units, u.app.Now(), c.PlayerID, units)
}

func (u *Unit) moveCoins(c CoinChange, kind string, refused error, update string, args ...any) (CoinBalance, error) {
	var b CoinBalance
	ok, err := u.Q.Get(update, args, (*store.Coins)(&b.Coins), (*store.Coins)(&b.PeakCoins))
	if err != nil {
		return b, err
	}
	if !ok {
		return b, refused
	}
	_, err = u.Q.Exec(`INSERT INTO coin_transactions (player_id, amount, type, category, refund, balance_after) VALUES (?, ?, ?, ?, ?, ?)`,
		c.PlayerID, store.Coins(c.Amount), kind, c.Category, c.Refund, store.Coins(b.Coins))
	return b, err
}

// Stake takes a stake: coins first, then chips for whatever coins don't cover.
// The split is worked out from the balances as this unit sees them (it holds the
// write lock); each part is still a guarded debit. category is the game's slug;
// the chips go as `bet:<category>`.
func (u *Unit) Stake(playerID string, amount float64, category string) (StakeResult, error) {
	u.touch(playerID)
	if !validAmount(amount) {
		return StakeResult{}, errAmount
	}
	held, ok, err := balances(u.Q, playerID)
	if err != nil {
		return StakeResult{}, err
	}
	if !ok {
		return StakeResult{}, apierr.New(404, "Player not found")
	}
	split := rules.SplitStake(amount, held.Coins, held.Chips)
	if split == nil {
		return StakeResult{}, apierr.New(400, "Not enough coins or chips")
	}
	result := StakeResult{Coins: split.Coins, Chips: split.Chips, Balance: held.Coins, ChipBalance: held.Chips}
	if split.Coins > 0 {
		after, err := u.Debit(CoinChange{PlayerID: playerID, Amount: split.Coins, Category: category})
		if err != nil {
			return StakeResult{}, err
		}
		result.Balance = after.Coins
	}
	if split.Chips > 0 {
		if result.ChipBalance, err = u.DebitChips(playerID, split.Chips, "bet:"+category); err != nil {
			return StakeResult{}, err
		}
	}
	return result, nil
}

// Commit runs coin work atomically and returns once it is committed. An error
// rolls back every change in it. The star reports the unit made due run on their
// own: wait for them with Reports.Wait, or don't.
//
// own is the request's player: only their level is reported in the Reports; other
// players the unit touched (a visit's host) are reported in the background, so
// another player's hub call never holds up this response.
func (a *App) Commit(own string, work func(u *Unit) error) (*Reports, error) {
	u := &Unit{app: a}
	err := a.Store.Write(func(q *store.Conn) error {
		u.Q = q
		return work(u)
	})
	if err != nil {
		return nil, err
	}
	for _, fn := range u.after {
		a.guarded("after-commit hook", fn)
	}
	return a.reportStars(u.touched, own), nil
}

// Transact is Commit that waits for the player's star report, so the response can
// celebrate it. A level whose report failed before is retried in the background
// instead: a hub that is down never holds up a round.
func (a *App) Transact(_ context.Context, own string, work func(u *Unit) error) ([]StarChange, error) {
	reports, err := a.Commit(own, work)
	if err != nil {
		return nil, err
	}
	return reports.Wait(), nil
}

// guarded runs fn and logs a panic instead of letting it take the request down.
func (a *App) guarded(what string, fn func()) {
	defer func() {
		if p := recover(); p != nil {
			a.Log.Error(what+" failed", "error", p)
		}
	}()
	fn()
}

// Balances is what a player holds.
type Balances struct{ Coins, Chips float64 }

// balances reads both balances (chips are 0 without a casino); false without a player.
func balances(q *store.Conn, playerID string) (Balances, bool, error) {
	var b Balances
	ok, err := q.Get(`SELECT p.coins, c.chips FROM players p LEFT JOIN casino_profiles c ON c.player_id = p.id WHERE p.id = ?`,
		[]any{playerID}, (*store.Coins)(&b.Coins), (*store.Coins)(&b.Chips))
	return b, ok, err
}

// Player is a hub account as the casino knows it.
type Player struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Image     *string `json:"image"`
	Title     *string `json:"title"`
	Coins     float64 `json:"coins"`
	PeakCoins float64 `json:"peakCoins"`
	// Origin is "hub", or "dev" for a dev-login player (who never touches the hub).
	Origin string `json:"-"`
}

func getPlayer(q *store.Conn, playerID string) (*Player, error) {
	p := Player{}
	ok, err := q.Get(`SELECT id, name, image, title, coins, peak_coins, origin FROM players WHERE id = ?`, []any{playerID},
		&p.ID, &p.Name, &p.Image, &p.Title, (*store.Coins)(&p.Coins), (*store.Coins)(&p.PeakCoins), &p.Origin)
	if err != nil || !ok {
		return nil, err
	}
	return &p, nil
}

// Player reads a player; nil when there is none.
func (a *App) Player(playerID string) (p *Player, err error) {
	err = a.Store.Read(func(q *store.Conn) error {
		p, err = getPlayer(q, playerID)
		return err
	})
	return p, err
}

// CoinEntry is one line of the coin history.
type CoinEntry struct {
	ID           int64   `json:"id"`
	Amount       float64 `json:"amount"`
	Type         string  `json:"type"`
	Category     string  `json:"category"`
	Refund       bool    `json:"refund"`
	BalanceAfter float64 `json:"balanceAfter"`
	CreatedAt    string  `json:"createdAt"`
}

// CoinHistory is the player's newest coin moves (limit 1-200).
func (a *App) CoinHistory(playerID string, limit int) (entries []CoinEntry, err error) {
	err = a.Store.Read(func(q *store.Conn) error {
		entries, err = store.All(q, func(row *sql.Rows) (CoinEntry, error) {
			var e CoinEntry
			var at int64
			err := row.Scan(&e.ID, (*store.Coins)(&e.Amount), &e.Type, &e.Category, &e.Refund, (*store.Coins)(&e.BalanceAfter), &at)
			e.CreatedAt = isoTime(at)
			return e, err
		}, `SELECT id, amount, type, category, refund, balance_after, created_at FROM coin_transactions WHERE player_id = ? ORDER BY id DESC LIMIT ?`,
			playerID, max(1, min(200, limit)))
		return err
	})
	if entries == nil {
		entries = []CoinEntry{}
	}
	return entries, err
}

// Ping checks that the database answers.
func (a *App) Ping() error {
	return a.Store.Read(func(q *store.Conn) error {
		var any int
		_, err := q.Get(`SELECT 1 FROM players LIMIT 1`, nil, &any)
		return err
	})
}

package app

import (
	"context"
	"database/sql"
	"fmt"

	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Money at the live tables. A stake is a debit (coins first, then chips for whatever
// coins don't cover) plus an `open` table_wagers row that records the chip part, in
// one transaction. Settling claims the round's open rows (open → settled) and pays
// the payout in chips in the same transaction; refunding claims them (open →
// refunded) and hands each part of a stake back in its own currency. The claim is the
// guard: a row closes exactly once, so no retry, timer or sweep can pay a stake
// twice. A settle also pays the stakes' rakeback; a refund pays none.

// TableStake is one bet to escrow; Kind says which ("bet", "double", "tie").
type TableStake struct {
	Amount float64
	Kind   string
}

// StakedWagers is a stake taken: the open row of each bet, and the balances after.
type StakedWagers struct {
	Balances
	WagerIDs []string
	Stars    *Reports
}

// StakeWagers takes several stakes of one player, all or nothing. A 400 "Not enough
// coins or chips" when the player can't cover the lot.
func (a *App) StakeWagers(playerID, game string, round int, stakes []TableStake) (StakedWagers, error) {
	var out StakedWagers
	stars, err := a.Commit(playerID, func(u *Unit) error {
		for _, s := range stakes {
			paid, err := u.Stake(playerID, s.Amount, game)
			if err != nil {
				return err
			}
			id := store.NewID()
			if _, err := u.Q.Exec(`INSERT INTO table_wagers (id, player_id, game, round_id, amount, amount_chips, kind) VALUES (?, ?, ?, ?, ?, ?, ?)`,
				id, playerID, game, round, store.Coins(s.Amount), store.Coins(paid.Chips), s.Kind); err != nil {
				return err
			}
			out.WagerIDs = append(out.WagerIDs, id)
			out.Balances = Balances{paid.Balance, paid.ChipBalance}
		}
		return nil
	})
	if err != nil {
		return StakedWagers{}, err
	}
	out.Stars = stars
	return out, nil
}

// claimed is what a claim of open rows added up to.
type claimed struct {
	rows          int
	amount, chips float64
}

// claimWagers closes the rows of ids that are still open.
func claimWagers(u *Unit, playerID, status string, ids []string) (c claimed, err error) {
	type row struct{ amount, chips float64 }
	rows, err := store.All(u.Q, func(r *sql.Rows) (w row, err error) {
		return w, r.Scan((*store.Coins)(&w.amount), (*store.Coins)(&w.chips))
	}, `UPDATE table_wagers SET status = ?, closed_at = ? WHERE id IN (SELECT value FROM json_each(?)) AND status = 'open' AND player_id = ? RETURNING amount, amount_chips`,
		status, u.app.Now(), store.JSON[[]string]{V: ids}, playerID)
	for _, w := range rows {
		c.rows++
		c.amount = money.Sum(c.amount, w.amount)
		c.chips = money.Sum(c.chips, w.chips)
	}
	return c, err
}

// giveBack returns claimed stakes, each part in its own currency.
func giveBack(u *Unit, playerID, game string, c claimed) error {
	if coins := money.Normalize(c.amount - c.chips); coins > 0 {
		if _, err := u.Credit(CoinChange{PlayerID: playerID, Amount: coins, Category: game, Refund: true}); err != nil {
			return err
		}
	}
	if c.chips > 0 {
		if _, err := u.CreditChips(playerID, c.chips, "refund:"+game); err != nil {
			return err
		}
	}
	return nil
}

// Settlement closes a player's round at a table.
type Settlement struct {
	PlayerID, Game string
	WagerIDs       []string
	// Staked is everything the player put up; it must equal the escrow. Payout is
	// everything returned, stakes included, paid in chips; 0 on a total loss.
	Staked, Payout float64
	// Multiple is the best return of one bet in the round, in multiples of that bet (missions).
	Multiple float64
	// Host is the casino the player sat down in when visiting, else "": its owner gets
	// the rakeback, and the hand counts toward the visit mission.
	Host string
	// Summary is kept with the round.
	Summary map[string]any
}

// SettleOutcome says what a SettleWagers did.
type SettleOutcome int

const (
	// SettlePaid: every stake was still open and the payout landed.
	SettlePaid SettleOutcome = iota
	// SettleReturned: the escrow was not what the table thought (a sweep had refunded
	// some of it), so what was still open came back instead.
	SettleReturned
	// SettleClosed: nothing was open any more, nothing moved.
	SettleClosed
)

// SettledWagers is how a Settlement went, and the balances after it (unless it was closed).
type SettledWagers struct {
	Balances
	Outcome SettleOutcome
	// RakebackPot is the player's own rakeback pot after, when it grew.
	RakebackPot *float64
	Stars       *Reports
}

// SettleWagers claims every open row of the round and pays the payout in chips. Only a
// claim of every row, adding up to Staked, pays the result; a partial claim means
// someone else already closed part of the round, so what this call did claim is
// refunded instead of paid on top.
func (a *App) SettleWagers(s Settlement) (SettledWagers, error) {
	if !money.IsAmount(s.Payout) {
		return SettledWagers{}, fmt.Errorf("table payout must be coins with at most 4 decimals, got %v", s.Payout)
	}
	var out SettledWagers
	stars, err := a.Commit(s.PlayerID, func(u *Unit) error {
		escrow, err := claimWagers(u, s.PlayerID, "settled", s.WagerIDs)
		if err != nil {
			return err
		}
		if escrow.rows == 0 {
			out.Outcome = SettleClosed
			return nil
		}
		if escrow.rows != len(s.WagerIDs) || !money.Same(escrow.amount, s.Staked) {
			out.Outcome = SettleReturned
			a.Log.Error("refunding a table round: the escrow does not match", "game", s.Game, "player", s.PlayerID,
				"staked", s.Staked, "escrow", escrow.amount, "wagers", len(s.WagerIDs), "open", escrow.rows)
			if _, err := u.Q.Exec(`UPDATE table_wagers SET status = 'refunded' WHERE id IN (SELECT value FROM json_each(?)) AND status = 'settled' AND player_id = ?`,
				store.JSON[[]string]{V: s.WagerIDs}, s.PlayerID); err != nil {
				return err
			}
			if err := giveBack(u, s.PlayerID, s.Game, escrow); err != nil {
				return err
			}
		} else if err := a.paySettlement(u, s, escrow, &out); err != nil {
			return err
		}
		out.Balances, _, err = balances(u.Q, s.PlayerID)
		return err
	})
	if err != nil {
		return SettledWagers{}, err
	}
	out.Stars = stars
	return out, nil
}

func (a *App) paySettlement(u *Unit, s Settlement, escrow claimed, out *SettledWagers) error {
	if s.Payout > 0 {
		if _, err := u.CreditChips(s.PlayerID, s.Payout, "win:"+s.Game); err != nil {
			return err
		}
	}
	back, err := u.PayRakeback(s.PlayerID, s.Game, s.Staked, s.Host)
	if err != nil {
		return err
	}
	out.RakebackPot = back.Pot
	// A first hand of a game can reach a star goal, even a lost one.
	u.CheckStars(s.PlayerID)
	if err := insertRound(u.Q, round{store.NewID(), s.PlayerID, s.Game, s.Staked, escrow.chips, s.Payout, money.Same(escrow.chips, escrow.amount), s.Summary}); err != nil {
		return err
	}
	return a.recordMissions(u.Q, s.PlayerID, rules.RoundMissionEvents(rules.MissionRound{
		PlayerID: s.PlayerID, Game: s.Game, Stake: s.Staked, Payout: s.Payout, Multiple: &s.Multiple, Host: s.Host,
	}), a.Now())
}

// RefundedWagers is what a refund handed back; nothing but Amount 0 when no row was open.
type RefundedWagers struct {
	Balances
	Amount float64
	Stars  *Reports
}

// RefundWagers hands back every row of ids that is still open.
func (a *App) RefundWagers(playerID, game string, ids []string) (RefundedWagers, error) {
	var out RefundedWagers
	stars, err := a.Commit(playerID, func(u *Unit) error {
		escrow, err := claimWagers(u, playerID, "refunded", ids)
		if err != nil || escrow.rows == 0 {
			return err
		}
		out.Amount = escrow.amount
		if err := giveBack(u, playerID, game, escrow); err != nil {
			return err
		}
		out.Balances, _, err = balances(u.Q, playerID)
		return err
	})
	if err != nil {
		return RefundedWagers{}, err
	}
	out.Stars = stars
	return out, nil
}

// RefundOrphanedWagers refunds the open escrow that no table holds: at boot every open
// row is an orphan (the tables live in memory), later only rows from before olderThan
// (Unix ms, 0 for any age) that aren't in held. One transaction per player and game.
// Returns how many rows came back.
func (a *App) RefundOrphanedWagers(ctx context.Context, olderThan int64, held []string) (int, error) {
	type orphans struct {
		playerID, game string
		ids            store.JSON[[]string]
	}
	if held == nil {
		held = []string{}
	}
	var open []orphans
	err := a.Store.Read(func(q *store.Conn) (err error) {
		open, err = store.All(q, func(r *sql.Rows) (o orphans, err error) {
			return o, r.Scan(&o.playerID, &o.game, &o.ids)
		}, `SELECT player_id, game, json_group_array(id) FROM table_wagers
			WHERE status = 'open' AND (?1 = 0 OR created_at < ?1) AND id NOT IN (SELECT value FROM json_each(?2))
			GROUP BY player_id, game`, olderThan, store.JSON[[]string]{V: held})
		return err
	})
	n := 0
	for _, o := range open {
		if err := ctx.Err(); err != nil {
			return n, err
		}
		back, err := a.RefundWagers(o.playerID, o.game, o.ids.V)
		if err != nil {
			return n, fmt.Errorf("refund %s's stakes at %s: %w", o.playerID, o.game, err)
		}
		if back.Amount > 0 {
			n += len(o.ids.V)
		}
	}
	return n, err
}

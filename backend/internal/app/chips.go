package app

import (
	"fmt"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/store"
)

// The chip ledger, and the only way chips change: methods of a coin Unit, so the
// star level of everyone whose chips moved is checked after commit. Chips are
// stored like coins and never touch players.coins. The casino profile must exist
// (ensureCasino creates it). Every move writes a chip_transactions row; reason
// says what moved them: "bet:dice", "win:dice", "refund:blackjack",
// "build:zone:main", "campaign:flyers".

var errChips = apierr.New(400, "Invalid chip amount")

// CreditChips adds chips. Returns the balance after.
func (u *Unit) CreditChips(playerID string, amount float64, reason string) (float64, error) {
	u.touch(playerID)
	if !validAmount(amount) {
		return 0, errChips
	}
	return u.moveChips(playerID, amount, "credit", reason, fmt.Errorf("no casino for %s", playerID),
		`UPDATE casino_profiles SET chips = chips + ? WHERE player_id = ? RETURNING chips`,
		money.ToUnits(amount), playerID)
}

// DebitChips takes chips; a 400 "Not enough chips" when the player can't cover
// them, so never pre-check. Returns the balance after.
func (u *Unit) DebitChips(playerID string, amount float64, reason string) (float64, error) {
	u.touch(playerID)
	if !validAmount(amount) {
		return 0, errChips
	}
	units := money.ToUnits(amount)
	return u.moveChips(playerID, amount, "debit", reason, apierr.New(400, "Not enough chips"),
		`UPDATE casino_profiles SET chips = chips - ? WHERE player_id = ? AND chips >= ? RETURNING chips`,
		units, playerID, units)
}

func (u *Unit) moveChips(playerID string, amount float64, kind, reason string, refused error, update string, args ...any) (float64, error) {
	var after float64
	ok, err := u.Q.Get(update, args, (*store.Coins)(&after))
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, refused
	}
	_, err = u.Q.Exec(`INSERT INTO chip_transactions (player_id, amount, type, reason, balance_after) VALUES (?, ?, ?, ?, ?)`,
		playerID, store.Coins(amount), kind, reason, store.Coins(after))
	return after, err
}

// chipBalance is the chips held (0 without a casino).
func chipBalance(q *store.Conn, playerID string) (float64, error) {
	var chips float64
	_, err := q.Get(`SELECT chips FROM casino_profiles WHERE player_id = ?`, []any{playerID}, (*store.Coins)(&chips))
	return chips, err
}

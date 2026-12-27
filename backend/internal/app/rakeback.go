package app

import (
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// RakebackPaid is where the rakeback on a settled stake went.
type RakebackPaid struct {
	// Own is the coins that went into the player's own pot (0 when the host got them, or the stake was too small).
	Own float64
	// Host is the coins that went into the host's visitors pot.
	Host float64
	// Pot is the player's rakeback pot after, when it grew; else nil.
	Pot *float64
}

// VisitorRakeback: a visitor's rakeback just landed in a host's cage.
type VisitorRakeback struct {
	Host string
	// PlayerID is who played.
	PlayerID string
	Game     string
	// Amount is the coins it added; Pot the host's visitors pot after.
	Amount, Pot float64
}

const (
	raiseOwnPot     = `UPDATE casino_profiles SET cage_rakeback = cage_rakeback + ? WHERE player_id = ? RETURNING cage_rakeback`
	raiseVisitorPot = `UPDATE casino_profiles SET cage_visitors = cage_visitors + ? WHERE player_id = ? RETURNING cage_visitors`
)

// raisePot adds coins to one of the cage's pots; nil without a profile row.
func raisePot(q *store.Conn, raise, playerID string, amount float64) (*float64, error) {
	var pot float64
	ok, err := q.Get(raise, []any{money.ToUnits(amount), playerID}, (*store.Coins)(&pot))
	if err != nil || !ok {
		return nil, err
	}
	return &pot, nil
}

// PayRakeback pays the rakeback on a settled stake, in the unit that settles it,
// as coins into a cage pot (never capped by the cage): the host's visitors pot when
// the stake was played in someone else's casino, else the player's own. A host whose
// casino is gone pays the player instead. No coin or chip moves here: collect pays
// the pots out. Refunds never call this. host is "" when not visiting.
func (u *Unit) PayRakeback(playerID, game string, stake float64, host string) (RakebackPaid, error) {
	amount := rules.RakebackOf(stake)
	if amount <= 0 {
		return RakebackPaid{}, nil
	}
	if host != "" && host != playerID {
		pot, err := raisePot(u.Q, raiseVisitorPot, host, amount)
		if err != nil {
			return RakebackPaid{}, err
		}
		if pot != nil {
			event := VisitorRakeback{Host: host, PlayerID: playerID, Game: game, Amount: amount, Pot: *pot}
			u.AfterCommit(func() { u.app.OnVisitorRakeback(event) })
			return RakebackPaid{Host: amount}, nil
		}
	}
	pot, err := raisePot(u.Q, raiseOwnPot, playerID, amount)
	if err == nil && pot == nil {
		if err = u.app.ensureCasino(u.Q, playerID, u.app.Now()); err == nil {
			pot, err = raisePot(u.Q, raiseOwnPot, playerID, amount)
		}
	}
	if err != nil {
		return RakebackPaid{}, err
	}
	return RakebackPaid{Own: amount, Pot: pot}, nil
}

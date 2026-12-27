package app

import (
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// What the live tables and floors (package live) read of players and their casinos.
// Their money is in escrow.go.

// Balances is what a player holds now; nothing for a player who does not exist.
func (a *App) Balances(playerID string) (b Balances, err error) {
	err = a.Store.Read(func(q *store.Conn) (err error) {
		b, _, err = balances(q, playerID)
		return err
	})
	return b, err
}

// OwnStarChange is the star change to show the player now, given what a unit just
// reported; nil when there is none. It claims the change: no other response will
// carry it, so only call it when this one reaches the player.
func (a *App) OwnStarChange(playerID string, reported []StarChange) *StarChange {
	return a.ownStarChange(playerID, reported)
}

// MaySit is whether the player may sit at a game's live table: it stands on the floor
// of the host they are visiting ("" when not; via says it was that), or they built it
// themselves. Anyone may watch.
func (a *App) MaySit(playerID, slug, host string) (may, via bool, err error) {
	err = a.Store.Read(func(q *store.Conn) (err error) {
		if host != "" {
			if via, err = a.hostHasGame(q, host, slug); err != nil || via {
				return err
			}
		}
		may, err = a.hasBuiltGame(q, playerID, slug)
		return err
	})
	return may || via, via, err
}

// EnsureCasino makes the player's casino if they never opened one: a payout is chips, which need it.
func (a *App) EnsureCasino(playerID string) error {
	exists, err := a.CasinoExists(playerID)
	if err != nil || exists {
		return err
	}
	return a.Store.Write(func(q *store.Conn) error { return a.ensureCasino(q, playerID, a.Now()) })
}

// CasinoExists is whether someone opened a casino under this id.
func (a *App) CasinoExists(casinoID string) (exists bool, err error) {
	err = a.Store.Read(func(q *store.Conn) (err error) {
		exists, err = hasCasino(q, casinoID)
		return err
	})
	return exists, err
}

// Walkable is which tiles of a casino's floor can be walked on: its rooms, minus the
// games and decorations that stand there now.
func (a *App) Walkable(casinoID string) (walkable func(x, y int) bool, err error) {
	err = a.Store.Read(func(q *store.Conn) error {
		casino, err := a.peekCasino(q, casinoID, a.Now())
		if err != nil {
			return err
		}
		walkable = rules.NewNavGrid(rules.LayoutOf(&casino.View)).IsWalkable
		return nil
	})
	return walkable, err
}

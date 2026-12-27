package rules

import (
	"slices"

	"polynuxcasino/internal/money"
)

// The kinds of things to build.
const (
	KindZone    = "zone"
	KindGame    = "game"
	KindUpgrade = "upgrade"
)

// MaxLevel is the highest level of a game or an upgrade.
const MaxLevel = 5

// Construction is a running build: Level is the one it reaches when done.
type Construction struct {
	// RowID is its database row; the client names a construction by kind and id.
	RowID     string `json:"-"`
	Kind      string `json:"kind"`
	ID        string `json:"id"`
	Level     int    `json:"level"`
	StartedAt int64  `json:"startedAt"`
	ReadyAt   int64  `json:"readyAt"`
}

// RunningCampaignRef is a campaign running (or queued) until Until.
type RunningCampaignRef struct {
	ID    string `json:"id"`
	Until int64  `json:"until"`
}

// HouseRules are the rules a casino runs. Door is open (or ""), limit (Tourists
// capped at a share of the seats) or closed (no Tourists).
type HouseRules struct {
	Door string `json:"door"`
}

// OwnedDecor is a decoration a casino owns: placed at (X, Y), or put away when both are nil.
type OwnedDecor struct {
	ID   int64  `json:"id"`
	Type string `json:"type"`
	X    *int   `json:"x"`
	Y    *int   `json:"y"`
}

// Placed is whether it stands on the floor.
func (d OwnedDecor) Placed() bool { return d.X != nil && d.Y != nil }

// At is where it stands (only when Placed).
func (d OwnedDecor) At() Tile { return Tile{X: *d.X, Y: *d.Y} }

// View is a casino as the rules read it. Each function reads only the parts it
// needs, so leave out what doesn't matter; the zero value of a part is "none".
type View struct {
	// Zones owned. Nil: read from the built games.
	Zones []string
	// Games built and their level, the put-away ones included.
	Games         map[string]int
	Upgrades      map[string]int
	Constructions []Construction
	Builders      int
	RushUntil     *int64
	// Campaigns, one per kind (some may have run out).
	Campaigns []RunningCampaignRef
	Rules     HouseRules
	// Placements are stored game spots; a game missing here stands at home.
	Placements map[string]Tile
	// StoredGames are built games put away: owned, but off the floor (no seats, no guests).
	StoredGames []string
	Decor       []OwnedDecor
	// Legacy is the World Tour; nil is the home town without perks.
	Legacy *LegacyState
}

// Floor is the casino as the visitor model reads it: only the games and specials
// standing on the floor. Putting a game away keeps its room.
func (v *View) Floor() FloorView {
	zones := v.Zones
	if zones == nil && len(v.StoredGames) > 0 {
		zones = zonesOf(nil, v.Games)
	}
	return FloorView{
		Zones:     zones,
		Games:     FloorGames(v.Games, v.StoredGames),
		Upgrades:  v.Upgrades,
		RushUntil: v.RushUntil,
		Campaigns: v.Campaigns,
		Rules:     v.Rules,
		Specials:  SpecialBonusOf(PlacedSpecials(v.Decor)),
		Legacy:    v.Legacy,
	}
}

// FloorGames are the games standing on the floor: the built ones minus the put-away
// ones. Only these take guests; prices read every built game as if placed.
func FloorGames(games map[string]int, stored []string) map[string]int {
	if len(stored) == 0 {
		return games
	}
	out := make(map[string]int, len(games))
	for slug, level := range games {
		if !slices.Contains(stored, slug) {
			out[slug] = level
		}
	}
	return out
}

// StakeSplit is the two parts of a stake: coins first, then chips for whatever coins don't cover.
type StakeSplit struct{ Coins, Chips float64 }

// SplitStake is how a stake is paid; nil when coins and chips together can't cover
// it. The server debits the same split, each part guarded.
func SplitStake(stake, coins, chips float64) *StakeSplit {
	if !(stake > 0) {
		return nil
	}
	fromCoins := max(0, min(money.Normalize(stake), money.Normalize(coins)))
	fromChips := money.Normalize(stake - fromCoins)
	if fromChips > 0 && !(money.Normalize(chips) >= fromChips) {
		return nil
	}
	return &StakeSplit{Coins: fromCoins, Chips: fromChips}
}

// Bankroll is what a player can stake: coins and chips together.
func Bankroll(coins, chips float64) float64 {
	return money.Normalize(max(0, coins) + max(0, chips))
}

// Rakeback is the share of every settled stake that comes back as coins into a cage pot.
const Rakeback = 0.01

// RakebackOf is the rakeback on stake, rounded down to 0.0001 (0 for a stake too small to pay any).
func RakebackOf(stake float64) float64 {
	if !(stake > 0) {
		return 0
	}
	return money.PayFor(stake, Rakeback)
}

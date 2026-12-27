package tablerules

import "math"

// Bets are made of chips, so they are whole coins; fractional pays (baccarat's
// banker 0.95, blackjack's 3:2, a half-bet surrender or insurance) round down to
// 0.0001 coin.
const (
	// MinBet is the smallest bet on any spot (the smallest chip).
	MinBet = 100
	// MaxBet is the largest bet on any one spot: an ante, a main bet, a side bet.
	MaxBet = 1_000_000
)

// IsChip is whether value is a chip of the ladder: 1, 2.5 or 5 times a power of ten, from MinBet to MaxBet.
func IsChip(value float64) bool {
	for decade := float64(MinBet); decade <= MaxBet; decade *= 10 {
		if value == decade || (decade < MaxBet && (value == decade*2.5 || value == decade*5)) {
			return true
		}
	}
	return false
}

// ScaleAmount is a bet scaled by ½ or 2, rounded down to the coin.
func ScaleAmount(amount, factor float64) float64 { return math.Floor(amount * factor) }

// PlacedChip is one chip on the layout, in placement order, so undo takes back one chip.
type PlacedChip struct {
	Spot   string  `json:"spot"`
	Amount float64 `json:"amount"`
}

// BetReturn is one bet of a round and what it returned (stake included).
type BetReturn struct{ Stake, Payout float64 }

// BestMultiple is the best return of any one bet in the round, in multiples of
// that bet (0 when nothing was staked): what the win missions look at.
func BestMultiple(bets ...BetReturn) float64 {
	best := 0.0
	for _, b := range bets {
		if b.Stake > 0 && b.Payout > 0 {
			best = math.Max(best, b.Payout/b.Stake)
		}
	}
	return best
}

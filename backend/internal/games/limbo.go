package games

import (
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	limboRTP       = 0.98
	limboMinTarget = 1.01
	limboMaxTarget = 1_000_000
)

type limboResult struct {
	Result float64 `json:"result"`
	Target float64 `json:"target"`
	Won    bool    `json:"won"`
	Chance float64 `json:"chance"`
}

// toCents rounds a typed multiplier down to the cent. The epsilon keeps binary
// floats honest: 1.15 × 100 is 114.99999999999999, which must stay 1.15.
func toCents(value float64) float64 {
	return math.Floor(float64(value*100)+1e-7) / 100
}

func parseLimbo(options map[string]any) (target float64, err error) {
	target = toCents(number(options, "target", 2))
	if !(target >= limboMinTarget && target <= limboMaxTarget) {
		return 0, apierr.Range("Target must be between 1.01× and 1.000.000×")
	}
	return target, nil
}

func drawLimbo(r rng.Rng, target float64) limboResult {
	u := 1 - r.Next() // (0, 1]
	// Floor to the cent so a shown 2.00× really reached 2.00×.
	result := min(limboMaxTarget, max(1, math.Floor((limboRTP/u)*100)/100))
	return limboResult{Result: result, Target: target, Won: result >= target, Chance: min(1, limboRTP/target)}
}

// Limbo draws a multiplier and pays the player's target when it is reached.
// P(result ≥ t) = 98% / t, so every target returns 98%.
func Limbo(in play.Input) (play.Outcome, error) {
	target, err := parseLimbo(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	result := drawLimbo(in.Rng, target)
	payout := 0.0
	if result.Won {
		payout = money.PayFor(in.Bet, result.Target)
	}
	return play.Outcome{Stake: in.Bet, Payout: payout, Result: result, Summary: result}, nil
}

package games

import (
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

type diceResult struct {
	Roll   float64 `json:"roll"`
	Chance float64 `json:"chance"`
	Over   bool    `json:"over"`
	// Target is the line the roll had to beat.
	Target     float64 `json:"target"`
	Won        bool    `json:"won"`
	Multiplier float64 `json:"multiplier"`
}

func diceMultiplier(chance float64) float64 {
	return math.Floor((98/chance)*10_000) / 10_000
}

func parseDice(options map[string]any) (chance float64, over bool, err error) {
	chance = js.Round(number(options, "chance", 50)*100) / 100
	if !(chance >= 1 && chance <= 95) {
		return 0, false, apierr.Range("Win chance must be between 1% and 95%")
	}
	return chance, options["over"] == true, nil
}

func rollDice(r rng.Rng, chance float64, over bool) diceResult {
	// 10,000 equally likely rolls: 0.00 to 99.99.
	roll := math.Floor(r.Next()*10_000) / 100
	target, won := chance, roll < chance
	if over {
		target = js.Round((100-chance)*100) / 100
		won = roll >= target
	}
	return diceResult{Roll: roll, Chance: chance, Over: over, Target: target, Won: won, Multiplier: diceMultiplier(chance)}
}

// Dice rolls 0.00-99.99 and wins when the roll lands on the player's side of
// the line. The multiplier is 98% / chance, so every setting returns 98%.
func Dice(in play.Input) (play.Outcome, error) {
	chance, over, err := parseDice(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	result := rollDice(in.Rng, chance, over)
	payout := 0.0
	if result.Won {
		payout = money.PayFor(in.Bet, result.Multiplier)
	}
	return play.Outcome{Stake: in.Bet, Payout: payout, Result: result, Summary: result}, nil
}

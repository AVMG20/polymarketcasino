package games

import (
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
)

// wheelKind is one kind of segment and how many of the ten it takes.
type wheelKind struct {
	multiplier float64
	count      int
}

// The first kind of every risk is the loss. The multipliers of one wheel add up to 9.8: 98% back.
var wheelLayouts = map[string][]float64{
	"easy":   wheelLayout(4, []wheelKind{{1.3, 3}, {1.8, 2}, {2.3, 1}}),
	"medium": wheelLayout(5, []wheelKind{{1.4, 2}, {2, 2}, {3, 1}}),
	"hard":   wheelLayout(7, []wheelKind{{1.6, 1}, {3, 1}, {5.2, 1}}),
}

// wheelLayout is the multipliers in wheel order, clockwise from the top: the
// paying segments grouped by kind with the losses spread evenly between them.
// The client builds the same list and spins to the server's index.
func wheelLayout(losses int, kinds []wheelKind) []float64 {
	var wins []float64
	for _, k := range kinds {
		for range k.count {
			wins = append(wins, k.multiplier)
		}
	}
	var out []float64
	spacing := float64(len(wins)) / float64(losses)
	nextLoss := math.Floor(spacing / 2)
	placed, won := 0, 0
	for won < len(wins) || placed < losses {
		switch {
		case placed < losses && float64(len(out)) >= js.Round(nextLoss+float64(placed)):
			out = append(out, 0)
			placed++
			nextLoss += spacing
		case won < len(wins):
			out = append(out, wins[won])
			won++
		default:
			out = append(out, 0)
			placed++
		}
	}
	return out
}

type wheelResult struct {
	Risk string `json:"risk"`
	// Index is the segment, clockwise from the top.
	Index      int     `json:"index"`
	Multiplier float64 `json:"multiplier"`
	Won        bool    `json:"won"`
}

// Wheel spins ten equally likely segments; the risk decides how many lose and how high the rest pay.
func Wheel(in play.Input) (play.Outcome, error) {
	risk, _ := option(in.Options, "risk", "medium").(string)
	layout, ok := wheelLayouts[risk]
	if !ok {
		return play.Outcome{}, apierr.Range("Risk is easy, medium or hard")
	}
	index := int(math.Floor(in.Rng.Next() * float64(len(layout))))
	result := wheelResult{Risk: risk, Index: index, Multiplier: layout[index], Won: layout[index] > 0}
	return play.Outcome{Stake: in.Bet, Payout: money.PayFor(in.Bet, result.Multiplier), Result: result, Summary: result}, nil
}

package games

import (
	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	plinkoMinRows  = 8
	plinkoMaxRows  = 16
	plinkoMaxBalls = 10
)

// plinkoTables holds the slot multipliers by risk, then rows - 8 (index = slot, left to right). Every table returns 97.0-97.8%.
var plinkoTables = map[string][plinkoMaxRows - plinkoMinRows + 1][]float64{
	"low": {
		{5.5, 2.8, 1.3, 0.7, 0.6, 0.7, 1.3, 2.8, 5.5},
		{6.3, 3.4, 1.7, 0.9, 0.6, 0.6, 0.9, 1.7, 3.4, 6.3},
		{7.2, 4.3, 2.1, 1.1, 0.7, 0.6, 0.7, 1.1, 2.1, 4.3, 7.2},
		{8.2, 4.9, 2.7, 1.5, 0.8, 0.6, 0.6, 0.8, 1.5, 2.7, 4.9, 8.2},
		{9.4, 5.8, 3.3, 1.7, 1, 0.7, 0.6, 0.7, 1, 1.7, 3.3, 5.8, 9.4},
		{11, 7, 4.4, 2.4, 1.3, 0.7, 0.6, 0.6, 0.7, 1.3, 2.4, 4.4, 7, 11},
		{12, 8, 4.9, 3, 1.7, 0.9, 0.6, 0.6, 0.6, 0.9, 1.7, 3, 4.9, 8, 12},
		{14, 9.4, 6, 3.6, 2.1, 1.1, 0.7, 0.6, 0.6, 0.7, 1.1, 2.1, 3.6, 6, 9.4, 14},
		{16, 11, 7.1, 4.6, 2.6, 1.3, 0.9, 0.6, 0.6, 0.6, 0.9, 1.3, 2.6, 4.6, 7.1, 11, 16},
	},
	"medium": {
		{13, 4.5, 1.2, 0.5, 0.4, 0.5, 1.2, 4.5, 13},
		{17, 6.6, 2, 0.6, 0.4, 0.4, 0.6, 2, 6.6, 17},
		{22, 9.1, 3.2, 0.9, 0.4, 0.4, 0.4, 0.9, 3.2, 9.1, 22},
		{29, 13, 4.5, 1.4, 0.5, 0.4, 0.4, 0.5, 1.4, 4.5, 13, 29},
		{38, 18, 7.5, 2.4, 0.7, 0.3, 0.3, 0.3, 0.7, 2.4, 7.5, 18, 38},
		{49, 25, 10, 3.6, 1.1, 0.4, 0.3, 0.3, 0.4, 1.1, 3.6, 10, 25, 49},
		{64, 31, 14, 5.5, 1.8, 0.5, 0.3, 0.3, 0.3, 0.5, 1.8, 5.5, 14, 31, 64},
		{84, 43, 20, 8, 2.7, 0.8, 0.3, 0.3, 0.3, 0.3, 0.8, 2.7, 8, 20, 43, 84},
		{110, 60, 27, 11, 4.2, 1.2, 0.4, 0.3, 0.3, 0.3, 0.4, 1.2, 4.2, 11, 27, 60, 110},
	},
	"high": {
		{29, 6.6, 0.9, 0.2, 0.2, 0.2, 0.9, 6.6, 29},
		{45, 11, 1.5, 0.3, 0.2, 0.2, 0.3, 1.5, 11, 45},
		{70, 17, 3.2, 0.4, 0.2, 0.2, 0.2, 0.4, 3.2, 17, 70},
		{110, 29, 5.4, 0.7, 0.2, 0.2, 0.2, 0.2, 0.7, 5.4, 29, 110},
		{170, 45, 9.1, 1.3, 0.3, 0.2, 0.2, 0.2, 0.3, 1.3, 9.1, 45, 170},
		{270, 73, 15, 2.5, 0.4, 0.2, 0.2, 0.2, 0.2, 0.4, 2.5, 15, 73, 270},
		{410, 120, 26, 4.4, 0.6, 0.2, 0.2, 0.2, 0.2, 0.2, 0.6, 4.4, 26, 120, 410},
		{640, 190, 44, 7.6, 1.1, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 1.1, 7.6, 44, 190, 640},
		{1000, 290, 71, 14, 1.9, 0.3, 0.2, 0.2, 0.2, 0.2, 0.2, 0.3, 1.9, 14, 71, 290, 1000},
	},
}

type plinkoOptions struct {
	rows  int
	risk  string
	balls int
}

type plinkoBall struct {
	// Path is one bounce per row, 0 left and 1 right: the client animates exactly this.
	Path []int `json:"path"`
	// Slot is where it lands: the number of rights.
	Slot       int     `json:"slot"`
	Multiplier float64 `json:"multiplier"`
}

type plinkoResult struct {
	Rows  int          `json:"rows"`
	Risk  string       `json:"risk"`
	Balls []plinkoBall `json:"balls"`
	// Multiplier is what the round paid in all, in multiples of one ball's bet.
	Multiplier float64 `json:"multiplier"`
}

type plinkoSummary struct {
	Bet   float64 `json:"bet"`
	Rows  int     `json:"rows"`
	Risk  string  `json:"risk"`
	Balls int     `json:"balls"`
	Slots []int   `json:"slots"`
	Win   float64 `json:"win"`
}

func parsePlinko(options map[string]any) (plinkoOptions, error) {
	rows, ok := whole(option(options, "rows", 12.0), plinkoMinRows, plinkoMaxRows)
	if !ok {
		return plinkoOptions{}, apierr.Rangef("Rows must be %d to %d", plinkoMinRows, plinkoMaxRows)
	}
	risk, _ := option(options, "risk", "medium").(string)
	if _, ok := plinkoTables[risk]; !ok {
		return plinkoOptions{}, apierr.Range("Risk is low, medium or high")
	}
	balls, ok := whole(option(options, "balls", 1.0), 1, plinkoMaxBalls)
	if !ok {
		return plinkoOptions{}, apierr.Rangef("Drop 1 to %d balls", plinkoMaxBalls)
	}
	return plinkoOptions{rows, risk, balls}, nil
}

func dropPlinko(r rng.Rng, o plinkoOptions) plinkoResult {
	table := plinkoTables[o.risk][o.rows-plinkoMinRows]
	balls := make([]plinkoBall, o.balls)
	tenths := 0.0 // every multiplier has at most one decimal
	for b := range balls {
		path, slot := make([]int, o.rows), 0
		for i := range path {
			if r.Next() >= 0.5 {
				path[i] = 1
				slot++
			}
		}
		balls[b] = plinkoBall{Path: path, Slot: slot, Multiplier: table[slot]}
		tenths += float64(table[slot] * 10)
	}
	return plinkoResult{Rows: o.rows, Risk: o.risk, Balls: balls, Multiplier: js.Round(tenths) / 10}
}

// Plinko (Pegfall) drops 1-10 balls through a triangle of pegs; in.Bet is one ball.
func Plinko(in play.Input) (play.Outcome, error) {
	o, err := parsePlinko(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	stake := money.CostFor(in.Bet, float64(o.balls))
	if err := overMaximum("plinko", stake, "drop"); err != nil {
		return play.Outcome{}, err
	}
	result := dropPlinko(in.Rng, o)
	slots, best := make([]int, len(result.Balls)), 0.0
	for i, ball := range result.Balls {
		slots[i] = ball.Slot
		best = max(best, ball.Multiplier)
	}
	return play.Outcome{
		Stake:    stake,
		Payout:   money.PayFor(in.Bet, result.Multiplier),
		Result:   result,
		Summary:  plinkoSummary{in.Bet, o.rows, o.risk, o.balls, slots, result.Multiplier},
		Multiple: &best,
	}, nil
}

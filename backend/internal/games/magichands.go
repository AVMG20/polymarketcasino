package games

import (
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	mhCols  = 5
	mhRows  = 8
	mhTiles = mhCols * mhRows
	// mhTileCap is the highest multiplier a tile reaches, and so the max win per hand.
	mhTileCap = 2500
	// mhMaxPasses ends a chain of rerolls.
	mhMaxPasses = 6
)

var mhMultipliers = []rng.Weight[float64]{
	{Key: 2, Weight: 0.296}, {Key: 5, Weight: 0.212}, {Key: 10, Weight: 0.131}, {Key: 15, Weight: 0.086}, {Key: 20, Weight: 0.068},
	{Key: 25, Weight: 0.057}, {Key: 35, Weight: 0.048}, {Key: 50, Weight: 0.042}, {Key: 75, Weight: 0.036}, {Key: 100, Weight: 0.024},
}

// Per-slot odds; the rest is nothing. Variables, not constants: Go would add constants exactly, JavaScript rounds.
var mhMultiplierOdds, mhRerollOdds = 0.5, 0.08

type mhSlot struct {
	Col  int    `json:"col"`
	Type string `json:"type"` // nothing, multiplier or reroll
	// Value and Tiles are what a multiplier slot stamped, and where.
	Value *float64 `json:"value"`
	Tiles []int    `json:"tiles"`
}

type mhPass struct {
	Slots []mhSlot `json:"slots"`
	// Reroll: another pass follows.
	Reroll bool `json:"reroll"`
}

type mhWin struct {
	Tile       int     `json:"tile"`
	Multiplier float64 `json:"multiplier"`
}

type mhResult struct {
	Placements []int    `json:"placements"`
	Passes     []mhPass `json:"passes"`
	// Multipliers is the final (stacked, capped) multiplier per tile that has one.
	Multipliers map[int]float64 `json:"multipliers"`
	Winners     []int           `json:"winners"`
	Wins        []mhWin         `json:"wins"`
	// Win is the sum of the winning hands' multipliers.
	Win float64 `json:"win"`
}

type mhSummary struct {
	Bet     float64 `json:"bet"`
	Hands   int     `json:"hands"`
	Winners int     `json:"winners"`
	Win     float64 `json:"win"`
}

func parseMagicHands(options map[string]any) ([]int, error) {
	raw, _ := options["placements"].([]any)
	if len(raw) < 1 || len(raw) > mhTiles {
		return nil, apierr.Rangef("Place between 1 and %d hands", mhTiles)
	}
	placements := make([]int, len(raw))
	var taken [mhTiles]bool
	twice := false
	for i, value := range raw {
		tile, ok := whole(value, 0, mhTiles-1)
		if !ok {
			return nil, apierr.Range("A hand is on a tile that does not exist")
		}
		twice = twice || taken[tile]
		taken[tile] = true
		placements[i] = tile
	}
	if twice {
		return nil, apierr.Range("Two hands on one tile")
	}
	return placements, nil
}

func mhSlotType(r rng.Rng) string {
	switch roll := r.Next(); {
	case roll < mhMultiplierOdds:
		return "multiplier"
	case roll < mhMultiplierOdds+mhRerollOdds:
		return "reroll"
	}
	return "nothing"
}

func playMagicHands(r rng.Rng, placements []int) mhResult {
	res := mhResult{Placements: placements, Multipliers: map[int]float64{}, Wins: []mhWin{}}
	for pass := 1; pass <= mhMaxPasses; pass++ {
		slots, reroll := make([]mhSlot, mhCols), false
		for col := range slots {
			slots[col] = mhSlot{Col: col, Type: mhSlotType(r), Tiles: []int{}}
			switch slots[col].Type {
			case "multiplier":
				value := rng.WeightedPick(r, mhMultipliers)
				column := make([]int, mhRows)
				for row := range column {
					column[row] = row*mhCols + col
				}
				tiles := rng.Sample(r, column, rng.Int(r, 1, 4))
				slices.Sort(tiles)
				for _, tile := range tiles {
					res.Multipliers[tile] = min(res.tile(tile)*value, mhTileCap)
				}
				slots[col].Value, slots[col].Tiles = &value, tiles
			case "reroll":
				reroll = true
			}
		}
		// The last pass can't promise another one.
		reroll = reroll && pass < mhMaxPasses
		res.Passes = append(res.Passes, mhPass{slots, reroll})
		if !reroll {
			break
		}
	}

	all := make([]int, mhTiles)
	for i := range all {
		all[i] = i
	}
	res.Winners = rng.Sample(r, all, rng.Int(r, 2, 8))
	slices.Sort(res.Winners)
	for _, tile := range placements {
		if slices.Contains(res.Winners, tile) {
			win := mhWin{tile, res.tile(tile)}
			res.Wins = append(res.Wins, win)
			res.Win += win.Multiplier
		}
	}
	return res
}

func (res *mhResult) tile(tile int) float64 {
	if m, ok := res.Multipliers[tile]; ok {
		return m
	}
	return 1
}

// MagicHands is the grid reveal game on 5 × 8 tiles: a top bar stamps
// multipliers on tiles (rerolls spin it again), then 2-8 tiles win. in.Bet is
// one hand. The cap sits on each tile, so every hand returns the same however
// many are placed.
func MagicHands(in play.Input) (play.Outcome, error) {
	placements, err := parseMagicHands(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	stake := money.CostFor(in.Bet, float64(len(placements)))
	if err := overMaximum("magichands", stake, "round"); err != nil {
		return play.Outcome{}, err
	}
	result := playMagicHands(in.Rng, placements)
	best := 0.0
	for _, win := range result.Wins {
		best = max(best, win.Multiplier)
	}
	return play.Outcome{
		Stake:    stake,
		Payout:   money.PayFor(in.Bet, result.Win),
		Result:   result,
		Summary:  mhSummary{in.Bet, len(placements), len(result.Winners), result.Win},
		Multiple: &best,
	}, nil
}

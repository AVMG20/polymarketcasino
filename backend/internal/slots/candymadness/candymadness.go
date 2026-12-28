// Package candymadness plays Candy Madness (shared/games/candymadness.ts): a 7×7
// cluster-pays tumble slot with multiplier spots.
//
// Clusters of 4+ touching candies pay and pop, the rest falls and new candies drop
// in. A win leaves a ×2 spot on every square it popped on. The next win on such squares
// is multiplied by the spots under it, added up, and only then do they double. Three
// lollipops on the first drop start free spins, which begin with the spots of that spin
// and never reset them. All amounts are × bet.
package candymadness

import (
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols, rows     = 7, 7
	maxWin         = 5000
	minCluster     = 4
	spotStart      = 2
	spotMax        = 1024
	freeSpins      = 10
	scatterTrigger = 3

	buySpins     = "buyFreeSpins"
	buySpinsCost = 41
	// Bonus Hunter guarantees a lollipop on the first drop.
	bonusHunt     = "bonusHunt"
	bonusHuntCost = 4.5

	// payScale is the RTP knob (cmd/rtp).
	payScale = 4.18
)

type symbol string

const scatter symbol = "scatter"

var (
	// drop is a cell of a base game's first drop. The lollipop (last) never comes in a tumble or in the free spins.
	drop = []rng.Weight[symbol]{
		{Key: "grape", Weight: 1}, {Key: "blue", Weight: 0.96}, {Key: "banana", Weight: 0.9},
		{Key: "green", Weight: 0.84}, {Key: "orange", Weight: 0.68}, {Key: "red", Weight: 0.56}, {Key: scatter, Weight: 0.05},
	}
	candies = drop[:len(drop)-1]

	// brackets holds the smallest cluster size of each paytable column.
	brackets = [...]int{4, 5, 6, 7, 8, 9, 10, 12, 15}
	// paytable is before payScale.
	paytable = map[symbol][len(brackets)]float64{
		"grape":  {0.008, 0.012, 0.018, 0.026, 0.038, 0.055, 0.084, 0.144, 0.300},
		"blue":   {0.009, 0.013, 0.019, 0.029, 0.042, 0.060, 0.094, 0.162, 0.336},
		"banana": {0.010, 0.015, 0.021, 0.032, 0.046, 0.066, 0.104, 0.180, 0.372},
		"green":  {0.010, 0.016, 0.023, 0.034, 0.050, 0.072, 0.114, 0.198, 0.408},
		"orange": {0.013, 0.019, 0.029, 0.043, 0.065, 0.094, 0.150, 0.264, 0.552},
		"red":    {0.018, 0.026, 0.041, 0.062, 0.096, 0.142, 0.228, 0.408, 0.864},
	}
)

type cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

type cluster struct {
	Symbol symbol  `json:"symbol"`
	Cells  []cell  `json:"cells"`
	Size   int     `json:"size"`
	Base   float64 `json:"base"`
	Mult   int     `json:"mult"` // the spots under it before it popped, added up
	Pay    float64 `json:"pay"`  // base × mult
}

type spot struct {
	Col   int `json:"col"`
	Row   int `json:"row"`
	Value int `json:"value"`
}

type step struct {
	Grid       [][]symbol `json:"grid"` // before the winners pop
	Clusters   []cluster  `json:"clusters"`
	WinCells   []cell     `json:"winCells"`
	StepPay    float64    `json:"stepPay"`
	SpotsAfter []spot     `json:"spotsAfter"`
}

type sequence struct {
	Steps       []step     `json:"steps"`
	RestGrid    [][]symbol `json:"restGrid"`
	SpotsBefore []spot     `json:"spotsBefore"`
	Win         float64    `json:"win"`
}

type bonusSpin struct {
	Round    int      `json:"round"`
	Sequence sequence `json:"sequence"`
	SpinWin  float64  `json:"spinWin"`
}

type bonus struct {
	Spins       []bonusSpin `json:"spins"`
	FinalSpots  []spot      `json:"finalSpots"`
	BonusPayout float64     `json:"bonusPayout"` // before the cap
}

type result struct {
	Feature      *string    `json:"feature"`
	Grid         [][]symbol `json:"grid"`
	ScatterCells []cell     `json:"scatterCells"`
	Base         sequence   `json:"base"`
	Bonus        *bonus     `json:"bonus"`
	Win          float64    `json:"win"`
	Capped       bool       `json:"capped"`
}

type summary struct {
	Bet     float64 `json:"bet"`
	Feature *string `json:"feature"`
	Win     float64 `json:"win"`
	Bonus   bool    `json:"bonus"`
	Capped  bool    `json:"capped"`
}

// Play is one round; { feature: 'buyFreeSpins' | 'bonusHunt' } buys a feature.
func Play(in play.Input) (play.Outcome, error) {
	var feature *string
	stake := in.Bet
	switch value := in.Options["feature"]; value {
	case nil:
	case buySpins:
		feature, stake = new(buySpins), money.CostFor(in.Bet, buySpinsCost)
	case bonusHunt:
		feature, stake = new(bonusHunt), money.CostFor(in.Bet, bonusHuntCost)
	default:
		return play.Outcome{}, apierr.Range("Unknown feature")
	}
	res := playRound(in.Rng, feature)
	return play.Outcome{
		Stake:   stake,
		Payout:  money.PayFor(in.Bet, res.Win),
		Result:  res,
		Summary: summary{Bet: in.Bet, Feature: feature, Win: res.Win, Bonus: res.Bonus != nil, Capped: res.Capped},
	}, nil
}

func playRound(r rng.Rng, feature *string) result {
	res := result{Feature: feature}
	if feature != nil && *feature == buySpins {
		// The paid spin is skipped: its drop only shows the lollipops that would have triggered.
		res.Grid = fullDrop(r, candies)
		for placed := 0; placed < scatterTrigger; {
			col := rng.Int(r, 0, cols-1)
			row := rng.Int(r, 0, rows-1)
			if res.Grid[col][row] != scatter {
				res.Grid[col][row] = scatter
				placed++
			}
		}
		res.Base = sequence{Steps: []step{}, RestGrid: res.Grid, SpotsBefore: []spot{}}
		res.Bonus = runBonus(r, &spots{})
	} else {
		res.Grid = fullDrop(r, drop)
		if feature != nil {
			col := rng.Int(r, 0, cols-1)
			res.Grid[col][rng.Int(r, 0, rows-1)] = scatter
		}
		on := &spots{}
		res.Base = runSequence(r, res.Grid, on)
		if len(scattersOn(res.Grid)) >= scatterTrigger {
			res.Bonus = runBonus(r, on)
		}
	}
	res.ScatterCells = scattersOn(res.Grid)
	total := res.Base.Win
	if res.Bonus != nil {
		total += res.Bonus.BonusPayout
	}
	res.Win, res.Capped = math.Min(maxWin, total), total > maxWin
	return res
}

func runBonus(r rng.Rng, on *spots) *bonus {
	b := &bonus{}
	for round := 1; round <= freeSpins; round++ {
		seq := runSequence(r, fullDrop(r, candies), on)
		b.BonusPayout += seq.Win
		b.Spins = append(b.Spins, bonusSpin{Round: round, Sequence: seq, SpinWin: seq.Win})
	}
	b.FinalSpots = on.list()
	return b
}

// spots are the multiplier spots, in the order they first won.
type spots struct {
	on []spot
	at [cols][rows]int // where a cell's spot is in on, plus one
}

func (s *spots) win(c cell) {
	i := s.at[c.Col][c.Row]
	if i == 0 {
		s.on = append(s.on, spot{c.Col, c.Row, spotStart})
		s.at[c.Col][c.Row] = len(s.on)
		return
	}
	s.on[i-1].Value = min(s.on[i-1].Value*2, spotMax)
}

// under adds up the spots these cells lie on.
func (s *spots) under(cells []cell) int {
	sum := 0
	for _, c := range cells {
		if i := s.at[c.Col][c.Row]; i > 0 {
			sum += s.on[i-1].Value
		}
	}
	return sum
}

func (s *spots) list() []spot { return append([]spot{}, s.on...) }

// runSequence plays a drop until nothing wins, upgrading the spots as it goes.
func runSequence(r rng.Rng, grid [][]symbol, on *spots) sequence {
	seq := sequence{Steps: []step{}, SpotsBefore: on.list()}
	for {
		clusters := findClusters(grid, on)
		if len(clusters) == 0 {
			break
		}
		s := step{Grid: grid, Clusters: clusters}
		for _, c := range clusters {
			s.StepPay += c.Pay
			s.WinCells = append(s.WinCells, c.Cells...)
		}
		seq.Win += s.StepPay
		for _, c := range s.WinCells {
			on.win(c)
		}
		s.SpotsAfter = on.list()
		seq.Steps = append(seq.Steps, s)
		grid = tumble(r, grid, s.WinCells)
	}
	seq.RestGrid = grid
	return seq
}

func fullDrop(r rng.Rng, weights []rng.Weight[symbol]) [][]symbol {
	grid := make([][]symbol, cols)
	for col := range grid {
		grid[col] = draw(r, weights, rows)
	}
	return grid
}

func draw(r rng.Rng, weights []rng.Weight[symbol], count int) []symbol {
	out := make([]symbol, count, rows)
	for i := range out {
		out[i] = rng.WeightedPick(r, weights)
	}
	return out
}

// tumble pops the winners: survivors pack to the bottom of their column, new candies come in on top.
func tumble(r rng.Rng, grid [][]symbol, winners []cell) [][]symbol {
	var dead [cols][rows]bool
	for _, c := range winners {
		dead[c.Col][c.Row] = true
	}
	next := make([][]symbol, cols)
	for col := range grid {
		survivors := make([]symbol, 0, rows)
		for row, s := range grid[col] {
			if !dead[col][row] {
				survivors = append(survivors, s)
			}
		}
		next[col] = append(draw(r, candies, rows-len(survivors)), survivors...)
	}
	return next
}

// findClusters prices every cluster on the spots as they lie now.
func findClusters(grid [][]symbol, on *spots) []cluster {
	var seen [cols][rows]bool
	var out []cluster
	for col := range cols {
		for row := range rows {
			sym := grid[col][row]
			if seen[col][row] || sym == scatter {
				continue
			}
			seen[col][row] = true
			cells := []cell{{col, row}}
			stack := []cell{{col, row}}
			for len(stack) > 0 {
				c := stack[len(stack)-1]
				stack = stack[:len(stack)-1]
				for _, n := range [...]cell{{c.Col - 1, c.Row}, {c.Col + 1, c.Row}, {c.Col, c.Row - 1}, {c.Col, c.Row + 1}} {
					if n.Col < 0 || n.Col >= cols || n.Row < 0 || n.Row >= rows || seen[n.Col][n.Row] || grid[n.Col][n.Row] != sym {
						continue
					}
					seen[n.Col][n.Row] = true
					cells = append(cells, n)
					stack = append(stack, n)
				}
			}
			if len(cells) >= minCluster {
				base, mult := clusterPay(sym, len(cells)), max(1, on.under(cells))
				out = append(out, cluster{Symbol: sym, Cells: cells, Size: len(cells), Base: base, Mult: mult, Pay: float64(base * float64(mult))})
			}
		}
	}
	return out
}

func clusterPay(s symbol, size int) float64 {
	bracket := 0
	for i, from := range brackets {
		if size >= from {
			bracket = i
		}
	}
	return float64(paytable[s][bracket] * payScale)
}

func scattersOn(grid [][]symbol) []cell {
	out := []cell{}
	for col := range grid {
		for row, s := range grid[col] {
			if s == scatter {
				out = append(out, cell{col, row})
			}
		}
	}
	return out
}

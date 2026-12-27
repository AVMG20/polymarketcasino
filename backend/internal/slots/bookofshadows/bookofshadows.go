// Package bookofshadows plays "Book of Shadows" (shared/slots/bookofshadows): a
// 5×6 grid whose wins run from the leftmost reel to the right, each step to the
// same row or one up or down. The book is wild and scatter; runs of 3+ reels pay.
//
// 3+ books start 10 free spins. On those an unlocked reel can land the rare bonus
// wild, which fills the reel and stays; 3 books add 4 spins once, and books stop
// landing after that. A bonus tier drawn at the end multiplies only the wins that
// run through a bonus wild. Amounts are × bet.
package bookofshadows

import (
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols          = 5
	rows          = 6
	minConnection = 3
	maxWin        = 20_000
	buyCost       = 58

	triggerBooks    = 3
	bonusSpins      = 10
	retriggerSpins  = 4
	bonusWildChance = 0.07
)

// Symbol is what a cell shows.
type Symbol string

const (
	book      Symbol = "book"
	bonusWild Symbol = "bonuswild"
)

type (
	// Column is one reel, top to bottom.
	Column [rows]Symbol
	// Grid is [col][row].
	Grid [cols]Column
)

// symbolWeights holds for every reel, and is the order wins are looked for. The
// book is last: noBookWeights leaves it off. Bonus wilds come from their own roll.
var (
	symbolWeights = []rng.Weight[Symbol]{
		{Key: "ten", Weight: 26}, {Key: "jack", Weight: 24}, {Key: "queen", Weight: 20}, {Key: "king", Weight: 18}, {Key: "ace", Weight: 14},
		{Key: "sword", Weight: 10}, {Key: "orb", Weight: 8}, {Key: "scythe", Weight: 6}, {Key: "hood", Weight: 4},
		{Key: book, Weight: 2},
	}
	noBookWeights = symbolWeights[:len(symbolWeights)-1]
)

// paytable is × bet for a run of 3, 4 and 5 reels.
var paytable = map[Symbol][3]float64{
	"ten":     {0.18, 0.45, 0.9},
	"jack":    {0.18, 0.45, 0.9},
	"queen":   {0.22, 0.65, 1.3},
	"king":    {0.26, 0.9, 1.8},
	"ace":     {0.44, 1.1, 2.2},
	"sword":   {0.55, 1.3, 3},
	"orb":     {0.66, 1.8, 4.4},
	"scythe":  {0.9, 2.2, 5.3},
	"hood":    {1.1, 3, 8},
	book:      {1.2, 3.6, 12},
	bonusWild: {4.7, 14.3, 43},
}

// Tier is the drawn bonus symbol.
type Tier struct {
	ID         string  `json:"id"`
	Symbol     Symbol  `json:"symbol"`
	Label      string  `json:"label"`
	Multiplier float64 `json:"multiplier"`
	Weight     float64 `json:"weight"`
}

var tiers = func() []rng.Weight[Tier] {
	var out []rng.Weight[Tier]
	for _, t := range []Tier{
		{"book", "book", "Book", 1, 33},
		{"jack", "jack", "Jack", 1, 27},
		{"queen", "queen", "Queen", 1.6, 19},
		{"king", "king", "King", 3.5, 10},
		{"ace", "ace", "Ace", 6, 5.5},
		{"sword", "sword", "Sword", 12, 2.6},
		{"orb", "orb", "Orb", 22, 1.2},
		{"scythe", "scythe", "Scythe", 35, 0.55},
		{"hood", "hood", "Hood", 60, 0.33},
	} {
		out = append(out, rng.Weight[Tier]{Key: t, Weight: t.Weight})
	}
	return out
}()

// Cell is a place on the grid.
type Cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

// Win is one paying connection.
type Win struct {
	Symbol Symbol `json:"symbol"`
	// Length is the connected reels (3-5).
	Length int `json:"length"`
	// Amount is before any tier multiplier.
	Amount float64 `json:"amount"`
	Cells  []Cell  `json:"cells"`
}

// BonusSpin is one free spin.
type BonusSpin struct {
	// LandedGrid is the reels as they land: a new wild reel shows one bonus wild.
	LandedGrid Grid `json:"landedGrid"`
	// ExpandedGrid is what pays, after new wild reels fill.
	ExpandedGrid Grid  `json:"expandedGrid"`
	NewlyLocked  []int `json:"newlyLocked"`
	Wins         []Win `json:"wins"`
	// OrdinaryWin is the wins without a bonus wild, WildWin the ones through one (before the tier multiplier).
	OrdinaryWin float64 `json:"ordinaryWin"`
	WildWin     float64 `json:"wildWin"`
	BooksLanded int     `json:"booksLanded"`
	Retriggered bool    `json:"retriggered"`
}

// Bonus is the whole feature.
type Bonus struct {
	Tier          Tier        `json:"tier"`
	Spins         []BonusSpin `json:"spins"`
	LockedColumns []int       `json:"lockedColumns"`
	OrdinaryWin   float64     `json:"ordinaryWin"`
	WildBaseline  float64     `json:"wildBaseline"`
	// WildWin is WildBaseline × the tier multiplier.
	WildWin float64 `json:"wildWin"`
	// TotalWin is before the round's cap.
	TotalWin    float64 `json:"totalWin"`
	Retriggered bool    `json:"retriggered"`
	TotalSpins  int     `json:"totalSpins"`
}

// Result is what the client replays.
type Result struct {
	Bought bool  `json:"bought"`
	Grid   Grid  `json:"grid"`
	Wins   []Win `json:"wins"`
	// BaseWin is the base grid's own wins (capped).
	BaseWin float64 `json:"baseWin"`
	Bonus   *Bonus  `json:"bonus"`
	// Win is the whole round, capped at the max win.
	Win     float64 `json:"win"`
	Capped  bool    `json:"capped"`
	Feature bool    `json:"feature"`
}

type summary struct {
	Bet     float64 `json:"bet"`
	Buy     bool    `json:"buy"`
	Win     float64 `json:"win"`
	Feature bool    `json:"feature"`
	Capped  bool    `json:"capped"`
}

// Play plays one round.
func Play(in play.Input) (play.Outcome, error) {
	buy := false
	if value, given := in.Options["buy"]; given {
		var ok bool
		if buy, ok = value.(bool); !ok {
			return play.Outcome{}, apierr.Range("buy is true or false")
		}
	}
	result := playRound(in.Rng, buy)
	stake := in.Bet
	if buy {
		stake = money.CostFor(in.Bet, buyCost)
	}
	return play.Outcome{
		Stake:   stake,
		Payout:  money.PayFor(in.Bet, result.Win),
		Result:  result,
		Summary: summary{Bet: in.Bet, Buy: buy, Win: result.Win, Feature: result.Feature, Capped: result.Capped},
	}, nil
}

func playRound(r rng.Rng, buy bool) *Result {
	var grid Grid
	for col := range grid {
		grid[col] = drawColumn(r, symbolWeights)
	}
	if buy {
		placeBooks(r, &grid)
	}

	wins := evalGrid(&grid)
	base := 0.0
	for _, w := range wins {
		base += w.Amount
	}
	out := &Result{Bought: buy, Grid: grid, Wins: wins, BaseWin: min(clean(base), maxWin)}
	raw := base
	if buy || countBooks(&grid) >= triggerBooks {
		out.Bonus = playBonus(r)
		out.Feature = true
		raw += out.Bonus.TotalWin
	}
	raw = clean(raw)
	out.Win, out.Capped = min(raw, maxWin), raw >= maxWin
	return out
}

func playBonus(r rng.Rng) *Bonus {
	out := &Bonus{Spins: make([]BonusSpin, 0, bonusSpins+retriggerSpins), LockedColumns: []int{}, TotalSpins: bonusSpins}
	var locked [cols]bool
	for i := 0; i < out.TotalSpins; i++ {
		// Books stop landing after the one retrigger.
		weights := symbolWeights
		if out.Retriggered {
			weights = noBookWeights
		}
		spin := bonusSpin(r, &locked, weights)
		if !out.Retriggered && spin.BooksLanded >= triggerBooks {
			spin.Retriggered, out.Retriggered = true, true
			out.TotalSpins += retriggerSpins
		}
		out.OrdinaryWin += spin.OrdinaryWin
		out.WildBaseline += spin.WildWin
		out.Spins = append(out.Spins, spin)
	}
	out.Tier = rng.WeightedPick(r, tiers)
	for col, is := range locked {
		if is {
			out.LockedColumns = append(out.LockedColumns, col)
		}
	}
	out.WildWin = float64(out.WildBaseline * out.Tier.Multiplier)
	out.TotalWin = out.OrdinaryWin + out.WildWin
	return out
}

func bonusSpin(r rng.Rng, locked *[cols]bool, weights []rng.Weight[Symbol]) BonusSpin {
	filled := Column(slices.Repeat([]Symbol{bonusWild}, rows))
	spin := BonusSpin{NewlyLocked: []int{}}
	for col := range cols {
		if locked[col] {
			spin.LandedGrid[col], spin.ExpandedGrid[col] = filled, filled
			continue
		}
		column := drawColumn(r, weights)
		if rng.Chance(r, bonusWildChance) {
			// One bonus wild lands, then the whole reel fills with it.
			column[rng.Int(r, 0, rows-1)] = bonusWild
			spin.LandedGrid[col], spin.ExpandedGrid[col] = column, filled
			spin.NewlyLocked = append(spin.NewlyLocked, col)
			locked[col] = true
		} else {
			spin.LandedGrid[col], spin.ExpandedGrid[col] = column, column
		}
	}
	spin.BooksLanded = countBooks(&spin.LandedGrid)
	spin.Wins = evalGrid(&spin.ExpandedGrid)
	for _, w := range spin.Wins {
		if w.Symbol == bonusWild {
			spin.WildWin += w.Amount
		} else {
			spin.OrdinaryWin += w.Amount
		}
	}
	return spin
}

func drawColumn(r rng.Rng, weights []rng.Weight[Symbol]) (column Column) {
	for row := range column {
		column[row] = rng.WeightedPick(r, weights)
	}
	return column
}

// placeBooks puts books on three different cells: what a buy lands on.
func placeBooks(r rng.Rng, grid *Grid) {
	cells := make([]int, cols*rows)
	for i := range cells {
		cells[i] = i
	}
	for _, cell := range rng.Sample(r, cells, triggerBooks) {
		grid[cell/rows][cell%rows] = book
	}
}

func countBooks(grid *Grid) int {
	books := 0
	for col := range grid {
		for _, s := range grid[col] {
			if s == book {
				books++
			}
		}
	}
	return books
}

// evalGrid finds every paying connection. A run made only of wilds pays once, on
// the book scan, at the rate of the best wild in it: bonus wilds are not scanned
// for themselves, or the same cells would pay twice. (Paid spins have none.)
func evalGrid(grid *Grid) []Win {
	wins := []Win{}
	for _, entry := range symbolWeights {
		symbol := entry.Key
		for _, cells := range connectedGroups(grid, symbol) {
			// Cells come reel by reel, so the first and the last one span the run.
			length := cells[len(cells)-1].Col + 1
			if cells[0].Col != 0 || length < minConnection {
				continue
			}
			has := func(s Symbol) bool {
				return slices.ContainsFunc(cells, func(c Cell) bool { return grid[c.Col][c.Row] == s })
			}
			pays := symbol
			if symbol == book && has(bonusWild) {
				pays = bonusWild
			}
			if has(pays) {
				wins = append(wins, Win{Symbol: pays, Length: length, Amount: paytable[pays][length-minConnection], Cells: cells})
			}
		}
	}
	return wins
}

// connectedGroups groups the cells showing symbol or a wild that a path links,
// reel to reel within one row up or down. Two matches on the first reel only
// belong together when a path joins them. Groups come in the order of their first cell.
func connectedGroups(grid *Grid, symbol Symbol) [][]Cell {
	const none = -1
	var parent [cols * rows]int
	for cell := range parent {
		parent[cell] = none
		if s := grid[cell/rows][cell%rows]; s == symbol || s == book || s == bonusWild {
			parent[cell] = cell
		}
	}
	find := func(cell int) int {
		for parent[cell] != cell {
			cell = parent[cell]
		}
		return cell
	}
	for cell := range (cols - 1) * rows {
		if parent[cell] == none {
			continue
		}
		row := cell % rows
		for next := max(0, row-1); next <= min(rows-1, row+1); next++ {
			if beside := cell - row + rows + next; parent[beside] != none {
				parent[find(cell)] = find(beside)
			}
		}
	}

	var groups [][]Cell
	var index [cols * rows]int // 1 + the group of a root
	for cell := range parent {
		if parent[cell] == none {
			continue
		}
		root := find(cell)
		if index[root] == 0 {
			groups = append(groups, nil)
			index[root] = len(groups)
		}
		at := index[root] - 1
		groups[at] = append(groups[at], Cell{cell / rows, cell % rows})
	}
	return groups
}

// clean strips the float noise sums pick up: pays have at most three decimals.
func clean(value float64) float64 { return js.Round(value*1e6) / 1e6 }

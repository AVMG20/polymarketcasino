// Package fireinthehole plays "Fire in the Hole" (shared/slots/fireinthehole): a
// mine shaft of 6 columns, 3 rows open and 3 rows of rock below them.
//
//   - Clusters of 5+ touching gems pay by size × the step's multiplier.
//   - Dynamite is wild and always goes off once the clusters have paid: it clears
//     the cells around it (not lanterns), sets off other dynamite, and each stick
//     on the lowest open row opens the row under it. The gold in it pays at once.
//   - Everything drops, the multiplier goes up by one, until the shaft is quiet.
//   - Now and then dynamite is thrown into a spin that found nothing.
//   - 3+ lanterns in a quiet shaft lead to the Glitterdeep (bonus.go).
//
// Amounts are × bet, kept to a millionth.
package fireinthehole

import (
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols           = 6
	rows           = 6
	startRows      = 3
	minCluster     = 5
	lanternTrigger = 3
	maxWin         = 5_000
	// maxSteps has never been near; it makes the loop provably end.
	maxSteps = 40
	// throwOneIn: one dead spin in this many gets dynamite thrown in.
	throwOneIn = 40
)

// Buy is a feature buy: a dig (a stick for every closed row) or the bonus.
type Buy string

const (
	buyDig   Buy = "dig"
	buyBonus Buy = "bonus"
)

var buyCost = map[Buy]float64{buyDig: 57, buyBonus: 36}

// Symbol is what a cell shows.
type Symbol string

const (
	dynamite Symbol = "dynamite"
	lantern  Symbol = "lantern"
	coin     Symbol = "coin"
	rock     Symbol = "rock"
)

// Grid is [col][row], row 0 at the top.
type Grid [cols][rows]Symbol

// clusterSizes is the smallest cluster of each pay column.
var clusterSizes = [...]int{5, 6, 7, 8, 10, 12, 15}

var gems = [...]struct {
	symbol Symbol
	weight float64
	pays   [len(clusterSizes)]float64
}{
	{"quartz", 25, [...]float64{0.3, 0.4, 0.5, 0.7, 1.2, 2.5, 6}},
	{"amethyst", 23, [...]float64{0.4, 0.5, 0.6, 0.8, 1.5, 3, 10}},
	{"sapphire", 20, [...]float64{0.5, 0.6, 0.8, 1, 2, 5, 15}},
	{"emerald", 17, [...]float64{0.6, 0.8, 1, 1.5, 3, 8, 25}},
	{"ruby", 15, [...]float64{1, 1.2, 1.5, 2.5, 5, 15, 50}},
}

// Variables, not constants: Go adds constants exactly, JavaScript rounds after every step.
var (
	gemWeight     = 100.0 // the sum of gems
	lanternWeight = 1.6
	// Dynamite weighs more in what drops in later: a dig that is going tends to keep going.
	dynamiteLanding = 1.2
	dynamiteFalling = 4.6
)

// gold is the coins in the rock by row (3-5): how many, and what they are worth.
var gold = [rows]struct{ count, value []rng.Weight[float64] }{
	3: {
		count: []rng.Weight[float64]{{Key: 1, Weight: 80}, {Key: 2, Weight: 20}},
		value: []rng.Weight[float64]{{Key: 0.5, Weight: 44}, {Key: 1, Weight: 40}, {Key: 1.5, Weight: 8}, {Key: 2, Weight: 6}, {Key: 5, Weight: 2}},
	},
	4: {
		count: []rng.Weight[float64]{{Key: 2, Weight: 75}, {Key: 3, Weight: 25}},
		value: []rng.Weight[float64]{{Key: 1, Weight: 56}, {Key: 2, Weight: 30}, {Key: 3, Weight: 9}, {Key: 5, Weight: 4}, {Key: 10, Weight: 1}},
	},
	5: {
		count: []rng.Weight[float64]{{Key: 6, Weight: 1}},
		value: []rng.Weight[float64]{{Key: 3, Weight: 25}, {Key: 5, Weight: 28}, {Key: 8, Weight: 24}, {Key: 12, Weight: 16}, {Key: 20, Weight: 7}},
	},
}

// Cell is a place in the shaft.
type Cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

func (c Cell) id() int { return c.Col*rows + c.Row }

// Coin is a coin lying in the shaft.
type Coin struct {
	Cell
	Value float64 `json:"value"`
}

// Cluster is one win.
type Cluster struct {
	Gem   Symbol `json:"gem"`
	Cells []Cell `json:"cells"`
	// Pay includes the multiplier.
	Pay float64 `json:"pay"`
}

// OpenedRow is a row of rock that gave way.
type OpenedRow struct {
	Row int `json:"row"`
	// Symbols is what was in the rock, left to right: gems, lanterns, and coins where Coins says so. Empty in the bonus.
	Symbols []Symbol `json:"symbols"`
	Coins   []Coin   `json:"coins"`
}

// Blast is a stick that goes off; a chained one was set off by a blast before it.
type Blast struct {
	Cell
	Chained bool `json:"chained"`
}

// Step is one round of clusters, blasts and drops.
type Step struct {
	Multiplier int       `json:"multiplier"`
	Clusters   []Cluster `json:"clusters"`
	Blasts     []Blast   `json:"blasts"`
	// Cleared is every cell in the open rows this step empties, not the coins in opened rows.
	Cleared []Cell      `json:"cleared"`
	Opened  []OpenedRow `json:"opened"`
	Rows    int         `json:"rows"`
	Pay     float64     `json:"pay"`
	// Grid is the shaft after everything has dropped.
	Grid Grid `json:"grid"`
}

// Result is what the client replays.
type Result struct {
	Buy *Buy `json:"buy"`
	// Win is the round's total, capped at the max win.
	Win     float64 `json:"win"`
	Capped  bool    `json:"capped"`
	Feature bool    `json:"feature"`
	// BaseWin is what the shaft paid before the bonus (capped).
	BaseWin float64 `json:"baseWin"`
	Grid    Grid    `json:"grid"`
	// Thrown is where sticks were thrown in after Grid landed; null when nobody did.
	Thrown   []Cell `json:"thrown"`
	Steps    []Step `json:"steps"`
	Rows     int    `json:"rows"`
	Lanterns []Cell `json:"lanterns"`
	Bonus    *Bonus `json:"bonus"`
}

type summary struct {
	Bet     float64 `json:"bet"`
	Buy     *Buy    `json:"buy"`
	Win     float64 `json:"win"`
	Feature bool    `json:"feature"`
	Rows    int     `json:"rows"`
	Capped  bool    `json:"capped"`
}

// Play plays one round.
func Play(in play.Input) (play.Outcome, error) {
	buy, err := parseOptions(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	stake := in.Bet
	if buy != nil {
		stake = money.CostFor(in.Bet, buyCost[*buy])
	}
	result := playRound(in.Rng, buy)
	open := result.Rows
	if result.Bonus != nil {
		open = result.Bonus.rows()
	}
	return play.Outcome{
		Stake:   stake,
		Payout:  money.PayFor(in.Bet, result.Win),
		Result:  result,
		Summary: summary{Bet: in.Bet, Buy: buy, Win: result.Win, Feature: result.Feature, Rows: open, Capped: result.Capped},
	}, nil
}

// parseOptions returns the buy, nil for a paid spin.
func parseOptions(options map[string]any) (*Buy, error) {
	value := options["buy"]
	if value == nil {
		return nil, nil
	}
	name, _ := value.(string)
	buy := Buy(name)
	if _, ok := buyCost[buy]; !ok {
		return nil, apierr.Range("buy must be dig or bonus")
	}
	return &buy, nil
}

func playRound(r rng.Rng, buy *Buy) *Result {
	var grid Grid
	if buy != nil {
		grid = quietGrid(r)
	} else {
		grid = drawGrid(r)
	}
	toBonus := buy != nil && *buy == buyBonus
	if toBonus {
		for _, i := range pickSome(r, cols*startRows, lanternTrigger) {
			grid[i/startRows][i%startRows] = lantern
		}
	}

	out := &Result{Buy: buy, Grid: grid, Steps: []Step{}, Rows: startRows}
	base := 0.0
	for !toBonus && len(out.Steps) < maxSteps {
		if next := playStep(r, &grid, out.Rows, len(out.Steps)+1); next != nil {
			out.Steps = append(out.Steps, *next)
			grid, out.Rows = next.Grid, next.Rows
			base += next.Pay
			continue
		}
		if len(out.Steps) > 0 || out.Thrown != nil {
			break
		}
		if buy != nil {
			out.Thrown = throwDynamite(r, &grid, out.Rows, rows-out.Rows, 0)
		} else {
			if r.Next()*throwOneIn >= 1 || len(findLanterns(&grid, out.Rows)) >= lanternTrigger {
				break
			}
			more := 0
			if r.Next() < 0.5 {
				more = 1
			}
			out.Thrown = throwDynamite(r, &grid, out.Rows, 2, more)
		}
		for _, c := range out.Thrown {
			grid[c.Col][c.Row] = dynamite
		}
	}

	out.Lanterns = findLanterns(&grid, out.Rows)
	raw := base
	if len(out.Lanterns) >= lanternTrigger {
		out.Bonus = playBonus(r, out.Lanterns, out.Rows)
		out.Feature = true
		raw += out.Bonus.Win
	}
	raw = tidy(raw)
	out.Win, out.Capped = min(maxWin, raw), raw >= maxWin
	out.BaseWin = min(maxWin, tidy(base))
	return out
}

// playStep pays the clusters, sets off the dynamite, opens rock and lets everything drop. Nil when nothing happens.
func playStep(r rng.Rng, grid *Grid, open, multiplier int) *Step {
	clusters := findClusters(grid, open)
	blasts, cleared := detonate(grid, open)
	if len(clusters) == 0 && len(blasts) == 0 {
		return nil
	}
	var gone [cols * rows]bool
	for _, c := range cleared {
		gone[c.id()] = true
	}
	pay := 0.0
	for i := range clusters {
		c := &clusters[i]
		c.Pay = tidy(clusterPay(c.Gem, len(c.Cells)) * float64(multiplier))
		pay += c.Pay
		for _, cell := range c.Cells {
			if !gone[cell.id()] {
				gone[cell.id()] = true
				cleared = append(cleared, cell)
			}
		}
	}

	next := *grid
	opened := []OpenedRow{}
	to := open
	for _, stick := range blasts {
		if stick.Row != open-1 || to >= rows {
			continue
		}
		row := openRow(r, to)
		opened = append(opened, row)
		for col, s := range row.Symbols {
			next[col][to] = s
		}
		for _, c := range row.Coins {
			pay += c.Value
		}
		to++
	}

	for col := range next {
		kept := make([]Symbol, 0, rows) // bottom first
		for row := to - 1; row >= 0; row-- {
			if s := next[col][row]; !gone[Cell{col, row}.id()] && s != coin {
				kept = append(kept, s)
			}
		}
		for i := range to {
			if i < len(kept) {
				next[col][to-1-i] = kept[i]
			} else {
				next[col][to-1-i] = drawSymbol(r, dynamiteFalling)
			}
		}
	}
	return &Step{Multiplier: multiplier, Clusters: clusters, Blasts: blasts, Cleared: cleared, Opened: opened, Rows: to, Pay: tidy(pay), Grid: next}
}

func clusterPay(gem Symbol, size int) float64 {
	pay := 0.0
	for _, entry := range gems {
		if entry.symbol != gem {
			continue
		}
		for i, least := range clusterSizes {
			if size >= least {
				pay = entry.pays[i]
			}
		}
	}
	return pay
}

// findClusters finds the clusters of 5+ gems in the open rows, without their pay.
// Dynamite belongs to every cluster it touches, but is none on its own.
func findClusters(grid *Grid, open int) []Cluster {
	clusters := []Cluster{}
	var seen Grid // the last gem whose search reached the cell
	var stack []Cell
	for _, entry := range gems {
		gem := entry.symbol
		for col := range cols {
			for row := range open {
				if grid[col][row] != gem || seen[col][row] == gem {
					continue
				}
				var cells []Cell
				stack = append(stack, Cell{col, row})
				seen[col][row] = gem
				for len(stack) > 0 {
					c := stack[len(stack)-1]
					stack = stack[:len(stack)-1]
					cells = append(cells, c)
					for _, n := range [...]Cell{{c.Col + 1, c.Row}, {c.Col - 1, c.Row}, {c.Col, c.Row + 1}, {c.Col, c.Row - 1}} {
						if n.Col < 0 || n.Col >= cols || n.Row < 0 || n.Row >= open || seen[n.Col][n.Row] == gem {
							continue
						}
						if s := grid[n.Col][n.Row]; s == gem || s == dynamite {
							seen[n.Col][n.Row] = gem
							stack = append(stack, n)
						}
					}
				}
				if len(cells) >= minCluster {
					clusters = append(clusters, Cluster{Gem: gem, Cells: cells})
				}
			}
		}
	}
	return clusters
}

// detonate is all dynamite in the open rows, in the order it goes off, and every cell it clears.
func detonate(grid *Grid, open int) ([]Blast, []Cell) {
	blasts, cleared := []Blast{}, []Cell{}
	var gone, lit [cols * rows]bool
	for row := range open {
		for col := range cols {
			start := Cell{col, row}
			if grid[col][row] != dynamite || lit[start.id()] {
				continue
			}
			lit[start.id()] = true
			first := len(blasts)
			blasts = append(blasts, Blast{Cell: start})
			// Blasts grows while it is walked: sticks a blast sets off queue up behind it.
			for i := first; i < len(blasts); i++ {
				at := blasts[i].Cell
				for c := max(0, at.Col-1); c <= min(cols-1, at.Col+1); c++ {
					for w := max(0, at.Row-1); w <= min(open-1, at.Row+1); w++ {
						cell := Cell{c, w}
						if grid[c][w] == lantern {
							continue
						}
						if !gone[cell.id()] {
							gone[cell.id()] = true
							cleared = append(cleared, cell)
						}
						if grid[c][w] == dynamite && !lit[cell.id()] {
							lit[cell.id()] = true
							blasts = append(blasts, Blast{Cell: cell, Chained: true})
						}
					}
				}
			}
		}
	}
	return blasts, cleared
}

// openRow is what was in a row of rock: coins, and no dynamite; that only drops in from above.
func openRow(r rng.Rng, row int) OpenedRow {
	count := int(rng.WeightedPick(r, gold[row].count))
	coins := placeCoins(r, row, count, gold[row].value)
	symbols := make([]Symbol, cols)
	for col := range symbols {
		if slices.ContainsFunc(coins, func(c Coin) bool { return c.Col == col }) {
			symbols[col] = coin
		} else {
			symbols[col] = drawSymbol(r, 0)
		}
	}
	return OpenedRow{Row: row, Symbols: symbols, Coins: coins}
}

// placeCoins puts count coins on different columns of a row, left to right.
func placeCoins(r rng.Rng, row, count int, values []rng.Weight[float64]) []Coin {
	columns := pickSome(r, cols, count)
	slices.Sort(columns)
	coins := make([]Coin, len(columns))
	for i, col := range columns {
		coins[i] = Coin{Cell{col, row}, rng.WeightedPick(r, values)}
	}
	return coins
}

// throwDynamite throws low sticks on the lowest open row and more anywhere, never on a lantern.
func throwDynamite(r rng.Rng, grid *Grid, open, low, more int) []Cell {
	var free, floor []Cell
	for col := range cols {
		for row := range open {
			if grid[col][row] == lantern {
				continue
			}
			free = append(free, Cell{col, row})
			if row == open-1 {
				floor = append(floor, Cell{col, row})
			}
		}
	}
	sticks := make([]Cell, 0, low+more)
	for _, i := range pickSome(r, len(floor), low) {
		sticks = append(sticks, floor[i])
	}
	rest := slices.DeleteFunc(free, func(c Cell) bool { return slices.Contains(sticks, c) })
	for _, i := range pickSome(r, len(rest), more) {
		sticks = append(sticks, rest[i])
	}
	return sticks
}

func findLanterns(grid *Grid, open int) []Cell {
	cells := []Cell{}
	for col := range cols {
		for row := range open {
			if grid[col][row] == lantern {
				cells = append(cells, Cell{col, row})
			}
		}
	}
	return cells
}

func drawSymbol(r rng.Rng, dynamiteWeight float64) Symbol {
	roll := float64(r.Next() * (gemWeight + lanternWeight + dynamiteWeight))
	for i := range gems {
		roll -= gems[i].weight
		if roll < 0 {
			return gems[i].symbol
		}
	}
	if roll < lanternWeight {
		return lantern
	}
	return dynamite
}

func drawGrid(r rng.Rng) (grid Grid) {
	for col := range grid {
		for row := range grid[col] {
			if row < startRows {
				grid[col][row] = drawSymbol(r, dynamiteLanding)
			} else {
				grid[col][row] = rock
			}
		}
	}
	return grid
}

// quietGrid has no win, dynamite or lantern in it: what a buy starts from.
func quietGrid(r rng.Rng) Grid {
	for {
		grid := drawGrid(r)
		for col := range grid {
			for row := range startRows {
				for grid[col][row] == dynamite || grid[col][row] == lantern {
					grid[col][row] = drawSymbol(r, 0)
				}
			}
		}
		if len(findClusters(&grid, startRows)) == 0 {
			return grid
		}
	}
}

// pickSome draws count different numbers of 0…n-1.
func pickSome(r rng.Rng, n, count int) []int {
	from := make([]int, n)
	for i := range from {
		from[i] = i
	}
	out := make([]int, min(count, n))
	for i := range out {
		at := int(r.Next() * float64(len(from)))
		out[i] = from[at]
		from = slices.Delete(from, at, at+1)
	}
	return out
}

// tidy strips float noise.
func tidy(value float64) float64 { return js.Round(value*1e6) / 1e6 }

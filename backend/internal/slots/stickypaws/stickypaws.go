// Package stickypaws plays "Sticky Paws" (shared/slots/stickypaws), a 6×5 board
// that pays in clusters of 5+ touching symbols; wilds join every cluster they touch.
//
//   - Winners are taken, the rest drops and it starts again until the board is
//     quiet. Every cell a winner left gets a paw print, better with each win there.
//   - A flashlight on a quiet board opens the prints' loot (loot.go).
//   - 3 sirens start the Night Shift (prints wait for a flashlight), 4+ the Big
//     Score (prints stay all night). The last spin always brings a flashlight.
//
// Cells are numbered col*rows + row, row 0 at the top. Amounts are × bet, kept to
// a millionth.
package stickypaws

import (
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols       = 6
	rows       = 5
	cellCount  = cols * rows
	minCluster = 5
	sirenCount = 3
	maxWin     = 10_000
	// maxSteps has never been near; it makes the loop provably end.
	maxSteps = 60
)

// Buy is what a round starts from: a win with a flashlight on the board, or a feature.
type Buy string

const (
	buyLight Buy = "light"
	buyNight Buy = "night"
	buyScore Buy = "score"
)

var buyCost = map[Buy]float64{buyLight: 8, buyNight: 76, buyScore: 305}

// Symbol is what a cell shows.
type Symbol string

const (
	wild  Symbol = "wild"
	torch Symbol = "torch"
	siren Symbol = "siren"
)

func (s Symbol) pays() bool { return s != wild && s != torch && s != siren }

type (
	// Grid is every cell of the board, by number.
	Grid [cellCount]Symbol
	// Prints is the paw print on every cell: 0 is none, then bronze, silver, gold.
	Prints [cellCount]int
)

// clusterSizes is the smallest cluster of each pay column.
var clusterSizes = [...]int{5, 6, 7, 8, 9, 11, 13}

var paySymbols = [...]struct {
	symbol Symbol
	weight float64
	pays   [len(clusterSizes)]float64
}{
	{"milk", 17, [...]float64{0.1, 0.2, 0.3, 0.5, 0.8, 2, 5}},
	{"sneaker", 17, [...]float64{0.1, 0.2, 0.3, 0.5, 0.8, 2, 5}},
	{"sock", 16, [...]float64{0.1, 0.2, 0.4, 0.6, 1, 2.5, 8}},
	{"cheese", 15, [...]float64{0.2, 0.3, 0.5, 0.8, 1.5, 4, 12}},
	{"popsicle", 12, [...]float64{0.4, 0.6, 1, 1.5, 3, 8, 20}},
	{"burger", 10, [...]float64{0.5, 0.8, 1.5, 2.5, 5, 12, 35}},
	{"watch", 8, [...]float64{0.8, 1.5, 2.5, 4, 8, 20, 60}},
	{"pearls", 6, [...]float64{1.5, 2.5, 4, 6, 12, 30, 100}},
}

// Variables, not constants: Go adds constants exactly, JavaScript rounds after every step.
var (
	payWeight   = 101.0 // the sum of paySymbols
	wildWeight  = 1.2
	torchWeight = 0.28
	sirenWeight = 1.45
)

// pileChance is how often a cell takes the symbol under it: loot comes in piles.
const pileChance = 0.2

// featureKind is night or score.
type featureKind struct {
	name  Buy
	spins int
	// torch weighs more than in a paid spin.
	torch float64
	// keep: prints stay after the light has been on them.
	keep bool
}

var (
	nightShift = featureKind{name: buyNight, spins: 8, torch: 0.68}
	bigScore   = featureKind{name: buyScore, spins: 10, torch: 0.3, keep: true}
)

// Cluster is one win.
type Cluster struct {
	Symbol Symbol  `json:"symbol"`
	Cells  []int   `json:"cells"`
	Pay    float64 `json:"pay"`
}

// Print is a print a win made or improved, with what it is now.
type Print struct {
	Cell int `json:"cell"`
	Tier int `json:"tier"`
}

// Tumble is a step on which clusters paid (kind "win").
type Tumble struct {
	Kind     string    `json:"kind"`
	Clusters []Cluster `json:"clusters"`
	Prints   []Print   `json:"prints"`
	// Grid is the board after everything has dropped.
	Grid Grid    `json:"grid"`
	Pay  float64 `json:"pay"`
}

// Light is a step on which a flashlight opened the prints (kind "light").
type Light struct {
	Kind    string `json:"kind"`
	Torches []int  `json:"torches"`
	// Beats are OpenBeat, HoneyBeat and SackBeat, in order.
	Beats []any `json:"beats"`
	// Cleared are the cells emptied afterwards: the loot and the flashlights.
	Cleared []int `json:"cleared"`
	// Prints are the ones left on the board.
	Prints Prints  `json:"prints"`
	Grid   Grid    `json:"grid"`
	Pay    float64 `json:"pay"`
}

// Spin is one landing played until it is quiet.
type Spin struct {
	Grid Grid `json:"grid"`
	// Steps are Tumble and Light, in order.
	Steps []any `json:"steps"`
	// Sirens are the ones on the quiet board.
	Sirens []int   `json:"sirens"`
	Prints Prints  `json:"prints"`
	Pay    float64 `json:"pay"`
}

// FeatureSpin is one spin of a feature.
type FeatureSpin struct {
	Spin
	// Added is the extra spins its sirens gave.
	Added int `json:"added"`
	// Left is how many spins are left after it.
	Left int `json:"left"`
}

// Feature is the Night Shift (night) or the Big Score (score).
type Feature struct {
	Kind       Buy           `json:"kind"`
	StartSpins int           `json:"startSpins"`
	Spins      []FeatureSpin `json:"spins"`
	Pay        float64       `json:"pay"`
}

// Result is what the client replays.
type Result struct {
	Buy *Buy `json:"buy"`
	// Win is the round's total, capped at the max win.
	Win    float64 `json:"win"`
	Capped bool    `json:"capped"`
	// BaseWin is the first spin's part (capped).
	BaseWin float64  `json:"baseWin"`
	Spin    Spin     `json:"spin"`
	Feature *Feature `json:"feature"`
}

type summary struct {
	Bet       float64 `json:"bet"`
	Buy       *Buy    `json:"buy"`
	Win       float64 `json:"win"`
	Feature   *Buy    `json:"feature"`
	FreeSpins int     `json:"freeSpins"`
	Capped    bool    `json:"capped"`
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
	sum := summary{Bet: in.Bet, Buy: buy, Win: result.Win, Capped: result.Capped}
	if f := result.Feature; f != nil {
		sum.Feature, sum.FreeSpins = &f.Kind, len(f.Spins)
	}
	return play.Outcome{Stake: stake, Payout: money.PayFor(in.Bet, result.Win), Result: result, Summary: sum}, nil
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
		return nil, apierr.Range("buy must be light, night or score")
	}
	return &buy, nil
}

func playRound(r rng.Rng, buy *Buy) *Result {
	var grid Grid
	if buy != nil {
		grid = boughtGrid(r, *buy)
	} else {
		grid = drawGrid(r, torchWeight)
	}
	out := &Result{Buy: buy, Spin: playSpin(r, grid, Prints{}, torchWeight, false)}
	raw := out.Spin.Pay
	if sirens := len(out.Spin.Sirens); sirens >= sirenCount {
		kind := nightShift
		if sirens > sirenCount {
			kind = bigScore
		}
		out.Feature = playFeature(r, kind)
		raw += out.Feature.Pay
	}
	raw = tidy(raw)
	out.Win, out.Capped = min(maxWin, raw), raw >= maxWin
	out.BaseWin = min(maxWin, out.Spin.Pay)
	return out
}

func playFeature(r rng.Rng, kind featureKind) *Feature {
	out := &Feature{Kind: kind.name, StartSpins: kind.spins, Spins: make([]FeatureSpin, 0, kind.spins)}
	var prints Prints
	// Past the cap nothing more can be won.
	for left := kind.spins; left > 0 && out.Pay < maxWin; {
		left--
		grid := drawGrid(r, kind.torch)
		// Nobody leaves the prints behind: the last spin always brings a flashlight.
		if left == 0 && !slices.Contains(grid[:], torch) {
			free := cellsWhere(func(cell int) bool { return grid[cell] != siren })
			grid[rng.Pick(r, free)] = torch
		}
		spin := playSpin(r, grid, prints, kind.torch, kind.keep)
		added := 0
		if n := len(spin.Sirens); n >= 3 {
			added = 4
		} else if n == 2 {
			added = 2
		}
		left += added
		prints = spin.Prints
		out.Pay = tidy(out.Pay + spin.Pay)
		out.Spins = append(out.Spins, FeatureSpin{Spin: spin, Added: added, Left: left})
	}
	return out
}

func playSpin(r rng.Rng, grid Grid, prints Prints, torchW float64, keep bool) Spin {
	out := Spin{Grid: grid, Steps: []any{}}
	total := 0.0
	for len(out.Steps) < maxSteps {
		if clusters := findClusters(&grid); len(clusters) > 0 {
			var gone [cellCount]bool
			var taken []int // in cluster order; a wild of two clusters once
			pay := 0.0
			for _, c := range clusters {
				pay += c.Pay
				for _, cell := range c.Cells {
					if !gone[cell] {
						gone[cell] = true
						taken = append(taken, cell)
					}
				}
			}
			made := make([]Print, len(taken))
			for i, cell := range taken {
				prints[cell] = min(3, prints[cell]+1)
				made[i] = Print{cell, prints[cell]}
			}
			pay = tidy(pay)
			grid = drop(r, &grid, &gone, torchW)
			out.Steps = append(out.Steps, Tumble{Kind: "win", Clusters: clusters, Prints: made, Grid: grid, Pay: pay})
			total += pay
			continue
		}
		torches := cellsWhere(func(cell int) bool { return grid[cell] == torch })
		if len(torches) == 0 || prints == (Prints{}) {
			break
		}
		beats, pay := lightUp(r, &prints)
		// A siren on a print is still there when the loot is gone.
		cleared := cellsWhere(func(cell int) bool { return grid[cell] == torch || (prints[cell] > 0 && grid[cell] != siren) })
		if !keep {
			prints = Prints{}
		}
		var gone [cellCount]bool
		for _, cell := range cleared {
			gone[cell] = true
		}
		grid = drop(r, &grid, &gone, torchW)
		out.Steps = append(out.Steps, Light{Kind: "light", Torches: torches, Beats: beats, Cleared: cleared, Prints: prints, Grid: grid, Pay: pay})
		total += pay
	}
	out.Sirens = cellsWhere(func(cell int) bool { return grid[cell] == siren })
	out.Prints = prints
	out.Pay = tidy(total)
	return out
}

// boughtGrid is a quiet board with its sirens (features), or a winning one with a flashlight on it.
func boughtGrid(r rng.Rng, buy Buy) Grid {
	for {
		grid := drawGrid(r, 0)
		if slices.Contains(grid[:], siren) {
			continue
		}
		clusters := findClusters(&grid)
		if buy == buyLight {
			free := cellsWhere(func(cell int) bool {
				return !slices.ContainsFunc(clusters, func(c Cluster) bool { return slices.Contains(c.Cells, cell) })
			})
			if len(clusters) == 0 || len(free) == 0 {
				continue
			}
			grid[rng.Pick(r, free)] = torch
			return grid
		}
		if len(clusters) > 0 {
			continue
		}
		sirens := sirenCount
		if buy == buyScore {
			sirens++
		}
		for _, col := range pickCols(r, sirens) {
			grid[col*rows+int(r.Next()*rows)] = siren
		}
		return grid
	}
}

// pickCols draws count different columns.
func pickCols(r rng.Rng, count int) []int {
	left := []int{0, 1, 2, 3, 4, 5}
	out := make([]int, count)
	for i := range out {
		at := int(r.Next() * float64(len(left)))
		out[i] = left[at]
		left = slices.Delete(left, at, at+1)
	}
	return out
}

func drawGrid(r rng.Rng, torchW float64) (grid Grid) {
	for col := range cols {
		fillColumn(r, &grid, col, nil, torchW)
	}
	return grid
}

// drop takes the gone cells away and lets the rest fall.
func drop(r rng.Rng, grid *Grid, gone *[cellCount]bool, torchW float64) Grid {
	next := *grid
	for col := range cols {
		kept := make([]Symbol, 0, rows)
		for row := rows - 1; row >= 0; row-- {
			if cell := col*rows + row; !gone[cell] {
				kept = append(kept, grid[cell])
			}
		}
		if len(kept) < rows {
			fillColumn(r, &next, col, kept, torchW)
		}
	}
	return next
}

// fillColumn fills a column from the bottom: the kept symbols (bottom first), then new ones. A column takes one siren.
func fillColumn(r rng.Rng, grid *Grid, col int, kept []Symbol, torchW float64) {
	canSiren := !slices.Contains(kept, siren)
	bottom := col*rows + rows - 1
	for i := range rows {
		var s Symbol
		if i < len(kept) {
			s = kept[i]
		} else {
			var under Symbol
			if i > 0 {
				under = grid[bottom-i+1]
			}
			s = drawSymbol(r, torchW, canSiren, under)
		}
		if s == siren {
			canSiren = false
		}
		grid[bottom-i] = s
	}
}

// drawSymbol draws one symbol; under is the one below it, "" on the floor.
func drawSymbol(r rng.Rng, torchW float64, canSiren bool, under Symbol) Symbol {
	if under != "" && under.pays() && r.Next() < pileChance {
		return under
	}
	total := payWeight + wildWeight + torchW
	if canSiren {
		total += sirenWeight
	}
	roll := float64(r.Next() * total)
	for i := range paySymbols {
		roll -= paySymbols[i].weight
		if roll < 0 {
			return paySymbols[i].symbol
		}
	}
	roll -= wildWeight
	switch {
	case roll < 0:
		return wild
	case roll < torchW:
		return torch
	}
	return siren
}

// neighbours are the cells left, right, above and below each cell, in that order.
var neighbours = func() (out [cellCount][]int) {
	for cell := range out {
		col, row := cell/rows, cell%rows
		if col > 0 {
			out[cell] = append(out[cell], cell-rows)
		}
		if col < cols-1 {
			out[cell] = append(out[cell], cell+rows)
		}
		if row > 0 {
			out[cell] = append(out[cell], cell-1)
		}
		if row < rows-1 {
			out[cell] = append(out[cell], cell+1)
		}
	}
	return out
}()

func clusterPay(symbol Symbol, size int) float64 {
	pay := 0.0
	for _, entry := range paySymbols {
		if entry.symbol != symbol {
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

// findClusters finds the clusters of 5+. A wild belongs to every cluster it touches; wilds alone are none.
func findClusters(grid *Grid) []Cluster {
	var clusters []Cluster
	var seen Grid // the last symbol whose search reached the cell
	for start, symbol := range grid {
		if !symbol.pays() || seen[start] == symbol {
			continue
		}
		cells := []int{start}
		seen[start] = symbol
		for i := 0; i < len(cells); i++ {
			for _, next := range neighbours[cells[i]] {
				if seen[next] != symbol && (grid[next] == symbol || grid[next] == wild) {
					seen[next] = symbol
					cells = append(cells, next)
				}
			}
		}
		if len(cells) >= minCluster {
			clusters = append(clusters, Cluster{Symbol: symbol, Cells: cells, Pay: clusterPay(symbol, len(cells))})
		}
	}
	return clusters
}

func cellsWhere(match func(cell int) bool) []int {
	cells := []int{}
	for cell := range cellCount {
		if match(cell) {
			cells = append(cells, cell)
		}
	}
	return cells
}

// tidy strips float noise.
func tidy(value float64) float64 { return js.Round(value*1e6) / 1e6 }

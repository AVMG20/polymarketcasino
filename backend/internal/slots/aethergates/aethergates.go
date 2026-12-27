// Package aethergates plays "Aethergates" (shared/slots/aethergates): a 6×5
// tumble slot that pays 8+ of a symbol anywhere.
//
// Winners are cleared and the board tumbles until a drop has no win. Relics show
// a multiplier; a win anywhere sweeps every relic on the board into the meter,
// and the sequence pays × the meter when the tumbles end. 3 scatters start 10
// free spins, 4+ start 12: relics land more often and roll bigger there and the
// meter never resets. 3+ scatters on a free spin add 8 spins once, and scatters
// stop landing after that. Amounts are × bet and keep their float noise; only the
// payout is rounded.
package aethergates

import (
	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols     = 6
	rows     = 5
	minMatch = 8

	scatterTrigger      = 3
	scatterTriggerSuper = 4
	freeSpins           = 10
	freeSpinsSuper      = 12
	retriggerSpins      = 8
	maxWin              = 10_000
	// maxTumbles bounds one sequence; it is never near.
	maxTumbles = 64
)

// Feature is a feature buy, or the dearer spin on which scatters land about twice as often (bonusChance).
type Feature string

const (
	buyFreeSpins Feature = "buyFreeSpins"
	superBonus   Feature = "superBonus"
	bonusChance  Feature = "bonusChance"
)

// featureCost is × bet; stakes round up to 0.0001 coin.
var featureCost = map[Feature]float64{buyFreeSpins: 42.5, superBonus: 58.5, bonusChance: 3.56}

// Symbol is what a cell shows.
type Symbol string

const (
	scatter Symbol = "scatter"
	relic   Symbol = "multiplier"
)

// Grid is [col][row], row 0 at the top.
type Grid [cols][rows]Symbol

// countBrackets is the smallest count of each pay column.
var countBrackets = [...]int{8, 10, 12, 15, 20, 25, 30}

// paySymbols pays are × bet before payScale.
var paySymbols = [...]struct {
	symbol Symbol
	weight float64
	pays   [len(countBrackets)]float64
}{
	{"coin", 54, [...]float64{0.20, 0.30, 0.45, 0.70, 1.5, 3.0, 6.0}},
	{"ring", 48, [...]float64{0.25, 0.40, 0.60, 1.0, 2.0, 4.0, 8.0}},
	{"chalice", 42, [...]float64{0.30, 0.50, 0.80, 1.3, 2.6, 5.5, 11}},
	{"laurel", 35, [...]float64{0.40, 0.65, 1.0, 1.7, 3.5, 7.5, 15}},
	{"lyre", 28, [...]float64{0.60, 1.0, 1.6, 2.6, 5.5, 12, 24}},
	{"helm", 21, [...]float64{0.90, 1.5, 2.4, 4.0, 8.5, 18, 36}},
	{"sun", 14, [...]float64{1.5, 2.5, 4.0, 6.5, 14, 30, 60}},
	{"star", 8, [...]float64{2.5, 4.2, 6.8, 11, 24, 50, 100}},
}

// payScale scales every pay alike.
const payScale = 0.401

// Variables, not constants: Go multiplies constants exactly, JavaScript rounds after every step.
var (
	scatterWeight       = 3.78
	bonusScatterWeight  = 1.5
	chanceScatterScale  = 2.15
	chanceScatterWeight = float64(scatterWeight * chanceScatterScale)
	baseRelics          = relics{3.2, baseRelicValues}
	bonusRelics         = relics{9, bonusRelicValues}
	noScatters          = 0.0
)

// relics is how often relics land and what they are worth.
type relics struct {
	weight float64
	values []rng.Weight[float64]
}

// Small and capped low in the base game, a long thin tail in the bonus.
var (
	baseRelicValues = []rng.Weight[float64]{
		{Key: 2, Weight: 100}, {Key: 3, Weight: 70}, {Key: 4, Weight: 50}, {Key: 5, Weight: 34},
		{Key: 6, Weight: 22}, {Key: 8, Weight: 14}, {Key: 10, Weight: 8}, {Key: 15, Weight: 4},
	}
	bonusRelicValues = []rng.Weight[float64]{
		{Key: 2, Weight: 90}, {Key: 3, Weight: 66}, {Key: 4, Weight: 48}, {Key: 5, Weight: 34}, {Key: 6, Weight: 24}, {Key: 8, Weight: 16},
		{Key: 10, Weight: 10}, {Key: 15, Weight: 6}, {Key: 20, Weight: 3.4}, {Key: 25, Weight: 2}, {Key: 30, Weight: 1.1}, {Key: 40, Weight: 0.55},
		{Key: 50, Weight: 0.22}, {Key: 75, Weight: 0.07}, {Key: 100, Weight: 0.02}, {Key: 150, Weight: 0.006}, {Key: 250, Weight: 0.0015}, {Key: 500, Weight: 0.0003},
	}
)

// Cell is a place on the grid.
type Cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

// Relic is a relic on the board.
type Relic struct {
	Cell
	Value float64 `json:"value"`
}

// WinGroup is every cell of a winning symbol.
type WinGroup struct {
	Symbol Symbol `json:"symbol"`
	Cells  []Cell `json:"cells"`
	Count  int    `json:"count"`
	// PayMult is × bet, before the meter.
	PayMult float64 `json:"payMult"`
}

// Step is one winning drop.
type Step struct {
	// Grid is the board at the start of the step.
	Grid     Grid       `json:"grid"`
	Wins     []WinGroup `json:"wins"`
	WinCells []Cell     `json:"winCells"`
	// Multipliers are the relics about to fly into the meter: all on the board.
	Multipliers []Relic `json:"multipliers"`
	MeterBefore float64 `json:"meterBefore"`
	MeterAfter  float64 `json:"meterAfter"`
	StepPayMult float64 `json:"stepPayMult"`
}

// Sequence is a drop and its tumbles.
type Sequence struct {
	Steps []Step `json:"steps"`
	// RestGrid is the settled board, RestMults the relics left on it.
	RestGrid    Grid    `json:"restGrid"`
	RestMults   []Relic `json:"restMults"`
	MeterBefore float64 `json:"meterBefore"`
	MeterAfter  float64 `json:"meterAfter"`
	BasePayMult float64 `json:"basePayMult"`
	// WinMult is BasePayMult × the meter (at least 1).
	WinMult float64 `json:"winMult"`
}

// FreeSpin is one spin of the bonus.
type FreeSpin struct {
	Round        int      `json:"round"`
	Sequence     Sequence `json:"sequence"`
	SpinWinMult  float64  `json:"spinWinMult"`
	ScatterCount int      `json:"scatterCount"`
	Retriggered  bool     `json:"retriggered"`
}

// Bonus is the free spins.
type Bonus struct {
	Spins        []FreeSpin `json:"spins"`
	FinalMeter   float64    `json:"finalMeter"`
	BonusWinMult float64    `json:"bonusWinMult"`
	Retriggers   int        `json:"retriggers"`
	TotalSpins   int        `json:"totalSpins"`
}

// Result is what the client replays.
type Result struct {
	Feature *Feature `json:"feature"`
	// Grid is the first drop, or a bought bonus's dressing (it pays nothing).
	Grid           Grid     `json:"grid"`
	GridMults      []Relic  `json:"gridMults"`
	ScatterCells   []Cell   `json:"scatterCells"`
	ScatterCount   int      `json:"scatterCount"`
	Base           Sequence `json:"base"`
	BonusTriggered bool     `json:"bonusTriggered"`
	// BonusTier is normal or super.
	BonusTier *string `json:"bonusTier"`
	Bonus     *Bonus  `json:"bonus"`
	// The wins are after the cap.
	BaseWinMult  float64 `json:"baseWinMult"`
	BonusWinMult float64 `json:"bonusWinMult"`
	TotalWinMult float64 `json:"totalWinMult"`
	Capped       bool    `json:"capped"`
}

type summary struct {
	Bet     float64  `json:"bet"`
	Feature *Feature `json:"feature"`
	Win     float64  `json:"win"`
	Bonus   *string  `json:"bonus"`
	Capped  bool     `json:"capped"`
}

// Play plays one round.
func Play(in play.Input) (play.Outcome, error) {
	feature, err := parseOptions(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	stake := in.Bet
	if feature != nil {
		stake = money.CostFor(in.Bet, featureCost[*feature])
	}
	result := playRound(in.Rng, feature)
	return play.Outcome{
		Stake:   stake,
		Payout:  money.PayFor(in.Bet, result.TotalWinMult),
		Result:  result,
		Summary: summary{Bet: in.Bet, Feature: feature, Win: result.TotalWinMult, Bonus: result.BonusTier, Capped: result.Capped},
	}, nil
}

// parseOptions returns the feature, nil for a paid spin.
func parseOptions(options map[string]any) (*Feature, error) {
	value := options["feature"]
	if value == nil {
		return nil, nil
	}
	name, _ := value.(string)
	feature := Feature(name)
	if _, ok := featureCost[feature]; !ok {
		return nil, apierr.Range("Unknown feature")
	}
	return &feature, nil
}

func playRound(r rng.Rng, feature *Feature) *Result {
	out := &Result{Feature: feature}
	var b board
	scatters, meter := 0, 0.0
	if feature != nil && *feature != bonusChance {
		b = drop(r, noScatters, baseRelics)
		scatters = scatterTrigger
		if *feature == superBonus {
			scatters = scatterTriggerSuper
		}
		forceScatters(r, &b, scatters)
		out.Base = Sequence{Steps: []Step{}, RestGrid: b.grid, RestMults: b.relics()}
	} else {
		weight := scatterWeight
		if feature != nil {
			weight = chanceScatterWeight
		}
		b = drop(r, weight, baseRelics)
		out.Base = runSequence(r, b, 0, baseRelics)
		scatters = len(findScatters(&b.grid))
		// The spin's meter carries into the bonus.
		meter = out.Base.MeterAfter
	}
	total := out.Base.WinMult
	if scatters >= scatterTrigger {
		tier, spins := "normal", freeSpins
		if scatters >= scatterTriggerSuper {
			tier, spins = "super", freeSpinsSuper
		}
		out.Bonus = runBonus(r, meter, spins)
		out.BonusTriggered, out.BonusTier = true, &tier
		total += out.Bonus.BonusWinMult
	}

	out.Grid, out.GridMults = b.grid, b.relics()
	out.ScatterCells = findScatters(&b.grid)
	out.ScatterCount = len(out.ScatterCells)
	out.Capped = total >= maxWin
	out.TotalWinMult = min(maxWin, total)
	out.BaseWinMult = min(out.Base.WinMult, out.TotalWinMult)
	out.BonusWinMult = out.TotalWinMult - out.BaseWinMult
	return out
}

func runBonus(r rng.Rng, meter float64, spins int) *Bonus {
	out := &Bonus{Spins: make([]FreeSpin, 0, spins)}
	for round := 1; round <= spins; round++ {
		// After the one retrigger, scatters stop landing.
		weight := bonusScatterWeight
		if out.Retriggers > 0 {
			weight = noScatters
		}
		b := drop(r, weight, bonusRelics)
		sequence := runSequence(r, b, meter, bonusRelics)
		meter = sequence.MeterAfter
		out.BonusWinMult += sequence.WinMult

		scatters := len(findScatters(&b.grid))
		retriggered := scatters >= scatterTrigger
		if retriggered {
			spins += retriggerSpins
			out.Retriggers++
		}
		out.Spins = append(out.Spins, FreeSpin{Round: round, Sequence: sequence, SpinWinMult: sequence.WinMult, ScatterCount: scatters, Retriggered: retriggered})
	}
	out.FinalMeter = meter
	out.TotalSpins = len(out.Spins)
	return out
}

func runSequence(r rng.Rng, b board, meter float64, kind relics) Sequence {
	out := Sequence{Steps: []Step{}, MeterBefore: meter}
	for len(out.Steps) < maxTumbles {
		wins := findWins(&b.grid)
		if len(wins) == 0 {
			break
		}
		step := Step{Grid: b.grid, Wins: wins, Multipliers: b.relics(), MeterBefore: meter}
		var clear [cols][rows]bool
		for _, w := range wins {
			step.StepPayMult += w.PayMult
			step.WinCells = append(step.WinCells, w.Cells...)
		}
		for _, c := range step.WinCells {
			clear[c.Col][c.Row] = true
		}
		// A win anywhere sweeps every relic on the board into the meter.
		for _, m := range step.Multipliers {
			meter += m.Value
			clear[m.Col][m.Row] = true
		}
		step.MeterAfter = meter
		out.BasePayMult += step.StepPayMult
		out.Steps = append(out.Steps, step)
		b = tumble(r, &b, &clear, kind)
	}
	out.RestGrid, out.RestMults, out.MeterAfter = b.grid, b.relics(), meter
	if out.BasePayMult > 0 {
		out.WinMult = float64(out.BasePayMult * max(1, meter))
	}
	return out
}

// findWins is every pay symbol with 8 or more anywhere on the grid. Relics never substitute.
func findWins(grid *Grid) []WinGroup {
	var wins []WinGroup
	for i := range paySymbols {
		entry := &paySymbols[i]
		cells := cellsOf(grid, entry.symbol)
		if len(cells) < minMatch {
			continue
		}
		pay := 0.0
		for j, least := range countBrackets {
			if len(cells) >= least {
				pay = entry.pays[j]
			}
		}
		wins = append(wins, WinGroup{Symbol: entry.symbol, Cells: cells, Count: len(cells), PayMult: float64(pay * payScale)})
	}
	return wins
}

func findScatters(grid *Grid) []Cell { return cellsOf(grid, scatter) }

func cellsOf(grid *Grid, symbol Symbol) []Cell {
	cells := []Cell{}
	for col := range grid {
		for row, s := range grid[col] {
			if s == symbol {
				cells = append(cells, Cell{col, row})
			}
		}
	}
	return cells
}

// board is a grid with the value of its relics (0 where there is none).
type board struct {
	grid   Grid
	values [cols][rows]float64
}

func (b *board) relics() []Relic {
	list := []Relic{}
	for col := range b.values {
		for row, value := range b.values[col] {
			if value != 0 {
				list = append(list, Relic{Cell{col, row}, value})
			}
		}
	}
	return list
}

// draw lands a new symbol on a cell.
func (b *board) draw(r rng.Rng, col, row int, scatters float64, kind relics) {
	symbol := drawSymbol(r, scatters, kind.weight)
	b.grid[col][row] = symbol
	if symbol == relic {
		b.values[col][row] = rng.WeightedPick(r, kind.values)
	}
}

func drop(r rng.Rng, scatters float64, kind relics) (b board) {
	for col := range cols {
		for row := range rows {
			b.draw(r, col, row, scatters, kind)
		}
	}
	return b
}

// tumble clears cells, packs the rest to the bottom and refills the top, never with scatters.
func tumble(r rng.Rng, b *board, clear *[cols][rows]bool, kind relics) (next board) {
	for col := range cols {
		to := rows
		for row := rows - 1; row >= 0; row-- {
			if !clear[col][row] {
				to--
				next.grid[col][to] = b.grid[col][row]
				next.values[col][to] = b.values[col][row]
			}
		}
		for row := range to {
			next.draw(r, col, row, noScatters, kind)
		}
	}
	return next
}

// forceScatters puts scatters on count different cells: a bought bonus's dressing.
func forceScatters(r rng.Rng, b *board, count int) {
	cells := make([]int, cols*rows)
	for i := range cells {
		cells[i] = i
	}
	for _, cell := range rng.Sample(r, cells, count) {
		b.grid[cell/rows][cell%rows] = scatter
		b.values[cell/rows][cell%rows] = 0
	}
}

func drawSymbol(r rng.Rng, scatters, relicWeight float64) Symbol {
	total := 0.0
	for i := range paySymbols {
		total += paySymbols[i].weight
	}
	total += relicWeight
	total += scatters
	roll := float64(r.Next() * total)
	for i := range paySymbols {
		roll -= paySymbols[i].weight
		if roll < 0 {
			return paySymbols[i].symbol
		}
	}
	roll -= relicWeight
	// Rounding can leave roll a hair above 0: never a scatter where none can land.
	if roll < 0 || scatters <= 0 {
		return relic
	}
	return scatter
}

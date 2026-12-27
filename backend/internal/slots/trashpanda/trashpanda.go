// Package trashpanda plays "Trash Panda Heist" (shared/slots/trashpanda): a 5×4
// slot of 1024 ways, 3+ adjacent reels from the left, wilds on reels 2-5.
//
// 3+ safes start the Night Heist: free spins on which every wild carries a
// multiplier and sticks until the end; a way pays × the sum of its wilds. 3+
// dumpsters open the Dumpster Dive (dive.go), whose golden key also awards free
// spins. Amounts are in coins for the bet, kept to 0.0001.
package trashpanda

import (
	"math"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols       = 5
	rows       = 4
	maxWinMult = 10_000

	freeSpinsTrigger = 3
	retriggerSpins   = 5
	// maxFreeSpins stops the retriggers, so a feature can't run forever.
	maxFreeSpins = 60

	freeSpinsCost = 110
	diveCost      = 21.75
)

// Feature is a feature buy.
type Feature string

const (
	buyFreeSpins Feature = "buyFreeSpins"
	buyDive      Feature = "buyDive"
)

// Symbol is what a cell shows.
type Symbol string

const (
	wild Symbol = "wild"
	safe Symbol = "safe"
	bin  Symbol = "bin"
)

// Grid is [col][row], row 0 at the top.
type Grid [cols][rows]Symbol

// paytable is × bet per way for 3, 4 and 5 reels.
var paytable = []struct {
	symbol Symbol
	pays   [3]float64
}{
	{"fish", [3]float64{0.1, 0.2, 0.5}},
	{"banana", [3]float64{0.1, 0.2, 0.5}},
	{"can", [3]float64{0.1, 0.2, 0.5}},
	{"apple", [3]float64{0.1, 0.2, 0.5}},
	{"pizza", [3]float64{0.2, 0.3, 0.8}},
	{"donut", [3]float64{0.2, 0.4, 1}},
	{"cash", [3]float64{0.4, 0.8, 2}},
	{"bag", [3]float64{0.5, 1.2, 3}},
	{"gem", [3]float64{0.8, 2, 5}},
	{"boss", [3]float64{1.2, 3, 10}},
}

// Wild comes last and only on reels 2-5 (see newReels).
var (
	baseWeights = []rng.Weight[Symbol]{
		{Key: "fish", Weight: 170}, {Key: "banana", Weight: 170}, {Key: "can", Weight: 170}, {Key: "apple", Weight: 170},
		{Key: "pizza", Weight: 150}, {Key: "donut", Weight: 140}, {Key: "cash", Weight: 90}, {Key: "bag", Weight: 70},
		{Key: "gem", Weight: 52}, {Key: "boss", Weight: 38}, {Key: safe, Weight: 20.9}, {Key: bin, Weight: 27.5}, {Key: wild, Weight: 12},
	}
	// Free spins have no fish, banana peels or dumpsters.
	freeSpinWeights = []rng.Weight[Symbol]{
		{Key: "can", Weight: 170}, {Key: "apple", Weight: 170},
		{Key: "pizza", Weight: 150}, {Key: "donut", Weight: 140}, {Key: "cash", Weight: 90}, {Key: "bag", Weight: 70},
		{Key: "gem", Weight: 52}, {Key: "boss", Weight: 38}, {Key: safe, Weight: 17}, {Key: wild, Weight: 15.3},
	}

	baseReels = newReels(baseWeights)
	// plainReels are what a feature buy forces its scatters onto.
	plainReels    = newReels(baseWeights, safe, bin)
	freeSpinReels = newReels(freeSpinWeights)

	wildMults = newTable([]rng.Weight[float64]{{Key: 2, Weight: 62}, {Key: 3, Weight: 26}, {Key: 5, Weight: 10}, {Key: 10, Weight: 2}})
)

// table draws by cumulative weight. Its float rounding differs from
// rng.WeightedPick, so the two are not interchangeable.
type table[T any] struct {
	items []T
	cum   []float64
}

func newTable[T any](weights []rng.Weight[T]) table[T] {
	var t table[T]
	total := 0.0
	for _, w := range weights {
		total += w.Weight
		t.items = append(t.items, w.Key)
		t.cum = append(t.cum, total)
	}
	return t
}

func (t table[T]) pick(r rng.Rng) T {
	last := len(t.cum) - 1
	roll := r.Next() * t.cum[last]
	for i, c := range t.cum {
		if roll < c {
			return t.items[i]
		}
	}
	return t.items[last]
}

type reels [cols]table[Symbol]

func newReels(weights []rng.Weight[Symbol], exclude ...Symbol) (out reels) {
	for col := range out {
		var kept []rng.Weight[Symbol]
		for _, w := range weights {
			if slices.Contains(exclude, w.Key) || (col == 0 && w.Key == wild) {
				continue
			}
			kept = append(kept, w)
		}
		out[col] = newTable(kept)
	}
	return out
}

func (t *reels) draw(r rng.Rng) (grid Grid) {
	for col := range grid {
		for row := range grid[col] {
			grid[col][row] = t[col].pick(r)
		}
	}
	return grid
}

// Cell is a place on the grid.
type Cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

// WayWin is every way of one symbol.
type WayWin struct {
	Symbol Symbol `json:"symbol"`
	// Length is the number of reels (3-5).
	Length int `json:"length"`
	Ways   int `json:"ways"`
	// Weight is the ways summed with their wild multipliers.
	Weight float64 `json:"weight"`
	Amount float64 `json:"amount"`
	Cells  []Cell  `json:"cells"`
}

// StickyWild is a wild that stays for the rest of the free spins.
type StickyWild struct {
	Col  int     `json:"col"`
	Row  int     `json:"row"`
	Mult float64 `json:"mult"`
}

// FreeSpin is one spin of the Night Heist.
type FreeSpin struct {
	Index int `json:"index"`
	// Grid has every sticky wild in place.
	Grid Grid `json:"grid"`
	// NewWilds landed this spin and are part of Sticky.
	NewWilds []StickyWild `json:"newWilds"`
	Sticky   []StickyWild `json:"sticky"`
	Wins     []WayWin     `json:"wins"`
	Win      float64      `json:"win"`
	Scatters []Cell       `json:"scatters"`
	// Retrigger is the spins this spin's scatters added.
	Retrigger    int     `json:"retrigger"`
	TotalSpins   int     `json:"totalSpins"`
	RunningTotal float64 `json:"runningTotal"`
}

// FreeSpins is the Night Heist.
type FreeSpins struct {
	// Source is scatter, key or buy.
	Source  string     `json:"source"`
	Awarded int        `json:"awarded"`
	Spins   []FreeSpin `json:"spins"`
	Total   float64    `json:"total"`
	// Capped: the max win was hit and the feature stopped early.
	Capped bool `json:"capped"`
}

// Result is what the client replays.
type Result struct {
	Bet             float64    `json:"bet"`
	Cost            float64    `json:"cost"`
	Feature         *Feature   `json:"feature"`
	Grid            Grid       `json:"grid"`
	Wins            []WayWin   `json:"wins"`
	Scatters        []Cell     `json:"scatters"`
	Bins            []Cell     `json:"bins"`
	BasePayout      float64    `json:"basePayout"`
	Dive            *Dive      `json:"dive"`
	DivePayout      float64    `json:"divePayout"`
	FreeSpins       *FreeSpins `json:"freeSpins"`
	FreeSpinsPayout float64    `json:"freeSpinsPayout"`
	BonusTriggered  bool       `json:"bonusTriggered"`
	Payout          float64    `json:"payout"`
	// Win is the round's win in × bet, after the cap.
	Win    float64 `json:"win"`
	Won    bool    `json:"won"`
	MaxWin float64 `json:"maxWin"`
	Capped bool    `json:"capped"`
}

type summary struct {
	Bet       float64  `json:"bet"`
	Feature   *Feature `json:"feature"`
	Win       float64  `json:"win"`
	Dive      bool     `json:"dive"`
	FreeSpins int      `json:"freeSpins"`
	Capped    bool     `json:"capped"`
}

// Play plays one round.
func Play(in play.Input) (play.Outcome, error) {
	feature, err := parseOptions(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	if !(in.Bet > 0) || math.IsInf(in.Bet, 0) {
		return play.Outcome{}, apierr.Range("Invalid bet amount")
	}
	result := spin(in.Rng, in.Bet, feature)
	spins := 0
	if result.FreeSpins != nil {
		spins = len(result.FreeSpins.Spins)
	}
	return play.Outcome{
		Stake:   result.Cost,
		Payout:  result.Payout,
		Result:  result,
		Summary: summary{Bet: in.Bet, Feature: feature, Win: result.Win, Dive: result.Dive != nil, FreeSpins: spins, Capped: result.Capped},
	}, nil
}

// parseOptions returns the bought feature, nil for a paid spin.
func parseOptions(options map[string]any) (*Feature, error) {
	unknown := ""
	for name := range options {
		if name != "feature" && (unknown == "" || name < unknown) {
			unknown = name
		}
	}
	if unknown != "" {
		return nil, apierr.Rangef("Unknown option %s", unknown)
	}
	value, given := options["feature"]
	if !given {
		return nil, nil
	}
	name, _ := value.(string)
	switch feature := Feature(name); feature {
	case buyFreeSpins, buyDive:
		return &feature, nil
	}
	return nil, apierr.Range("feature is buyFreeSpins, buyDive or nothing")
}

func stake(bet float64, feature *Feature) float64 {
	switch {
	case feature == nil:
		return bet
	case *feature == buyDive:
		return money.CostFor(bet, diveCost)
	}
	return money.CostFor(bet, freeSpinsCost)
}

func spin(r rng.Rng, bet float64, feature *Feature) *Result {
	maxWin := float64(bet * maxWinMult)
	cost := stake(bet, feature)

	var grid Grid
	if feature != nil {
		grid = forcedGrid(r, *feature)
	} else {
		grid = baseReels.draw(r)
	}
	wins := evalWays(&grid, bet, nil)
	scatters := cellsOf(&grid, safe)
	bins := cellsOf(&grid, bin)
	base := min(maxWin, round4(sumAmounts(wins)))

	var dive *Dive
	divePayout := 0.0
	if len(bins) >= diveTrigger {
		dive = runDive(r, bet)
		divePayout = round4(min(dive.Total, maxWin-base))
	}

	byScatter := len(scatters) >= freeSpinsTrigger
	byKey := dive != nil && dive.KeyFound
	var spins *FreeSpins
	spinsPayout := 0.0
	if byScatter || byKey {
		awarded, source := 0, "key"
		if byScatter {
			awarded, source = awardFor(len(scatters)), "scatter"
		}
		if byKey {
			awarded += keySpins
		}
		if feature != nil && *feature == buyFreeSpins {
			source = "buy"
		}
		if room := round4(maxWin - base - divePayout); room > 0 {
			spins = runFreeSpins(r, bet, min(awarded, maxFreeSpins), source, room)
			spinsPayout = spins.Total
		}
	}

	total := min(maxWin, round4(base+divePayout+spinsPayout))
	payout := money.RoundCoins(total)
	return &Result{
		Bet:             bet,
		Cost:            cost,
		Feature:         feature,
		Grid:            grid,
		Wins:            wins,
		Scatters:        scatters,
		Bins:            bins,
		BasePayout:      base,
		Dive:            dive,
		DivePayout:      divePayout,
		FreeSpins:       spins,
		FreeSpinsPayout: spinsPayout,
		BonusTriggered:  dive != nil || byScatter,
		Payout:          payout,
		Win:             total / bet,
		Won:             payout > cost,
		MaxWin:          maxWin,
		Capped:          total >= maxWin,
	}
}

// forcedGrid is a plain draw with three of the bought feature's symbol on different reels.
func forcedGrid(r rng.Rng, feature Feature) Grid {
	grid := plainReels.draw(r)
	symbol, count := safe, freeSpinsTrigger
	if feature == buyDive {
		symbol, count = bin, diveTrigger
	}
	order := []int{0, 1, 2, 3, 4}
	shuffle(r, order)
	for _, col := range order[:count] {
		grid[col][int(r.Next()*rows)] = symbol
	}
	return grid
}

func awardFor(scatters int) int {
	switch {
	case scatters >= 5:
		return 12
	case scatters == 4:
		return 10
	}
	return 8
}

// multipliers are the free-spin wilds' by cell, 0 where there is none.
type multipliers [cols][rows]float64

// evalWays finds the ways wins. Without mults every wild counts ×1 and a way pays once.
func evalWays(grid *Grid, bet float64, mults *multipliers) []WayWin {
	var wildCount [cols]int
	var wildSum [cols]float64
	for col := range grid {
		for row, s := range grid[col] {
			if s != wild {
				continue
			}
			wildCount[col]++
			if mults != nil {
				wildSum[col] += mults[col][row]
			}
		}
	}

	wins := []WayWin{}
	for _, entry := range paytable {
		var plain, all [cols]int // matches per reel, without and with the wilds
		length := 0
		for col := range grid {
			for _, s := range grid[col] {
				if s == entry.symbol {
					plain[col]++
				}
			}
			all[col] = plain[col] + wildCount[col]
			if all[col] == 0 {
				break
			}
			length++
		}
		if length < 3 || plain[0] == 0 {
			continue
		}

		ways := 1
		for _, n := range all[:length] {
			ways *= n
		}
		weight := float64(ways)
		if mults != nil {
			// Ways without a wild pay ×1; every wild adds its multiplier to each way that runs through it.
			weight = 1
			for _, n := range plain[:length] {
				weight *= float64(n)
			}
			for col, sum := range wildSum[:length] {
				if sum != 0 {
					weight += float64(sum * float64(ways/all[col]))
				}
			}
		}

		cells := []Cell{}
		for col := range length {
			for row, s := range grid[col] {
				if s == entry.symbol || s == wild {
					cells = append(cells, Cell{col, row})
				}
			}
		}
		wins = append(wins, WayWin{
			Symbol: entry.symbol, Length: length, Ways: ways, Weight: weight,
			Amount: round4(entry.pays[length-3] * weight * bet), Cells: cells,
		})
	}
	return wins
}

// runFreeSpins plays the Night Heist; room is what it may still pay before the max win.
func runFreeSpins(r rng.Rng, bet float64, awarded int, source string, room float64) *FreeSpins {
	out := &FreeSpins{Source: source, Awarded: awarded, Spins: make([]FreeSpin, 0, awarded)}
	var mults multipliers
	sticky := []StickyWild{} // in landing order
	totalSpins := awarded
	for i := 0; i < totalSpins && !out.Capped; i++ {
		grid := freeSpinReels.draw(r)
		newWilds := []StickyWild{}
		for col := range grid {
			for row := range grid[col] {
				if mults[col][row] != 0 {
					grid[col][row] = wild
				} else if grid[col][row] == wild {
					mults[col][row] = wildMults.pick(r)
					newWilds = append(newWilds, StickyWild{col, row, mults[col][row]})
				}
			}
		}
		sticky = append(sticky, newWilds...)

		wins := evalWays(&grid, bet, &mults)
		win := round4(sumAmounts(wins))
		if out.Total+win >= room {
			win = round4(room - out.Total)
			out.Capped = true
		}
		out.Total = round4(out.Total + win)

		scatters := cellsOf(&grid, safe)
		retrigger := 0
		if !out.Capped && len(scatters) >= freeSpinsTrigger {
			retrigger = min(retriggerSpins, maxFreeSpins-totalSpins)
			totalSpins += retrigger
		}
		out.Spins = append(out.Spins, FreeSpin{
			Index: i, Grid: grid, NewWilds: newWilds, Sticky: append([]StickyWild{}, sticky...), Wins: wins, Win: win,
			Scatters: scatters, Retrigger: retrigger, TotalSpins: totalSpins, RunningTotal: out.Total,
		})
	}
	return out
}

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

func sumAmounts(wins []WayWin) float64 {
	total := 0.0
	for _, w := range wins {
		total += w.Amount
	}
	return total
}

func shuffle[T any](r rng.Rng, items []T) {
	for i := len(items) - 1; i > 0; i-- {
		j := int(r.Next() * float64(i+1))
		items[i], items[j] = items[j], items[i]
	}
}

func round4(v float64) float64 { return js.Round(v*10000) / 10000 }

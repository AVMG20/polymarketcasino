// Package spinata plays "Spiñata Slots" (shared/slots/spinata): 5×3 reels, 53
// fixed paylines at a line bet of bet / 50, left-to-right wins of 3+ with wilds.
//
// 3+ piñatas (bonus symbols) pay at once. 3+ scatters start 12 free spins with a
// multiplier track: every wild moves it up one and it multiplies all line wins;
// every piñata on a free spin adds a prize to the pot. Amounts are in coins for
// the bet; only the payout is rounded down to 0.0001 coin.
package spinata

import (
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols           = 5
	rows           = 3
	freeSpins      = 12
	scatterTrigger = 3
	bonusTrigger   = 3
	trackStart     = 1
	trackCap       = 20
	maxWinMult     = 5000
	buyBonusCost   = 52
	// The line bet is bet / betLines. There are three more paylines than that; the RTP counts them.
	betLines = 50
)

// Feature is a feature buy.
type Feature string

const buyBonus Feature = "buyBonus"

// Symbol is what a cell shows.
type Symbol string

const (
	wild    Symbol = "wild"
	scatter Symbol = "scatter"
	bonus   Symbol = "bonus"
)

// Grid is [col][row], row 0 at the top.
type Grid [cols][rows]Symbol

var symbolWeights = []rng.Weight[Symbol]{
	{Key: "ten", Weight: 33}, {Key: "jack", Weight: 30}, {Key: "queen", Weight: 26}, {Key: "king", Weight: 22}, {Key: "ace", Weight: 18},
	{Key: "maracas", Weight: 13}, {Key: "cactus", Weight: 9}, {Key: "sombrero", Weight: 6}, {Key: "flower", Weight: 4},
	{Key: wild, Weight: 3}, {Key: scatter, Weight: 3.8}, {Key: bonus, Weight: 4},
}

// Free spins never land scatters.
var freeSpinWeights = func() []rng.Weight[Symbol] {
	var out []rng.Weight[Symbol]
	for _, w := range symbolWeights {
		if w.Key != scatter {
			out = append(out, w)
		}
	}
	return out
}()

// paytable is × the line bet for 3, 4 and 5 of a kind. The order
// decides which symbol a line of equal pays is credited to: the first.
var paytable = []struct {
	symbol Symbol
	pays   [3]float64
}{
	{"ten", [3]float64{8, 42, 165}},
	{"jack", [3]float64{8, 42, 165}},
	{"queen", [3]float64{14, 65, 245}},
	{"king", [3]float64{17, 81, 321}},
	{"ace", [3]float64{25, 120, 476}},
	{"maracas", [3]float64{32, 156, 624}},
	{"cactus", [3]float64{46, 229, 915}},
	{"sombrero", [3]float64{76, 377, 1508}},
	{"flower", [3]float64{142, 645, 3010}},
	{wild, [3]float64{442, 2210, 7350}},
}

// potPrizes are × bet, one for every piñata that lands on a free spin.
var potPrizes = []rng.Weight[float64]{{Key: 2, Weight: 45}, {Key: 3, Weight: 30}, {Key: 5, Weight: 15}, {Key: 8, Weight: 7}, {Key: 12, Weight: 3}}

var (
	scatterPay = [...]float64{3: 2, 4: 10, 5: 50}
	bonusPay   = [...]float64{3: 5, 4: 15, 5: 50}
)

// paylines holds the row on every reel.
var paylines = [...][cols]int{
	{1, 1, 1, 1, 1}, {0, 0, 0, 0, 0}, {2, 2, 2, 2, 2},
	{0, 1, 2, 1, 0}, {2, 1, 0, 1, 2},
	{0, 0, 1, 2, 2}, {2, 2, 1, 0, 0}, {0, 1, 2, 2, 2}, {2, 1, 0, 0, 0},
	{0, 1, 1, 1, 2}, {2, 1, 1, 1, 0}, {1, 0, 0, 0, 1}, {1, 2, 2, 2, 1},
	{0, 0, 1, 1, 2}, {2, 2, 1, 1, 0}, {1, 1, 0, 0, 1}, {1, 1, 2, 2, 1},
	{0, 1, 0, 1, 0}, {2, 1, 2, 1, 2}, {1, 0, 1, 0, 1}, {1, 2, 1, 2, 1},
	{0, 1, 0, 0, 1}, {2, 1, 2, 2, 1}, {1, 0, 0, 1, 2}, {1, 2, 2, 1, 0},
	{0, 0, 0, 1, 2}, {2, 2, 2, 1, 0}, {0, 1, 1, 2, 1}, {2, 1, 1, 0, 1},
	{1, 1, 2, 1, 0}, {1, 1, 0, 1, 2}, {0, 0, 1, 0, 1}, {2, 2, 1, 2, 1},
	{0, 1, 1, 0, 0}, {2, 1, 1, 2, 2}, {1, 0, 1, 1, 0}, {1, 2, 1, 1, 2},
	{0, 0, 0, 0, 1}, {2, 2, 2, 2, 1}, {1, 0, 0, 0, 0}, {1, 2, 2, 2, 2},
	{0, 0, 0, 1, 1}, {2, 2, 2, 1, 1}, {1, 1, 1, 0, 0}, {1, 1, 1, 2, 2},
	{0, 1, 0, 2, 1}, {2, 1, 2, 0, 1}, {1, 0, 1, 2, 1}, {1, 2, 1, 0, 1},
	{0, 1, 2, 0, 1}, {2, 1, 0, 2, 1}, {0, 0, 1, 2, 1}, {2, 2, 1, 0, 1},
}

// Cell is a place on the grid.
type Cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

// LineWin is the best win on one payline.
type LineWin struct {
	Line   int    `json:"line"`
	Symbol Symbol `json:"symbol"`
	Count  int    `json:"count"`
	// Pay is × the line bet.
	Pay   float64 `json:"pay"`
	Cells []Cell  `json:"cells"`
}

// FreeSpin is one free spin.
type FreeSpin struct {
	Round       int       `json:"round"`
	Grid        Grid      `json:"grid"`
	Lines       []LineWin `json:"lines"`
	WildCount   int       `json:"wildCount"`
	TrackBefore int       `json:"trackBefore"`
	TrackAfter  int       `json:"trackAfter"`
	SpinPayout  float64   `json:"spinPayout"`
	// PinataPrizes holds a prize (× bet) for each piñata that landed.
	PinataPrizes []float64 `json:"pinataPrizes"`
}

// Result is what the client replays.
type Result struct {
	Bet                 float64    `json:"bet"`
	Cost                float64    `json:"cost"`
	Grid                Grid       `json:"grid"`
	Lines               []LineWin  `json:"lines"`
	ScatterCount        int        `json:"scatterCount"`
	ScatterCells        []Cell     `json:"scatterCells"`
	BonusSymbolCount    int        `json:"bonusSymbolCount"`
	BonusSymbolCells    []Cell     `json:"bonusSymbolCells"`
	BasePayout          float64    `json:"basePayout"`
	FreeSpinsTriggered  bool       `json:"freeSpinsTriggered"`
	BonusPrizeTriggered bool       `json:"bonusPrizeTriggered"`
	FreeSpins           []FreeSpin `json:"freeSpins"` // null without free spins
	FreeSpinsPayout     float64    `json:"freeSpinsPayout"`
	PinataPotTotal      float64    `json:"pinataPotTotal"`
	BonusPrizePayout    float64    `json:"bonusPrizePayout"`
	BonusPayout         float64    `json:"bonusPayout"`
	Payout              float64    `json:"payout"`
	// Win is the round's win in × bet, after the cap.
	Win    float64 `json:"win"`
	Capped bool    `json:"capped"`
	Won    bool    `json:"won"`
	MaxWin float64 `json:"maxWin"`
}

type summary struct {
	Bet       float64  `json:"bet"`
	Feature   *Feature `json:"feature"`
	Win       float64  `json:"win"`
	FreeSpins bool     `json:"freeSpins"`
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
	stake := in.Bet
	if feature != nil {
		stake = money.CostFor(in.Bet, buyBonusCost)
	}
	result := spin(in.Rng, in.Bet, stake, feature != nil)
	return play.Outcome{
		Stake:   stake,
		Payout:  result.Payout,
		Result:  result,
		Summary: summary{Bet: in.Bet, Feature: feature, Win: result.Win, FreeSpins: result.FreeSpinsTriggered, Capped: result.Capped},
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
	if value != string(buyBonus) {
		return nil, apierr.Range("feature is buyBonus or nothing")
	}
	return new(buyBonus), nil
}

func spin(r rng.Rng, bet, cost float64, buy bool) *Result {
	grid := drop(r, symbolWeights)
	if buy {
		forceScatters(r, &grid)
	}

	lines := evalGrid(&grid)
	scatters := cellsOf(&grid, scatter)
	pinatas := cellsOf(&grid, bonus)
	base := linePayout(lines, bet, 1) + float64(scatterPay[min(len(scatters), 5)]*bet)

	var spins []FreeSpin
	spinsPayout, pot, prize := 0.0, 0.0, 0.0
	if len(scatters) >= scatterTrigger {
		spins = runFreeSpins(r, bet)
		for _, s := range spins {
			spinsPayout += s.SpinPayout
			prizes := 0.0
			for _, p := range s.PinataPrizes {
				prizes += float64(p * bet)
			}
			pot += prizes
		}
	}
	if len(pinatas) >= bonusTrigger {
		prize = float64(bonusPay[min(len(pinatas), 5)] * bet)
	}
	bonusPayout := spinsPayout + pot + prize

	maxWin := float64(bet * maxWinMult)
	total := min(base+bonusPayout, maxWin)
	payout := money.RoundCoins(total)
	return &Result{
		Bet:                 bet,
		Cost:                round4(cost),
		Grid:                grid,
		Lines:               lines,
		ScatterCount:        len(scatters),
		ScatterCells:        scatters,
		BonusSymbolCount:    len(pinatas),
		BonusSymbolCells:    pinatas,
		BasePayout:          round4(base),
		FreeSpinsTriggered:  spins != nil,
		BonusPrizeTriggered: len(pinatas) >= bonusTrigger,
		FreeSpins:           spins,
		FreeSpinsPayout:     round4(spinsPayout),
		PinataPotTotal:      round4(pot),
		BonusPrizePayout:    round4(prize),
		BonusPayout:         round4(bonusPayout),
		Payout:              payout,
		Win:                 total / bet,
		Capped:              base+bonusPayout > maxWin,
		Won:                 payout > cost,
		MaxWin:              maxWin,
	}
}

func runFreeSpins(r rng.Rng, bet float64) []FreeSpin {
	spins := make([]FreeSpin, 0, freeSpins)
	track := trackStart
	for round := 1; round <= freeSpins; round++ {
		grid := drop(r, freeSpinWeights)
		lines := evalGrid(&grid)
		wilds := len(cellsOf(&grid, wild))
		before := track
		track = min(track+wilds, trackCap)
		prizes := make([]float64, len(cellsOf(&grid, bonus)))
		for i := range prizes {
			prizes[i] = rng.WeightedPick(r, potPrizes)
		}
		spins = append(spins, FreeSpin{
			Round: round, Grid: grid, Lines: lines, WildCount: wilds, TrackBefore: before, TrackAfter: track,
			SpinPayout: linePayout(lines, bet, float64(track)), PinataPrizes: prizes,
		})
	}
	return spins
}

func drop(r rng.Rng, weights []rng.Weight[Symbol]) (grid Grid) {
	for col := range grid {
		for row := range grid[col] {
			grid[col][row] = rng.WeightedPick(r, weights)
		}
	}
	return grid
}

// forceScatters puts scatters on three different cells: what a buy lands on.
func forceScatters(r rng.Rng, grid *Grid) {
	var taken [cols][rows]bool
	for placed := 0; placed < scatterTrigger; {
		col := int(r.Next() * cols)
		row := int(r.Next() * rows)
		if !taken[col][row] {
			taken[col][row] = true
			grid[col][row] = scatter
			placed++
		}
	}
}

func evalGrid(grid *Grid) []LineWin {
	wins := []LineWin{}
	for i, line := range paylines {
		best := LineWin{Line: i}
		for _, entry := range paytable {
			count := 0
			for reel, row := range line {
				if cell := grid[reel][row]; cell != entry.symbol && cell != wild {
					break
				}
				count++
			}
			if count >= 3 && entry.pays[count-3] > best.Pay {
				best.Symbol, best.Count, best.Pay = entry.symbol, count, entry.pays[count-3]
			}
		}
		if best.Count == 0 {
			continue
		}
		best.Cells = make([]Cell, best.Count)
		for reel := range best.Cells {
			best.Cells[reel] = Cell{reel, line[reel]}
		}
		wins = append(wins, best)
	}
	return wins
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

func linePayout(lines []LineWin, bet, mult float64) float64 {
	lineBet := bet / betLines
	total := 0.0
	for _, w := range lines {
		total += float64(w.Pay * lineBet * mult)
	}
	return total
}

func round4(n float64) float64 { return js.Round(n*10000) / 10000 }

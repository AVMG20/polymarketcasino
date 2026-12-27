// Package xenoslot plays Xeno Slot (shared/slots/xenoslot): 5×3 on five fixed
// lines with a Hold & Win bonus.
//
// Three BONUS symbols start ten spins on the same board, seeded with a coin on
// every BONUS cell. Coins stick, a glover multiplies the coins around it, and a
// collector pulls in every coin on the board, then wipes it. Only collected value
// pays: coins left at the end are worth nothing. All amounts are × bet.
package xenoslot

import (
	"maps"
	"math"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols, rows   = 5, 3
	cells        = cols * rows
	maxWin       = 5000
	bonusTrigger = 3
	bonusSpins   = 10
	buyCost      = 51.5
)

type symbol string

const (
	wild  symbol = "wild"
	bonus symbol = "bonus"
)

var (
	// The same weights on every reel, BONUS last so a bought grid can leave it out.
	reel = []rng.Weight[symbol]{
		{Key: "ten", Weight: 30}, {Key: "jack", Weight: 28}, {Key: "queen", Weight: 24}, {Key: "king", Weight: 20}, {Key: "ace", Weight: 16},
		{Key: "bell", Weight: 12}, {Key: "seven", Weight: 7}, {Key: "diamond", Weight: 4}, {Key: wild, Weight: 4.25}, {Key: bonus, Weight: 5},
	}
	plainReel = reel[:len(reel)-1]

	// paytable is × line bet for 3, 4 and 5 of a kind.
	paytable = map[symbol][3]float64{
		"ten":     {5, 10, 25},
		"jack":    {5, 10, 25},
		"queen":   {8, 15, 40},
		"king":    {8, 18, 50},
		"ace":     {12, 25, 60},
		"bell":    {18, 50, 120},
		"seven":   {40, 120, 360},
		"diamond": {60, 250, 750},
		wild:      {120, 600, 2500},
	}

	// paylines hold the row on each reel: middle, top, bottom, V, ^.
	paylines = [...][cols]int{{1, 1, 1, 1, 1}, {0, 0, 0, 0, 0}, {2, 2, 2, 2, 2}, {0, 1, 2, 1, 0}, {2, 1, 0, 1, 2}}

	coinValues = []rng.Weight[float64]{
		{Key: 0.2, Weight: 0.3625}, {Key: 0.5, Weight: 0.254}, {Key: 1, Weight: 0.17}, {Key: 2, Weight: 0.1},
		{Key: 5, Weight: 0.06}, {Key: 10, Weight: 0.0305}, {Key: 25, Weight: 0.02}, {Key: 50, Weight: 0.003},
	}
	gloverMults = []rng.Weight[float64]{{Key: 2, Weight: 0.7}, {Key: 5, Weight: 0.24}, {Key: 10, Weight: 0.06}}
)

// Hold & Win odds per free cell and spin. Variables, not constants: Go would
// compute with constants exactly where JavaScript rounds.
var (
	coinEmpty       = 0.22 // on an empty board; it tapers as the board fills
	coinFull        = 0.06
	collectorChance = 0.028
	gloverChance    = 0.028
)

type cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

type lineWin struct {
	Line   int     `json:"line"`
	Symbol symbol  `json:"symbol"`
	Count  int     `json:"count"`
	Cells  []cell  `json:"cells"`
	Win    float64 `json:"win"`
}

type coin struct {
	Cell  cell    `json:"cell"`
	Value float64 `json:"value"`
}

type collector struct {
	Cell      cell    `json:"cell"`
	Collected float64 `json:"collected"`
}

type upgrade struct {
	Cell cell    `json:"cell"`
	From float64 `json:"from"`
	To   float64 `json:"to"`
}

type glover struct {
	Cell     cell      `json:"cell"`
	Mult     float64   `json:"mult"`
	Upgrades []upgrade `json:"upgrades"`
}

type wave struct {
	Round          int         `json:"round"`
	Spinning       []cell      `json:"spinning"` // the free cells
	Coins          []coin      `json:"coins"`
	Glovers        []glover    `json:"glovers"`
	Collectors     []collector `json:"collectors"`
	CollectedCoins []coin      `json:"collectedCoins"`
	Collected      float64     `json:"collected"`
	Cleared        bool        `json:"cleared"`
	SpinsLeft      int         `json:"spinsLeft"`
	Board          []coin      `json:"board"` // once the wave resolved
}

type holdAndWin struct {
	Seed  []coin  `json:"seed"`
	Waves []wave  `json:"waves"`
	Win   float64 `json:"win"` // before the cap
}

type result struct {
	Buy        bool        `json:"buy"`
	Grid       [][]symbol  `json:"grid"`
	Lines      []lineWin   `json:"lines"`
	BaseWin    float64     `json:"baseWin"`
	BonusCells []cell      `json:"bonusCells"`
	Bonus      *holdAndWin `json:"bonus"`
	Win        float64     `json:"win"`
	Capped     bool        `json:"capped"`
}

type summary struct {
	Bet    float64 `json:"bet"`
	Buy    bool    `json:"buy"`
	Win    float64 `json:"win"`
	Bonus  bool    `json:"bonus"`
	Capped bool    `json:"capped"`
}

// Play is one round; { buy: true } starts the bonus with exactly three seeds.
func Play(in play.Input) (play.Outcome, error) {
	buy, err := parseBuy(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	res := playRound(in.Rng, buy)
	stake := in.Bet
	if buy {
		stake = money.CostFor(in.Bet, buyCost)
	}
	return play.Outcome{
		Stake:   stake,
		Payout:  money.PayFor(in.Bet, res.Win),
		Result:  res,
		Summary: summary{Bet: in.Bet, Buy: buy, Win: res.Win, Bonus: res.Bonus != nil, Capped: res.Capped},
	}, nil
}

func parseBuy(options map[string]any) (bool, error) {
	for _, name := range slices.Sorted(maps.Keys(options)) {
		if name != "buy" {
			return false, apierr.Range("Unknown option " + name)
		}
	}
	value, given := options["buy"]
	buy, ok := value.(bool)
	if given && !ok {
		return false, apierr.Range("buy is true or false")
	}
	return buy, nil
}

func playRound(r rng.Rng, buy bool) result {
	res := result{Buy: buy, Lines: []lineWin{}}
	if buy {
		// No stray BONUS symbols, then exactly three.
		res.Grid = drawGrid(r, plainReel)
		res.BonusCells = make([]cell, bonusTrigger)
		pool := allCells()
		for i := range res.BonusCells {
			at := rng.Int(r, 0, len(pool)-1)
			c := pool[at]
			pool = slices.Delete(pool, at, at+1)
			res.Grid[c.Col][c.Row] = bonus
			res.BonusCells[i] = c
		}
	} else {
		res.Grid = drawGrid(r, reel)
		for i := range paylines {
			if win, ok := evaluateLine(res.Grid, i); ok {
				res.Lines = append(res.Lines, win)
				res.BaseWin += win.Win
			}
		}
		res.BonusCells = slices.DeleteFunc(allCells(), func(c cell) bool { return res.Grid[c.Col][c.Row] != bonus })
	}
	total := res.BaseWin
	if len(res.BonusCells) >= bonusTrigger {
		res.Bonus = runBonus(r, res.BonusCells)
		total += res.Bonus.Win
	}
	res.Capped = total >= maxWin
	res.Win = math.Min(maxWin, total)
	return res
}

func drawGrid(r rng.Rng, weights []rng.Weight[symbol]) [][]symbol {
	grid := make([][]symbol, cols)
	for col := range grid {
		grid[col] = make([]symbol, rows)
		for row := range grid[col] {
			grid[col][row] = rng.WeightedPick(r, weights)
		}
	}
	return grid
}

func allCells() []cell {
	out := make([]cell, 0, cells)
	for col := range cols {
		for row := range rows {
			out = append(out, cell{col, row})
		}
	}
	return out
}

// evaluateLine is the better of a line's wild-only and symbol reading.
func evaluateLine(grid [][]symbol, line int) (lineWin, bool) {
	var symbols [cols]symbol
	first := wild // the first symbol that is not a wild
	for col, row := range paylines[line] {
		symbols[col] = grid[col][row]
		if first == wild {
			first = symbols[col]
		}
	}
	read := func(s symbol) (lineWin, bool) {
		var at []cell
		for col, on := range symbols {
			if on != s && on != wild {
				break
			}
			at = append(at, cell{col, paylines[line][col]})
		}
		if len(at) < 3 {
			return lineWin{}, false
		}
		return lineWin{Line: line, Symbol: s, Count: len(at), Cells: at, Win: paytable[s][len(at)-3] / float64(len(paylines))}, true
	}
	best, ok := read(wild)
	if first != wild && first != bonus {
		if own, wins := read(first); wins && (!ok || own.Win > best.Win) {
			return own, true
		}
	}
	return best, ok
}

// runBonus plays the Hold & Win from its seed cells. The board keeps its coins in the order they landed.
func runBonus(r rng.Rng, seedCells []cell) *holdAndWin {
	hw := &holdAndWin{Waves: make([]wave, 0, bonusSpins)}
	for _, c := range seedCells {
		hw.Seed = append(hw.Seed, coin{c, rng.WeightedPick(r, coinValues)})
	}
	board := slices.Clone(hw.Seed)
	coinAt := func(c cell) int { return slices.IndexFunc(board, func(on coin) bool { return on.Cell == c }) }

	for round := 1; round <= bonusSpins; round++ {
		w := wave{
			Round:     round,
			Spinning:  slices.DeleteFunc(allCells(), func(c cell) bool { return coinAt(c) >= 0 }),
			SpinsLeft: bonusSpins - round,
			Coins:     []coin{}, Glovers: []glover{}, Collectors: []collector{}, CollectedCoins: []coin{},
		}
		full := math.Min(float64(len(board))/(cells-1), 1)
		pCoin := coinEmpty - float64((coinEmpty-coinFull)*full)
		for _, c := range w.Spinning {
			switch roll := r.Next(); {
			case roll < pCoin:
				w.Coins = append(w.Coins, coin{c, rng.WeightedPick(r, coinValues)})
			case roll < pCoin+collectorChance:
				w.Collectors = append(w.Collectors, collector{Cell: c})
			case roll < pCoin+collectorChance+gloverChance:
				w.Glovers = append(w.Glovers, glover{Cell: c, Mult: rng.WeightedPick(r, gloverMults), Upgrades: []upgrade{}})
			}
		}

		// Keep one cell free so a glover or collector can still land, unless a
		// collector is about to wipe the board anyway.
		if len(w.Collectors) == 0 && len(w.Coins) > 0 && len(board)+len(w.Coins) >= cells {
			w.Coins = w.Coins[:len(w.Coins)-1]
		}
		board = append(board, w.Coins...)

		// Glovers resolve after the coins lock; a coin next to two is boosted twice.
		for i := range w.Glovers {
			g := &w.Glovers[i]
			for _, c := range neighbours(g.Cell) {
				if at := coinAt(c); at >= 0 {
					from := board[at].Value
					board[at].Value = float64(from * g.Mult)
					g.Upgrades = append(g.Upgrades, upgrade{c, from, board[at].Value})
				}
			}
		}

		if len(w.Collectors) > 0 {
			w.Cleared = true
			w.CollectedCoins = board
			sum := 0.0
			for _, c := range board {
				sum += c.Value
			}
			for i := range w.Collectors {
				w.Collectors[i].Collected = sum
			}
			w.Collected = float64(sum * float64(len(w.Collectors)))
			hw.Win += w.Collected
			board = []coin{}
		}
		w.Board = slices.Clone(board)
		hw.Waves = append(hw.Waves, w)
	}
	return hw
}

func neighbours(c cell) []cell {
	out := make([]cell, 0, 8)
	for col := max(0, c.Col-1); col <= min(cols-1, c.Col+1); col++ {
		for row := max(0, c.Row-1); row <= min(rows-1, c.Row+1); row++ {
			if n := (cell{col, row}); n != c {
				out = append(out, n)
			}
		}
	}
	return out
}

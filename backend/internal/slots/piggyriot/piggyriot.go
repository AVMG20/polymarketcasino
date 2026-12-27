// Package piggyriot plays Piggy Riot (shared/slots/piggyriot): 5×3 reels, 243 ways,
// and three piggy banks on top of the frame.
//
// Red, blue and gold coins fly into the pig of their colour, and each has a fixed
// chance to burst it, whatever the pig looks like. A burst can shock the other pigs
// into bursting too, and starts one hold & spin with the powers of every pig that
// burst (hold.go). A spin with no win and no coin can annoy a pig into a tantrum
// that always ends in a win. All amounts are × bet.
package piggyriot

import (
	"maps"
	"math"
	"slices"
	"strings"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols, rows = 5, 3
	maxWin     = 10_000

	burstChance   = 1.0 / 96 // the same for every coin, always
	panicChance   = 0.1
	tantrumChance = 1.0 / 27
	// puffTries bounds how often blue blows again until something connects.
	puffTries = 60

	buyRiot = "riot"
)

type symbol string

const (
	wild symbol = "wild"
	red  symbol = "red"
	blue symbol = "blue"
	gold symbol = "gold"
)

func (s symbol) isCoin() bool { return s == red || s == blue || s == gold }

// pigs in their order on the shelf.
var pigs = []symbol{red, blue, gold}

// paytable is what one way pays for 3, 4 and 5 reels.
var paytable = [...]struct {
	symbol symbol
	pays   [3]float64
}{
	{"mallet", [3]float64{0.8, 2.5, 10}},
	{"vault", [3]float64{0.5, 1.5, 5}},
	{"sack", [3]float64{0.4, 1, 3}},
	{"apple", [3]float64{0.3, 0.8, 2}},
	{"ace", [3]float64{0.15, 0.4, 1}},
	{"king", [3]float64{0.1, 0.3, 0.8}},
	{"queen", [3]float64{0.1, 0.2, 0.6}},
	{"jack", [3]float64{0.05, 0.15, 0.5}},
}

// reels, top to bottom, looping. Wilds sit on the middle three; each colour has a coin on three reels.
var reels = func() (out [cols][]symbol) {
	letters := map[rune]symbol{
		'W': wild, 'M': "mallet", 'V': "vault", 'S': "sack", 'C': "apple", 'A': "ace", 'K': "king", 'Q': "queen", 'J': "jack", 'r': red, 'b': blue, 'g': gold,
	}
	for i, strip := range [cols]string{
		"JSSKMVVAJCCAQAJQJQKASgKJCVASJQrQKQAKMMC",
		"CSVVCJQKQJrAJWMAKQVJCJQKbQSSAKSCCAQKAMM",
		"JQCASKQKJVAKQAKCCVVJWWKgQCJSASSAJQMMMKJb",
		"AQKJrJQMMQKVVQbQACCASSKJWSQWKAJKMJVVCCAJ",
		"MMMJKCCAVKJAKAKQSSSAQSJQKVVJQACCQKAJKgJ",
	} {
		for _, letter := range strip {
			out[i] = append(out[i], letters[letter])
		}
	}
	return out
}()

var (
	// Red's cannonball squashes the first reels into one giant symbol.
	cannonReels   = []rng.Weight[int]{{Key: 3, Weight: 945}, {Key: 4, Weight: 53}, {Key: 5, Weight: 2}}
	cannonSymbols = []rng.Weight[symbol]{
		{Key: "jack", Weight: 22}, {Key: "queen", Weight: 21}, {Key: "king", Weight: 19}, {Key: "ace", Weight: 16},
		{Key: "apple", Weight: 10}, {Key: "sack", Weight: 7}, {Key: "vault", Weight: 4}, {Key: "mallet", Weight: 1},
	}
	// Blue blows the letters off the reels; these drop in.
	puffSymbols = []rng.Weight[symbol]{{Key: "apple", Weight: 38}, {Key: "sack", Weight: 30}, {Key: "vault", Weight: 20}, {Key: "mallet", Weight: 12}}
	// Gold's piglets run down one or two rows of reels 2 to 4 and leave wilds.
	stampedeRows = []rng.Weight[int]{{Key: 1, Weight: 94}, {Key: 2, Weight: 6}}
)

type cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

type wayWin struct {
	Symbol symbol  `json:"symbol"`
	Count  int     `json:"count"` // reels connected
	Ways   int     `json:"ways"`
	Pay    float64 `json:"pay"` // all ways together
	Cells  []cell  `json:"cells"`
}

type flyingCoin struct {
	Col   int    `json:"col"`
	Row   int    `json:"row"`
	Color symbol `json:"color"`
	Burst bool   `json:"burst"` // this coin burst its pig
}

type giant struct {
	Symbol symbol `json:"symbol"`
	Reels  int    `json:"reels"`
}

type tantrum struct {
	Pig symbol `json:"pig"`
	// Before are the reels as they stopped; the result's grid is what the tantrum made of them.
	Before [][]symbol `json:"before"`
	Giant  *giant     `json:"giant,omitempty"` // red
	Cells  []cell     `json:"cells,omitempty"` // blue and gold: what changed
}

type result struct {
	Buy     *string      `json:"buy"`
	Grid    [][]symbol   `json:"grid"`
	Wins    []wayWin     `json:"wins"`
	BaseWin float64      `json:"baseWin"`
	Tantrum *tantrum     `json:"tantrum"`
	Coins   []flyingCoin `json:"coins"`
	Panic   []symbol     `json:"panic"` // pigs that burst from the shock of another
	Feature *string      `json:"feature"`
	Bonus   *holdResult  `json:"bonus"`
	Win     float64      `json:"win"`
	Capped  bool         `json:"capped"`
}

type summary struct {
	Bet     float64 `json:"bet"`
	Buy     *string `json:"buy"`
	Win     float64 `json:"win"`
	Feature *string `json:"feature"`
	Encores int     `json:"encores"`
	Tantrum *symbol `json:"tantrum"`
	Capped  bool    `json:"capped"`
}

// Play is one round; { buy: 'red' | 'blue' | 'gold' | 'riot' } bursts those pigs for sure.
func Play(in play.Input) (play.Outcome, error) {
	buy, bought, cost, err := parseBuy(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	stake := in.Bet
	if buy != nil {
		stake = money.CostFor(in.Bet, cost)
	}
	res := playRound(in.Rng, bought)
	res.Buy = buy
	sum := summary{Bet: in.Bet, Buy: buy, Win: res.Win, Feature: res.Feature, Capped: res.Capped}
	if res.Bonus != nil {
		sum.Encores = len(res.Bonus.Encores)
	}
	if res.Tantrum != nil {
		sum.Tantrum = &res.Tantrum.Pig
	}
	return play.Outcome{Stake: stake, Payout: money.PayFor(in.Bet, res.Win), Result: res, Summary: sum}, nil
}

// parseBuy returns the buy (nil without one), the pigs it bursts and its cost in bets.
func parseBuy(options map[string]any) (buy *string, bought []symbol, cost float64, err error) {
	for _, name := range slices.Sorted(maps.Keys(options)) {
		if name != "buy" {
			return nil, nil, 0, apierr.Range("Unknown option " + name)
		}
	}
	value, given := options["buy"]
	if !given {
		return nil, nil, 0, nil
	}
	name, _ := value.(string)
	switch symbol(name) {
	case red, gold:
		return &name, []symbol{symbol(name)}, 72, nil
	case blue:
		return &name, []symbol{blue}, 74, nil
	case buyRiot:
		return &name, pigs, 420, nil
	}
	return nil, nil, 0, apierr.Range("buy is red, blue, gold or riot")
}

func playRound(r rng.Rng, bought []symbol) result {
	grid := spinGrid(r)
	// A bought pig needs a coin to burst it: missing ones replace a symbol that is not a coin.
	for _, color := range bought {
		if len(cellsWith(grid, func(s symbol) bool { return s == color })) > 0 {
			continue
		}
		c := rng.Pick(r, cellsWith(grid, func(s symbol) bool { return !s.isCoin() }))
		grid[c.Col][c.Row] = color
	}

	res := result{Grid: grid, Wins: evaluateWays(grid), Coins: []flyingCoin{}, Panic: []symbol{}}
	var trigger []cell // the coins on the hold & spin board, which counts rows from the bottom
	for _, c := range cellsWith(grid, symbol.isCoin) {
		res.Coins = append(res.Coins, flyingCoin{Col: c.Col, Row: c.Row, Color: grid[c.Col][c.Row]})
		trigger = append(trigger, cell{c.Col, rows - 1 - c.Row})
	}
	if len(bought) == 0 && len(res.Coins) == 0 && len(res.Wins) == 0 && r.Next() < tantrumChance {
		res.Grid, res.Tantrum = throwTantrum(r, grid)
		res.Wins = evaluateWays(res.Grid)
	}
	for _, w := range res.Wins {
		res.BaseWin += w.Pay
	}
	res.BaseWin = round6(res.BaseWin)

	var burst []symbol
	for i := range res.Coins {
		c := &res.Coins[i]
		if slices.Contains(burst, c.Color) {
			continue
		}
		if slices.Contains(bought, c.Color) || r.Next() < burstChance {
			c.Burst = true
			burst = append(burst, c.Color)
		}
	}
	total := res.BaseWin
	if len(burst) > 0 {
		for _, pig := range pigs {
			if !slices.Contains(burst, pig) && r.Next() < panicChance {
				res.Panic = append(res.Panic, pig)
			}
		}
		res.Bonus = playHold(r, append(burst, res.Panic...), trigger)
		res.Feature = &res.Bonus.Feature
		total += res.Bonus.Total
	}
	total = round6(total)
	res.Win, res.Capped = math.Min(maxWin, total), total >= maxWin
	return res
}

func spinGrid(r rng.Rng) [][]symbol {
	grid := make([][]symbol, cols)
	for col, strip := range reels {
		stop := rng.Int(r, 0, len(strip)-1)
		grid[col] = make([]symbol, rows)
		for row := range grid[col] {
			grid[col][row] = strip[(stop+row)%len(strip)]
		}
	}
	return grid
}

func cellsWith(grid [][]symbol, match func(symbol) bool) []cell {
	var out []cell
	for col := range grid {
		for row, s := range grid[col] {
			if match(s) {
				out = append(out, cell{col, row})
			}
		}
	}
	return out
}

// evaluateWays finds 3+ reels from the left that hold a symbol or a wild; every combination pays.
func evaluateWays(grid [][]symbol) []wayWin {
	wins := []wayWin{}
	for _, p := range paytable {
		w := wayWin{Symbol: p.symbol, Ways: 1}
		for col := range grid {
			hits := 0
			for row, s := range grid[col] {
				if s == p.symbol || s == wild {
					hits++
					w.Cells = append(w.Cells, cell{col, row})
				}
			}
			if hits == 0 {
				break
			}
			w.Ways *= hits
			w.Count++
		}
		if w.Count >= 3 {
			w.Pay = round6(float64(p.pays[w.Count-3] * float64(w.Ways)))
			wins = append(wins, w)
		}
	}
	return wins
}

// throwTantrum turns a dead spin into a win.
func throwTantrum(r rng.Rng, before [][]symbol) ([][]symbol, *tantrum) {
	pig := rng.Pick(r, pigs)
	grid := cloneGrid(before)
	switch pig {
	case red:
		g := giant{Reels: rng.WeightedPick(r, cannonReels), Symbol: rng.WeightedPick(r, cannonSymbols)}
		for _, column := range grid[:g.Reels] {
			for row := range column {
				column[row] = g.Symbol
			}
		}
		return grid, &tantrum{Pig: red, Before: before, Giant: &g}
	case blue:
		letters := cellsWith(before, func(s symbol) bool { return s == "ace" || s == "king" || s == "queen" || s == "jack" })
		for range puffTries {
			for _, c := range letters {
				grid[c.Col][c.Row] = rng.WeightedPick(r, puffSymbols)
			}
			if len(evaluateWays(grid)) > 0 {
				return grid, &tantrum{Pig: blue, Before: before, Cells: letters}
			}
		}
		// A grid that never connects gets the piglets instead.
		grid = cloneGrid(before)
	}
	t := &tantrum{Pig: gold, Before: before}
	free := []int{0, 1, 2}
	for range rng.WeightedPick(r, stampedeRows) {
		row := takeAny(r, &free)
		for col := 1; col <= 3; col++ {
			grid[col][row] = wild
			t.Cells = append(t.Cells, cell{col, row})
		}
	}
	return grid, t
}

func cloneGrid(grid [][]symbol) [][]symbol {
	out := make([][]symbol, len(grid))
	for col := range grid {
		out[col] = slices.Clone(grid[col])
	}
	return out
}

// takeAny removes a random element of a non-empty slice and returns it.
func takeAny[T any](r rng.Rng, from *[]T) T {
	i := rng.Int(r, 0, len(*from)-1)
	taken := (*from)[i]
	*from = slices.Delete(*from, i, i+1)
	return taken
}

// featureOf names the hold & spin of these pigs: their colours in shelf order, or riot for all three.
func featureOf(burst []symbol) string {
	if len(burst) == len(pigs) {
		return buyRiot
	}
	var names []string
	for _, pig := range shelfOrder(burst) {
		names = append(names, string(pig))
	}
	return strings.Join(names, "-")
}

func shelfOrder(burst []symbol) []symbol {
	var out []symbol
	for _, pig := range pigs {
		if slices.Contains(burst, pig) {
			out = append(out, pig)
		}
	}
	return out
}

// round6 strips float noise: every amount is kept to a millionth of the bet.
func round6(v float64) float64 { return js.Round(float64(v*1e6)) / 1e6 }

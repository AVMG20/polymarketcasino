package piggyriot

import (
	"slices"

	"polynuxcasino/internal/rng"
)

const (
	maxRows = 6
	respins = 3

	encoreChance = 0.07 // that each pig still whole jumps in when the respins run out
	encoreCoins  = 2    // it spills, its own coin among them

	landChance     = 0.048 // per empty cell per respin
	landChanceBlue = 0.052

	megaMult = 2
	fuseMult = 2 // a piglet's, with red and gold together

	gildChance = 0.38 // after a respin that landed a coin
	gildMax    = 3    // coins it touches at most

	grandPrize = 1000 // a full board
)

// Shares of the landing coins that are a power's own. Variables, not constants:
// Go would add constants exactly where JavaScript rounds.
var (
	megaShare   = 0.03
	bombShare   = 0.2
	pigletShare = 0.05
)

const (
	moneyCoin = "money"
	bomb      = "bomb"
	mega      = "mega"
	piglet    = "piglet"
	major     = "major"
)

// face is what a plain coin shows.
type face struct {
	kind  string
	value float64
}

var (
	coinValues = []rng.Weight[float64]{{Key: 1, Weight: 36}, {Key: 2, Weight: 29}, {Key: 3, Weight: 17}, {Key: 4, Weight: 9}, {Key: 5, Weight: 6}, {Key: 8, Weight: 3}}
	// coinFaces' order is also the ladder gilding goes up: MAJOR is the top.
	coinFaces = newFaces(2, 0.5, 0.06)
	// giftFaces fall into a new blue row: jackpots come up more.
	giftFaces = newFaces(22, 5, 0.5)
	bombMults = []rng.Weight[float64]{{Key: 2, Weight: 80}, {Key: 3, Weight: 16}, {Key: 5, Weight: 4}}
)

func newFaces(miniWeight, minorWeight, majorWeight float64) []rng.Weight[face] {
	var out []rng.Weight[face]
	for _, v := range coinValues {
		out = append(out, rng.Weight[face]{Key: face{moneyCoin, v.Key}, Weight: v.Weight})
	}
	return append(out,
		rng.Weight[face]{Key: face{"mini", 10}, Weight: miniWeight},
		rng.Weight[face]{Key: face{"minor", 25}, Weight: minorWeight},
		rng.Weight[face]{Key: face{major, 100}, Weight: majorWeight})
}

// coin is a coin on the hold & spin board. Row 0 is the bottom row, so rows open upwards.
type coin struct {
	Col int `json:"col"`
	Row int `json:"row"`
	// Kind is money, mini, minor, major, bomb, mega or piglet. A bomb turns into money once it has gone off.
	Kind  string  `json:"kind"`
	Value float64 `json:"value"`
	// Mult is what bombs made of it: the coin pays value × mult.
	Mult float64 `json:"mult"`
	// Blast is what a bomb or a piglet with a fuse multiplies by.
	Blast float64 `json:"blast,omitempty"`
}

func (c *coin) worth() float64 { return float64(c.Value * c.Mult) }

// What a drop sets off, in order.
type (
	// rowEvent: a row opened and a gift fell into it.
	rowEvent struct {
		Type string `json:"type"`
		Row  int    `json:"row"`
		Gift coin   `json:"gift"`
	}
	// blastEvent: hits are the coins after it.
	blastEvent struct {
		Type string  `json:"type"`
		At   cell    `json:"at"`
		Mult float64 `json:"mult"`
		Mega bool    `json:"mega"`
		Hits []coin  `json:"hits"`
	}
	// collectEvent: a piglet added up every coin that is not a piglet.
	collectEvent struct {
		Type   string  `json:"type"`
		At     cell    `json:"at"`
		Gain   float64 `json:"gain"`
		Piglet coin    `json:"piglet"`
	}
	// gildEvent: coins went a step up the ladder.
	gildEvent struct {
		Type string `json:"type"`
		Hits []coin `json:"hits"`
	}
	// encoreEvent: the respins had run out and a pig jumped in; what its coins set off follows.
	encoreEvent struct {
		Type  string `json:"type"`
		Pig   symbol `json:"pig"`
		Coins []coin `json:"coins"`
	}
)

type holdStep struct {
	Drops  []coin  `json:"drops"` // as they landed
	Events []any   `json:"events"`
	Left   int     `json:"left"`
	Rows   int     `json:"rows"`
	Total  float64 `json:"total"` // the board's worth
}

type holdResult struct {
	Feature string     `json:"feature"`
	Pigs    []symbol   `json:"pigs"`
	Encores []symbol   `json:"encores"` // pigs that jumped in later
	Start   []coin     `json:"start"`   // the triggering coins, then what the pigs spilled
	Steps   []holdStep `json:"steps"`   // step 0 is what the start sets off; the rest are respins
	Board   []coin     `json:"board"`
	Grand   bool       `json:"grand"`
	Total   float64    `json:"total"` // board plus GRAND
}

// hold is the board while the respins run.
type hold struct {
	r               rng.Rng
	red, blue, gold bool // the powers in play
	board           [cols * maxRows]*coin
	rows            int // open
	count           int // coins on the board
}

// playHold plays one hold & spin. trigger are the coins that landed with the burst.
//
// The pigs' powers: red's bombs multiply the coins around them, its mega bombs the
// whole board. Blue opens a fourth row, then a fifth and sixth as coins fill the
// board. Gold's piglets add up every coin and stay, and gilding lifts coins a step up
// the ladder. Red and gold together put a fuse on the piglets.
func playHold(r rng.Rng, burst []symbol, trigger []cell) *holdResult {
	h := &hold{r: r, rows: rows}
	for _, pig := range burst {
		h.join(pig)
	}
	res := &holdResult{Feature: featureOf(burst), Pigs: shelfOrder(burst), Encores: []symbol{}}

	// The coins that burst the pig stay; each pig spills one coin of its own power, and plain ones up to the start.
	var start []*coin
	for _, c := range trigger {
		start = append(start, h.place(h.plain(c, coinFaces)))
	}
	empty := h.empty()
	if h.red {
		start = append(start, h.place(h.bomb(takeAny(r, &empty))))
	}
	if h.gold {
		start = append(start, h.place(h.piglet(takeAny(r, &empty))))
	}
	for h.count < 5+len(burst) {
		start = append(start, h.place(h.plain(takeAny(r, &empty), coinFaces)))
	}
	res.Start = copies(start)
	res.Steps = append(res.Steps, holdStep{Drops: []coin{}, Events: h.resolve(start), Left: respins, Rows: h.rows, Total: h.total()})

	left := respins
	for left > 0 && !h.full() && res.Steps[len(res.Steps)-1].Total < maxWin {
		left--
		drops := h.drop()
		step := holdStep{Drops: copies(drops), Events: []any{}}
		for _, c := range drops {
			h.place(c)
		}
		if len(drops) > 0 {
			step.Events = h.resolve(drops)
			left = respins
			if h.gold && r.Next() < gildChance {
				if hits := h.gild(); len(hits) > 0 {
					step.Events = append(step.Events, gildEvent{"gild", hits})
				}
			}
		}
		if left == 0 {
			if pig, ok := h.saviour(append(slices.Clone(burst), res.Encores...)); ok {
				res.Encores = append(res.Encores, pig)
				left = respins
				spilled := h.encore(pig)
				step.Events = append(step.Events, encoreEvent{"encore", pig, copies(spilled)})
				step.Events = append(step.Events, h.resolve(spilled)...)
			}
		}
		step.Left, step.Rows, step.Total = left, h.rows, h.total()
		res.Steps = append(res.Steps, step)
	}

	res.Board = copies(h.coins())
	res.Grand = h.full()
	res.Total = h.total()
	if res.Grand {
		res.Total = round6(res.Total + grandPrize)
	}
	return res
}

func (h *hold) join(pig symbol) {
	h.red = h.red || pig == red
	h.blue = h.blue || pig == blue
	h.gold = h.gold || pig == gold
}

func (h *hold) full() bool { return h.count == h.rows*cols }

func (h *hold) at(c cell) **coin { return &h.board[c.Row*cols+c.Col] }

func (h *hold) place(c *coin) *coin {
	*h.at(cell{c.Col, c.Row}) = c
	h.count++
	return c
}

func (h *hold) coins() []*coin {
	return slices.DeleteFunc(slices.Clone(h.board[:]), func(c *coin) bool { return c == nil })
}

// empty lists the open cells without a coin, from the bottom row up.
func (h *hold) empty() []cell {
	var out []cell
	for row := range h.rows {
		for col := range cols {
			if c := (cell{col, row}); *h.at(c) == nil {
				out = append(out, c)
			}
		}
	}
	return out
}

func (h *hold) total() float64 {
	sum := 0.0
	for _, c := range h.coins() {
		sum += c.worth()
	}
	return round6(sum)
}

func (h *hold) plain(at cell, faces []rng.Weight[face]) *coin {
	f := rng.WeightedPick(h.r, faces)
	return &coin{Col: at.Col, Row: at.Row, Kind: f.kind, Value: f.value, Mult: 1}
}

func (h *hold) bomb(at cell) *coin {
	c := &coin{Col: at.Col, Row: at.Row, Kind: bomb, Value: rng.WeightedPick(h.r, coinValues), Mult: 1}
	c.Blast = rng.WeightedPick(h.r, bombMults)
	return c
}

func (h *hold) mega(at cell) *coin {
	return &coin{Col: at.Col, Row: at.Row, Kind: mega, Value: rng.WeightedPick(h.r, coinValues), Mult: 1, Blast: megaMult}
}

func (h *hold) piglet(at cell) *coin {
	c := &coin{Col: at.Col, Row: at.Row, Kind: piglet, Mult: 1}
	if h.red {
		c.Blast = fuseMult
	}
	return c
}

// drop rolls a respin's coins without placing them.
func (h *hold) drop() []*coin {
	chance := landChance
	if h.blue {
		chance = landChanceBlue
	}
	var out []*coin
	for _, at := range h.empty() {
		if h.r.Next() >= chance {
			continue
		}
		roll := h.r.Next()
		var c *coin
		if h.red {
			if roll < megaShare {
				c = h.mega(at)
			} else if roll < megaShare+bombShare {
				c = h.bomb(at)
			}
			roll -= megaShare + bombShare
		}
		if c == nil && h.gold && roll < pigletShare {
			c = h.piglet(at)
		}
		if c == nil {
			c = h.plain(at, coinFaces)
		}
		out = append(out, c)
	}
	return out
}

// resolve is what a drop does once everything has landed: bombs, then piglets, then rows, whose gifts go off in turn.
func (h *hold) resolve(drops []*coin) []any {
	events := h.setOff(drops, []any{})
	for h.blue && h.rows < maxRows && h.count >= rowOpensAt(h.rows) {
		at := cell{rng.Int(h.r, 0, cols-1), h.rows}
		h.rows++
		// The gift is the other pigs' power if they are here, else a coin with a shot at a jackpot.
		var gift *coin
		switch {
		case h.red && (!h.gold || h.r.Next() < 0.5):
			gift = h.bomb(at)
		case h.gold:
			gift = h.piglet(at)
		default:
			gift = h.plain(at, giftFaces)
		}
		h.place(gift)
		events = append(events, rowEvent{"row", at.Row, *gift})
		events = h.setOff([]*coin{gift}, events)
	}
	return events
}

// rowOpensAt is how many coins open the next row. Row four is open from the start.
func rowOpensAt(open int) int {
	switch open {
	case 4:
		return 11
	case 5:
		return 17
	}
	return 0
}

func (h *hold) setOff(drops []*coin, events []any) []any {
	for _, c := range drops {
		if c.Kind == bomb || c.Kind == mega {
			events = append(events, h.blast(c, c.Kind == mega))
			c.Kind, c.Blast = moneyCoin, 0
		}
	}
	for _, c := range drops {
		if c.Kind != piglet {
			continue
		}
		if c.Blast > 0 {
			events = append(events, h.blast(c, false))
		}
		gain := 0.0
		for _, other := range h.coins() {
			if other.Kind != piglet {
				gain += other.worth()
			}
		}
		c.Value = round6(gain)
		events = append(events, collectEvent{"collect", cell{c.Col, c.Row}, c.Value, *c})
	}
	return events
}

// blast multiplies the coins around c, or the whole board for a mega bomb.
func (h *hold) blast(c *coin, whole bool) blastEvent {
	hits := []coin{}
	for _, other := range h.coins() {
		if other == c || other.Value == 0 {
			continue
		}
		if !whole && (max(other.Col-c.Col, c.Col-other.Col) > 1 || max(other.Row-c.Row, c.Row-other.Row) > 1) {
			continue
		}
		other.Mult *= c.Blast
		hits = append(hits, *other)
	}
	return blastEvent{"blast", cell{c.Col, c.Row}, c.Blast, whole, hits}
}

// gild lifts one to three random coins a step up the ladder.
func (h *hold) gild() []coin {
	pool := slices.DeleteFunc(h.coins(), func(c *coin) bool { return c.Kind == piglet || c.Kind == major })
	touches := rng.Int(h.r, 1, gildMax)
	var hits []coin
	for len(pool) > 0 && len(hits) < touches {
		c := takeAny(h.r, &pool)
		at := slices.IndexFunc(coinFaces, func(f rng.Weight[face]) bool { return f.Key == face{c.Kind, c.Value} })
		up := coinFaces[at+1].Key
		c.Kind, c.Value = up.kind, up.value
		hits = append(hits, *c)
	}
	return hits
}

// saviour is a pig not inside yet that jumps in.
func (h *hold) saviour(inside []symbol) (symbol, bool) {
	for _, pig := range pigs {
		if !slices.Contains(inside, pig) && h.r.Next() < encoreChance {
			return pig, true
		}
	}
	return "", false
}

// encore brings a pig's power and spills its coins.
func (h *hold) encore(pig symbol) []*coin {
	h.join(pig)
	free := h.empty()
	var spilled []*coin
	for len(free) > 0 && len(spilled) < encoreCoins {
		at := takeAny(h.r, &free)
		var c *coin
		switch {
		case len(spilled) == 0 && pig == red:
			c = h.bomb(at)
		case len(spilled) == 0 && pig == gold:
			c = h.piglet(at)
		default:
			c = h.plain(at, coinFaces)
		}
		spilled = append(spilled, h.place(c))
	}
	return spilled
}

func copies(coins []*coin) []coin {
	out := make([]coin, len(coins))
	for i, c := range coins {
		out[i] = *c
	}
	return out
}

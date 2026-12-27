package stickypaws

import (
	"slices"

	"polynuxcasino/internal/rng"
)

// maxSacks has never been near; it makes the loop provably end.
const maxSacks = 25

// loot by print (index 1-3): how often honey, royal honey and a sack, and what the coins are worth.
var loot = [...]struct {
	honey, royal, sack float64
	coins              table
}{
	1: {0.03, 0.001, 0.018, table{{0.2, 62}, {0.5, 27}, {1, 11}, {2, 3.2}, {5, 0.7}, {10, 0.1}}},
	2: {0.04, 0.002, 0.022, table{{0.5, 52}, {1, 29}, {2, 12}, {5, 5}, {10, 1.6}, {25, 0.4}}},
	3: {0.05, 0.004, 0.026, table{{1, 46}, {2, 30}, {5, 16}, {10, 5.5}, {25, 1.9}, {50, 0.5}, {100, 0.1}}},
}

var (
	honeyTimes = table{{2, 60}, {3, 24}, {4, 9}, {5, 5}, {10, 2}}
	royalTimes = table{{2, 66}, {3, 22}, {5, 10}, {10, 2}}
)

type table []struct{ value, weight float64 }

// draw falls back to the first value, unlike rng.WeightedPick.
func (t table) draw(r rng.Rng) float64 {
	total := 0.0
	for _, e := range t {
		total += e.weight
	}
	roll := float64(r.Next() * total)
	for _, e := range t {
		roll -= e.weight
		if roll < 0 {
			return e.value
		}
	}
	return t[0].value
}

// Loot is what a print hid: a coin, honey, royal honey or a sack.
type Loot struct {
	Cell int    `json:"cell"`
	Kind string `json:"kind"`
	// Value is a coin's worth or a honey's multiplier; 0 for a sack, which is empty when it is found.
	Value float64 `json:"value"`
}

// OpenBeat shows what prints hid (type "open").
type OpenBeat struct {
	Type string `json:"type"`
	Loot []Loot `json:"loot"`
}

// Hit is a cell with what it is worth now.
type Hit struct {
	Cell  int     `json:"cell"`
	Value float64 `json:"value"`
}

// HoneyBeat multiplies the loot around it, or all of it when royal (type "honey").
type HoneyBeat struct {
	Type  string  `json:"type"`
	Cell  int     `json:"cell"`
	Times float64 `json:"times"`
	Hits  []Hit   `json:"hits"`
}

// SackBeat takes every coin on the board (type "sack").
type SackBeat struct {
	Type  string  `json:"type"`
	Cell  int     `json:"cell"`
	From  []int   `json:"from"`
	Value float64 `json:"value"`
}

// around holds the up to 8 cells around each cell, in order.
var around = func() (out [cellCount][]int) {
	for cell := range out {
		for near := range cellCount {
			dc, dr := near/rows-cell/rows, near%rows-cell%rows
			if near != cell && dc >= -1 && dc <= 1 && dr >= -1 && dr <= 1 {
				out[cell] = append(out[cell], near)
			}
		}
	}
	return out
}()

// purse is worth by cell; cells keeps the order they came in, which sums and hits follow.
type purse struct {
	cells []int
	worth [cellCount]float64
}

func (p *purse) add(cell int, value float64) {
	p.cells = append(p.cells, cell)
	p.worth[cell] = value
}

func (p *purse) sum(from float64) float64 {
	for _, cell := range p.cells {
		from += p.worth[cell]
	}
	return from
}

// lightUp opens every print's loot. Honey works first, then royal honey, then
// the sacks one by one: a sack takes all coins and their prints open once more.
func lightUp(r rng.Rng, prints *Prints) ([]any, float64) {
	beats := []any{}
	var coins, sacks purse
	var waiting []int
	open := func(cells []int) {
		found := make([]Loot, len(cells))
		for i, cell := range cells {
			found[i] = drawLoot(r, cell, prints[cell])
		}
		beats = append(beats, OpenBeat{"open", found})
		for _, l := range found {
			switch l.Kind {
			case "coin":
				coins.add(l.Cell, l.Value)
			case "sack":
				sacks.add(l.Cell, 0)
				waiting = append(waiting, l.Cell)
			}
		}
		for _, kind := range []string{"honey", "royal"} {
			for _, jar := range found {
				if jar.Kind != kind {
					continue
				}
				near := around[jar.Cell]
				if kind == "royal" {
					near = slices.Concat(coins.cells, sacks.cells)
				}
				hits := []Hit{}
				for _, cell := range near {
					for _, held := range []*purse{&coins, &sacks} {
						if held.worth[cell] != 0 {
							held.worth[cell] = tidy(held.worth[cell] * jar.Value)
							hits = append(hits, Hit{cell, held.worth[cell]})
						}
					}
				}
				beats = append(beats, HoneyBeat{"honey", jar.Cell, jar.Value, hits})
			}
		}
	}
	open(cellsWhere(func(cell int) bool { return prints[cell] > 0 }))
	for n := 0; len(waiting) > 0 && len(coins.cells) > 0 && n < maxSacks; n++ {
		cell := waiting[0]
		waiting = waiting[1:]
		from := coins.cells
		sacks.worth[cell] = tidy(coins.sum(sacks.worth[cell]))
		beats = append(beats, SackBeat{"sack", cell, from, sacks.worth[cell]})
		coins = purse{}
		open(from)
	}
	return beats, tidy(sacks.sum(coins.sum(0)))
}

func drawLoot(r rng.Rng, cell, tier int) Loot {
	odds := &loot[tier]
	roll := r.Next()
	switch {
	case roll < odds.honey:
		return Loot{cell, "honey", honeyTimes.draw(r)}
	case roll < odds.honey+odds.royal:
		return Loot{cell, "royal", royalTimes.draw(r)}
	case roll < odds.honey+odds.royal+odds.sack:
		return Loot{cell, "sack", 0}
	}
	return Loot{cell, "coin", odds.coins.draw(r)}
}

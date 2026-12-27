package fireinthehole

import (
	"slices"

	"polynuxcasino/internal/rng"
)

const (
	bonusSpins = 8
	// lanternSpins are the extra spins for every lantern above three.
	lanternSpins = 2
)

const (
	findCoin     = "coin"
	findPickaxe  = "pickaxe"
	findDouble   = "double"
	findDynamite = "dynamite"
	findCart     = "cart"
)

// finds is the chance of each find on a free cell, in rolling order.
var finds = [...]struct {
	kind   string
	chance float64
}{{findCoin, 0.081}, {findPickaxe, 0.002}, {findDouble, 0.001}, {findDynamite, 0.003}, {findCart, 0.009}}

var (
	coinValues = []rng.Weight[float64]{
		{Key: 1, Weight: 60}, {Key: 2, Weight: 28}, {Key: 3, Weight: 8}, {Key: 5, Weight: 3}, {Key: 10, Weight: 0.8}, {Key: 25, Weight: 0.2},
	}
	pickaxeValues = []rng.Weight[float64]{{Key: 0.5, Weight: 50}, {Key: 1, Weight: 40}, {Key: 2, Weight: 10}}
)

// Drop is something that lands on a bonus spin.
type Drop struct {
	Cell
	Kind string `json:"kind"`
	// Value is a coin's worth or what a pickaxe adds to every coin, else 0.
	Value float64 `json:"value"`
}

// BonusSpin is one spin of the Glitterdeep.
type BonusSpin struct {
	Drops  []Drop      `json:"drops"`
	Opened []OpenedRow `json:"opened"`
	Rows   int         `json:"rows"`
	// Coins is every coin once this spin's finds have done their work.
	Coins []Coin `json:"coins"`
	// Carted is what this spin's carts brought to the vault.
	Carted float64 `json:"carted"`
	Vault  float64 `json:"vault"`
	Left   int     `json:"left"`
}

// Bonus is the Glitterdeep: coins land and stay, pickaxes add to all of them, a
// blasting cap doubles them, dynamite digs a row (one more spin), and a cart takes
// what they are all worth to the vault while they stay put. A last cart comes
// after the last spin.
type Bonus struct {
	StartRows  int `json:"startRows"`
	StartSpins int `json:"startSpins"`
	// Start is the coins the lanterns left.
	Start []Coin      `json:"start"`
	Spins []BonusSpin `json:"spins"`
	Last  float64     `json:"last"`
	// Win is vault and last cart, before the round's cap.
	Win float64 `json:"win"`
}

// rows is how many rows are open at the end.
func (b *Bonus) rows() int { return b.Spins[len(b.Spins)-1].Rows }

func playBonus(r rng.Rng, lanterns []Cell, open int) *Bonus {
	left := bonusSpins + (len(lanterns)-lanternTrigger)*lanternSpins
	coins := make([]Coin, len(lanterns))
	for i, cell := range lanterns {
		coins[i] = Coin{cell, rng.WeightedPick(r, coinValues)}
	}
	out := &Bonus{StartRows: open, StartSpins: left, Start: slices.Clone(coins), Spins: make([]BonusSpin, 0, left)}
	worth := func() float64 {
		total := 0.0
		for _, c := range coins {
			total += c.Value
		}
		return tidy(total)
	}
	vault := 0.0
	for left > 0 {
		left--
		drops := dropFinds(r, coins, open)
		// Always in this order, the best one for the player: coins, digging, adding, doubling, carts.
		for _, d := range drops {
			if d.Kind == findCoin {
				coins = append(coins, Coin{d.Cell, d.Value})
			}
		}
		opened := []OpenedRow{}
		for _, d := range drops {
			if d.Kind == findDynamite && open < rows {
				row := openBonusRow(r, open)
				opened = append(opened, row)
				coins = append(coins, row.Coins...)
				open++
				left++
			}
		}
		for _, d := range drops {
			if d.Kind == findPickaxe {
				for i := range coins {
					coins[i].Value = tidy(coins[i].Value + d.Value)
				}
			}
		}
		carts := 0
		for _, d := range drops {
			switch d.Kind {
			case findDouble:
				for i := range coins {
					coins[i].Value = tidy(coins[i].Value * 2)
				}
			case findCart:
				carts++
			}
		}
		carted := 0.0
		for range carts {
			carted = tidy(carted + worth())
		}
		vault = tidy(vault + carted)
		out.Spins = append(out.Spins, BonusSpin{Drops: drops, Opened: opened, Rows: open, Coins: slices.Clone(coins), Carted: carted, Vault: vault, Left: left})
	}
	out.Last = worth()
	out.Win = tidy(vault + out.Last)
	return out
}

// dropFinds rolls every open cell without a coin.
func dropFinds(r rng.Rng, coins []Coin, open int) []Drop {
	var taken [cols * rows]bool
	for _, c := range coins {
		taken[c.id()] = true
	}
	drops := []Drop{}
	for col := range cols {
		for row := range open {
			cell := Cell{col, row}
			if taken[cell.id()] {
				continue
			}
			roll := r.Next()
			for _, find := range finds {
				if find.kind == findDynamite && open >= rows {
					continue // nothing left to dig
				}
				roll -= find.chance
				if roll >= 0 {
					continue
				}
				drop := Drop{Cell: cell, Kind: find.kind}
				switch find.kind {
				case findCoin:
					drop.Value = rng.WeightedPick(r, coinValues)
				case findPickaxe:
					drop.Value = rng.WeightedPick(r, pickaxeValues)
				}
				drops = append(drops, drop)
				break
			}
		}
	}
	return drops
}

// openBonusRow has two coins in rows four and five; row six is as golden as in the shaft.
func openBonusRow(r rng.Rng, row int) OpenedRow {
	count, values := 2, coinValues
	if row == rows-1 {
		count, values = cols, gold[row].value
	}
	return OpenedRow{Row: row, Symbols: []Symbol{}, Coins: placeCoins(r, row, count, values)}
}

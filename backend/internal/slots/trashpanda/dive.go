package trashpanda

import "polynuxcasino/internal/rng"

const (
	diveTrigger = 3
	diveBins    = 12
	diveDogs    = 2
	keySpins    = 8

	donutChance  = 0.5
	doubleChance = 0.45
	keyChance    = 0.1
)

// diveCash is × bet.
var diveCash = newTable([]rng.Weight[float64]{
	{Key: 1, Weight: 30}, {Key: 2, Weight: 28}, {Key: 3, Weight: 18}, {Key: 5, Weight: 12},
	{Key: 10, Weight: 7}, {Key: 25, Weight: 3.4}, {Key: 50, Weight: 1.2}, {Key: 100, Weight: 0.4},
})

// DiveItem is what a bin hides: cash, double, donut, key or dog.
type DiveItem struct {
	Kind string `json:"kind"`
	// Value is the cash, × bet.
	Value float64 `json:"value,omitempty"`
}

// DivePick is one opened bin.
type DivePick struct {
	Item DiveItem `json:"item"`
	// Pot after this pick, × bet.
	Pot float64 `json:"pot"`
	// Shield: a donut is waiting for the next dog.
	Shield   bool `json:"shield"`
	AteDonut bool `json:"ateDonut"`
}

// Dive is the Dumpster Dive. The order is decided here: whichever bin the
// player clicks shows the next item.
type Dive struct {
	Picks []DivePick `json:"picks"`
	// Leftovers are the unopened bins.
	Leftovers []DiveItem `json:"leftovers"`
	Pot       float64    `json:"pot"`
	Total     float64    `json:"total"`
	KeyFound  bool       `json:"keyFound"`
	// Cleared: every bin except the dogs was opened.
	Cleared bool `json:"cleared"`
}

// runDive opens bins until a dog finds no donut to eat, or only dogs are left.
func runDive(r rng.Rng, bet float64) *Dive {
	bins := make([]DiveItem, diveDogs, diveBins)
	for i := range bins {
		bins[i].Kind = "dog"
	}
	if r.Next() < donutChance {
		bins = append(bins, DiveItem{Kind: "donut"})
	}
	if r.Next() < doubleChance {
		bins = append(bins, DiveItem{Kind: "double"})
	}
	if r.Next() < keyChance {
		bins = append(bins, DiveItem{Kind: "key"})
	}
	for len(bins) < diveBins {
		bins = append(bins, DiveItem{Kind: "cash", Value: diveCash.pick(r)})
	}
	shuffle(r, bins)

	dive := &Dive{Picks: make([]DivePick, 0, diveBins)}
	shield, bitten := false, false
	left := diveBins - diveDogs // bins that are no dog
	for _, item := range bins {
		if left == 0 || bitten {
			break
		}
		ateDonut := false
		switch item.Kind {
		case "dog":
			ateDonut, bitten = shield, !shield
			shield = false
		case "cash":
			dive.Pot += item.Value
		case "double":
			dive.Pot *= 2
		case "donut":
			shield = true
		case "key":
			dive.KeyFound = true
		}
		if item.Kind != "dog" {
			left--
		}
		dive.Picks = append(dive.Picks, DivePick{Item: item, Pot: dive.Pot, Shield: shield, AteDonut: ateDonut})
	}
	dive.Leftovers = bins[len(dive.Picks):]
	dive.Total = round4(dive.Pot * bet)
	dive.Cleared = left == 0
	return dive
}

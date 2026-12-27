// Package polymasters plays Poly Masters (shared/games/polymasters.ts): a
// crash-style flight whose whole script is drawn before take-off.
//
// The counter starts at 1 (the bet). Adders and multipliers raise it and lift the
// plane a level; an unblocked rocket halves it and drops the plane two. A hit at
// level 0 sinks the plane, unless a Life Buoy bounces it back or Safe Landing skims
// it off the water. Nitro and Laser block rockets, a Magnet thins them out and pulls
// the plane to the island. Landing is easier from higher up. Amounts are × bet.
package polymasters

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
	maxWin   = 1000
	maxLevel = 7
	hitDrop  = 2 // levels lost per rocket

	modeNormal = "normal"
	modeSafe   = "safe"

	magnetEvents = 3
	nitroEvents  = 3
	laserEvents  = 4

	magnetRocketFactor = 0.25 // rockets are this much rarer while a Magnet is active
	landPerLevel       = 0.05
)

const (
	add     = "add"
	mul     = "mul"
	rocket  = "rocket"
	booster = "booster"

	nitro  = "nitro"
	laser  = "laser"
	magnet = "magnet"
	buoy   = "buoy"
)

type config struct {
	cost           float64
	minEvents      int     // always flown
	continueChance float64 // of another event after those
	maxEvents      int

	add, mul, rocket, booster float64
	adders, multipliers       []rng.Weight[float64]
	boosters                  []rng.Weight[string]

	safe            bool // always lands
	landChance      float64
	magnetLandBonus float64
	startLevel      int
}

// `rocket` (normal) and `mul` (safe) are solved by scripts/polymasters-rtp.ts --tune.
var (
	normal = config{
		cost: 1, minEvents: 3, continueChance: 0.6, maxEvents: 40,
		add: 46, mul: 3, rocket: 63.48, booster: 6,
		adders:      []rng.Weight[float64]{{Key: 1, Weight: 82}, {Key: 2, Weight: 14}, {Key: 5, Weight: 3}, {Key: 10, Weight: 1}},
		multipliers: []rng.Weight[float64]{{Key: 2, Weight: 88}, {Key: 3, Weight: 9}, {Key: 4, Weight: 2}, {Key: 5, Weight: 1}},
		boosters:    []rng.Weight[string]{{Key: nitro, Weight: 30}, {Key: laser, Weight: 30}, {Key: magnet, Weight: 25}, {Key: buoy, Weight: 15}},
		landChance:  0.268, magnetLandBonus: 0.15, startLevel: 5,
	}
	safe = config{
		cost: 50, minEvents: 10, continueChance: 0.88, maxEvents: 60,
		add: 42, mul: 7.738, rocket: 26, booster: 9,
		adders:      []rng.Weight[float64]{{Key: 1, Weight: 36}, {Key: 2, Weight: 30}, {Key: 5, Weight: 22}, {Key: 10, Weight: 12}},
		multipliers: []rng.Weight[float64]{{Key: 2, Weight: 50}, {Key: 3, Weight: 26}, {Key: 4, Weight: 15}, {Key: 5, Weight: 9}},
		boosters:    []rng.Weight[string]{{Key: nitro, Weight: 30}, {Key: laser, Weight: 30}, {Key: magnet, Weight: 40}, {Key: buoy, Weight: 0}},
		safe:        true, startLevel: 4,
	}
)

// The flight's events: `counter` is in bets, `level` the altitude after the event.
type (
	gainEvent struct {
		Kind    string  `json:"kind"` // add or mul
		Value   float64 `json:"value"`
		Counter float64 `json:"counter"`
		Level   int     `json:"level"`
	}
	rocketEvent struct {
		Kind    string  `json:"kind"`
		Counter float64 `json:"counter"`
		Blocked *string `json:"blocked"` // by nitro or laser
		Level   int     `json:"level"`
		// Fall is what happened to a plane hit at the lowest level: crash, rescue or skim.
		Fall *string `json:"fall"`
	}
	boosterEvent struct {
		Kind    string  `json:"kind"`
		Booster string  `json:"booster"`
		Counter float64 `json:"counter"`
		Level   int     `json:"level"`
	}
)

type result struct {
	Mode    string  `json:"mode"`
	Events  []any   `json:"events"`
	Landing string  `json:"landing"` // island, water, buoy, max or crash
	Counter float64 `json:"counter"`
	Win     float64 `json:"win"`
	Cost    float64 `json:"cost"`
	// Level at the end of the flight; absent after a crash or the max win.
	Level      *int `json:"level,omitempty"`
	StartLevel int  `json:"startLevel"`
}

type summary struct {
	Bet     float64 `json:"bet"`
	Mode    string  `json:"mode"`
	Landing string  `json:"landing"`
	Win     float64 `json:"win"`
	Events  int     `json:"events"`
}

// Play is one flight; { mode: 'safe' } buys Safe Landing.
func Play(in play.Input) (play.Outcome, error) {
	mode, cfg := modeNormal, &normal
	switch in.Options["mode"] {
	case nil, modeNormal:
	case modeSafe:
		mode, cfg = modeSafe, &safe
	default:
		return play.Outcome{}, apierr.Range("Mode is normal or safe")
	}
	res := fly(in.Rng, cfg)
	res.Mode, res.Cost, res.StartLevel = mode, cfg.cost, cfg.startLevel
	return play.Outcome{
		Stake:   money.CostFor(in.Bet, res.Cost),
		Payout:  money.PayFor(in.Bet, res.Win),
		Result:  res,
		Summary: summary{Bet: in.Bet, Mode: mode, Landing: res.Landing, Win: res.Win, Events: len(res.Events)},
	}, nil
}

func fly(r rng.Rng, cfg *config) result {
	var events []any
	counter := 1.0
	level := cfg.startLevel
	magnetLeft, nitroLeft, laserLeft := 0, 0, 0
	hadMagnet, hasBuoy := false, false
	boosters := cfg.boosters

	for i := range cfg.maxEvents {
		if i >= cfg.minEvents && r.Next() >= cfg.continueChance {
			break
		}
		rockets := cfg.rocket
		if magnetLeft > 0 {
			rockets *= magnetRocketFactor
		}
		kind := rng.WeightedPick(r, []rng.Weight[string]{
			{Key: add, Weight: cfg.add}, {Key: mul, Weight: cfg.mul}, {Key: rocket, Weight: rockets}, {Key: booster, Weight: cfg.booster},
		})
		var shield *string
		if nitroLeft > 0 {
			shield = new(nitro)
		} else if laserLeft > 0 {
			shield = new(laser)
		}
		magnetLeft, nitroLeft, laserLeft = max(0, magnetLeft-1), max(0, nitroLeft-1), max(0, laserLeft-1)

		switch kind {
		case add, mul:
			var value float64
			if kind == add {
				value = rng.WeightedPick(r, cfg.adders)
				counter = round6(counter + value)
			} else {
				value = rng.WeightedPick(r, cfg.multipliers)
				counter = round6(float64(counter * value))
			}
			level = min(maxLevel, level+1)
			events = append(events, gainEvent{kind, value, math.Min(counter, maxWin), level})
		case rocket:
			event := rocketEvent{Kind: rocket, Blocked: shield}
			if shield == nil {
				counter = round6(counter / 2)
				switch {
				case level > 0:
					level = max(0, level-hitDrop)
				case cfg.safe:
					// Safe Landing never touches the sea: the plane skims off the water and climbs back.
					level, event.Fall = 1, new("skim")
				case hasBuoy:
					hasBuoy = false
					level, event.Fall = 2, new("rescue")
				default:
					event.Fall = new("crash")
				}
			}
			event.Counter, event.Level = counter, level
			events = append(events, event)
			if event.Fall != nil && *event.Fall == "crash" {
				return result{Events: events, Landing: "crash", Counter: counter}
			}
		case booster:
			got := rng.WeightedPick(r, boosters)
			switch got {
			case magnet:
				magnetLeft, hadMagnet = magnetEvents, true
			case nitro:
				nitroLeft = nitroEvents
			case laser:
				laserLeft = laserEvents
			case buoy:
				hasBuoy = true
				// Only one Life Buoy per flight: once offered, it is not offered again.
				boosters = slices.DeleteFunc(slices.Clone(boosters), func(b rng.Weight[string]) bool { return b.Key == buoy })
			}
			events = append(events, boosterEvent{booster, got, counter, level})
		}
		if counter >= maxWin {
			return result{Events: events, Landing: "max", Counter: maxWin, Win: maxWin}
		}
	}

	res := result{Events: events, Landing: "island", Counter: counter, Win: counter, Level: &level}
	if !cfg.safe {
		chance := cfg.landChance + float64(float64(level)*landPerLevel)
		if hadMagnet {
			chance += cfg.magnetLandBonus
		}
		if r.Next() >= math.Min(0.97, chance) {
			if hasBuoy {
				res.Landing = "buoy"
			} else {
				res.Landing, res.Win = "water", 0
			}
		}
	}
	return res
}

// round6 strips float noise.
func round6(v float64) float64 { return js.Round(float64(v*1e6)) / 1e6 }

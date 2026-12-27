// Package games holds the game registry, the quick games (dice, limbo, wheel,
// roulette, plinko, magichands), the multi-step games (mines, hilo) and the
// dispatcher over every game, slots included.
package games

import (
	_ "embed"
	"encoding/json"
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
)

// Info is one registry entry (shared/games/registry.ts).
type Info struct {
	Slug       string  `json:"slug"`
	Name       string  `json:"name"`
	Kind       string  `json:"kind"` // slot, table or original
	Tagline    string  `json:"tagline"`
	Cover      string  `json:"cover"`
	RTP        float64 `json:"rtp"`
	Volatility string  `json:"volatility"`
	// MinBet and MaxBet bound one bet: a ball, a hand, or a spot at a live table.
	MinBet float64 `json:"minBet"`
	MaxBet float64 `json:"maxBet"`
	// Live is a multiplayer table (played over a socket), Steps a multi-step round (start, act, cash out).
	Live  bool `json:"live,omitempty"`
	Steps bool `json:"steps,omitempty"`
}

// Written by scripts/golden/registry.ts from shared/games/registry.ts.
//
//go:embed registry.json
var registryJSON []byte

var registry = func() (all []Info) {
	if err := json.Unmarshal(registryJSON, &all); err != nil {
		panic(err)
	}
	return all
}()

var bySlug = func() map[string]*Info {
	m := make(map[string]*Info, len(registry))
	for i := range registry {
		m[registry[i].Slug] = &registry[i]
	}
	return m
}()

// All is every game in lobby order. Read only.
func All() []Info { return registry }

// Find is the registry entry of slug.
func Find(slug string) (Info, bool) {
	if info, ok := bySlug[slug]; ok {
		return *info, true
	}
	return Info{}, false
}

// overMaximum refuses a round of several bets that stakes more in all than the game
// takes; what names the round ("drop", "spin").
func overMaximum(slug string, stake float64, what string) error {
	if limit := bySlug[slug].MaxBet; stake > limit {
		return apierr.Rangef("At most %s coins per %s", money.Format(limit), what)
	}
	return nil
}

// option is options[key], or fallback when it is missing or null (JavaScript's ??).
func option(options map[string]any, key string, fallback any) any {
	if v := options[key]; v != nil {
		return v
	}
	return fallback
}

// number is options[key] when it is a JSON number, fallback when it is missing or
// null, else NaN (which every range check refuses).
func number(options map[string]any, key string, fallback float64) float64 {
	if n, ok := option(options, key, fallback).(float64); ok {
		return n
	}
	return math.NaN()
}

// whole is value as an int when it is a whole JSON number in [min, max].
func whole(value any, min, max int) (int, bool) {
	n, ok := value.(float64)
	if !ok || !js.IsInteger(n) || n < float64(min) || n > float64(max) {
		return 0, false
	}
	return int(n), true
}

// bestMultiple is the highest payout per stake among several bets (missions).
func bestMultiple(best, stake, payout float64) float64 {
	if stake > 0 && payout > 0 {
		return max(best, payout/stake)
	}
	return best
}

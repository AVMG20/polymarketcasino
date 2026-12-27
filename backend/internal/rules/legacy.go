package rules

import (
	"math"
	"slices"
)

// The World Tour (prestige): when everything in a casino is built its owner can sell
// up and reopen in another city. A city deals the games other places on the ladder
// (same prices, times and unlock levels, other games) and changes the crowd, the
// prices and the pace (CityMods). It never touches a game's odds or payouts.

// HomeCity is where every player starts.
const HomeCity = "polynux"

// CityMods is what a city (and the perks) multiply; 1 is as at home.
type CityMods struct {
	Crowd, Spend, Prestige float64
	Whales, Tourists       float64
	// Chips is the price of builds, Time their construction time, Cage the cage's capacity.
	Chips, Time, Cage float64
	// Hospitality is what each Hospitality level does.
	Hospitality float64
	// SlotSeats and TableSeats are extra seats at slots, and at everything else.
	SlotSeats, TableSeats int
	// TiersEarly is how many rooms ahead of its unlock a guest tier walks in.
	TiersEarly int
}

// LegacyState is a player's World Tour, stored in casino_profiles.legacy.
type LegacyState struct {
	City string `json:"city"`
	// Perks bought and their rank.
	Perks map[string]int `json:"perks"`
	// Done are the cities finished, in tour order.
	Done []string `json:"done"`
	// Sold counts the casinos sold, Crowns the ones not spent yet.
	Sold   int `json:"sold"`
	Crowns int `json:"crowns"`
	// Value is what the casinos sold cost to build, in chips (the leaderboard adds it up).
	Value float64 `json:"value"`
	// Since is when the casino in this city opened; nil for the first one.
	Since *int64 `json:"since"`
}

// Clone is a copy that shares nothing with l.
func (l *LegacyState) Clone() LegacyState {
	c := *l
	c.Perks = make(map[string]int, len(l.Perks))
	for id, rank := range l.Perks {
		c.Perks[id] = rank
	}
	c.Done = append([]string{}, l.Done...)
	return c
}

// NewLegacy is the tour of a player who never sold.
func NewLegacy() LegacyState {
	return LegacyState{City: HomeCity, Perks: map[string]int{}, Done: []string{}}
}

// whole is a positive JSON number rounded down, else 0.
func whole(v any) float64 {
	if n, ok := v.(float64); ok && n > 0 && !math.IsInf(n, 0) {
		return math.Floor(n)
	}
	return 0
}

// ReadLegacy reads a stored tour (decoded JSON) leniently: unknown cities and perks are dropped.
func ReadLegacy(raw any) LegacyState {
	out := NewLegacy()
	r, ok := raw.(map[string]any)
	if !ok {
		return out
	}
	if city, ok := r["city"].(string); ok && FindCity(city) != nil {
		out.City = city
	}
	if done, ok := r["done"].([]any); ok {
		for _, city := range Cities {
			if slices.Contains(done, any(city.ID)) {
				out.Done = append(out.Done, city.ID)
			}
		}
	}
	if ranks, ok := r["perks"].(map[string]any); ok {
		for _, perk := range Perks {
			if rank := min(float64(len(perk.Cost)), whole(ranks[perk.ID])); rank > 0 {
				out.Perks[perk.ID] = int(rank)
			}
		}
	}
	out.Sold = int(whole(r["sold"]))
	out.Crowns = int(whole(r["crowns"]))
	out.Value = whole(r["value"])
	if since := int64(whole(r["since"])); since > 0 {
		out.Since = &since
	}
	return out
}

// KeptGoals are the star goals a stored tour keeps from casinos sold ("goals", next to
// the LegacyState on the row; never sent to the client).
func KeptGoals(raw any) []string {
	keys := []string{}
	r, _ := raw.(map[string]any)
	goals, _ := r["goals"].([]any)
	for _, goal := range goals {
		if key, ok := goal.(string); ok {
			keys = append(keys, key)
		}
	}
	return keys
}

// PerkRank is the rank of a perk (0 without it); l may be nil.
func (l *LegacyState) PerkRank(id string) int {
	if l == nil {
		return 0
	}
	return l.Perks[id]
}

const (
	// ReputationSpend: every city finished makes guests spend this much more, everywhere.
	ReputationSpend = 0.12
	// PracticeTime: every city finished takes this much off the construction time, up to five.
	PracticeTime = 0.08
)

// ModsOf is the city, the perks and the reputation together (nil: the home town, no perks).
func ModsOf(l *LegacyState) CityMods {
	mods := FindCity(HomeCity).Mods
	if l == nil {
		return mods
	}
	if city := FindCity(l.City); city != nil {
		mods = city.Mods
	}
	rank := func(id string) float64 { return float64(l.PerkRank(id)) }
	mods.Crowd *= 1 + float64(0.08*rank("fame"))
	mods.Prestige *= 1 + float64(0.15*rank("blackbook"))
	mods.Time *= 1 - float64(0.12*rank("foreman"))
	mods.Chips *= 1 - float64(0.06*rank("haggler"))
	if rank("vault") >= 3 {
		mods.Cage *= 2
	} else {
		mods.Cage *= 1 + float64(0.35*rank("vault"))
	}
	mods.TiersEarly += l.PerkRank("regulars")
	mods.Spend *= 1 + float64(ReputationSpend*float64(len(l.Done)))
	mods.Time *= 1 - float64(PracticeTime*float64(min(5, len(l.Done))))
	return mods
}

// LadderStep is what a game costs in a city: the prices, times and unlock level of its
// place on the ladder. Starter games are built from the start.
type LadderStep struct {
	Levels  []Cost
	Unlock  int
	Starter bool
}

type ladder struct {
	order []string
	steps map[string]*LadderStep
}

var ladders = func() map[string]ladder {
	all := map[string]ladder{}
	for _, city := range Cities {
		l := ladder{steps: map[string]*LadderStep{}}
		for _, slug := range city.First {
			if FindTycoonGame(slug) != nil {
				l.order = append(l.order, slug)
			}
		}
		for _, game := range TycoonGames {
			if !slices.Contains(l.order, game.Slug) {
				l.order = append(l.order, game.Slug)
			}
		}
		for i, slug := range l.order {
			place := &TycoonGames[i]
			l.steps[slug] = &LadderStep{Levels: place.Levels, Unlock: place.Unlock, Starter: place.Starter}
		}
		all[city.ID] = l
	}
	return all
}()

// CityGames are a city's games in the order they unlock. Read only.
func CityGames(city string) []string { return ladders[city].order }

// LadderStepOf is a game's place on the ladder of a casino's city; nil: no such game.
func LadderStepOf(slug string, l *LegacyState) *LadderStep {
	city := HomeCity
	if l != nil {
		city = l.City
	}
	return ladders[city].steps[slug]
}

// StarterGames are the games a casino in this city opens with.
func StarterGames(city string) []string {
	starters := []string{}
	for _, slug := range ladders[city].order {
		if ladders[city].steps[slug].Starter {
			starters = append(starters, slug)
		}
	}
	return starters
}

// Crowns for a sale: for the casino, on top the first time a city is finished, for
// owning every special decoration, and for chips that don't fit in the suitcase.
const (
	SaleCrowns      = 4
	NewCityCrowns   = 2
	CollectorCrowns = 1
	ChipsPerCrown   = 500_000
	MaxChipCrowns   = 3
)

// SaleOffer is what selling a casino brings: crowns, the chips that go along (Keep)
// and the ones that stay behind (Leave).
type SaleOffer struct {
	Crowns      int
	Keep, Leave float64
}

// SaleOfferFor is what selling the casino now brings.
func SaleOfferFor(l *LegacyState, chips float64, everySpecial bool) SaleOffer {
	offer := SaleOffer{Crowns: SaleCrowns}
	offer.Keep = min(max(0, chips), catalog.Suitcase[min(l.PerkRank("suitcase"), len(catalog.Suitcase)-1)])
	offer.Leave = max(0, chips-offer.Keep)
	if !slices.Contains(l.Done, l.City) {
		offer.Crowns += NewCityCrowns
	}
	if everySpecial {
		offer.Crowns += CollectorCrowns
	}
	offer.Crowns += int(min(MaxChipCrowns, math.Floor(offer.Leave/ChipsPerCrown)))
	return offer
}

// CityBlocker is why city can't be the next stop, or "". The city being sold counts as done.
func CityBlocker(l *LegacyState, city string) string {
	def := FindCity(city)
	if def == nil {
		return "No such city"
	}
	done := len(l.Done)
	if !slices.Contains(l.Done, l.City) {
		done++
	}
	if done < def.Needs {
		return "Finish " + itoa(def.Needs) + " cities first"
	}
	return ""
}

// PerkBlocker is why the next rank of a perk can't be bought, or "".
func PerkBlocker(l *LegacyState, id string) string {
	perk := FindPerk(id)
	if perk == nil {
		return "No such perk"
	}
	rank := l.PerkRank(id)
	if rank >= len(perk.Cost) {
		return perk.Name + " is at its best"
	}
	if cost := perk.Cost[rank]; l.Crowns < cost {
		if cost == 1 {
			return "Costs 1 crown"
		}
		return "Costs " + itoa(cost) + " crowns"
	}
	return ""
}

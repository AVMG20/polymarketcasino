package rules

import (
	"math"
	"slices"
	"unicode/utf16"

	"polynuxcasino/internal/js"
)

// The visitor model. Every 15-minute tick guests arrive and each rolls a tier; income
// is the guests seated × what each tier spends an hour (× the seats' level bonus).
//
//   - The odds of tier k are weight_k × P^k over the unlocked tiers, where P is the
//     casino's prestige: Hospitality, rooms, game levels, specials and wealth ads.
//   - The crowd is a share of the seats × Marketing × Hospitality, plus what each guests
//     ad adds, times a mood: a random hour, day and tick. A guest with no seat is turned away.
//   - Luck is a pure function of (casino, seed, tick), so income between any two moments
//     is reproducible, and additive: a tick earns whole units of 1/10,000 coin and part
//     of a tick floor(units × elapsed / TickMs).
//   - The expected numbers are the same model with fractional guests and the moods
//     averaged out: prices, rewards and previews read them, never a lucky tick.

const (
	hourMs = 60 * 60_000
	// TickMs is one tick of the floor.
	TickMs = 15 * 60_000
	// NoMoment stands for "at no moment in particular": no campaign or rush counts.
	NoMoment int64 = -1
)

// The tiers, poorest first.
const (
	tourist = iota
	regular
	highroller
	whale
	tierCount
)

var m = &catalog.Model

// VisitorCounts is a number per guest tier.
type VisitorCounts struct {
	Tourist    float64 `json:"tourist"`
	Regular    float64 `json:"regular"`
	Highroller float64 `json:"highroller"`
	Whale      float64 `json:"whale"`
}

func countsOf(n [tierCount]float64) VisitorCounts {
	return VisitorCounts{Tourist: n[tourist], Regular: n[regular], Highroller: n[highroller], Whale: n[whale]}
}

// Add adds other × factor.
func (c *VisitorCounts) Add(other VisitorCounts, factor float64) {
	c.Tourist += float64(other.Tourist * factor)
	c.Regular += float64(other.Regular * factor)
	c.Highroller += float64(other.Highroller * factor)
	c.Whale += float64(other.Whale * factor)
}

// SeatedTotal is the guests in a count, all tiers together.
func SeatedTotal(c VisitorCounts) float64 { return c.Tourist + c.Regular + c.Highroller + c.Whale }

// FloorNow is what the floor looks like now.
type FloorNow struct {
	// Visitors are the current tick's seated guests.
	Visitors VisitorCounts `json:"visitors"`
	Seats    int           `json:"seats"`
	// TurnedAway came this tick and found no seat (or were kept out by the door).
	TurnedAway int `json:"turnedAway"`
	// PerHour is the coins an hour at the current tick (luck included), Income its share per tier.
	PerHour float64       `json:"perHour"`
	Income  VisitorCounts `json:"income"`
	// ExpectedPerHour is the coins an hour on average (no luck).
	ExpectedPerHour float64 `json:"expectedPerHour"`
	// Odds is the share of arrivals per unlocked tier.
	Odds       VisitorCounts `json:"odds"`
	TickEndsAt int64         `json:"tickEndsAt"`
}

// NotableGuest is a Whale worth mentioning on the welcome-back card.
type NotableGuest struct {
	// ID of the visit ("<arrival tick>:<index>"): the same Whale across stretches merges on it.
	ID    string  `json:"id"`
	At    int64   `json:"at"`
	Until int64   `json:"until"`
	Tier  string  `json:"tier"`
	Spent float64 `json:"spent"`
}

// FloorView is what the visitor model reads of a casino (View.Floor makes one).
type FloorView struct {
	// Zones owned; nil: read from the games.
	Zones []string
	// Games on the floor.
	Games     map[string]int
	Upgrades  map[string]int
	RushUntil *int64
	Campaigns []RunningCampaignRef
	Rules     HouseRules
	// Specials are the ones standing on the floor.
	Specials SpecialBonus
	Legacy   *LegacyState
}

// SeedOf is the per-tick luck seed of a player: FNV-1a of "salt:playerID". The salt is a
// server secret, so nobody can work out the good hours ahead from a player id.
func SeedOf(playerID, salt string) uint32 {
	if salt != "" {
		playerID = salt + ":" + playerID
	}
	hash := uint32(0x811C9DC5)
	for _, unit := range utf16.Encode([]rune(playerID)) {
		hash = (hash ^ uint32(unit)) * 0x01000193
	}
	return hash
}

// luck is a uniform 0..1 from (seed, a, b), the same everywhere.
func luck(seed uint32, a int64, b int) float64 {
	x := seed ^ uint32(a)*0x9E3779B1 ^ uint32(int32(b)+7)*0x85EBCA77
	x += 0x6D2B79F5
	t := (x ^ x>>15) * (1 | x)
	t = (t + (t^t>>7)*(61|t)) ^ t
	return float64(t^t>>14) / 4294967296
}

// power is x ** n for a whole n the way JavaScriptCore computes it (square and multiply), to the bit.
func power(x float64, n int) float64 {
	out := 1.0
	for ; n > 0; n >>= 1 {
		if n&1 == 1 {
			out *= x
		}
		x *= x
	}
	return out
}

func zoneIndex(id string) int {
	return slices.IndexFunc(Zones, func(z ZoneDef) bool { return z.ID == id })
}

// zonesOf is the zones owned, read from the built games when they aren't given.
func zonesOf(zones []string, games map[string]int) []string {
	if zones != nil {
		return zones
	}
	out := []string{"backroom"}
	for _, game := range TycoonGames {
		if games[game.Slug] >= 1 && !slices.Contains(out, game.Zone) {
			out = append(out, game.Zone)
		}
	}
	return out
}

func (v *FloorView) zones() []string { return zonesOf(v.Zones, v.Games) }

// prestige is × (1 + a share) per Hospitality level, zone past the Backroom and game
// level (multiplied, so each step lifts the odds alike), and × an exclusive door's pull.
func prestige(v *FloorView) float64 {
	mods := ModsOf(v.Legacy)
	past := 0
	for _, zone := range v.zones() {
		if zoneIndex(zone) > 0 {
			past++
		}
	}
	machines := 1.0
	for _, game := range TycoonGames {
		if level := min(MaxLevel, v.Games[game.Slug]); level >= 1 {
			machines *= 1 + m.LevelPrestige[level-1]
		}
	}
	door := 1.0
	switch RulesOf(v).Door {
	case "limit":
		door = m.DoorPrestige.Limit
	case "closed":
		door = m.DoorPrestige.Closed
	}
	return mods.Prestige * power(1+float64(m.HospitalityPrestige*mods.Hospitality), max(0, v.Upgrades["hospitality"])) *
		power(1+m.PrestigeZone, past) * machines * door
}

// ads is what the campaigns running at a moment do together.
type ads struct {
	// fills is the share of the seats the guests ads add to the crowd: each its own, so only all of them fill the floor.
	fills float64
	// prestige and whales are the wealth ads' factors.
	prestige, whales float64
}

func adsAt(v *FloorView, at int64) ads {
	sum := ads{prestige: 1, whales: 1}
	if at == NoMoment {
		return sum
	}
	for _, c := range activeCampaigns(v.Campaigns, at) {
		effect := campaignEffect(c.ID, v.Upgrades["marketing"])
		sum.fills += effect.fills
		sum.prestige *= 1 + effect.prestige
		sum.whales *= effect.whales
	}
	return sum
}

// tierOpen is whether a tier visits: its room is open, or the casino is `early` rooms
// short of it (the perk, or a city where everyone comes).
func tierOpen(tier *tierDef, zones []string, early int) bool {
	if tier.UnlockZone == "" || slices.Contains(zones, tier.UnlockZone) {
		return true
	}
	if early <= 0 {
		return false
	}
	reached := 0
	for _, zone := range zones {
		reached = max(reached, zoneIndex(zone))
	}
	return zoneIndex(tier.UnlockZone)-reached <= early
}

// tierOdds is the share of arrivals per tier (locked tiers 0).
func tierOdds(v *FloorView, at int64) [tierCount]float64 {
	zones := v.zones()
	mods := ModsOf(v.Legacy)
	wealth := adsAt(v, at)
	// The specials draw richer guests, not more of them: they lift the tier odds only.
	p := prestige(v) * wealth.prestige * (1 + max(0, v.Specials.Prestige))
	var odds [tierCount]float64
	sum := 0.0
	for k := range odds {
		if !tierOpen(&catalog.Tiers[k], zones, mods.TiersEarly) {
			continue
		}
		factor := 1.0
		switch k {
		case whale:
			factor = wealth.whales * mods.Whales
		case tourist:
			factor = mods.Tourists
		}
		odds[k] = float64(m.Weights[k] * power(p, k) * factor)
		sum += odds[k]
	}
	for k := range odds {
		odds[k] /= sum
	}
	return odds
}

// TierOdds is the share of arrivals per tier at `at` (NoMoment: without ads), 0 for locked ones.
func TierOdds(v *FloorView, at int64) VisitorCounts { return countsOf(tierOdds(v, at)) }

// SeatsOf is the seats one game has at level (0 when not built), in the casino's city.
func SeatsOf(slug string, level int, l *LegacyState) int {
	def := FindTycoonGame(slug)
	if def == nil || level < 1 {
		return 0
	}
	mods := ModsOf(l)
	extra := mods.TableSeats
	if def.Archetype == "slot" {
		extra = mods.SlotSeats
	}
	return max(1, def.Seats+min(MaxLevel, level)-1+extra)
}

// prepared is a view made ready for ticks: the layout, the odds and the crowd at one moment.
type prepared struct {
	odds   [tierCount]float64
	spends [tierCount]float64
	// others are the cumulative odds of the tiers but the Whale, for the tick's fresh arrivals.
	others [whale]float64
	// seatFactor is the average spend factor of the seats: every seat is as likely, so every level counts.
	seatFactor float64
	seats      int
	// crowd is the arrivals a tick before the mood (Whales included).
	crowd float64
	// whaleRate is the Whales arriving a tick before the mood (they stay several ticks).
	whaleRate  float64
	touristCap float64
	rush       float64
}

func prepare(v *FloorView, at int64) *prepared {
	mods := ModsOf(v.Legacy)
	// Best seats first: the order the factors add up in.
	var seatsAt [MaxLevel + 1]int
	p := &prepared{odds: tierOdds(v, at), seatFactor: 1, touristCap: math.Inf(1), rush: 1}
	for _, game := range TycoonGames {
		level := min(MaxLevel, v.Games[game.Slug])
		if level < 1 {
			continue
		}
		n := SeatsOf(game.Slug, level, v.Legacy)
		seatsAt[level] += n
		p.seats += n
	}
	if p.seats > 0 {
		sum := 0.0
		for level := MaxLevel; level >= 1; level-- {
			for range seatsAt[level] {
				sum += m.LevelSpend[level-1]
			}
		}
		p.seatFactor = sum / float64(p.seats)
	}
	others := 1 - p.odds[whale]
	acc := 0.0
	for k := range p.others {
		acc += p.odds[k]
		p.others[k] = 1
		if others > 0 && k < highroller {
			p.others[k] = min(1, acc/others)
		}
	}
	for k := range p.spends {
		p.spends[k] = catalog.Tiers[k].Spend * mods.Spend * (1 + max(0, v.Specials.Spend))
	}
	// A better casino (prestige, wealth ads included) draws more guests; Marketing too.
	running := adsAt(v, at)
	seats := float64(p.seats)
	idle := mods.Crowd * seats * m.Fill * math.Pow(prestige(v)*running.prestige, m.FillPrestige) *
		(1 + m.SmallFloor*m.SmallSeats/(m.SmallSeats+seats)) *
		(1 + float64(m.Brand*float64(max(0, v.Upgrades["marketing"])))) *
		(1 + float64(m.HospitalityCrowd*mods.Hospitality*float64(max(0, v.Upgrades["hospitality"]))))
	p.crowd = float64(idle) + float64(seats*running.fills)
	p.whaleRate = p.crowd * p.odds[whale] / (float64(m.WhaleStayMin+m.WhaleStayMax) / 2)
	switch RulesOf(v).Door {
	case "closed":
		p.touristCap = 0
	case "limit":
		p.touristCap = math.Floor(seats * m.TouristShare)
	}
	if at != NoMoment && v.RushUntil != nil && at < *v.RushUntil {
		p.rush = m.Rush
	}
	return p
}

// swing is a uniform mood factor from a draw: 1 ± spread.
func swing(spread, u float64) float64 { return 1 + float64(spread*(float64(2*u)-1)) }

// moodAt is the mood of a tick: a random hour, day and tick factor (no time-of-day curve).
func moodAt(seed uint32, tick int64) float64 {
	return swing(m.HourMood, luck(seed, tick*TickMs/hourMs, -2)) *
		swing(m.DayMood, luck(seed, tick*TickMs/(24*hourMs), -3)) *
		swing(m.TickMood, luck(seed, tick, -1))
}

// whaleStay is a Whale on the floor: came in at tick arrival (the index-th that tick) for
// stay ticks, spending spend an hour (rush included).
type whaleStay struct {
	arrival     int64
	index, stay int
	spend       float64
}

// tickRoll is one tick of the floor.
type tickRoll struct {
	visitors   [tierCount]float64
	turnedAway int
	// rate is the coins an hour into the cage, byTier what each tier spends of it.
	rate   float64
	byTier [tierCount]float64
	whales []whaleStay
}

// poisson is a Poisson draw from the uniform u (inverse CDF).
func poisson(u, mean float64) int {
	if !(mean > 0) {
		return 0
	}
	k := 0
	p := math.Exp(-mean)
	c := p
	for u > c && k < 50 {
		k++
		p *= mean / float64(k)
		c += p
	}
	return k
}

// whalesAt is the Whales on the floor at tick, earliest first: those who arrived in the
// last WhaleStayMax ticks and haven't left. They follow from the casino as it is now, the
// seed and their arrival tick only, so a tick stays a pure function of those.
func whalesAt(p *prepared, seed uint32, tick int64) []whaleStay {
	if !(p.whaleRate > 0) {
		return nil
	}
	var here []whaleStay
	for back := m.WhaleStayMax - 1; back >= 0; back-- {
		arrival := tick - int64(back)
		count := poisson(luck(seed, arrival, -4), p.whaleRate*moodAt(seed, arrival))
		for i := range count {
			stay := m.WhaleStayMin + int(math.Floor(luck(seed, arrival, -100-i)*float64(m.WhaleStayMax-m.WhaleStayMin+1)))
			if stay > back {
				here = append(here, whaleStay{arrival: arrival, index: i, stay: stay})
			}
		}
	}
	return here
}

// rushFactor is what a rush makes of gross coins an hour, as a factor.
func (p *prepared) rushFactor(gross float64) float64 {
	if p.rush > 1 && gross > 0 {
		return 1 + min(p.rush-1, m.RushExtra/gross)
	}
	return 1
}

func (p *prepared) roll(seed uint32, tick int64) tickRoll {
	var r tickRoll
	seated, gross := 0, 0.0
	seat := func(tier int) bool {
		if seated >= p.seats {
			r.turnedAway++
			return false
		}
		spend := float64(p.spends[tier] * p.seatFactor)
		seated++
		r.visitors[tier]++
		r.byTier[tier] += spend
		gross += spend
		return true
	}
	// Whales already here keep their seats, then the tick's other guests come in.
	for _, w := range whalesAt(p, seed, tick) {
		if seat(whale) {
			w.spend = p.spends[whale] * p.seatFactor
			r.whales = append(r.whales, w)
		}
	}
	arrivals := int(js.Round(p.crowd * (1 - p.odds[whale]) * moodAt(seed, tick)))
	for i := range arrivals {
		u := luck(seed, tick, i)
		tier := tourist
		for tier < highroller && u >= p.others[tier] {
			tier++
		}
		if tier == tourist && r.visitors[tourist] >= p.touristCap {
			r.turnedAway++
			continue
		}
		seat(tier)
	}
	rush := p.rushFactor(gross)
	for i := range r.whales {
		r.whales[i].spend *= rush
	}
	for tier := range r.byTier {
		r.byTier[tier] *= rush
	}
	r.rate = gross * rush
	return r
}

// fluid is the floor for n arrivals with fractional guests and no luck: what the seated
// spend an hour, before and with a rush.
func (p *prepared) fluid(n float64) (gross, rate float64) {
	var a [tierCount]float64
	for k := range a {
		a[k] = p.odds[k] * n
	}
	a[tourist] = min(a[tourist], p.touristCap)
	demand := a[tourist] + a[regular] + (a[highroller] + a[whale])
	share := 0.0
	if demand > 0 {
		share = min(1, float64(p.seats)/demand)
	}
	for k := range a {
		gross += float64(p.spends[k] * (float64(a[k]*share) * p.seatFactor))
	}
	return gross, gross * p.rushFactor(gross)
}

// moods are the points the expectation averages over: the midpoints of equal slices of each uniform spread.
var moods = func() (points []float64) {
	slice := func(spread float64, i, count int) float64 {
		return 1 + float64(spread*(2*(float64(i)+0.5)/float64(count)-1))
	}
	for h := range 8 {
		for d := range 3 {
			for t := range 3 {
				points = append(points, slice(m.HourMood, h, 8)*slice(m.DayMood, d, 3)*slice(m.TickMood, t, 3))
			}
		}
	}
	return points
}()

func cents(v float64) float64 { return js.Round(v*100) / 100 }

func (p *prepared) expectedPerHour() float64 {
	sum := 0.0
	for _, mood := range moods {
		_, rate := p.fluid(p.crowd * mood)
		sum += rate / float64(len(moods))
	}
	return cents(sum)
}

// ExpectedPerHour is the coins an hour on average for this build and these rules at `at`
// (no luck; NoMoment: no campaign or rush either).
func ExpectedPerHour(v *FloorView, at int64) float64 { return prepare(v, at).expectedPerHour() }

// fullFloorPerHour is what every seat taken spends an hour at the expected tier mix under
// door, with these wealth ads running (before a rush).
func fullFloorPerHour(v FloorView, door string, wealthAds []RunningCampaignRef) float64 {
	v.Rules.Door, v.RushUntil, v.Campaigns = door, nil, wealthAds
	at := NoMoment
	if len(wealthAds) > 0 {
		at = 0
	}
	p := prepare(&v, at)
	// Arrivals far over the seats fill every one at the mix the door lets in.
	gross, _ := p.fluid(float64(max(1, p.seats)) * 50)
	return cents(gross)
}

// bestFullFloorPerHour is the most a full floor spends an hour under any rules and wealth
// ads the casino could run (what a rush is priced from).
func bestFullFloorPerHour(v FloorView) float64 {
	var wealth []RunningCampaignRef
	for _, c := range Campaigns {
		if c.Goal == "wealth" && CampaignBlocker(&View{Zones: v.zones(), Upgrades: v.Upgrades}, c.ID, 0) == "" {
			wealth = append(wealth, RunningCampaignRef{ID: c.ID, Until: 1})
		}
	}
	best := fullFloorPerHour(v, DoorOpen, wealth)
	if slices.Contains(UnlockedRules(v.zones()), RuleDoor) {
		for _, option := range catalog.HouseRules {
			best = max(best, fullFloorPerHour(v, option.Value, wealth))
		}
	}
	return best
}

// FloorAt is the floor now.
func FloorAt(v *FloorView, seed uint32, now int64) FloorNow {
	p := prepare(v, now)
	tick := now / TickMs
	r := p.roll(seed, tick)
	// Rounded to cents first, so the tiers add up to PerHour exactly.
	var income [tierCount]float64
	total := 0.0
	for k := range income {
		income[k] = cents(r.byTier[k])
		total += js.Round(income[k] * 100)
	}
	return FloorNow{
		Visitors:        countsOf(r.visitors),
		Seats:           p.seats,
		TurnedAway:      r.turnedAway,
		PerHour:         total / 100,
		Income:          countsOf(income),
		ExpectedPerHour: p.expectedPerHour(),
		Odds:            countsOf(p.odds),
		TickEndsAt:      (tick + 1) * TickMs,
	}
}

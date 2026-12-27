package rules

import (
	"slices"

	"polynuxcasino/internal/js"
)

// StarterCage is the coins a new casino finds in its cage: enough to win the first builds.
const StarterCage = 7_500

// CageCapacity is the most coins the cage holds at this Cashier Cage level.
func CageCapacity(level int, l *LegacyState) float64 {
	return js.Round(catalog.CageCapacity[max(0, min(len(catalog.CageCapacity)-1, level))] * ModsOf(l).Cage)
}

// BuilderCount is the builders a casino has: 1, one more with the Construction Crew built
// and one more with the gem builder hired.
func BuilderCount(upgrades map[string]int, gemBuilder bool) int {
	n := 1
	if upgrades["crew"] >= 1 {
		n++
	}
	if gemBuilder {
		n++
	}
	return n
}

// LevelOf is the level a game or upgrade is at now (0 = not built), or 1/0 for an owned zone.
func LevelOf(v *View, kind, id string) int {
	switch kind {
	case KindZone:
		if slices.Contains(v.Zones, id) {
			return 1
		}
		return 0
	case KindGame:
		return v.Games[id]
	}
	return v.Upgrades[id]
}

// catalogCost is the next step of kind:id at catalog prices; nil when it is maxed or unknown.
func catalogCost(v *View, kind, id string) *Cost {
	var levels []Cost
	switch kind {
	case KindZone:
		if zone := FindZone(id); zone != nil {
			levels = []Cost{zone.Cost}
		}
	case KindGame:
		if step := LadderStepOf(id, v.Legacy); step != nil {
			levels = step.Levels
		}
	case KindUpgrade:
		if upgrade := FindUpgrade(id); upgrade != nil {
			levels = upgrade.Levels
		}
	}
	if level := LevelOf(v, kind, id); level < len(levels) {
		return &levels[level]
	}
	return nil
}

// NextCost is what the next step of kind:id costs here (the city's ladder, prices and
// pace, the perks); nil when it is maxed or unknown.
func NextCost(v *View, kind, id string) *Cost {
	cost := catalogCost(v, kind, id)
	if cost == nil || v.Legacy == nil {
		return cost
	}
	mods := ModsOf(v.Legacy)
	if mods.Chips == 1 && mods.Time == 1 {
		return cost
	}
	here := &Cost{Chips: roundChips(cost.Chips * mods.Chips)}
	if cost.BuildMs > 0 {
		here.BuildMs = max(5_000, roundMs(float64(cost.BuildMs)*mods.Time))
	}
	return here
}

// roundMs rounds to whole minutes from ten minutes up, else to whole five seconds.
func roundMs(ms float64) int64 {
	step := 5_000.0
	if ms >= 10*60_000 {
		step = 60_000
	}
	return int64(js.Round(ms/step) * step)
}

const (
	// NoRoomBlocker refuses a new game when no owned room has a free spot for it.
	NoRoomBlocker = "No room for it: open a room or move things"
	storedBlocker = "Place it on the floor first"
)

// BuildBlocker is why kind:id can't start building now, or "". Affordability is not
// checked here (the debit is the guard). A new game needs the casino level and a free
// spot in an owned room; rooms need the room before them, upgrades their room.
func BuildBlocker(v *View, kind, id string) string {
	requires := ""
	newGame := false
	switch kind {
	case KindZone:
		zone := FindZone(id)
		if zone == nil {
			return "Unknown zone"
		}
		if slices.Contains(v.Zones, id) {
			return "You already own the " + zone.Name
		}
		requires = zone.Requires
	case KindGame:
		game := FindTycoonGame(id)
		if game == nil {
			return "Unknown game"
		}
		if v.Games[id] >= len(game.Levels) {
			return gameName(id) + " is at the top level"
		}
		newGame = v.Games[id] < 1
		if !newGame && slices.Contains(v.StoredGames, id) {
			return storedBlocker
		}
	case KindUpgrade:
		upgrade := FindUpgrade(id)
		if upgrade == nil {
			return "Unknown upgrade"
		}
		level := v.Upgrades[id]
		if level >= len(upgrade.Levels) {
			return upgrade.Name + " is at the top level"
		}
		requires = upgrade.RequiresZone[level]
	default:
		return "Unknown kind"
	}
	if slices.ContainsFunc(v.Constructions, func(c Construction) bool { return c.Kind == kind && c.ID == id }) {
		return "Already under construction"
	}
	if requires != "" && !slices.Contains(v.Zones, requires) {
		return "Open the " + FindZone(requires).Name + " first"
	}
	if newGame {
		if needs := GameUnlockLevel(id, v.Legacy); CasinoLevelOf(v).Level < needs {
			return "Reach casino level " + itoa(needs)
		}
	}
	if len(v.Constructions) >= v.Builders {
		if v.Builders > 1 {
			return "Every builder is busy"
		}
		return "Your builder is busy"
	}
	if newGame && NewGameSpot(v, id) == nil {
		return NoRoomBlocker
	}
	return ""
}

// NewGameSpot is where a game that isn't on the floor yet would stand when built (nil: no
// free spot in the owned rooms).
func NewGameSpot(v *View, slug string) *Tile { return BuildSpot(LayoutOf(v), slug) }

// totalSteps is every step there is to build: zones past the backroom, game levels and upgrade levels.
var totalSteps = func() int {
	n := len(Zones) - 1
	for _, game := range TycoonGames {
		n += len(game.Levels)
	}
	for _, upgrade := range Upgrades {
		n += len(upgrade.Levels)
	}
	return n
}()

// ProgressOf is the share of everything buildable that is built, 0..1.
func ProgressOf(v *View) float64 {
	done := 0
	for _, zone := range v.Zones {
		if zone != "backroom" && FindZone(zone) != nil {
			done++
		}
	}
	for _, game := range TycoonGames {
		done += min(len(game.Levels), v.Games[game.Slug])
	}
	for _, upgrade := range Upgrades {
		done += min(len(upgrade.Levels), v.Upgrades[upgrade.ID])
	}
	return min(1, float64(done)/float64(totalSteps))
}

// CageView is the cashier cage as the API sends it: Stored of Capacity, filling at
// PerHour, and the rakeback pots on top (never capped).
type CageView struct {
	Stored   float64 `json:"stored"`
	Capacity float64 `json:"capacity"`
	PerHour  float64 `json:"perHour"`
	Rakeback float64 `json:"rakeback"`
	Visitors float64 `json:"visitors"`
}

// TycoonState is the owner's casino (GET /api/tycoon, and `state` in every action's answer).
type TycoonState struct {
	// ServerNow is the clock this state was made at; the client extrapolates timers and the cage from it.
	ServerNow     int64          `json:"serverNow"`
	Chips         float64        `json:"chips"`
	Zones         []string       `json:"zones"`
	Games         map[string]int `json:"games"`
	Upgrades      map[string]int `json:"upgrades"`
	Constructions []Construction `json:"constructions"`
	Builders      int            `json:"builders"`
	GemBuilder    bool           `json:"gemBuilder"`
	Cage          CageView       `json:"cage"`
	Floor         FloorNow       `json:"floor"`
	House         HouseState     `json:"house"`
	RushUntil     *int64         `json:"rushUntil"`
	// Campaign is the running one that ends first; Campaigns has them all.
	Campaign  *RunningCampaignRef  `json:"campaign"`
	Campaigns []RunningCampaignRef `json:"campaigns"`
	Golden    []string             `json:"golden"`
	// Placements is where every game on the floor stands, home spots included.
	Placements  map[string]Tile `json:"placements"`
	StoredGames []string        `json:"storedGames"`
	Decor       []OwnedDecor    `json:"decor"`
	Progress    float64         `json:"progress"`
	// GemsEnabled is false for dev-login players (no hub, no gems).
	GemsEnabled bool           `json:"gemsEnabled"`
	Legacy      LegacyState    `json:"legacy"`
	Cosmetics   CosmeticsState `json:"cosmetics"`
	Missions    MissionsState  `json:"missions"`
	Welcome     *WelcomeBack   `json:"welcome"`
	StarGoals   StarSummary    `json:"starGoals"`
	// DecorRefund is the chips the removed Decor upgrade was refunded with, on the one read that paid it.
	DecorRefund float64 `json:"decorRefund,omitempty"`
}

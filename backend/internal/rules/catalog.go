// Package rules is My Casino as pure rules: what a casino can build, who walks in
// and what they spend, where things stand, the World Tour, missions, stars and
// cosmetics. It ports the parts of shared/ the server needs; the catalogs come from
// there as data (catalog.json, written by scripts/golden/catalog.ts), and the golden
// tests hold every function to the TypeScript answers.
//
// Ids (zones, cities, upgrades, …) are plain strings. Times are Unix ms.
package rules

import (
	_ "embed"
	"encoding/json"

	"polynuxcasino/internal/games"
)

//go:embed catalog.json
var catalogJSON []byte

// Cost is a build step: chips, and construction time in ms (0 = instant).
type Cost struct {
	Chips   float64
	BuildMs int64
}

type ZoneDef struct {
	ID, Name string
	// Requires is the zone that must be owned first ("" for the backroom).
	Requires string
	Cost     Cost
}

// TycoonGameDef is a game as the floor knows it. Levels, Starter and unlock are its
// place on the home town's ladder: read prices and unlocks through LadderStepOf.
type TycoonGameDef struct {
	Slug, Zone, Archetype string
	Starter               bool
	// Levels: index 0 is the build itself, index n-1 the upgrade to level n.
	Levels []Cost

	// Unlock is the casino level it needs, Seats its seats at level 1 (one more a
	// level), Home its spot until it is moved, Size its footprint.
	Unlock int
	Seats  int
	Home   Tile
	Size   Size
}

type UpgradeDef struct {
	ID, Name string
	// Levels: index n is the cost of going from level n to n+1.
	Levels []Cost
	// RequiresZone is the zone each level needs (index = target level - 1; "" = none).
	RequiresZone []string
}

// CampaignDef is an ad campaign: more guests (goal "guests") or richer ones ("wealth").
type CampaignDef struct {
	ID, Goal string
	Ms       int64
	// Fills is the share of the seats a guests campaign adds to the crowd.
	Fills float64
	// Prestige and Whales are what a wealth campaign adds at Marketing 0: a share of
	// prestige, and a Whale odds multiplier.
	Prestige, Whales  float64
	RequiresMarketing int
	RequiresZone      string
	// CostHours is its price in hours of the floor's full income.
	CostHours float64
}

type tierDef struct {
	ID, UnlockZone string
	// Spend is the coins an hour one seated guest spends, before bonuses.
	Spend float64
}

// SpecialDef is what a special decoration lifts while placed: × (1 + Bonus) on Stat
// ("spend" or "prestige").
type SpecialDef struct {
	Stat  string
	Bonus float64
}

type DecorDef struct {
	Type, Name string
	Chips      float64
	// Level is the casino level that unlocks it.
	Level int
	W, H  int
	// Blocks is false for flat things guests walk over (a rug).
	Blocks  bool
	Special *SpecialDef
	// Trophy is the city it is given for ("" for everything that is for sale).
	Trophy string
}

// CosmeticDef is an avatar item or a zone skin; Key is "<slot>:<id>". Free when both prices are 0.
type CosmeticDef struct {
	Key, Slot, ID, Name string
	Gems                int
	Chips               float64
}

type CityDef struct {
	ID, Name string
	// First are the games in the order they unlock; the others follow in the home town's order.
	First []string
	// Needs is how many cities must be finished before this one opens.
	Needs int
	Mods  CityMods
}

type PerkDef struct {
	ID, Name string
	// Cost is the crowns for rank n (index = n - 1).
	Cost []int
}

type MissionDef struct {
	ID, Title string
	Target    int
	// Hours is the reward in hours of the casino's full guest income.
	Hours float64
	Group string // play, casino or social
	// Multiple: a win this many times its own bet (or more) counts (0 for other kinds).
	Multiple float64
	// Weight is how often it is drawn against the others in its slot.
	Weight float64
}

type StarGoalDef struct {
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

type houseRule struct{ Rule, Value, Label, Description string }

type model struct {
	Weights                               []float64
	PrestigeZone                          float64
	LevelPrestige, LevelSpend             []float64
	WhaleStayMin, WhaleStayMax            int
	Fill, FillPrestige                    float64
	DoorPrestige                          struct{ Limit, Closed float64 }
	SmallFloor, SmallSeats                float64
	Brand                                 float64
	HourMood, DayMood, TickMood           float64
	HospitalityCrowd, HospitalityPrestige float64
	TouristShare                          float64
	Rush, RushExtra                       float64
}

type furniture struct {
	Key, Type, Zone string
	At              Tile
}

type station struct {
	Rect  Rect
	Front Tile
}

var catalog = load()

func load() (c struct {
	Zones          []ZoneDef
	TycoonGames    []TycoonGameDef
	Upgrades       []UpgradeDef
	Campaigns      []CampaignDef
	CageCapacity   []float64
	DecorRefund    []float64
	LevelXp        []int
	RoomLookLevels []int
	Tiers          []tierDef
	Model          model
	HouseRules     []houseRule
	Decor          []DecorDef
	Cosmetics      []CosmeticDef
	DefaultAvatar  AvatarLook
	Cities         []CityDef
	Perks          []PerkDef
	Suitcase       []float64
	Missions       []MissionDef
	StarGoals      []StarGoalDef
	StarLevels     []StarGoalDef
	Icon           string
	Floor          struct {
		Width, Height int
		Zones         []struct {
			Zone string
			Rect Rect
		}
		Porch      []Tile
		Spawn      Tile
		Doorways   []doorway
		Cage, Desk station
		Furniture  []furniture
	}
}) {
	if err := json.Unmarshal(catalogJSON, &c); err != nil {
		panic(err)
	}
	return c
}

// The catalogs, in catalog order. Read only.
var (
	Zones       = catalog.Zones
	TycoonGames = catalog.TycoonGames
	Upgrades    = catalog.Upgrades
	Campaigns   = catalog.Campaigns
	Decor       = catalog.Decor
	Cosmetics   = catalog.Cosmetics
	Cities      = catalog.Cities
	Perks       = catalog.Perks
	Missions    = catalog.Missions
	// StarGoalDefs are the ten goals in Stars-sheet order, StarLevels the track the hub shows for them.
	StarGoalDefs = catalog.StarGoals
	StarLevels   = catalog.StarLevels
	// CasinoIcon is the casino's hub icon, inline SVG.
	CasinoIcon = catalog.Icon
)

// index maps a catalog by key, for the lookups below.
func index[T any](items []T, key func(*T) string) map[string]*T {
	m := make(map[string]*T, len(items))
	for i := range items {
		m[key(&items[i])] = &items[i]
	}
	return m
}

var (
	zones       = index(Zones, func(d *ZoneDef) string { return d.ID })
	tycoonGames = index(TycoonGames, func(d *TycoonGameDef) string { return d.Slug })
	upgrades    = index(Upgrades, func(d *UpgradeDef) string { return d.ID })
	campaigns   = index(Campaigns, func(d *CampaignDef) string { return d.ID })
	decor       = index(Decor, func(d *DecorDef) string { return d.Type })
	cosmetics   = index(Cosmetics, func(d *CosmeticDef) string { return d.Key })
	cities      = index(Cities, func(d *CityDef) string { return d.ID })
	perks       = index(Perks, func(d *PerkDef) string { return d.ID })
	missions    = index(Missions, func(d *MissionDef) string { return d.ID })
)

// The Find functions return the catalog entry (read only), nil when there is none.

func FindZone(id string) *ZoneDef               { return zones[id] }
func FindTycoonGame(slug string) *TycoonGameDef { return tycoonGames[slug] }
func FindUpgrade(id string) *UpgradeDef         { return upgrades[id] }
func FindCampaign(id string) *CampaignDef       { return campaigns[id] }
func FindDecor(decorType string) *DecorDef      { return decor[decorType] }
func FindCosmetic(key string) *CosmeticDef      { return cosmetics[key] }
func FindCity(id string) *CityDef               { return cities[id] }
func FindPerk(id string) *PerkDef               { return perks[id] }
func FindMission(id string) *MissionDef         { return missions[id] }

// gameName is a game's name in a message (its slug when unknown).
func gameName(slug string) string {
	if info, ok := games.Find(slug); ok {
		return info.Name
	}
	return slug
}

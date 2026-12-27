package rules

import "slices"

// The star level, 0 to 10: how many of the ten casino goals the player has reached, in
// any order. Goals reached before a casino was sold stay reached, and a level the hub
// holds never goes down.

// CasinoGameSlug is the casino's one game at the hub.
const CasinoGameSlug = "casino"

// tourCities is how many cities must be finished for the last goal.
const tourCities = 3

// MaxStarLevel is one star per goal.
var MaxStarLevel = len(StarGoalDefs)

// StarView is what the goals read.
type StarView struct {
	// Casino is the build: Zones, Games, Upgrades and Legacy.
	Casino View
	// Specials are the special decorations owned.
	Specials []string
	// Played are the games the player has a settled round of (anywhere).
	Played []string
	// Cosmetics are the keys bought.
	Cosmetics []string
	// Kept are goals reached in casinos sold since: done for good.
	Kept []string
}

// StarGoal is a goal and its progress: Have of Need.
type StarGoal struct {
	StarGoalDef
	Done bool `json:"done"`
	Have int  `json:"have"`
	Need int  `json:"need"`
}

// StarSummary is what the wallet and the Stars sheet show. Reported is the level the hub
// has confirmed; it differs from Level while a report is due.
type StarSummary struct {
	Level    int        `json:"level"`
	Max      int        `json:"max"`
	Reported int        `json:"reported"`
	Goals    []StarGoal `json:"goals"`
}

// soldGoals is what a sale proves: only a casino with everything built can be sold.
var soldGoals = []string{"level-10", "level-20", "level-30", "build-all", "max-all"}

// StarGoals is every goal with its progress, in StarGoalDefs order.
func StarGoals(v *StarView) []StarGoal {
	level := CasinoLevelOf(&v.Casino).Level
	sold := 0
	if v.Casino.Legacy != nil {
		sold = len(v.Casino.Legacy.Done)
	}
	gamesAt := func(least int) int {
		n := 0
		for _, game := range TycoonGames {
			if v.Casino.Games[game.Slug] >= least {
				n++
			}
		}
		return n
	}
	among := func(wanted, have []string) int {
		n := 0
		for _, item := range wanted {
			if slices.Contains(have, item) {
				n++
			}
		}
		return n
	}
	tally := func(key string) (have, need int) {
		switch key {
		case "level-10":
			return level, 10
		case "level-20":
			return level, 20
		case "level-30":
			return level, 30
		case "build-all":
			return gamesAt(1), len(TycoonGames)
		case "max-all":
			return gamesAt(MaxLevel), len(TycoonGames)
		case "play-all":
			return among(CityGames(HomeCity), v.Played), len(TycoonGames)
		case "all-specials":
			return among(SpecialTypes, v.Specials), len(SpecialTypes)
		case "all-cosmetics":
			return among(ChipCosmetics, v.Cosmetics), len(ChipCosmetics)
		case "tour-1":
			return sold, 1
		case "tour-3":
			return sold, tourCities
		}
		panic("rules: no tally for star goal " + key)
	}
	goals := make([]StarGoal, len(StarGoalDefs))
	for i, def := range StarGoalDefs {
		have, need := tally(def.Key)
		if slices.Contains(v.Kept, def.Key) || sold > 0 && slices.Contains(soldGoals, def.Key) {
			have = need
		}
		goals[i] = StarGoal{StarGoalDef: def, Done: have >= need, Have: min(have, need), Need: need}
	}
	return goals
}

// DoneGoals are the keys of the goals that are done, in order.
func DoneGoals(goals []StarGoal) []string {
	keys := []string{}
	for _, goal := range goals {
		if goal.Done {
			keys = append(keys, goal.Key)
		}
	}
	return keys
}

// GoalLevel is the number of goals done.
func GoalLevel(v *StarView) int { return len(DoneGoals(StarGoals(v))) }

// StarLevel is the goals done, but never under a level the hub holds already (stars
// earned with older goals stay).
func StarLevel(goalsDone, reported int) int { return min(MaxStarLevel, max(goalsDone, reported)) }

// GoalSummary is what the wallet and the Stars sheet show.
func GoalSummary(v *StarView, reported int) StarSummary {
	goals := StarGoals(v)
	return StarSummary{Level: StarLevel(len(DoneGoals(goals)), reported), Max: MaxStarLevel, Reported: reported, Goals: goals}
}

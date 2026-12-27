package rules

import (
	"slices"
	"strconv"
)

// The casino level: the chips every finished build step cost earn XP, and the level
// unlocks games and decorations. Worked out from the build, never stored.

// MaxCasinoLevel is the top level.
const MaxCasinoLevel = 35

// xpChips is how many chips of finished build steps make one XP.
const xpChips = 10

// CasinoLevel is a casino's level (1 to MaxCasinoLevel) and XP. LevelXp is where this
// level starts, NextXp where the next one does (nil at the top).
type CasinoLevel struct {
	Level   int  `json:"level"`
	Xp      int  `json:"xp"`
	LevelXp int  `json:"levelXp"`
	NextXp  *int `json:"nextXp"`
}

func itoa(n int) string { return strconv.Itoa(n) }

// CasinoValue is the chips it took to build everything finished in this casino, at
// catalog prices: owned zones, game levels and upgrade levels. The leaderboard's score,
// and what XP is made of. Gems can't buy it.
func CasinoValue(v *View) float64 {
	chips := 0.0
	for _, zone := range Zones {
		if slices.Contains(v.Zones, zone.ID) {
			chips += zone.Cost.Chips
		}
	}
	sum := func(levels []Cost, level int) {
		for i := 0; i < min(level, len(levels)); i++ {
			chips += levels[i].Chips
		}
	}
	for _, game := range TycoonGames {
		sum(LadderStepOf(game.Slug, v.Legacy).Levels, v.Games[game.Slug])
	}
	for _, upgrade := range Upgrades {
		sum(upgrade.Levels, v.Upgrades[upgrade.ID])
	}
	return chips
}

// LevelForXp is the level xp reaches.
func LevelForXp(xp int) int {
	level := 1
	for level < MaxCasinoLevel && xp >= catalog.LevelXp[level] {
		level++
	}
	return level
}

// CasinoLevelOf is a casino's level.
func CasinoLevelOf(v *View) CasinoLevel {
	xp := int(CasinoValue(v) / xpChips)
	level := LevelForXp(xp)
	out := CasinoLevel{Level: level, Xp: xp, LevelXp: catalog.LevelXp[level-1]}
	if level < MaxCasinoLevel {
		out.NextXp = &catalog.LevelXp[level]
	}
	return out
}

// GameUnlockLevel is the casino level a game needs before it can be built, in the casino's city.
func GameUnlockLevel(slug string, l *LegacyState) int {
	if step := LadderStepOf(slug, l); step != nil {
		return step.Unlock
	}
	return MaxCasinoLevel
}

// RoomLook is the look (0-5: carpet, walls, lights) of a casino of this level.
func RoomLook(level int) int {
	look := 0
	for _, at := range catalog.RoomLookLevels {
		if level >= at {
			look++
		}
	}
	return look
}

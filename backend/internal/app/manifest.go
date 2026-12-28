package app

import (
	"fmt"
	"strings"

	"polynuxcasino/internal/games"
	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/rules"
)

// Manifest is what the casino declares to the hub: one game, "casino", with its ten star
// levels (one per casino goal reached).
func (a *App) Manifest() hub.Manifest {
	// The version gets a new picture (art/blender/cover.py) past the CDN and browser caches.
	cover := a.Config.PublicURL + "/images/casino-cover.webp?v=3"
	stars := make([]hub.ManifestStar, len(rules.StarLevels))
	for i, level := range rules.StarLevels {
		stars[i] = hub.ManifestStar{Key: level.Key, Name: level.Name, Description: level.Description}
	}
	return hub.Manifest{Games: []hub.ManifestGame{{
		Slug:        rules.CasinoGameSlug,
		Visibility:  "public",
		Name:        "Polynux Casino",
		Tagline:     "Build your own casino and play every game in it",
		Description: gamePage(),
		PlayPath:    "/",
		Icon:        rules.CasinoIcon,
		Cover:       &cover,
		Accent:      "#e0a100",
		Stars:       stars,
	}}}
}

// gamePage is the hub's game page (Markdown): what you do here, not a list of every game.
func gamePage() string {
	slots := 0
	var tables []string
	for _, game := range games.All() {
		if game.Kind == "slot" {
			slots++
		}
		if game.Live {
			tables = append(tables, game.Name)
		}
	}
	return strings.Join([]string{
		"Start with two machines in a back room and turn them into the biggest casino in town.",
		fmt.Sprintf("**Play.** %d games: %d slots with their own bonuses, roulette, dice and other originals, and live tables where you sit with other players (%s).", len(games.All()), slots, strings.Join(tables, ", ")),
		"**Build.** Your guests bring in coins, and coins win chips. Spend those on new rooms, better machines and decorations, all the way up to the Rooftop.",
		fmt.Sprintf("**Move on.** Sell a finished casino and open the next one in another city. There are %d, each with its own rules.", len(rules.Cities)),
		"Drop by other players' casinos too: you can walk around and play there. Ten goals earn the ten stars, from casino level 10 to a World Tour of three cities.",
	}, "\n\n")
}

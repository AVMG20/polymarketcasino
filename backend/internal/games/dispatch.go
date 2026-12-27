package games

import (
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/slots/aethergates"
	"polynuxcasino/internal/slots/bookofshadows"
	"polynuxcasino/internal/slots/candymadness"
	"polynuxcasino/internal/slots/emberportals"
	"polynuxcasino/internal/slots/fireinthehole"
	"polynuxcasino/internal/slots/krakenways"
	"polynuxcasino/internal/slots/nova7s"
	"polynuxcasino/internal/slots/piggyriot"
	"polynuxcasino/internal/slots/polymasters"
	"polynuxcasino/internal/slots/spinata"
	"polynuxcasino/internal/slots/stickypaws"
	"polynuxcasino/internal/slots/trashpanda"
	"polynuxcasino/internal/slots/xenoslot"
)

// Every game with a one-request round. Live tables are played over a socket and
// multi-step games through Step; neither has a play endpoint.
var plays = map[string]play.Func{
	"aethergates":   aethergates.Play,
	"bookofshadows": bookofshadows.Play,
	"candymadness":  candymadness.Play,
	"dice":          Dice,
	"emberportals":  emberportals.Play,
	"fireinthehole": fireinthehole.Play,
	"krakenways":    krakenways.Play,
	"limbo":         Limbo,
	"magichands":    MagicHands,
	"nova7s":        nova7s.Play,
	"piggyriot":     piggyriot.Play,
	"plinko":        Plinko,
	"polymasters":   polymasters.Play,
	"roulette":      Roulette,
	"spinata":       spinata.Play,
	"stickypaws":    stickypaws.Play,
	"trashpanda":    trashpanda.Play,
	"wheel":         Wheel,
	"xenoslot":      xenoslot.Play,
}

var stepGames = map[string]StepGame{"mines": Mines, "hilo": Hilo}

// For is the round of a quick game or slot.
func For(slug string) (play.Func, bool) {
	fn, ok := plays[slug]
	return fn, ok
}

// Step is the rules of a multi-step game.
func Step(slug string) (StepGame, bool) {
	game, ok := stepGames[slug]
	return game, ok
}

// StakeFromOptions: the stake is worked out from the options (a roulette layout) and the request's bet is ignored.
func StakeFromOptions(slug string) bool { return slug == "roulette" }

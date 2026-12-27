package games

import (
	"testing"

	"polynuxcasino/internal/play"
	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/rng"
)

func TestQuickGames(t *testing.T) {
	for slug, fn := range map[string]play.Func{
		"dice": Dice, "limbo": Limbo, "wheel": Wheel, "roulette": Roulette, "plinko": Plinko, "magichands": MagicHands,
	} {
		t.Run(slug, func(t *testing.T) {
			t.Parallel()
			playtest.Run(t, slug, fn)
		})
	}
}

func TestEveryListedGameIsImplementedOnce(t *testing.T) {
	seen := map[string]bool{}
	for _, info := range All() {
		if seen[info.Slug] {
			t.Errorf("%s is listed twice", info.Slug)
		}
		seen[info.Slug] = true
		_, quick := For(info.Slug)
		step, steps := Step(info.Slug)
		if quick == (info.Live || info.Steps) {
			t.Errorf("%s: has a round = %v, live %v, steps %v", info.Slug, quick, info.Live, info.Steps)
		}
		if steps != info.Steps || (steps && step.Slug() != info.Slug) {
			t.Errorf("%s: has step rules = %v, want %v", info.Slug, steps, info.Steps)
		}
		if info.MinBet <= 0 || info.MaxBet < info.MinBet || info.Name == "" {
			t.Errorf("%s: bad registry entry %+v", info.Slug, info)
		}
	}
	for slug := range plays {
		if !seen[slug] {
			t.Errorf("%s is implemented but not in the registry", slug)
		}
	}
	for slug := range stepGames {
		if !seen[slug] {
			t.Errorf("%s has step rules but is not in the registry", slug)
		}
	}
	if len(seen) != 25 {
		t.Errorf("%d games listed", len(seen))
	}
}

func TestStakeAboveTheMaximumIsRefused(t *testing.T) {
	tiles := make([]any, 40)
	for i := range tiles {
		tiles[i] = float64(i)
	}
	for _, c := range []struct {
		play    play.Func
		bet     float64
		options map[string]any
		refused string
	}{
		{Plinko, 100_000, map[string]any{"balls": 10.0}, ""},
		{Plinko, 100_000.0001, map[string]any{"balls": 10.0}, "At most 1.000.000 coins per drop"},
		{MagicHands, 25_000, map[string]any{"placements": tiles}, ""},
		{MagicHands, 25_000.0001, map[string]any{"placements": tiles}, "At most 1.000.000 coins per round"},
	} {
		out, err := c.play(play.Input{Bet: c.bet, Options: c.options, Rng: rng.NewSeeded(1)})
		if refusal(t, err) != c.refused {
			t.Errorf("bet %v: got %v, want %q", c.bet, err, c.refused)
		}
		if err == nil && out.Stake != 1_000_000 {
			t.Errorf("bet %v stakes %v", c.bet, out.Stake)
		}
	}
}

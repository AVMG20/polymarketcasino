// Package playtest replays a game's golden rounds (scripts/golden/games.ts).
package playtest

import (
	"errors"
	"fmt"
	"testing"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

type played struct {
	Outcome play.Outcome `json:"outcome"`
	State   uint32       `json:"state"`
}

// Run plays every golden round of slug with fn and compares outcome, summary and generator state.
func Run(t *testing.T, slug string, fn play.Func) {
	var want struct {
		Bets   []float64
		Rounds []struct {
			Seed    uint32
			Bet     float64
			Options map[string]any
			Outcome any
			State   uint32
		}
		Blocks []struct {
			Options map[string]any
			From    uint32
			Count   int
			Hash    string
		}
		Bad []struct {
			Options map[string]any
			Message string
		}
	}
	golden.Load(t, "game-"+slug+".json.gz", &want)
	round := func(options map[string]any, seed uint32) (played, error) {
		r := rng.NewSeeded(seed)
		out, err := fn(play.Input{Bet: want.Bets[int(seed)%len(want.Bets)], Options: options, Rng: r})
		return played{out, r.State}, err
	}
	for _, w := range want.Rounds {
		got, err := round(w.Options, w.Seed)
		if err != nil {
			t.Fatalf("seed %d %v: %v", w.Seed, w.Options, err)
		}
		golden.Equal(t, fmt.Sprintf("seed %d bet %v options %s", w.Seed, w.Bet, golden.Canon(w.Options)), got, map[string]any{"outcome": w.Outcome, "state": w.State})
	}
	for _, w := range want.Blocks {
		values := make([]any, w.Count)
		for i := range values {
			got, err := round(w.Options, w.From+uint32(i))
			if err != nil {
				t.Fatalf("seed %d %v: %v", w.From+uint32(i), w.Options, err)
			}
			values[i] = got
		}
		if golden.Hash(values...) != w.Hash {
			t.Fatalf("a round of seeds %d-%d differs, options %s; find it with bun scripts/golden/round.ts %s <seed> <bet> (bet = %v[seed %% %d])",
				w.From, w.From+uint32(w.Count)-1, golden.Canon(w.Options), slug, want.Bets, len(want.Bets))
		}
	}
	for _, w := range want.Bad {
		_, err := round(w.Options, 1)
		if e, ok := errors.AsType[*apierr.RangeError](err); !ok || e.Message != w.Message {
			t.Errorf("options %s: got %v, want RangeError %q", golden.Canon(w.Options), err, w.Message)
		}
	}
}

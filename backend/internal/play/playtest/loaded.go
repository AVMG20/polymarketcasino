package playtest

import (
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

// Loaded is a seeded generator that leans on a random part of [0, 1) for a while,
// then on another (loadedRng in scripts/golden/loaded.ts). Boards fill with one
// symbol and features run on, so branches a fair generator practically never
// reaches (max wins, spin limits) come up.
type Loaded struct {
	rng.Seeded
	left      int
	at, share float64
}

func (l *Loaded) Next() float64 {
	if l.left == 0 {
		l.left = 1 << int(l.Seeded.Next()*12)
		l.at = l.Seeded.Next()
		l.share = l.Seeded.Next()
	}
	l.left--
	leans := l.Seeded.Next() < l.share
	roll := l.Seeded.Next()
	if !leans {
		return roll
	}
	value := l.at + float64(roll*0.05)
	if value < 1 {
		return value
	}
	return value - 1
}

// RunLoaded plays the golden rounds of slug that ran on a Loaded generator.
func RunLoaded(t *testing.T, slug string, fn play.Func) {
	var want struct {
		Bets   []float64
		Blocks []struct {
			Options map[string]any
			From    uint32
			Count   int
			Hash    string
		}
	}
	golden.Load(t, "loaded-"+slug+".json.gz", &want)
	for _, w := range want.Blocks {
		values := make([]any, w.Count)
		for i := range values {
			seed := w.From + uint32(i)
			r := &Loaded{Seeded: rng.Seeded{State: seed}}
			out, err := fn(play.Input{Bet: want.Bets[int(seed)%len(want.Bets)], Options: w.Options, Rng: r})
			if err != nil {
				t.Fatalf("seed %d %v: %v", seed, w.Options, err)
			}
			values[i] = played{out, r.State}
		}
		if golden.Hash(values...) != w.Hash {
			t.Fatalf("a loaded round of seeds %d-%d differs, options %s", w.From, w.From+uint32(w.Count)-1, golden.Canon(w.Options))
		}
	}
}

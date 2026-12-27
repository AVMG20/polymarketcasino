package games

import (
	"encoding/json"
	"errors"
	"fmt"
	"testing"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/rng"
)

// look is everything the server reads of a state (scripts/golden/steps.ts).
type look struct {
	State      StepState      `json:"state"`
	JSON       string         `json:"json"`
	Status     string         `json:"status"`
	Multiplier float64        `json:"multiplier"`
	CanCashOut bool           `json:"canCashOut"`
	View       any            `json:"view"`
	Summary    map[string]any `json:"summary"`
	CashOut    attempt        `json:"cashOut"`
}

type attempt struct {
	Value StepState `json:"value,omitempty"`
	Error string    `json:"error,omitempty"`
}

type move struct {
	Error string `json:"error,omitempty"`
	After *look  `json:"after,omitempty"`
	Rng   uint32 `json:"rng"`
}

type round struct {
	Start look   `json:"start"`
	Moves []move `json:"moves"`
}

func refusal(t *testing.T, err error) string {
	t.Helper()
	if err == nil {
		return ""
	}
	e, ok := errors.AsType[*apierr.RangeError](err)
	if !ok {
		t.Fatalf("not a RangeError: %v", err)
	}
	return e.Message
}

func lookAt(t *testing.T, game StepGame, s StepState) look {
	raw, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	cashed, err := game.CashOut(s)
	return look{s, string(raw), s.Status(), game.Multiplier(s), game.CanCashOut(s), game.View(s), game.Summary(s), attempt{cashed, refusal(t, err)}}
}

func replay(t *testing.T, game StepGame, seed uint32, options map[string]any, actions []map[string]any) round {
	t.Helper()
	r := rng.NewSeeded(seed)
	state, err := game.Start(r, options)
	if err != nil {
		t.Fatal(err)
	}
	out := round{Start: lookAt(t, game, state), Moves: []move{}}
	for _, action := range actions {
		// Every move goes through the stored form, like the server's.
		raw, _ := json.Marshal(state)
		if state, err = game.Decode(raw); err != nil {
			t.Fatal(err)
		}
		next, err := game.Act(state, action, r)
		m := move{Error: refusal(t, err), Rng: r.State}
		if err == nil {
			state = next
			after := lookAt(t, game, next)
			m.After = &after
		}
		out.Moves = append(out.Moves, m)
	}
	return out
}

func TestStepGames(t *testing.T) {
	for _, game := range []StepGame{Mines, Hilo} {
		t.Run(game.Slug(), func(t *testing.T) {
			var want struct {
				Rounds []struct {
					Seed    uint32
					Options map[string]any
					Start   any
					Moves   []struct {
						Action map[string]any
						Error  string
						After  any
						Rng    uint32
					}
				}
				Blocks []struct {
					Rounds []struct {
						Seed    uint32
						Options map[string]any
						Actions []map[string]any
					}
					Hash string
				}
				Bad []struct {
					Options map[string]any
					Message string
				}
			}
			golden.Load(t, "steps-"+game.Slug()+".json.gz", &want)
			for _, w := range want.Rounds {
				var actions []map[string]any
				moves := []any{}
				for _, m := range w.Moves {
					actions = append(actions, m.Action)
					entry := map[string]any{"rng": m.Rng}
					if m.Error != "" {
						entry["error"] = m.Error
					} else {
						entry["after"] = m.After
					}
					moves = append(moves, entry)
				}
				golden.Equal(t, fmt.Sprintf("seed %d", w.Seed), replay(t, game, w.Seed, w.Options, actions), map[string]any{"start": w.Start, "moves": moves})
			}
			for i, w := range want.Blocks {
				var rounds []any
				for _, r := range w.Rounds {
					rounds = append(rounds, replay(t, game, r.Seed, r.Options, r.Actions))
				}
				if golden.Hash(rounds...) != w.Hash {
					t.Errorf("a round of block %d (seeds from %d) differs", i, w.Rounds[0].Seed)
				}
			}
			for _, w := range want.Bad {
				if _, err := game.Start(rng.NewSeeded(1), w.Options); refusal(t, err) != w.Message {
					t.Errorf("options %v: got %v, want %q", w.Options, err, w.Message)
				}
			}
		})
	}
}

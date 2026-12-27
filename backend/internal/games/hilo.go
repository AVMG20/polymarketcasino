package games

import (
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/rng"
)

const (
	hiloRTP           = 0.975
	hiloSkips         = 3
	hiloMaxMultiplier = 1_000_000
	hiloRanks         = 13
)

// Hilo is Card Climb: guess whether the next card is higher or lower. Every
// card comes from a full, freshly shuffled deck, so the odds never depend on
// what came before. A right guess on w winning ranks multiplies by the fair
// 13 / w and the round starts at the house share, so the edge is taken once per
// round however long it runs. It cashes out on its own at the cap.
var Hilo StepGame = hiloGame{}

type hiloGame struct{}

type hiloCard struct {
	// Rank is 1 (A, low) to 13 (K, high); Suit 0 ♠, 1 ♥, 2 ♦, 3 ♣ is only looks.
	Rank int `json:"rank"`
	Suit int `json:"suit"`
}

type hiloStep struct {
	// Card is what the move was made on, Next what came.
	Card hiloCard `json:"card"`
	// Guess is null for a skip.
	Guess *string  `json:"guess"`
	Next  hiloCard `json:"next"`
	Won   bool     `json:"won"`
}

type hiloState struct {
	Phase string     `json:"status"`
	Card  hiloCard   `json:"card"`
	Steps []hiloStep `json:"steps"`
	// Wins are the winning ranks of every right guess: the multiplier is RTP × Π 13 / w.
	Wins  []int `json:"wins"`
	Skips int   `json:"skips"`
}

type hiloOption struct {
	Guess string `json:"guess"`
	// Wins is how many of the 13 ranks win.
	Wins   int     `json:"wins"`
	Chance float64 `json:"chance"`
	// Factor is what a right guess multiplies the round by.
	Factor float64 `json:"factor"`
}

type hiloView struct {
	Card       hiloCard     `json:"card"`
	Steps      []hiloStep   `json:"steps"`
	Status     string       `json:"status"`
	Multiplier float64      `json:"multiplier"`
	SkipsLeft  int          `json:"skipsLeft"`
	Options    []hiloOption `json:"options"`
}

// hiloOptions is the guesses a card allows. "Higher" and "lower" include the
// same rank, except on A and K, where "same" is a guess of its own.
func hiloOptions(rank int) []hiloOption {
	option := func(guess string, wins int) hiloOption {
		return hiloOption{guess, wins, float64(wins) / hiloRanks, hiloRanks / float64(wins)}
	}
	switch {
	case rank <= 1:
		return []hiloOption{option("higher", 12), option("same", 1)}
	case rank >= hiloRanks:
		return []hiloOption{option("lower", 12), option("same", 1)}
	}
	return []hiloOption{option("higher", hiloRanks+1-rank), option("lower", rank)}
}

func hiloWins(rank int, guess string, next int) bool {
	switch guess {
	case "same":
		return next == rank
	case "higher":
		return next > rank || (next == rank && rank > 1)
	}
	return next < rank || (next == rank && rank < hiloRanks)
}

func hiloMultiplier(wins []int) float64 {
	if len(wins) == 0 {
		return 1
	}
	fair := 1.0
	for _, w := range wins {
		fair *= hiloRanks / float64(w)
	}
	return min(hiloMaxMultiplier, floorMultiplier(hiloRTP*fair))
}

func drawHiloCard(r rng.Rng) hiloCard {
	n := int(math.Floor(r.Next() * 52))
	return hiloCard{Rank: n%hiloRanks + 1, Suit: n / hiloRanks}
}

func (hiloGame) Slug() string { return "hilo" }

func (hiloGame) Start(r rng.Rng, _ map[string]any) (StepState, error) {
	return &hiloState{Phase: StepOpen, Card: drawHiloCard(r), Steps: []hiloStep{}, Wins: []int{}}, nil
}

func (hiloGame) Decode(raw []byte) (StepState, error) {
	s := &hiloState{Steps: []hiloStep{}, Wins: []int{}}
	if err := json.Unmarshal(raw, s); err != nil {
		return nil, fmt.Errorf("hilo state: %w", err)
	}
	return s, nil
}

func (s *hiloState) Status() string { return s.Phase }

func (hiloGame) Act(state StepState, action map[string]any, r rng.Rng) (StepState, error) {
	s := state.(*hiloState)
	if s.Phase != StepOpen {
		return nil, apierr.Range("The round is over")
	}
	next := *s
	if action["type"] == "skip" {
		if s.Skips >= hiloSkips {
			return nil, apierr.Range("No skips left")
		}
		next.Card = drawHiloCard(r)
		next.Skips++
		next.Steps = append(slices.Clone(s.Steps), hiloStep{Card: s.Card, Next: next.Card})
		return &next, nil
	}
	if action["type"] != "guess" {
		return nil, apierr.Range("Guess or skip")
	}
	guess, _ := action["guess"].(string)
	options := hiloOptions(s.Card.Rank)
	i := slices.IndexFunc(options, func(o hiloOption) bool { return o.Guess == guess })
	if i < 0 {
		var allowed []string
		for _, o := range options {
			allowed = append(allowed, o.Guess)
		}
		return nil, apierr.Range("Pick " + strings.Join(allowed, " or "))
	}
	next.Card = drawHiloCard(r)
	won := hiloWins(s.Card.Rank, guess, next.Card.Rank)
	next.Steps = append(slices.Clone(s.Steps), hiloStep{Card: s.Card, Guess: &guess, Next: next.Card, Won: won})
	if !won {
		next.Phase = StepLost
		return &next, nil
	}
	next.Wins = append(slices.Clone(s.Wins), options[i].Wins)
	if hiloMultiplier(next.Wins) >= hiloMaxMultiplier {
		next.Phase = StepCashed
	}
	return &next, nil
}

func (hiloGame) CanCashOut(state StepState) bool {
	s := state.(*hiloState)
	return s.Phase == StepOpen && len(s.Wins) > 0
}

func (g hiloGame) CashOut(state StepState) (StepState, error) {
	s := state.(*hiloState)
	if !g.CanCashOut(s) {
		return nil, apierr.Range("Make a right guess first")
	}
	next := *s
	next.Phase = StepCashed
	return &next, nil
}

func (hiloGame) Multiplier(state StepState) float64 {
	s := state.(*hiloState)
	if s.Phase == StepLost {
		return 0
	}
	return hiloMultiplier(s.Wins)
}

func (g hiloGame) View(state StepState) any {
	s := state.(*hiloState)
	return hiloView{s.Card, s.Steps, s.Phase, g.Multiplier(s), hiloSkips - s.Skips, hiloOptions(s.Card.Rank)}
}

func (g hiloGame) Summary(state StepState) map[string]any {
	s := state.(*hiloState)
	return map[string]any{"guesses": len(s.Wins), "skips": s.Skips, "status": s.Phase, "multiplier": g.Multiplier(s)}
}

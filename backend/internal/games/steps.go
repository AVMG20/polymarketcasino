package games

import (
	"math"

	"polynuxcasino/internal/rng"
)

// Where a multi-step round stands (StepState.Status).
const (
	// StepOpen: the player moves or cashes out.
	StepOpen = "open"
	// StepLost: busted, pays nothing.
	StepLost = "lost"
	// StepCashed: cashed out (by the player, or automatically), pays bet × multiplier.
	StepCashed = "cashed"
)

// StepState is one round's state, secrets included: never send it to the client.
// It is immutable. json.Marshal gives what step_rounds.state stores, in the
// TypeScript server's format, so rounds carry over both ways.
type StepState interface {
	Status() string
}

// StepGame is the rules of a multi-step game (Gem Dig, Card Climb): a round is
// started with a stake, advanced one move at a time and ends in a bust, a
// cash-out or an automatic cash-out (the board is cleared or the cap reached).
// Every StepState passed in must come from the same game.
type StepGame interface {
	Slug() string
	// Start parses the options and sets the round up. Bad options are an *apierr.RangeError.
	Start(r rng.Rng, options map[string]any) (StepState, error)
	// Decode reads a stored state.
	Decode(state []byte) (StepState, error)
	// Act makes one move and returns the next state. A move that isn't allowed is an *apierr.RangeError.
	Act(state StepState, action map[string]any, r rng.Rng) (StepState, error)
	// CanCashOut is false without any progress: cashing out would be a free refund.
	CanCashOut(state StepState) bool
	CashOut(state StepState) (StepState, error)
	// Multiplier is what cashing out pays now, × the bet (0 once lost).
	Multiplier(state StepState) float64
	// View is what the client may see: secrets only once the round is over.
	View(state StepState) any
	// Summary is a new map to keep with the round in game_rounds (without the bet).
	Summary(state StepState) map[string]any
}

// floorMultiplier rounds a cumulative multiplier down to 0.0001, with an epsilon for binary floats.
func floorMultiplier(value float64) float64 {
	return math.Floor(float64(value*10_000)+1e-6) / 10_000
}

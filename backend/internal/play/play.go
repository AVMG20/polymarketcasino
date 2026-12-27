// Package play is what every game's server half has in common.
package play

import "polynuxcasino/internal/rng"

// Input is one round to play. Options is the request's `options` object as
// decoded JSON (numbers are float64), never nil; each game validates it itself.
type Input struct {
	Bet     float64
	Options map[string]any
	Rng     rng.Rng
}

// Outcome is a played round. Settling the money is not the game's job.
type Outcome struct {
	Stake  float64 `json:"stake"`
	Payout float64 `json:"payout"`
	// Result goes to the client to replay.
	Result any `json:"result"`
	// Summary is kept with the round in game_rounds.
	Summary any `json:"summary"`
	// Multiple is set by a round of several bets (balls, hands, a layout): the best return of one of them, × its bet (missions).
	Multiple *float64 `json:"multiple,omitempty"`
}

// Func plays one round. Bad options are an *apierr.RangeError (a 400); any other error is a bug.
type Func func(Input) (Outcome, error)

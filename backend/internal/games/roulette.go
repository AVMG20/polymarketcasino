package games

import (
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
)

const (
	roulettePockets = 37
	rouletteMaxBets = 40
)

var errRouletteBet = apierr.Range("Invalid roulette bet")

func isRed(pocket int) bool {
	switch pocket {
	case 1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36:
		return true
	}
	return false
}

func pocketColor(pocket int) string {
	switch {
	case pocket == 0:
		return "green"
	case isRed(pocket):
		return "red"
	}
	return "black"
}

// rouletteBet is a spot on the layout. Value is set for straight (0-36), dozen and column (1-3) only.
type rouletteBet struct {
	Kind   string  `json:"kind"`
	Value  *int    `json:"value,omitempty"`
	Amount float64 `json:"amount"`
}

// covers is whether the bet wins on pocket. The bet is valid.
func (b rouletteBet) covers(pocket int) bool {
	if b.Kind == "straight" {
		return pocket == *b.Value
	}
	if pocket == 0 {
		return false
	}
	switch b.Kind {
	case "red":
		return isRed(pocket)
	case "black":
		return !isRed(pocket)
	case "odd":
		return pocket%2 == 1
	case "even":
		return pocket%2 == 0
	case "low":
		return pocket <= 18
	case "high":
		return pocket >= 19
	case "dozen":
		return (pocket-1)/12 == *b.Value-1
	default: // column
		return (pocket-*b.Value)%3 == 0
	}
}

// returns is what a winning bet pays per coin staked, stake included: 36 / covered pockets.
func (b rouletteBet) returns() float64 {
	switch b.Kind {
	case "straight":
		return 36
	case "dozen", "column":
		return 3
	}
	return 2
}

type rouletteSettled struct {
	rouletteBet
	Won    bool    `json:"won"`
	Payout float64 `json:"payout"`
}

type rouletteResult struct {
	Pocket int               `json:"pocket"`
	Color  string            `json:"color"`
	Bets   []rouletteSettled `json:"bets"`
}

type rouletteSummary struct {
	Pocket int `json:"pocket"`
	Bets   int `json:"bets"`
}

// parseRouletteBet checks one bet of the client's list, in the order the TypeScript rules do (each refusal has its own message).
func parseRouletteBet(raw any) (rouletteBet, error) {
	fields, _ := raw.(map[string]any)
	kind, _ := fields["kind"].(string)
	numbered := kind == "straight" || kind == "dozen" || kind == "column"
	given, hasValue := fields["value"]
	// Outside bets ignore a value; on the others only a number will do (missing is refused below).
	if _, number := given.(float64); numbered && hasValue && !number {
		return rouletteBet{}, errRouletteBet
	}
	amount, ok := fields["amount"].(float64)
	if !ok || !money.IsAmount(amount) || amount <= 0 {
		return rouletteBet{}, apierr.Range("Every bet needs a coin amount with at most 4 decimals")
	}
	bet := rouletteBet{Kind: kind, Amount: amount}
	switch kind {
	case "red", "black", "odd", "even", "low", "high":
		return bet, nil
	case "straight", "dozen", "column":
		low, high := 1, 3
		if kind == "straight" {
			low, high = 0, 36
		}
		if value, ok := whole(given, low, high); ok {
			bet.Value = &value
			return bet, nil
		}
	}
	return rouletteBet{}, errRouletteBet
}

// parseRouletteBets validates the client's list and merges bets on one spot, in the order the spots first appear.
func parseRouletteBets(input any) ([]rouletteBet, error) {
	list, _ := input.([]any)
	if len(list) == 0 {
		return nil, apierr.Range("Place at least one bet")
	}
	tooMany := apierr.Rangef("At most %d bets per spin", rouletteMaxBets)
	if len(list) > rouletteMaxBets*4 {
		return nil, tooMany
	}
	type spot struct {
		kind  string
		value int
	}
	seen := make(map[spot]int, len(list))
	bets := make([]rouletteBet, 0, len(list))
	for _, raw := range list {
		bet, err := parseRouletteBet(raw)
		if err != nil {
			return nil, err
		}
		key := spot{kind: bet.Kind}
		if bet.Value != nil {
			key.value = *bet.Value
		}
		if i, ok := seen[key]; ok {
			bets[i].Amount = money.Sum(bets[i].Amount, bet.Amount)
			continue
		}
		seen[key] = len(bets)
		bet.Amount = money.Sum(bet.Amount)
		bets = append(bets, bet)
	}
	if len(bets) > rouletteMaxBets {
		return nil, tooMany
	}
	return bets, nil
}

// Roulette is single-zero European roulette (2.70% edge on every bet). The
// stake is the sum of options.bets; in.Bet is ignored.
func Roulette(in play.Input) (play.Outcome, error) {
	bets, err := parseRouletteBets(in.Options["bets"])
	if err != nil {
		return play.Outcome{}, err
	}
	minBet := bySlug["roulette"].MinBet
	stake := 0.0
	for _, bet := range bets {
		stake = money.Sum(stake, bet.Amount)
	}
	for _, bet := range bets {
		if bet.Amount < minBet {
			return play.Outcome{}, apierr.Rangef("Every bet is at least %s coins", money.Format(minBet))
		}
	}
	if err := overMaximum("roulette", stake, "spin"); err != nil {
		return play.Outcome{}, err
	}

	pocket := int(math.Floor(in.Rng.Next() * roulettePockets))
	result := rouletteResult{Pocket: pocket, Color: pocketColor(pocket), Bets: make([]rouletteSettled, len(bets))}
	payout, best := 0.0, 0.0
	for i, bet := range bets {
		settled := rouletteSettled{rouletteBet: bet, Won: bet.covers(pocket)}
		if settled.Won {
			settled.Payout = money.PayFor(bet.Amount, bet.returns())
		}
		result.Bets[i] = settled
		payout = money.Sum(payout, settled.Payout)
		best = bestMultiple(best, bet.Amount, settled.Payout)
	}
	return play.Outcome{Stake: stake, Payout: payout, Result: result, Summary: rouletteSummary{pocket, len(bets)}, Multiple: &best}, nil
}

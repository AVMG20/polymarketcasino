package app

import (
	"context"
	"errors"
	"fmt"
	"math"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// RoundResponse is a played and settled round.
type RoundResponse struct {
	RoundID string  `json:"roundId"`
	Game    string  `json:"game"`
	Stake   float64 `json:"stake"`
	Payout  float64 `json:"payout"`
	Result  any     `json:"result"`
	// Balance is the coins after the round. The client applies it once its animation is done.
	Balance float64 `json:"balance"`
	// Stars is the star level change this round caused, once the hub confirmed it.
	Stars *StarChange `json:"stars"`
	// Chips is the chip balance after the round (every payout is chips).
	Chips float64 `json:"chips"`
	// The stake's two parts: coins first, then chips for the rest.
	StakeCoins float64 `json:"stakeCoins"`
	StakeChips float64 `json:"stakeChips"`
	// ChipsEarned is the payout, paid in chips.
	ChipsEarned float64 `json:"chipsEarned"`
	// Rakeback is the coins the stake put in the player's own cage (0 when they went to the casino they visit).
	Rakeback float64 `json:"rakeback"`
	// RakebackPot is the player's rakeback pot after the round, when it grew; else null.
	RakebackPot *float64 `json:"rakebackPot"`
}

// parseBet is a bet as the server accepts it: a JSON number (no strings, arrays or
// booleans that would coerce) within the game's limits, at most four decimals.
func parseBet(value any, info games.Info) (float64, error) {
	bet, ok := value.(float64)
	if !ok || !money.IsAmount(bet) || bet < info.MinBet || bet > info.MaxBet {
		return 0, apierr.Newf(400, "Bet between %s and %s coins, at most 4 decimals", money.Format(info.MinBet), money.Format(info.MaxBet))
	}
	return money.Normalize(bet), nil
}

// ruleError turns the rules' RangeError (a bad option or move) into a 400.
func ruleError(err error) error {
	if e, ok := errors.AsType[*apierr.RangeError](err); ok {
		return apierr.New(400, e.Message)
	}
	return err
}

// PlayRound plays and settles one round. The outcome is decided first (pure,
// CSPRNG), then stake and payout land in one immediate transaction: the debits'
// own guards enforce affordability, so a round the player can't cover never pays.
//
// The stake is paid from coins first, then chips; the whole payout, stake
// included, is paid in chips. The game must be built in My Casino, or in the
// casino being visited (body.host), whose owner then gets the stake's rakeback.
func (a *App) PlayRound(ctx context.Context, playerID, slug string, body map[string]any) (*RoundResponse, error) {
	info, _ := games.Find(slug)
	playGame, ok := games.For(slug)
	if !ok {
		return nil, apierr.New(404, "Unknown game")
	}
	host, err := parseHost(body["host"])
	if err != nil {
		return nil, err
	}
	in := play.Input{Options: js.Object(body["options"]), Rng: a.Rng}
	if !games.StakeFromOptions(slug) {
		if in.Bet, err = parseBet(body["bet"], info); err != nil {
			return nil, err
		}
	}
	outcome, err := playGame(in)
	if err != nil {
		return nil, ruleError(err)
	}
	// Every game bounds its own stake (bet × buy cost, or the sum of a layout).
	if !money.IsAmount(outcome.Stake) || outcome.Stake <= 0 {
		return nil, apierr.New(400, "Stake out of range")
	}
	// A win above money.Max (limbo's top target on the top bet) pays that: the chip ledger refuses more.
	won := math.Min(money.Max, outcome.Payout)
	if !money.IsAmount(won) {
		return nil, fmt.Errorf("%s paid %v, not a coin amount", slug, outcome.Payout)
	}
	// Snap off float noise (0.1 × 3) so the response and game_rounds read clean.
	stake, payout := money.Normalize(outcome.Stake), money.Normalize(won)

	res := &RoundResponse{RoundID: store.NewID(), Game: slug, Stake: stake, Payout: payout, Result: outcome.Result, ChipsEarned: payout}
	stars, err := a.Transact(ctx, playerID, func(u *Unit) error {
		now := a.Now()
		hosted, err := a.mayPlay(u.Q, playerID, slug, host, now)
		if err != nil {
			return err
		}
		paid, err := u.Stake(playerID, stake, slug)
		if err != nil {
			return err
		}
		res.Balance, res.Chips, res.StakeCoins, res.StakeChips = paid.Balance, paid.ChipBalance, paid.Coins, paid.Chips
		if payout > 0 {
			if res.Chips, err = u.CreditChips(playerID, payout, "win:"+slug); err != nil {
				return err
			}
		}
		back, err := u.PayRakeback(playerID, slug, stake, hosted)
		if err != nil {
			return err
		}
		res.Rakeback, res.RakebackPot = back.Own, back.Pot
		if err := insertRound(u.Q, round{res.RoundID, playerID, slug, stake, paid.Chips, payout, paid.Coins <= 0, outcome.Summary}); err != nil {
			return err
		}
		return a.recordMissions(u.Q, playerID, rules.RoundMissionEvents(rules.MissionRound{
			PlayerID: playerID, Game: slug, Stake: stake, Payout: payout, Multiple: outcome.Multiple, Host: host,
		}), now)
	})
	if err != nil {
		return nil, err
	}
	res.Stars = a.ownStarChange(playerID, stars)
	return res, nil
}

// mayPlay brings the player's casino up to now and checks that slug may be played:
// built in their own casino, or in the one they are visiting. It returns the host
// whose owner gets the rakeback, or "".
func (a *App) mayPlay(q *store.Conn, playerID, slug, host string, now int64) (string, error) {
	casino, err := a.advanceCasino(q, playerID, now)
	if err != nil {
		return "", err
	}
	if host != "" && host != playerID {
		has, err := a.hostHasGame(q, host, slug)
		if err != nil {
			return "", err
		}
		if has {
			return host, nil
		}
	}
	if casino.Games[slug] < 1 {
		return "", notBuiltError(slug)
	}
	return "", nil
}

// round is one game_rounds row.
type round struct {
	id, playerID, game string
	stake, stakeChips  float64
	payout             float64
	// allChips: the whole stake was paid in chips.
	allChips bool
	summary  any
}

func insertRound(q *store.Conn, r round) error {
	funding := "coins"
	if r.allChips {
		funding = "chips"
	}
	_, err := q.Exec(`INSERT INTO game_rounds (id, player_id, game, stake, stake_chips, payout, funding, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		r.id, r.playerID, r.game, store.Coins(r.stake), store.Coins(r.stakeChips), store.Coins(r.payout), funding, store.JSON[any]{V: r.summary})
	return err
}

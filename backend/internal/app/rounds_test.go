package app

import (
	"context"
	"encoding/json"
	"math"
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/money"
)

// jsonBody is a request body as the HTTP layer decodes it.
func jsonBody(t testing.TB, text string) (body map[string]any) {
	t.Helper()
	if err := json.Unmarshal([]byte(text), &body); err != nil {
		t.Fatal(err)
	}
	return body
}

func (ta *testApp) play(t testing.TB, playerID, slug, body string) (*RoundResponse, error) {
	t.Helper()
	return ta.PlayRound(context.Background(), playerID, slug, jsonBody(t, body))
}

func (ta *testApp) mustPlay(t testing.TB, playerID, slug, body string) *RoundResponse {
	t.Helper()
	r, err := ta.play(t, playerID, slug, body)
	if err != nil {
		t.Fatalf("%s %s: %v", slug, body, err)
	}
	return r
}

func TestRoundPaysChipsAndRakeback(t *testing.T) {
	ta := newTestApp(t)
	for _, c := range []struct {
		body                  string
		bet, payout, rakeback float64
	}{
		{`{"bet":100,"options":{"chance":50}}`, 100, 196, 1},
		// 10.0001 × 1.96 = 19.600196 rounds down to 19.6001, the rakeback 0.100001 to 0.1.
		{`{"bet":10.0001,"options":{"chance":50}}`, 10.0001, 19.6001, 0.1},
	} {
		id := ta.seed(t, seedOptions{coins: 5_000})
		coins, chips, pot := 5_000.0, 0.0, 0.0
		for range 30 {
			r := ta.mustPlay(t, id, "dice", c.body)
			if r.Payout != 0 && r.Payout != c.payout {
				t.Fatalf("paid %v", r.Payout)
			}
			coins, chips, pot = money.Normalize(coins-c.bet), money.Sum(chips, r.Payout), money.Sum(pot, c.rakeback)
			if r.Stake != c.bet || r.StakeCoins != c.bet || r.StakeChips != 0 || r.Balance != coins || r.Chips != chips || r.ChipsEarned != r.Payout || r.Rakeback != c.rakeback || *r.RakebackPot != pot {
				t.Fatalf("round %+v, want %v coins, %v chips, a pot of %v", r, coins, chips, pot)
			}
		}
		if held := ta.held(t, id); held != (Balances{coins, chips}) {
			t.Errorf("holds %+v", held)
		}
		if got := ta.ledgerSum(t, id); got != money.Normalize(coins-5_000) {
			t.Errorf("the ledger adds up to %v", got)
		}
		if got := ta.chipLedgerSum(t, id); got != chips {
			t.Errorf("the chip ledger adds up to %v", got)
		}
		if n := ta.count(t, `SELECT count(*) FROM game_rounds WHERE player_id = ? AND game = 'dice' AND funding = 'coins' AND json_extract(summary, '$.chance') = 50`, id); n != 30 {
			t.Errorf("%d rounds kept", n)
		}
	}
}

func TestSlotRoundsAndBuys(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000_000})
	if r := ta.mustPlay(t, id, "trashpanda", `{"bet":100}`); r.Stake != 100 {
		t.Errorf("a spin staked %v", r.Stake)
	}
	r := ta.mustPlay(t, id, "trashpanda", `{"bet":100,"options":{"feature":"buyFreeSpins"}}`)
	var result struct{ FreeSpins struct{ Spins []any } }
	if err := json.Unmarshal([]byte(golden.Canon(r.Result)), &result); err != nil || len(result.FreeSpins.Spins) == 0 || r.Stake <= 100 {
		t.Errorf("a buy staked %v and ran %d free spins (%v)", r.Stake, len(result.FreeSpins.Spins), err)
	}
}

func TestRoundRefusals(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000})
	for _, slug := range []string{"nope", "mines", "blackjack"} {
		_, err := ta.play(t, id, slug, `{"bet":100}`)
		mustRefuse(t, err, 404)
	}
	for _, body := range []string{
		`{"bet":9.9999}`, `{"bet":150.00001}`, `{"bet":2000}`, `{"bet":100,"options":{"chance":99}}`,
		// A bet is a JSON number, nothing that would coerce into one.
		`{"bet":"100"}`, `{"bet":[100]}`, `{"bet":true}`, `{"bet":null}`, `{}`, `{"bet":-100}`, `{"bet":1e300}`,
	} {
		_, err := ta.play(t, id, "dice", body)
		mustRefuse(t, err, 400)
	}
	for _, bet := range []float64{math.NaN(), math.Inf(1)} {
		_, err := ta.PlayRound(context.Background(), id, "dice", map[string]any{"bet": bet})
		mustRefuse(t, err, 400)
	}
	for _, bets := range []string{
		`[{"kind":"straight","amount":10}]`, `[{"kind":"dozen","value":4,"amount":10}]`, `[{"kind":"red","amount":"10"}]`, `[null]`,
		`[{"kind":"red","amount":5}]`, `[{"kind":"red","amount":600000},{"kind":"black","amount":600000}]`,
	} {
		_, err := ta.play(t, id, "roulette", `{"options":{"bets":`+bets+`}}`)
		mustRefuse(t, err, 400)
	}
	if got := ta.held(t, id).Coins; got != 1_000 {
		t.Errorf("%v coins left", got)
	}

	// Options that are no object count as none.
	if r := ta.mustPlay(t, id, "dice", `{"bet":100,"options":["chance"]}`); r.Stake != 100 {
		t.Errorf("%+v", r)
	}
	// The roulette stake is the layout's; a request's bet is ignored.
	if r := ta.mustPlay(t, id, "roulette", `{"bet":"x","options":{"bets":[{"kind":"red","amount":30},{"kind":"straight","value":7,"amount":20}]}}`); r.Stake != 50 {
		t.Errorf("%+v", r)
	}

	// A game that isn't built can't be played.
	fresh := ta.seed(t, seedOptions{coins: 1_000, noCasino: true})
	_, err := ta.play(t, fresh, "dice", `{"bet":100}`)
	mustRefuse(t, err, 403)
	if got := ta.held(t, fresh).Coins; got != 1_000 {
		t.Errorf("%v coins left", got)
	}
}

func TestParallelBetsNeverOverspend(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 500})
	// Wins pay chips, and chips stake once the coins are gone.
	played := inParallel(t, 20, func(int) (*RoundResponse, error) {
		return ta.play(t, id, "dice", `{"bet":100,"options":{"chance":50}}`)
	}, 400)
	coins, chips := 0.0, 0.0
	for _, r := range played {
		coins += r.StakeCoins
		chips += r.Payout - r.StakeChips
	}
	if len(played) < 5 || coins != 500 {
		t.Errorf("%d rounds staked %v coins", len(played), coins)
	}
	if held := ta.held(t, id); held != (Balances{0, chips}) || ta.ledgerSum(t, id) != -500 || ta.chipLedgerSum(t, id) != chips {
		t.Errorf("holds %+v, want %v chips", held, chips)
	}
}

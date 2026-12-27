package app

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/store"
)

// deck draws exactly these cards (0-51: rank = card % 13 + 1), over and over.
type deck struct {
	cards []int
	next  int
}

func (d *deck) Next() float64 {
	card := d.cards[d.next%len(d.cards)]
	d.next++
	return (float64(card) + 0.5) / 52
}

func (ta *testApp) deal(cards ...int) { ta.App.Rng = &deck{cards: cards} }

func (ta *testApp) start(t testing.TB, playerID, slug, body string) (*StepResponse, error) {
	t.Helper()
	return ta.StartStepRound(context.Background(), playerID, slug, jsonBody(t, body))
}

func (ta *testApp) act(t testing.TB, playerID, slug, body string) (*StepResponse, error) {
	t.Helper()
	return ta.ActStepRound(context.Background(), playerID, slug, jsonBody(t, body))
}

func (ta *testApp) cashOut(t testing.TB, playerID, slug, body string) (*StepResponse, error) {
	t.Helper()
	return ta.CashOutStepRound(context.Background(), playerID, slug, jsonBody(t, body))
}

func (ta *testApp) open(t testing.TB, playerID, slug string) *StepRound {
	t.Helper()
	r, err := ta.CurrentStepRound(playerID, slug)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

// mustStep is the result of a step that has to work: mustStep(t)(ta.start(…)).
func mustStep(t testing.TB) func(*StepResponse, error) *StepResponse {
	return func(r *StepResponse, err error) *StepResponse {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
}

// field digs value.a.b out of anything that marshals.
func field(t testing.TB, value any, path string) any {
	t.Helper()
	var tree any
	if err := json.Unmarshal([]byte(golden.Canon(value)), &tree); err != nil {
		t.Fatal(err)
	}
	for name := range strings.SplitSeq(path, ".") {
		tree = tree.(map[string]any)[name]
	}
	return tree
}

// minefield is where a round's bombs are, and the tiles without one.
func (ta *testApp) minefield(t testing.TB, roundID string) (bombs, safe []int) {
	t.Helper()
	var state store.JSON[struct{ Bombs []int }]
	ta.read(t, func(q *store.Conn) error {
		_, err := q.Get(`SELECT state FROM step_rounds WHERE id = ?`, []any{roundID}, &state)
		return err
	})
	for tile := range 25 {
		if !slices.Contains(state.V.Bombs, tile) {
			safe = append(safe, tile)
		}
	}
	return state.V.Bombs, safe
}

func reveal(step, tile int) string {
	return fmt.Sprintf(`{"step":%d,"action":{"type":"reveal","tile":%d}}`, step, tile)
}

func TestMinesRound(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000, dev: true})
	start := mustStep(t)(ta.start(t, id, "mines", `{"bet":100,"options":{"mines":3}}`))
	if r := start.Round; start.Balance != 900 || r.Step != 0 || r.Status != "open" || r.CanCashOut || r.Bet != 100 {
		t.Errorf("%+v", start)
	}
	// The bombs never leave the server while the round runs.
	if field(t, start, "round.view.bombs") != nil {
		t.Error("the bombs are out")
	}
	_, err := ta.start(t, id, "mines", `{"bet":100,"options":{"mines":3}}`)
	mustRefuse(t, err, 409)
	if got := ta.held(t, id).Coins; got != 900 {
		t.Errorf("%v coins after a refused start", got)
	}

	_, safe := ta.minefield(t, start.Round.ID)
	one := mustStep(t)(ta.act(t, id, "mines", reveal(0, safe[0])))
	if r := one.Round; r.Step != 1 || r.Status != "open" || !r.CanCashOut || r.Multiplier != 1.1079 {
		t.Errorf("%+v", r)
	}
	// A repeated tap on the old step is refused.
	_, err = ta.act(t, id, "mines", reveal(0, safe[1]))
	mustRefuse(t, err, 409)
	two := mustStep(t)(ta.act(t, id, "mines", reveal(1, safe[1])))
	if r := ta.open(t, id, "mines"); r == nil || r.Step != 2 {
		t.Errorf("open %+v", r)
	}
	paid := money.PayFor(100, two.Round.Multiplier)
	out := mustStep(t)(ta.cashOut(t, id, "mines", `{"step":2}`))
	if out.Round.Status != "cashed" || out.Round.Payout != paid || two.Round.Payout != paid || out.ChipsEarned != paid || out.Chips != paid || out.Rakeback != 1 || *out.RakebackPot != 1 {
		t.Errorf("%+v, want %v", out, paid)
	}
	if bombs := field(t, out, "round.view.bombs"); bombs == nil || len(bombs.([]any)) != 3 {
		t.Errorf("bombs %v", bombs)
	}
	if ta.held(t, id) != (Balances{900, paid}) || ta.chipLedgerSum(t, id) != paid || ta.ledgerSum(t, id) != -100 {
		t.Errorf("holds %+v", ta.held(t, id))
	}
	_, err = ta.cashOut(t, id, "mines", `{}`)
	mustRefuse(t, err, 409)
	if ta.open(t, id, "mines") != nil {
		t.Error("still open")
	}
	if n := ta.count(t, `SELECT count(*) FROM game_rounds WHERE player_id = ? AND game = 'mines' AND stake = 1000000 AND json_extract(summary, '$.bet') = 100 AND json_extract(summary, '$.gems') = 2`, id); n != 1 {
		t.Errorf("%d rounds kept", n)
	}
}

func TestMinesBust(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000, dev: true})
	start := mustStep(t)(ta.start(t, id, "mines", `{"bet":50,"options":{"mines":24}}`))
	_, err := ta.cashOut(t, id, "mines", `{}`)
	mustRefuse(t, err, 400)
	bombs, _ := ta.minefield(t, start.Round.ID)
	bust := mustStep(t)(ta.act(t, id, "mines", reveal(0, bombs[0])))
	if r := bust.Round; r.Status != "lost" || r.Payout != 0 || r.Multiplier != 0 || field(t, r.View, "hit") != float64(bombs[0]) || bust.Rakeback != 0.5 {
		t.Errorf("%+v", bust)
	}
	if held := ta.held(t, id); held != (Balances{950, 0}) {
		t.Errorf("holds %+v", held)
	}
	// A new round can start once the last one is over.
	if r := mustStep(t)(ta.start(t, id, "mines", `{"bet":50,"options":{"mines":1}}`)); r.Balance != 900 {
		t.Errorf("%+v", r)
	}
}

func TestStepStakesAndRefusals(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 30, chips: 100, dev: true})
	for _, body := range []string{`{"bet":"50"}`, `{"bet":5}`, `{"bet":50,"options":{"mines":0}}`, `{"bet":500}`} {
		_, err := ta.start(t, id, "mines", body)
		mustRefuse(t, err, 400)
	}
	if r := mustStep(t)(ta.start(t, id, "mines", `{"bet":50}`)); r.Balance != 0 || r.Chips != 80 || r.Round.StakeChips != 20 {
		t.Errorf("%+v", r)
	}
	for _, body := range []string{`{"step":0}`, `{"step":0,"action":[]}`, `{"action":{"type":"reveal","tile":1}}`, `{"step":"0","action":{"type":"reveal","tile":1}}`, `{"step":0,"action":{"type":"reveal","tile":25}}`} {
		_, err := ta.act(t, id, "mines", body)
		mustRefuse(t, err, 400)
	}
	_, err := ta.cashOut(t, id, "mines", `{"step":"0"}`)
	mustRefuse(t, err, 400)
	_, err = ta.act(t, id, "hilo", `{"step":0,"action":{"type":"skip"}}`)
	mustRefuse(t, err, 409)
	_, err = ta.start(t, id, "dice", `{"bet":50}`)
	mustRefuse(t, err, 404)

	fresh := ta.seed(t, seedOptions{coins: 1_000, dev: true, noCasino: true})
	_, err = ta.start(t, fresh, "mines", `{"bet":100}`)
	mustRefuse(t, err, 403)
	if got := ta.held(t, fresh).Coins; got != 1_000 {
		t.Errorf("%v coins left", got)
	}
}

func TestParallelStepsPayOnce(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000, dev: true})
	if won := inParallel(t, 12, func(int) (*StepResponse, error) { return ta.start(t, id, "mines", `{"bet":100,"options":{"mines":2}}`) }, 409); len(won) != 1 {
		t.Fatalf("%d rounds started", len(won))
	}
	if ta.held(t, id).Coins != 900 || ta.ledgerSum(t, id) != -100 {
		t.Errorf("holds %+v", ta.held(t, id))
	}
	_, safe := ta.minefield(t, ta.open(t, id, "mines").ID)
	mustStep(t)(ta.act(t, id, "mines", reveal(0, safe[0])))

	won := inParallel(t, 17, func(i int) (*StepResponse, error) {
		if i < 10 {
			return ta.cashOut(t, id, "mines", `{}`)
		}
		return ta.act(t, id, "mines", reveal(1, safe[i-9]))
	}, 400, 409)
	cashed, paid := 0, 0.0
	for _, r := range won {
		if r.Round.Status == "cashed" {
			cashed++
		}
		paid += r.ChipsEarned
	}
	if cashed != 1 || ta.held(t, id).Chips != paid || ta.chipLedgerSum(t, id) != paid || ta.open(t, id, "mines") != nil {
		t.Errorf("%d cash-outs, %v paid, holds %+v", cashed, paid, ta.held(t, id))
	}
	if n := ta.count(t, `SELECT count(*) FROM game_rounds WHERE player_id = ?`, id); n != 1 {
		t.Errorf("%d rounds kept", n)
	}

	// One move per step: of these, one lands.
	ta.deal(0)
	mustStep(t)(ta.start(t, id, "hilo", `{"bet":100}`))
	ta.deal(5)
	mustStep(t)(ta.act(t, id, "hilo", `{"step":0,"action":{"type":"guess","guess":"higher"}}`))
	ta.App.Rng = rng.Crypto
	won = inParallel(t, 16, func(i int) (*StepResponse, error) {
		if i < 8 {
			return ta.act(t, id, "hilo", `{"step":1,"action":{"type":"skip"}}`)
		}
		return ta.cashOut(t, id, "hilo", `{"step":1}`)
	}, 409)
	if len(won) != 1 || ta.held(t, id).Chips != money.Sum(paid, won[0].ChipsEarned) {
		t.Errorf("%d moves landed, holds %+v", len(won), ta.held(t, id))
	}
}

func TestHiloRound(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000, dev: true})
	// 7, then 10 (higher wins), then 10 (lower or same wins).
	ta.deal(6, 9, 22)
	start := mustStep(t)(ta.start(t, id, "hilo", `{"bet":100}`))
	if start.Balance != 900 || field(t, start, "round.view.card.rank") != 7.0 {
		t.Errorf("%+v", start)
	}
	one := mustStep(t)(ta.act(t, id, "hilo", `{"step":0,"action":{"type":"guess","guess":"higher"}}`))
	if r := one.Round; r.Status != "open" || !r.CanCashOut || r.Multiplier != 1.8107 {
		t.Errorf("%+v", r)
	}
	two := mustStep(t)(ta.act(t, id, "hilo", `{"step":1,"action":{"type":"guess","guess":"lower"}}`))
	for body, status := range map[string]int{
		`{"step":1,"action":{"type":"skip"}}`:                 409,
		`{"step":2,"action":{"type":"guess","guess":"same"}}`: 400,
		`{"action":{"type":"skip"}}`:                          400,
	} {
		_, err := ta.act(t, id, "hilo", body)
		mustRefuse(t, err, status)
	}
	paid := money.PayFor(100, two.Round.Multiplier)
	out := mustStep(t)(ta.cashOut(t, id, "hilo", `{}`))
	if two.Round.Multiplier != 2.3539 || out.ChipsEarned != paid || out.Chips != paid || out.Balance != 900 || out.Rakeback != 1 || *out.RakebackPot != 1 {
		t.Errorf("%+v, want %v", out, paid)
	}

	// A wrong guess pays nothing; its rakeback still goes into the cage.
	ta.deal(6, 2)
	mustStep(t)(ta.start(t, id, "hilo", `{"bet":100}`))
	bust := mustStep(t)(ta.act(t, id, "hilo", `{"step":0,"action":{"type":"guess","guess":"higher"}}`))
	if bust.Round.Status != "lost" || bust.ChipsEarned != 0 || bust.Rakeback != 1 || *bust.RakebackPot != 2 || bust.Chips != paid || bust.Balance != 800 {
		t.Errorf("%+v", bust)
	}
}

func TestCashOutIsCappedAtTheLargestBalance(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000_000, dev: true})
	ta.deal(6)
	mustStep(t)(ta.start(t, id, "hilo", `{"bet":1000000}`))
	// Six right "same" calls, as the TypeScript server stored them: past the 1,000,000× cap.
	ta.write(t, func(q *store.Conn) error {
		return q.ExecOnce(`UPDATE step_rounds SET state = json_set(state, '$.wins', json('[1,1,1,1,1,1]')) WHERE player_id = ?`, id)
	})
	if r := ta.open(t, id, "hilo"); r.Multiplier != 1_000_000 || r.Payout != money.Max {
		t.Errorf("%+v", r)
	}
	out := mustStep(t)(ta.cashOut(t, id, "hilo", `{}`))
	if out.ChipsEarned != money.Max || out.Rakeback != 10_000 || ta.held(t, id).Chips != money.Max || ta.chipLedgerSum(t, id) != money.Max {
		t.Errorf("%+v", out)
	}
}

func TestAbandonedRoundsAreSettled(t *testing.T) {
	ta := newTestApp(t)
	played, idle := ta.seed(t, seedOptions{coins: 1_000, dev: true}), ta.seed(t, seedOptions{coins: 30, chips: 100, dev: true})
	// A round whose chip refund can't land (its player has no casino), scanned before the others.
	broken := ta.seed(t, seedOptions{dev: true, noCasino: true})
	ta.write(t, func(q *store.Conn) error {
		return q.ExecOnce(`INSERT INTO step_rounds (id, player_id, game, bet, stake_chips, state, updated_at) VALUES ('broken', ?, 'hilo', 500000, 500000, '{"status":"open","card":{"rank":5,"suit":0},"steps":[],"wins":[],"skips":0}', ?)`, broken, ta.Now()-60_000)
	})
	ta.deal(6, 9, 3)
	mustStep(t)(ta.start(t, played, "hilo", `{"bet":100}`))
	right := mustStep(t)(ta.act(t, played, "hilo", `{"step":0,"action":{"type":"guess","guess":"higher"}}`))
	mustStep(t)(ta.start(t, idle, "hilo", `{"bet":50}`))
	if held := ta.held(t, idle); held != (Balances{0, 80}) {
		t.Errorf("holds %+v", held)
	}

	settle := func(olderThan int64, want int) {
		t.Helper()
		if n, err := ta.SettleAbandonedRounds(context.Background(), olderThan); n != want || err != nil {
			t.Errorf("closed %d (%v), want %d", n, err, want)
		}
	}
	settle(ta.Now()-120_000, 0)
	settle(ta.Now()+1, 2)
	settle(ta.Now()+1, 0)
	// Progress is cashed out as the player could have; without any, each part of the stake comes back as it went.
	if held := ta.held(t, played); held != (Balances{900, right.Round.Payout}) {
		t.Errorf("played: %+v", held)
	}
	if held := ta.held(t, idle); held != (Balances{30, 100}) || ta.ledgerSum(t, idle) != 0 {
		t.Errorf("idle: %+v", held)
	}
	if ta.open(t, played, "hilo") != nil || ta.open(t, idle, "hilo") != nil {
		t.Error("still open")
	}
	// The broken one stays open for a later sweep (rolled back, nothing paid).
	if ta.open(t, broken, "hilo") == nil {
		t.Error("the broken round is gone")
	}
}

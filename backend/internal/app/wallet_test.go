package app

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"testing"

	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/store"
)

// walletHub is a hub with a gem balance per player and idempotent spends, like the real one.
type walletHub struct {
	mu       sync.Mutex
	gems     map[string]float64
	profiles map[string]map[string]any
	spends   map[string]map[string]any
	// keys are the idempotency keys of every spend asked for, reasons what they said.
	keys, reasons []string
	// down: it answers with a 503. refuse: it refuses with this status before its idempotency
	// lookup. lose: the spend commits, but the answer never arrives.
	down   bool
	refuse int
	lose   bool
	// refuseRefund refuses every refund with this status; refunds is who got which gems back, by spend.
	refuseRefund int
	refunds      map[string]float64
	// reports are the star levels it was sent; each star above the best pays 10 gems.
	reports []hub.StarsInput
	best    map[string]int
}

func (ta *testApp) serveWalletHub() *walletHub {
	h := &walletHub{gems: map[string]float64{}, profiles: map[string]map[string]any{}, spends: map[string]map[string]any{}, refunds: map[string]float64{}, best: map[string]int{}}
	ta.serveHub(h.serve)
	return h
}

// set changes the hub. A new client forgets that the hub was down a moment ago.
func (ta *testApp) setHub(h *walletHub, change func()) {
	ta.Wait()
	h.mu.Lock()
	change()
	h.mu.Unlock()
	ta.App.Hub = hub.New(ta.Config.CoreURL, ta.Config.AppKey)
}

func (h *walletHub) serve(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	defer h.mu.Unlock()
	answer := func(status int, v any) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(v)
	}
	path := strings.TrimPrefix(r.URL.Path, "/api/v1")
	switch {
	case r.Header.Get("Authorization") != "Bearer test-key":
		answer(401, map[string]any{"statusMessage": "Bad key"})
	case h.down:
		answer(503, map[string]any{"statusMessage": "Down"})
	case strings.HasPrefix(path, "/players/"):
		id := strings.TrimPrefix(path, "/players/")
		player := map[string]any{"id": id, "name": "x", "image": nil, "title": "Newcomer", "gems": h.gems[id], "stars": 0}
		for key, value := range h.profiles[id] {
			player[key] = value
		}
		answer(200, player)
	case path == "/stars":
		var in hub.StarsInput
		_ = json.NewDecoder(r.Body).Decode(&in)
		h.reports = append(h.reports, in)
		bounty := 10 * max(0, in.Stars-h.best[in.PlayerID])
		h.best[in.PlayerID] = max(h.best[in.PlayerID], in.Stars)
		answer(200, map[string]any{"applied": true, "stars": in.Stars, "best": in.Stars, "bounty": bounty, "total": in.Stars, "title": "Newcomer"})
	case path == "/gems/refund":
		var in struct{ SpendID string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		if h.refuseRefund != 0 {
			answer(h.refuseRefund, map[string]any{"statusMessage": "No refund"})
			return
		}
		for _, spend := range h.spends {
			if spend["spendId"] == in.SpendID {
				player, amount := spend["player"].(string), spend["amount"].(float64)
				h.gems[player] += amount
				h.refunds[in.SpendID] += amount
				answer(200, map[string]any{"gems": h.gems[player]})
				return
			}
		}
		answer(404, map[string]any{"statusMessage": "No such spend"})
	case path == "/gems/spend":
		var in hub.SpendInput
		_ = json.NewDecoder(r.Body).Decode(&in)
		h.keys, h.reasons = append(h.keys, in.IdempotencyKey), append(h.reasons, in.Reason)
		if h.refuse != 0 {
			answer(h.refuse, map[string]any{"statusMessage": "Refused"})
			return
		}
		if replay, ok := h.spends[in.IdempotencyKey]; ok {
			answer(200, replay)
			return
		}
		if h.gems[in.PlayerID] < in.Amount {
			answer(400, map[string]any{"statusMessage": "Not enough gems"})
			return
		}
		h.gems[in.PlayerID] -= in.Amount
		spend := map[string]any{"spendId": store.NewID(), "gems": h.gems[in.PlayerID], "player": in.PlayerID, "amount": in.Amount}
		h.spends[in.IdempotencyKey] = spend
		if h.lose {
			panic(http.ErrAbortHandler)
		}
		answer(200, spend)
	default:
		answer(404, map[string]any{"statusMessage": "Not found"})
	}
}

// left is the player's gems at the hub.
func (h *walletHub) left(playerID string) float64 {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.gems[playerID]
}

func (ta *testApp) conversions(t testing.TB, playerID, status string) int {
	t.Helper()
	return ta.count(t, `SELECT count(*) FROM gem_conversions WHERE player_id = ? AND status = ?`, playerID, status)
}

func TestConvertGems(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	// A new player (no casino yet): no goal is due.
	id := ta.seed(t, seedOptions{noCasino: true})
	h.gems[id] = 50
	res, err := ta.ConvertGems(context.Background(), id, 25)
	if err != nil {
		t.Fatal(err)
	}
	if res.Gems != 25 || res.Coins != 25_000 || res.Balance != 25_000 || res.GemsLeft != 25 || res.Stars != nil || res.ConversionID == "" {
		t.Errorf("%+v", res)
	}
	if got := ta.held(t, id).Coins; got != 25_000 {
		t.Errorf("%v coins", got)
	}
	if h.reasons[0] != "Convert 25 gems to 25.000 coins" {
		t.Errorf("reason %q", h.reasons[0])
	}
	if h := ta.historyOf(t, id); len(h) != 1 || h[0].Category != "convert" {
		t.Errorf("history %+v", h)
	}
}

func TestParallelConversionsCreditEachPaidSpendOnce(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{})
	h.gems[id] = 30
	if won := inParallel(t, 8, func(int) (*ConvertResult, error) { return ta.ConvertGems(context.Background(), id, 10) }, 400); len(won) != 3 {
		t.Errorf("%d conversions went through", len(won))
	}
	if got := ta.held(t, id).Coins; got != 30_000 || h.left(id) != 0 {
		t.Errorf("%v coins, %v gems", got, h.left(id))
	}
	if done, failed := ta.conversions(t, id, "done"), ta.conversions(t, id, "failed"); done != 3 || failed != 5 {
		t.Errorf("%d done, %d failed", done, failed)
	}
}

func TestOnePendingRowSettlesOnce(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{})
	h.gems[id] = 5
	row := conversion{id: store.NewID(), playerID: id, gems: 5, coins: 5_000, idempotencyKey: store.NewID()}
	ta.write(t, func(q *store.Conn) error {
		return q.ExecOnce(`INSERT INTO gem_conversions (id, player_id, gems, coins, idempotency_key) VALUES (?, ?, 5, ?, ?)`, row.id, id, store.Coins(row.coins), row.idempotencyKey)
	})
	won := inParallel(t, 10, func(int) (*ConvertResult, error) {
		res, _, err := ta.settleConversion(context.Background(), row)
		return res, err
	}, 409)
	if len(won) != 1 || ta.held(t, id).Coins != 5_000 || h.left(id) != 0 {
		t.Errorf("%d settled, %v coins, %v gems", len(won), ta.held(t, id).Coins, h.left(id))
	}
}

func TestConversionWaitsForAHubThatIsDown(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{})
	h.gems[id] = 10
	ta.setHub(h, func() { h.down = true })
	_, err := ta.ConvertGems(context.Background(), id, 10)
	mustRefuse(t, err, 503)
	if ta.conversions(t, id, "pending") != 1 {
		t.Fatal("the row is not pending")
	}
	ta.setHub(h, func() { h.down = false })
	// Not abandoned yet: left to the request that may still be on it.
	if n, err := ta.RetryStaleConversions(context.Background(), id); n != 0 || err != nil {
		t.Errorf("settled %d, %v", n, err)
	}
	ta.now.Add(120_000)
	if n, err := ta.RetryStaleConversions(context.Background(), ""); n != 1 || err != nil {
		t.Errorf("settled %d, %v", n, err)
	}
	if got := ta.held(t, id).Coins; got != 10_000 {
		t.Errorf("%v coins", got)
	}
}

func TestLostAnswerCreditsExactlyOnce(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{})
	h.gems[id] = 20
	// The hub commits the spend, but the casino never hears back.
	ta.setHub(h, func() { h.lose = true })
	_, err := ta.ConvertGems(context.Background(), id, 20)
	mustRefuse(t, err, 503)
	if h.left(id) != 0 {
		t.Fatalf("%v gems", h.left(id))
	}
	ta.now.Add(120_000)

	// A retry refused before the hub's idempotency lookup proves nothing: still pending.
	for _, status := range []int{429, 401, 403, 409} {
		ta.setHub(h, func() { h.lose, h.refuse = false, status })
		if n, err := ta.RetryStaleConversions(context.Background(), id); n != 0 || err != nil {
			t.Errorf("settled %d, %v", n, err)
		}
		if ta.conversions(t, id, "pending") != 1 {
			t.Fatalf("a %d on a retry closed the row", status)
		}
	}
	ta.setHub(h, func() { h.refuse = 0 })

	// Then the hub replays the original spend: coins land once, no second charge.
	total := 0
	for _, n := range inParallel(t, 5, func(int) (int, error) { return ta.RetryStaleConversions(context.Background(), id) }) {
		total += n
	}
	if total != 1 || ta.held(t, id).Coins != 20_000 || ta.ledgerSum(t, id) != 20_000 || ta.conversions(t, id, "done") != 1 {
		t.Errorf("%d settled, %v coins", total, ta.held(t, id).Coins)
	}
	for _, key := range h.keys {
		if key != h.keys[0] {
			t.Errorf("a retry used another key")
		}
	}
}

func TestRefusedConversionFails(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	poor, limited := ta.seed(t, seedOptions{}), ta.seed(t, seedOptions{})
	h.gems[poor], h.gems[limited] = 3, 50
	_, err := ta.ConvertGems(context.Background(), poor, 10)
	mustRefuse(t, err, 400)
	if err.Error() != "Not enough gems" {
		t.Error(err)
	}
	ta.setHub(h, func() { h.refuse = 429 })
	_, err = ta.ConvertGems(context.Background(), limited, 5)
	mustRefuse(t, err, 400)
	for _, id := range []string{poor, limited} {
		if ta.conversions(t, id, "failed") != 1 || ta.held(t, id).Coins != 0 {
			t.Errorf("%d failed rows, %v coins", ta.conversions(t, id, "failed"), ta.held(t, id).Coins)
		}
	}
	if h.left(limited) != 50 {
		t.Errorf("%v gems", h.left(limited))
	}
}

func TestSpendNeverLanded(t *testing.T) {
	for _, c := range []struct {
		status int
		first  bool
		want   bool
	}{{400, false, true}, {429, true, true}, {429, false, false}, {403, false, false}, {502, true, false}, {0, true, false}} {
		if got := spendNeverLanded(&hub.Error{Status: c.status}, c.first); got != c.want {
			t.Errorf("%d, first %v: %v", c.status, c.first, got)
		}
	}
}

func TestConvertValidates(t *testing.T) {
	for _, body := range []map[string]any{nil, {}, {"gems": nil}, {"gems": 0.0}, {"gems": 101.0}, {"gems": 2.5}, {"gems": "5"}, {"gems": true}, {"gems": []any{5.0}}, {"gems": map[string]any{}}} {
		_, err := ParseGemAmount(body)
		mustRefuse(t, err, 400)
	}
	if gems, err := ParseGemAmount(map[string]any{"gems": 100.0}); gems != 100 || err != nil {
		t.Error(gems, err)
	}

	ta := newTestApp(t)
	h := ta.serveWalletHub()
	dev := ta.seed(t, seedOptions{dev: true, coins: 7, chips: 3})
	_, err := ta.ConvertGems(context.Background(), dev, 5)
	mustRefuse(t, err, 400)
	if len(h.keys) != 0 {
		t.Error("the hub was asked to spend for a dev player")
	}
	w, err := ta.Wallet(context.Background(), dev)
	if err != nil {
		t.Fatal(err)
	}
	if w.HubAccount || w.Gems != nil || w.Coins != 7 || w.PeakCoins != 7 || w.Chips != 3 || w.StarChange != nil || w.CoinsPerGem != 1_000 || w.Convert != (ConvertBounds{1, 100}) || len(w.Stars.Goals) == 0 {
		t.Errorf("%+v", w)
	}
	_, err = ta.Wallet(context.Background(), "nobody")
	mustRefuse(t, err, 401)
}

func TestWalletSyncsTheHubProfile(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{noCasino: true})
	h.gems[id] = 12
	const emblem = "https://polynux.avmg.nl/emblems/u1.svg?v=abc123"
	profile := func(p map[string]any) *Player {
		ta.setHub(h, func() { h.profiles[id] = p })
		w, err := ta.Wallet(context.Background(), id)
		if err != nil || w.Gems == nil || *w.Gems != 12 {
			t.Fatalf("%+v, %v", w, err)
		}
		player, err := ta.Player(id)
		if err != nil {
			t.Fatal(err)
		}
		return player
	}
	if p := profile(map[string]any{"name": "AVMG", "image": emblem, "title": "Rookie"}); p.Name != "AVMG" || *p.Image != emblem || *p.Title != "Rookie" {
		t.Errorf("%+v", p)
	}
	// A name that is none keeps the old one; a removed image goes.
	if p := profile(map[string]any{"name": 5, "image": nil, "title": "Rookie"}); p.Name != "AVMG" || p.Image != nil {
		t.Errorf("%+v", p)
	}

	// Without the hub the wallet still opens, without gems.
	ta.setHub(h, func() { h.down = true })
	if w, err := ta.Wallet(context.Background(), id); err != nil || w.Gems != nil || !w.HubAccount {
		t.Errorf("%+v, %v", w, err)
	}
}

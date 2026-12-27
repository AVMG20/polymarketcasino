package app

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"polynuxcasino/internal/config"
	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// testNow is the clock tests start at. Advance it with testApp.now.
var testNow = time.Date(2026, 11, 24, 12, 0, 0, 0, time.UTC).UnixMilli()

// testApp is an app on its own migrated SQLite file, a clock the test moves, and a hub the test answers for.
type testApp struct {
	*App
	now atomic.Int64
	// hub answers the hub calls (default: 404 to everything). Set it with serveHub.
	hub atomic.Pointer[http.HandlerFunc]
}

func newTestApp(t testing.TB) *testApp {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "casino.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.Migrate(); err != nil {
		t.Fatal(err)
	}
	ta := &testApp{}
	ta.now.Store(testNow)
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if fn := ta.hub.Load(); fn != nil {
			(*fn)(w, r)
			return
		}
		http.NotFound(w, r)
	}))
	cfg := config.From(func(key string) string {
		return map[string]string{
			"CORE_URL": fake.URL, "PNX_APP_KEY": "test-key", "PUBLIC_URL": "http://casino.test",
			"NUXT_SESSION_PASSWORD": "test-session-password-that-is-long-enough",
		}[key]
	})
	ta.App = New(cfg, st, slog.New(slog.DiscardHandler))
	ta.App.Now = ta.now.Load
	t.Cleanup(func() {
		ta.App.Wait()
		fake.Close()
		if err := st.Close(); err != nil {
			t.Error(err)
		}
	})
	return ta
}

// serveHub has fn answer every hub call from now on, with a client that has forgotten earlier failures.
func (ta *testApp) serveHub(fn http.HandlerFunc) {
	ta.hub.Store(&fn)
	ta.App.Hub = hub.New(ta.Config.CoreURL, ta.Config.AppKey)
}

func (ta *testApp) write(t testing.TB, work func(q *store.Conn) error) {
	t.Helper()
	if err := ta.Store.Write(work); err != nil {
		t.Fatal(err)
	}
}

func (ta *testApp) read(t testing.TB, work func(q *store.Conn) error) {
	t.Helper()
	if err := ta.Store.Read(work); err != nil {
		t.Fatal(err)
	}
}

// seedOptions shapes a fixture player. The zero value: a hub player whose casino has
// every zone and every game at level 1, so any game plays and any table seats.
type seedOptions struct {
	coins, chips float64
	dev          bool
	// noCasino: none yet (created on first use with only the starters, like a real new player).
	noCasino bool
}

// seed adds a player (straight into the tables: fixtures only).
func (ta *testApp) seed(t testing.TB, o seedOptions) string {
	t.Helper()
	id := "test-" + store.NewID()
	origin := "hub"
	if o.dev {
		origin = "dev"
	}
	ta.write(t, func(q *store.Conn) error {
		if err := q.ExecOnce(`INSERT INTO players (id, name, coins, peak_coins, origin) VALUES (?, 'Test player', ?, ?, ?)`, id, store.Coins(o.coins), store.Coins(o.coins), origin); err != nil || o.noCasino {
			return err
		}
		zones, games, upgrades := []string{}, map[string]int{}, map[string]int{}
		for _, zone := range rules.Zones {
			zones = append(zones, zone.ID)
		}
		for _, game := range rules.TycoonGames {
			games[game.Slug] = 1
		}
		for _, upgrade := range rules.Upgrades {
			upgrades[upgrade.ID] = 0
		}
		return q.ExecOnce(`INSERT INTO casino_profiles (player_id, chips, zones, games, upgrades, golden, builders, cage_stored, cage_at) VALUES (?, ?, ?, ?, ?, '[]', 1, ?, ?)`,
			id, store.Coins(o.chips), store.JSON[any]{V: zones}, store.JSON[any]{V: games}, store.JSON[any]{V: upgrades}, store.Coins(rules.StarterCage), ta.Now())
	})
	return id
}

// held is the player's coins and chips.
func (ta *testApp) held(t testing.TB, playerID string) (b Balances) {
	t.Helper()
	ta.read(t, func(q *store.Conn) (err error) {
		b, _, err = balances(q, playerID)
		return err
	})
	return b
}

// ledgerSum and chipLedgerSum are the net of every ledger row.
func (ta *testApp) ledgerSum(t testing.TB, playerID string) float64 {
	return ta.sum(t, `SELECT sum(CASE type WHEN 'credit' THEN amount ELSE -amount END) FROM coin_transactions WHERE player_id = ?`, playerID)
}

func (ta *testApp) chipLedgerSum(t testing.TB, playerID string) float64 {
	return ta.sum(t, `SELECT sum(CASE type WHEN 'credit' THEN amount ELSE -amount END) FROM chip_transactions WHERE player_id = ?`, playerID)
}

// sum is a coin aggregate; count a row count.
func (ta *testApp) sum(t testing.TB, query string, args ...any) (v float64) {
	t.Helper()
	ta.read(t, func(q *store.Conn) error {
		_, err := q.Get(query, args, (*store.Coins)(&v))
		return err
	})
	return v
}

func (ta *testApp) count(t testing.TB, query string, args ...any) (n int) {
	t.Helper()
	ta.read(t, func(q *store.Conn) error {
		_, err := q.Get(query, args, &n)
		return err
	})
	return n
}

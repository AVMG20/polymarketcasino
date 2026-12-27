package app

import (
	"context"
	"errors"
	"math"
	"testing"

	"polynuxcasino/internal/store"
)

func (ta *testApp) move(playerID string, amount float64, debit bool) (b CoinBalance, err error) {
	_, err = ta.Transact(context.Background(), "", func(u *Unit) error {
		change := CoinChange{PlayerID: playerID, Amount: amount, Category: "dice"}
		if debit {
			b, err = u.Debit(change)
		} else {
			b, err = u.Credit(change)
		}
		return err
	})
	return b, err
}

func (ta *testApp) historyOf(t testing.TB, playerID string) []CoinEntry {
	t.Helper()
	entries, err := ta.CoinHistory(playerID, 50)
	if err != nil {
		t.Fatal(err)
	}
	return entries
}

func TestLedgerLogsEveryChange(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000})
	if b, err := ta.move(id, 500, false); err != nil || b.Coins != 1_500 {
		t.Fatal(b, err)
	}
	if b, err := ta.move(id, 200, true); err != nil || b.Coins != 1_300 {
		t.Fatal(b, err)
	}
	h := ta.historyOf(t, id)
	if len(h) != 2 || h[0].Type != "debit" || h[0].Amount != 200 || h[0].BalanceAfter != 1_300 || h[1].Type != "credit" || h[1].Amount != 500 || h[1].BalanceAfter != 1_500 {
		t.Errorf("history %+v", h)
	}
	if got := ta.ledgerSum(t, id); got != 300 {
		t.Errorf("the ledger adds up to %v", got)
	}
}

func TestLedgerRefusesAndRollsBack(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 100})
	_, err := ta.move(id, 101, true)
	mustRefuse(t, err, 400)
	for _, amount := range []float64{0, -5, 1.23456, 0.00001, math.NaN(), math.Inf(1)} {
		_, err := ta.move(id, amount, false)
		mustRefuse(t, err, 400)
	}
	_, err = ta.move("nobody", 5, false)
	mustRefuse(t, err, 404)

	// One refusal takes the whole unit back, a Go error and a panic too.
	credit := CoinChange{PlayerID: id, Amount: 50, Category: "dice"}
	_, err = ta.Transact(context.Background(), id, func(u *Unit) error {
		if _, err := u.Credit(credit); err != nil {
			return err
		}
		_, err := u.Debit(CoinChange{PlayerID: id, Amount: 1_000, Category: "dice"})
		return err
	})
	mustRefuse(t, err, 400)
	boom := errors.New("boom")
	hooked := false
	if _, err := ta.Commit(id, func(u *Unit) error {
		u.AfterCommit(func() { hooked = true })
		if _, err := u.Credit(credit); err != nil {
			return err
		}
		return boom
	}); !errors.Is(err, boom) {
		t.Error(err)
	}
	func() {
		defer func() { _ = recover() }()
		_, _ = ta.Commit(id, func(u *Unit) error {
			_, _ = u.Credit(credit)
			panic("boom")
		})
	}()
	if hooked {
		t.Error("an after-commit hook ran for a unit that rolled back")
	}
	if got := ta.held(t, id).Coins; got != 100 {
		t.Errorf("%v coins left", got)
	}
	if h := ta.historyOf(t, id); len(h) != 0 {
		t.Errorf("history %+v", h)
	}
	// The store still writes after the panic.
	if _, err := ta.move(id, 1, false); err != nil {
		t.Error(err)
	}
}

func TestLedgerMovesDecimalsExactly(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 10})
	for _, c := range []struct {
		amount float64
		debit  bool
		after  float64
	}{{0.1, false, 10.1}, {0.2, false, 10.3}, {0.0001, true, 10.2999}, {10.2999, true, 0}} {
		if b, err := ta.move(id, c.amount, c.debit); err != nil || b.Coins != c.after {
			t.Errorf("%v: %v, %v", c.amount, b.Coins, err)
		}
	}
	_, err := ta.move(id, 0.0001, true)
	mustRefuse(t, err, 400)
	if got := ta.ledgerSum(t, id); got != -10 {
		t.Errorf("the ledger adds up to %v", got)
	}
	// Units in the file.
	if peak := ta.count(t, `SELECT peak_coins FROM players WHERE id = ?`, id); peak != 103_000 {
		t.Errorf("peak %d", peak)
	}
	if n := ta.count(t, `SELECT count(*) FROM coin_transactions WHERE player_id = ? AND (amount, balance_after) IN (VALUES (1000, 101000), (2000, 103000), (1, 102999), (102999, 0))`, id); n != 4 {
		t.Errorf("%d rows as expected", n)
	}
}

func TestLedgerPeak(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 9_000})
	ta.write(t, func(q *store.Conn) error {
		return q.ExecOnce(`UPDATE players SET peak_coins = 95000000 WHERE id = ?`, id)
	})
	for _, c := range []struct {
		amount float64
		debit  bool
		want   CoinBalance
	}{{400, false, CoinBalance{9_400, 9_500}}, {1_000, false, CoinBalance{10_400, 10_400}}, {5_000, true, CoinBalance{5_400, 10_400}}} {
		if b, err := ta.move(id, c.amount, c.debit); err != nil || b != c.want {
			t.Errorf("%v: %+v, %v", c.amount, b, err)
		}
	}
}

func TestLedgerNeverGoesNegativeInABurst(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{coins: 1_000})
	if won := inParallel(t, 25, func(int) (CoinBalance, error) { return ta.move(id, 100, true) }, 400); len(won) != 10 {
		t.Errorf("%d bets went through", len(won))
	}
	if got := ta.held(t, id).Coins; got != 0 {
		t.Errorf("%v coins left", got)
	}
	if got := ta.ledgerSum(t, id); got != -1_000 {
		t.Errorf("the ledger adds up to %v", got)
	}
}

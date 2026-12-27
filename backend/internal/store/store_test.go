package store

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"sync"
	"testing"

	"polynuxcasino/internal/money"
)

func open(t testing.TB) *Store {
	t.Helper()
	s, err := Open(filepath.Join(t.TempDir(), "casino.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func addPlayer(t testing.TB, s *Store, coins float64) {
	t.Helper()
	err := s.Write(func(q *Conn) error {
		_, err := q.Exec(`INSERT INTO players (id, name, coins) VALUES ('p', 'P', ?)`, Coins(coins))
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

func coinsOf(t testing.TB, s *Store) (coins float64) {
	t.Helper()
	err := s.Read(func(q *Conn) error {
		_, err := q.Get(`SELECT coins FROM players`, nil, (*Coins)(&coins))
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return coins
}

func TestMigrateRunsOnce(t *testing.T) {
	s := open(t)
	first, err := s.Migrate()
	if err != nil || len(first) < 19 {
		t.Fatalf("first run: %v, %v", first, err)
	}
	if again, err := s.Migrate(); err != nil || len(again) != 0 {
		t.Fatalf("second run: %v, %v", again, err)
	}
}

// A database the old server left behind: upgrades stuck at level 1 get the levels their owner paid for.
func TestUpgradeLevelsRepaired(t *testing.T) {
	s := open(t)
	if _, err := s.Migrate(); err != nil {
		t.Fatal(err)
	}
	paid := func(player, id string, at ...int) (statements []string) {
		for _, ms := range at {
			statements = append(statements, fmt.Sprintf(`INSERT INTO chip_transactions (player_id, amount, type, reason, balance_after, created_at) VALUES ('%s', 1, 'debit', 'build:upgrade:%s', 0, %d)`, player, id, ms))
		}
		return statements
	}
	casino := func(player, upgrades, legacy string) []string {
		return []string{
			fmt.Sprintf(`INSERT INTO players (id, name) VALUES ('%s', 'P')`, player),
			fmt.Sprintf(`INSERT INTO casino_profiles (player_id, zones, games, upgrades, golden, cage_at, legacy) VALUES ('%s', '[]', '{}', '%s', '[]', 0, '%s')`, player, upgrades, legacy),
		}
	}
	building := func(player, id string, level int) string {
		return fmt.Sprintf(`INSERT INTO casino_constructions (id, player_id, kind, target, level, started_at, ready_at) VALUES ('%s-%s', '%s', 'upgrade', '%s', %d, 0, 9)`, player, id, player, id, level)
	}
	setup := slices.Concat(
		[]string{`DELETE FROM "__drizzle_migrations" WHERE created_at = (SELECT max(created_at) FROM "__drizzle_migrations")`},
		// Paid four times for the cage and is building it a fifth time; more often than there are levels for marketing.
		casino("stuck", `{"crew":1,"cage":1,"marketing":1}`, `{}`), paid("stuck", "cage", 1, 2, 3, 4, 5), paid("stuck", "marketing", 1, 2, 3, 4, 5, 6, 7), []string{building("stuck", "cage", 1)},
		// Sold a casino at 10: what was paid before went with it.
		casino("moved", `{"hospitality":1}`, `{"since":10}`), paid("moved", "hospitality", 1, 2, 3, 11, 12),
		casino("fine", `{"cage":2,"decor":4}`, `{}`), paid("fine", "cage", 1, 2, 3), []string{building("fine", "cage", 3)},
	)
	err := s.Write(func(q *Conn) error {
		for _, statement := range setup {
			if err := q.ExecOnce(statement); err != nil {
				return fmt.Errorf("%w in %s", err, statement)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if again, err := s.Migrate(); err != nil || len(again) != 1 {
		t.Fatalf("%v, %v", again, err)
	}
	var got string
	err = s.Read(func(q *Conn) error {
		_, err := q.Get(`SELECT (SELECT group_concat(player_id || upgrades, ' ' ORDER BY player_id) FROM casino_profiles) || ' ' ||
			(SELECT group_concat(id || ' ' || level, ' ' ORDER BY id) FROM casino_constructions)`, nil, &got)
		return err
	})
	if want := `fine{"decor":4,"cage":2} moved{"hospitality":2} stuck{"crew":1,"cage":4,"marketing":5} fine-cage 3 stuck-cage 5`; err != nil || got != want {
		t.Fatalf("%v\n got %s\nwant %s", err, got, want)
	}
}

func TestWriteRollsBack(t *testing.T) {
	s := open(t)
	if _, err := s.Migrate(); err != nil {
		t.Fatal(err)
	}
	addPlayer(t, s, 12.3456)
	spend := func(q *Conn) error {
		_, err := q.Exec(`UPDATE players SET coins = 0`)
		return err
	}
	boom := errors.New("boom")
	if err := s.Write(func(q *Conn) error { return errors.Join(spend(q), boom) }); !errors.Is(err, boom) {
		t.Fatalf("got %v", err)
	}
	func() {
		defer func() { recover() }()
		_ = s.Write(func(q *Conn) error { _ = spend(q); panic("boom") })
	}()
	if got := coinsOf(t, s); got != 12.3456 {
		t.Fatalf("coins = %v after two rollbacks", got)
	}
}

// Every debit carries its own guard, and units don't interleave: a burst spends what there is, once.
func TestParallelDebits(t *testing.T) {
	s := open(t)
	if _, err := s.Migrate(); err != nil {
		t.Fatal(err)
	}
	addPlayer(t, s, 100)
	var wg sync.WaitGroup
	var mu sync.Mutex
	paid := 0
	for range 50 {
		wg.Go(func() {
			err := s.Write(func(q *Conn) error {
				n, err := q.Exec(`UPDATE players SET coins = coins - ?1 WHERE coins >= ?1`, money.ToUnits(9.5))
				mu.Lock()
				paid += int(n)
				mu.Unlock()
				return err
			})
			if err != nil {
				t.Error(err)
			}
			_ = coinsOf(t, s)
		})
	}
	wg.Wait()
	if got := coinsOf(t, s); paid != 10 || got != 5 {
		t.Fatalf("%d debits, %v coins left", paid, got)
	}
}

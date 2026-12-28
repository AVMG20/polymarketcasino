package app

import (
	"context"
	"testing"

	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// What the transcripts (internal/httpapi) can't show of My Casino: bursts of the same
// request, purchases that go wrong halfway, and who hears about a star.

func (ta *testApp) exec(t testing.TB, query string, args ...any) {
	t.Helper()
	ta.write(t, func(q *store.Conn) error { return q.ExecOnce(query, args...) })
}

func (ta *testApp) casino(t testing.TB, playerID string) *TycoonRead {
	t.Helper()
	read, err := ta.ReadTycoonState(context.Background(), playerID, ta.Now(), false)
	if err != nil {
		t.Fatal(err)
	}
	return read
}

func TestBurstsLandOnce(t *testing.T) {
	ctx := context.Background()
	ta := newTestApp(t)
	const rich = 100_000_000
	var special, wearable string
	for _, def := range rules.Decor {
		if special == "" && def.Special != nil {
			special = def.Type
		}
	}
	for _, def := range rules.Cosmetics {
		if wearable == "" && def.Chips > 0 {
			wearable = def.Key
		}
	}

	t.Run("collect", func(t *testing.T) {
		id := ta.seed(t, seedOptions{dev: true})
		ta.exec(t, `UPDATE casino_profiles SET cage_stored = ?, cage_rakeback = ?, cage_visitors = ? WHERE player_id = ?`, store.Coins(500), store.Coins(1.25), store.Coins(2.5), id)
		inParallel(t, 12, func(int) (*TycoonActionResponse, error) { return ta.CollectCage(ctx, id, ta.Now()) })
		if held := ta.held(t, id).Coins; held != 503.75 || ta.ledgerSum(t, id) != 503.75 {
			t.Errorf("%v coins, want the cage and both pots once", held)
		}
	})
	t.Run("build", func(t *testing.T) {
		id := ta.seed(t, seedOptions{chips: rich, dev: true})
		cost := rules.NextCost(&ta.peek(t, id).View, rules.KindGame, "dice").Chips
		won := inParallel(t, 12, func(int) (*TycoonActionResponse, error) {
			return ta.StartBuild(ctx, id, BuildBody{rules.KindGame, "dice"}, ta.Now())
		}, 400)
		if held := ta.held(t, id).Chips; len(won) != 1 || held != rich-cost {
			t.Errorf("%d builds started, %v chips left", len(won), held)
		}
	})
	t.Run("special", func(t *testing.T) {
		id := ta.seed(t, seedOptions{chips: rich, dev: true})
		ta.exec(t, `UPDATE casino_profiles SET games = (SELECT json_group_object(key, 5) FROM json_each(games)) WHERE player_id = ?`, id)
		won := inParallel(t, 12, func(int) (*TycoonActionResponse, error) {
			return ta.BuyDecor(ctx, id, BuyDecorBody{Type: special}, ta.Now())
		}, 400, 409)
		if held := ta.held(t, id).Chips; len(won) != 1 || held != rich-rules.FindDecor(special).Chips {
			t.Errorf("%d sold, %v chips left", len(won), held)
		}
	})
	t.Run("cosmetic", func(t *testing.T) {
		id := ta.seed(t, seedOptions{chips: rich, dev: true})
		won := inParallel(t, 12, func(int) (*TycoonActionResponse, error) {
			return ta.BuyCosmeticWithChips(ctx, id, CosmeticBody{Key: wearable}, ta.Now())
		}, 400, 409)
		if held := ta.held(t, id).Chips; len(won) != 1 || held != rich-rules.FindCosmetic(wearable).Chips {
			t.Errorf("%d sold, %v chips left", len(won), held)
		}
	})
	t.Run("mission", func(t *testing.T) {
		id := ta.seed(t, seedOptions{dev: true})
		mission := ta.casino(t, id).Missions.Missions[0]
		ta.exec(t, `UPDATE daily_missions SET progress = target WHERE player_id = ? AND mission = ?`, id, mission.ID)
		won := inParallel(t, 12, func(int) (*TycoonActionResponse, error) { return ta.ClaimMission(ctx, id, mission.ID, ta.Now()) }, 409)
		if held := ta.held(t, id).Coins; len(won) != 1 || held != mission.Reward {
			t.Errorf("%d claims paid, %v coins", len(won), held)
		}
		if bonus := ta.casino(t, id).Missions.Bonus.Progress; bonus != 1 {
			t.Errorf("the bonus counts %d", bonus)
		}
	})
	t.Run("heart", func(t *testing.T) {
		host, visitor := ta.seed(t, seedOptions{dev: true}), ta.seed(t, seedOptions{dev: true})
		inParallel(t, 12, func(int) (*rules.LikeResponse, error) { return ta.LikeCasino(visitor, host, ta.Now()) })
		if n := ta.count(t, `SELECT count(*) FROM casino_likes WHERE owner_id = ?`, host); n != 1 {
			t.Errorf("%d hearts", n)
		}
	})
	t.Run("move", func(t *testing.T) {
		// Two games onto one tile: one of them lands.
		id := ta.seed(t, seedOptions{dev: true})
		slugs := []string{"dice", "limbo"}
		at := rules.GameSpots(&ta.peek(t, id).View)["dice"]
		for _, slug := range slugs {
			if _, err := ta.PlaceItem(ctx, id, PlaceBody{Game: slug}, ta.Now()); err != nil {
				t.Fatal(err)
			}
		}
		won := inParallel(t, 2, func(i int) (*TycoonActionResponse, error) {
			return ta.PlaceItem(ctx, id, PlaceBody{Game: slugs[i], At: &at}, ta.Now())
		}, 400)
		if len(won) != 1 {
			t.Errorf("%d games on one tile", len(won))
		}
	})
	t.Run("gem builder", func(t *testing.T) {
		h := ta.serveWalletHub()
		id := ta.seed(t, seedOptions{})
		h.gems[id] = 500
		won := inParallel(t, 8, func(int) (*TycoonActionResponse, error) {
			return ta.BuyWithGems(ctx, id, GemBody{Item: gemBuilder}, ta.Now())
		}, 400, 409)
		ta.Wait()
		if len(won) != 1 || h.left(id) != 500-rules.BuilderGems {
			t.Errorf("%d sold, %v gems left", len(won), h.left(id))
		}
	})
}

func (ta *testApp) peek(t testing.TB, playerID string) (c *Casino) {
	t.Helper()
	ta.read(t, func(q *store.Conn) (err error) {
		c, err = ta.peekCasino(q, playerID, ta.Now())
		return err
	})
	return c
}

// A gem purchase that finds nothing to deliver hands the gems back, once, whatever the
// hub does meanwhile.
func TestGemRefunds(t *testing.T) {
	ctx := context.Background()
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{noCasino: true})
	h.gems[id] = 500
	ta.casino(t, id)
	ta.exec(t, `UPDATE casino_profiles SET builders = 2 WHERE player_id = ?`, id)
	// late leaves an abandoned purchase of a second gem builder.
	late := func() (row string) {
		row = store.NewID()
		ta.exec(t, `INSERT INTO gem_purchases (id, player_id, item, target, gems, idempotency_key, created_at) VALUES (?, ?, 'builder', '', ?, ?, ?)`, row, id, rules.BuilderGems, store.NewID(), ta.Now()-120_000)
		return row
	}
	expect := func(row, status string, gems float64) {
		t.Helper()
		var got string
		ta.read(t, func(q *store.Conn) error {
			_, err := q.Get(`SELECT status FROM gem_purchases WHERE id = ?`, []any{row}, &got)
			return err
		})
		if got != status || h.left(id) != gems {
			t.Errorf("%s with %v gems, want %s with %v", got, h.left(id), status, gems)
		}
	}
	sweep := func() {
		t.Helper()
		if _, err := ta.RetryStalePurchases(ctx, ""); err != nil {
			t.Fatal(err)
		}
	}

	row := late()
	sweep()
	expect(row, "refunded", 500)

	// The refund gets no answer: it stays due, and a later sweep makes it.
	row = late()
	ta.setHub(h, func() { h.refuseRefund = 503 })
	sweep()
	expect(row, "refund_due", 440)
	ta.setHub(h, func() { h.refuseRefund = 0 })
	sweep() // a fresh one is left to its own request
	expect(row, "refund_due", 440)
	ta.now.Add(120_000)
	sweep()
	expect(row, "refunded", 500)

	// A refusal is final: a person has to look at it.
	row = late()
	ta.setHub(h, func() { h.refuseRefund = 403 })
	sweep()
	ta.now.Add(120_000)
	sweep()
	expect(row, "refund_failed", 440)
	if len(h.refunds) != 2 {
		t.Errorf("%d refunds", len(h.refunds))
	}
}

// Boot refunds every open stake; the sweep leaves fresh ones and those a table holds alone.
func TestOrphanedWagers(t *testing.T) {
	ta := newTestApp(t)
	a, b := ta.seed(t, seedOptions{coins: 100, chips: 50, dev: true}), ta.seed(t, seedOptions{coins: 100, dev: true})
	stake := func(id, game string, amounts ...float64) []string {
		t.Helper()
		var stakes []TableStake
		for _, amount := range amounts {
			stakes = append(stakes, TableStake{Amount: amount, Kind: "bet"})
		}
		out, err := ta.StakeWagers(id, game, 1, stakes)
		if err != nil {
			t.Fatal(err)
		}
		return out.WagerIDs
	}
	stake(a, "blackjack", 80, 40) // 100 coins, then 20 chips
	held := stake(b, "baccarat", 30)
	stake(b, "blackjack", 20)
	ta.exec(t, `UPDATE table_wagers SET created_at = ?`, ta.Now()-1000)
	refund := func(olderThan int64, held []string, want int) {
		t.Helper()
		if n, err := ta.RefundOrphanedWagers(context.Background(), olderThan, held); n != want || err != nil {
			t.Errorf("%d refunded (%v), want %d", n, err, want)
		}
	}
	refund(ta.Now()-1000, nil, 0)
	refund(ta.Now(), held, 3)
	if got := ta.held(t, a); got != (Balances{100, 50}) {
		t.Errorf("a holds %+v, want each part back in its own currency", got)
	}
	if got := ta.held(t, b); got != (Balances{70, 0}) {
		t.Errorf("b holds %+v, want the held stake still out", got)
	}
	refund(0, nil, 1)
	refund(0, nil, 0)
	if got := ta.held(t, b); got != (Balances{100, 0}) {
		t.Errorf("b holds %+v", got)
	}
}

func TestSittingDown(t *testing.T) {
	ta := newTestApp(t)
	owner, fresh, stranger := ta.seed(t, seedOptions{dev: true}), ta.seed(t, seedOptions{noCasino: true, dev: true}), "nobody"
	for _, c := range []struct {
		player, host string
		may, via     bool
	}{
		{owner, "", true, false},
		{fresh, "", false, false},
		{fresh, owner, true, true},
		{fresh, stranger, false, false},
		{owner, stranger, true, false},
	} {
		may, via, err := ta.MaySit(c.player, "blackjack", c.host)
		if may != c.may || via != c.via || err != nil {
			t.Errorf("%s at %q: %v, %v (%v), want %v, %v", c.player, c.host, may, via, err, c.may, c.via)
		}
	}
	for range 2 {
		if err := ta.EnsureCasino(fresh); err != nil {
			t.Fatal(err)
		}
	}
	if ok, err := ta.CasinoExists(fresh); !ok || err != nil {
		t.Errorf("no casino after EnsureCasino (%v)", err)
	}
	if ok, _ := ta.CasinoExists(stranger); ok {
		t.Error("a casino without a player")
	}
	walk, err := ta.Walkable(fresh)
	if err != nil || !walk(18, 19) || walk(10, 16) || walk(-1, 0) {
		t.Errorf("a new casino's floor: the backroom %v, the main floor %v (%v)", walk(18, 19), walk(10, 16), err)
	}
}

// A visitor's bet pays its host, who hears of it once it has committed.
func TestVisitorRakeback(t *testing.T) {
	ta := newTestApp(t)
	var heard []VisitorRakeback
	ta.OnVisitorRakeback = func(e VisitorRakeback) { heard = append(heard, e) }
	host, visitor := ta.seed(t, seedOptions{dev: true}), ta.seed(t, seedOptions{coins: 1_000, noCasino: true, dev: true})
	r := ta.mustPlay(t, visitor, "dice", `{"bet":100,"options":{"chance":50},"host":"`+host+`"}`)
	if r.Rakeback != 0 || len(heard) != 1 || heard[0] != (VisitorRakeback{Host: host, PlayerID: visitor, Game: "dice", Amount: 1, Pot: 1}) {
		t.Errorf("rakeback %v, heard %+v", r.Rakeback, heard)
	}
	if _, err := ta.play(t, visitor, "dice", `{"bet":5000,"options":{"chance":50},"host":"`+host+`"}`); err == nil {
		t.Error("a bet over the balance")
	}
	if cage := ta.casino(t, host).Cage; cage.Visitors != 1 || len(heard) != 1 {
		t.Errorf("the visitors pot holds %v after %d messages", cage.Visitors, len(heard))
	}
}

// ─── stars ───────────────────────────────────────────────────────────────────

// Every rise reaches its player exactly once, whoever reported it.
func TestStarsAreCelebratedOnce(t *testing.T) {
	ctx := context.Background()
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id, dev, fresh := ta.seed(t, seedOptions{}), ta.seed(t, seedOptions{dev: true}), ta.seed(t, seedOptions{noCasino: true})

	// The sweep reports it, the next read shows it.
	if n, err := ta.SyncAllStars(ctx); n != 1 || err != nil {
		t.Fatalf("%d reported (%v), want the one player with a goal", n, err)
	}
	if h.best[dev] != 0 || h.best[fresh] != 0 {
		t.Error("a dev or a new player was reported")
	}
	level := h.best[id]
	reads := inParallel(t, 8, func(int) (*TycoonRead, error) { return ta.ReadTycoonState(ctx, id, ta.Now(), false) })
	shown := 0
	for _, read := range reads {
		if read.Stars != nil {
			shown++
			if s := read.Stars; s.Level != level || s.Previous != 0 || s.Bounty != 10*level || !s.Late {
				t.Errorf("shown %+v, want level %d", s, level)
			}
		}
	}
	if shown != 1 {
		t.Errorf("shown %d times", shown)
	}
	if n, _ := ta.SyncAllStars(ctx); n != 0 || len(h.reports) != 1 {
		t.Errorf("reported again: %+v", h.reports)
	}

	// A round reports and shows its own player's; the seq rises past one ahead of the clock.
	other := ta.seed(t, seedOptions{coins: 100})
	ahead := ta.Now() + 1_000_000
	ta.exec(t, `UPDATE players SET stars_seq = ? WHERE id = ?`, ahead, other)
	r := ta.mustPlay(t, other, "dice", `{"bet":10,"options":{"chance":50}}`)
	if r.Stars == nil || r.Stars.Level != level || r.Stars.Late {
		t.Errorf("the round shows %+v", r.Stars)
	}
	if last := h.reports[len(h.reports)-1]; last.Seq <= ahead {
		t.Errorf("seq %d after %d", last.Seq, ahead)
	}
	if again := ta.casino(t, other).Stars; again != nil {
		t.Errorf("shown again: %+v", again)
	}

	// A drop is passed on, never claimed.
	drop := StarChange{PlayerID: id, Level: level, Previous: level + 1}
	if got := ta.OwnStarChange(id, []StarChange{drop}); got == nil || got.Level != level {
		t.Errorf("a drop shows %+v", got)
	}
}

// A level the hub never confirmed stays due and is retried with the same seq.
func TestStarsWaitForTheHub(t *testing.T) {
	ta := newTestApp(t)
	h := ta.serveWalletHub()
	id := ta.seed(t, seedOptions{coins: 1_000})
	ta.setHub(h, func() { h.down = true })
	if r := ta.mustPlay(t, id, "dice", `{"bet":10,"options":{"chance":50}}`); r.Stars != nil {
		t.Errorf("a hub that is down confirmed %+v", r.Stars)
	}
	var seq int64
	ta.read(t, func(q *store.Conn) error {
		_, err := q.Get(`SELECT stars_pending_seq FROM players WHERE id = ?`, []any{id}, &seq)
		return err
	})
	ta.setHub(h, func() { h.down = false })
	ta.now.Add(60_000)
	ta.mustPlay(t, id, "dice", `{"bet":10,"options":{"chance":50}}`) // retries in the background
	ta.Wait()
	if len(h.reports) != 1 || h.reports[0].Seq != seq || seq == 0 {
		t.Errorf("reported %+v, want seq %d again", h.reports, seq)
	}
	if s := ta.casino(t, id).Stars; s == nil || s.Bounty != 10*h.best[id] {
		t.Errorf("the next read shows %+v", s)
	}
}

func TestManifest(t *testing.T) {
	ta := newTestApp(t)
	m := ta.Manifest()
	if len(m.Games) != 1 {
		t.Fatalf("%d games", len(m.Games))
	}
	g := m.Games[0]
	if g.Slug != "casino" || g.PlayPath != "/" || *g.Cover != "http://casino.test/images/casino-cover.webp?v=3" || len(g.Stars) != rules.MaxStarLevel || len(g.Tagline) > 80 || len(g.Description) > 5_000 {
		t.Errorf("%+v", g)
	}
	keys := map[string]bool{}
	for _, star := range g.Stars {
		if star.Name == "" || star.Description == "" || keys[star.Key] {
			t.Errorf("star %+v", star)
		}
		keys[star.Key] = true
	}
}

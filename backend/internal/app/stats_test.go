package app

import (
	"context"
	"math"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"time"

	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

func msOf(iso string) int64 {
	at, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		panic(err)
	}
	return at.UnixMilli()
}

// Sunday 22 November 2026, 13:00 in Amsterdam (UTC+1): the 7-day range is 16 to 22
// November and starts at 15 November 23:00 UTC.
var statsNow = msOf("2026-11-22T12:00:00Z")

type statsFixture struct {
	*testApp
	t  *testing.T
	id string
}

func newStatsFixture(t *testing.T) statsFixture {
	ta := newTestApp(t)
	ta.now.Store(statsNow)
	return statsFixture{ta, t, ta.seed(t, seedOptions{dev: true})}
}

func (f statsFixture) round(playerID, game string, stake, payout float64, at int64, chips float64) {
	f.t.Helper()
	f.write(f.t, func(q *store.Conn) error {
		return q.ExecOnce(`INSERT INTO game_rounds (id, player_id, game, stake, stake_chips, payout, summary, created_at) VALUES (?, ?, ?, ?, ?, ?, '{}', ?)`,
			store.NewID(), playerID, game, store.Coins(stake), store.Coins(chips), store.Coins(payout), at)
	})
}

func (f statsFixture) ledger(playerID, category, kind string, amount, after float64, at string, refund bool) {
	f.t.Helper()
	f.write(f.t, func(q *store.Conn) error {
		return q.ExecOnce(`INSERT INTO coin_transactions (player_id, category, type, amount, balance_after, created_at, refund) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			playerID, category, kind, store.Coins(amount), store.Coins(after), msOf(at), refund)
	})
}

func (f statsFixture) stats(span, game string) *rules.PlayerStats {
	f.t.Helper()
	query := StatsQuery{Range: span}
	if game != "" {
		query.Game = &game
	}
	stats, err := f.PlayerStats(f.id, query)
	if err != nil {
		f.t.Fatal(err)
	}
	return stats
}

func daysOf[T any](s *rules.PlayerStats, pick func(rules.StatsDay) T) (out []T) {
	for _, d := range s.Days {
		out = append(out, pick(d))
	}
	return out
}

func same(t testing.TB, what string, got, want any) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%s: got %v, want %v", what, got, want)
	}
}

func deref[T any](p *T) (v T) {
	if p != nil {
		v = *p
	}
	return v
}

func TestParseStatsQuery(t *testing.T) {
	q, err := ParseStatsQuery(url.Values{})
	if err != nil || q.Range != "30d" || q.Game != nil {
		t.Errorf("%+v, %v", q, err)
	}
	q, err = ParseStatsQuery(url.Values{"range": {"all"}, "game": {"casino-holdem"}})
	if err != nil || q.Range != "all" || *q.Game != "casino-holdem" {
		t.Errorf("%+v, %v", q, err)
	}
	for _, query := range []string{"range=1y", "range=", "range=7d&range=7d", "game=Dice", "game=dice&game=dice", "game=", "game=" + strings.Repeat("x", 41)} {
		values, _ := url.ParseQuery(query)
		_, err := ParseStatsQuery(values)
		mustRefuse(t, err, 400)
	}
}

func TestStatsTotals(t *testing.T) {
	f := newStatsFixture(t)
	f.round(f.id, "dice", 100, 196, msOf("2026-11-20T10:00:00Z"), 0)
	f.round(f.id, "dice", 100.0001, 0, msOf("2026-11-20T11:00:00Z"), 0)
	f.round(f.id, "spinata", 50, 0, msOf("2026-11-21T09:00:00Z"), 0)
	f.round(f.id, "spinata", 50, 1000.5, msOf("2026-11-21T09:30:00Z"), 20)
	f.round(f.id, "blackjack", 300, 400.25, msOf("2026-11-22T08:00:00Z"), 0)

	s := f.stats("7d", "")
	same(t, "range", []string{s.From, s.To}, []string{"2026-11-16", "2026-11-22"})
	if rate := deref(s.Summary.ReturnRate); math.Abs(rate-1596.75/600.0001) > 1e-12 {
		t.Errorf("return %v", rate)
	}
	s.Summary.ReturnRate = nil
	same(t, "summary", s.Summary.RoundTotals, rules.RoundTotals{Rounds: 5, Wagered: 600.0001, WageredCoins: 580.0001, WageredChips: 20, PaidOut: 1596.75, Net: 996.7499, BiggestWin: 950.5})
	same(t, "biggest win", []string{deref(s.Summary.BiggestWinGame), deref(s.Summary.BiggestWinDay)}, []string{"spinata", "2026-11-21"})
	var games [][]any
	for _, g := range s.Games {
		games = append(games, []any{g.Game, g.Name, g.Rounds, g.Wagered, g.PaidOut, g.Net, g.BiggestWin})
	}
	same(t, "games", games, [][]any{
		{"blackjack", "Blackjack", 1, 300.0, 400.25, 100.25, 100.25},
		{"dice", "Dice", 2, 200.0001, 196.0, -4.0001, 96.0},
		{"spinata", "Spiñata", 2, 100.0, 1000.5, 900.5, 950.5},
	})
	same(t, "days", daysOf(s, func(d rules.StatsDay) string { return d.Day }), []string{"2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"})
	same(t, "nets", daysOf(s, func(d rules.StatsDay) float64 { return d.Net }), []float64{0, 0, 0, 0, -4.0001, 900.5, 100.25})
	same(t, "rounds", daysOf(s, func(d rules.StatsDay) int { return d.Rounds }), []int{0, 0, 0, 0, 2, 2, 1})
	if sum := money.Sum(daysOf(s, func(d rules.StatsDay) float64 { return d.Wagered })...); sum != s.Summary.Wagered {
		t.Errorf("the days add up to %v", sum)
	}
}

func TestStatsWithoutWinsOrRounds(t *testing.T) {
	f := newStatsFixture(t)
	s := f.stats("all", "")
	if s.Summary.Rounds != 0 || s.Summary.ReturnRate != nil || s.Games == nil || len(s.Games) != 0 {
		t.Errorf("%+v", s)
	}
	same(t, "days", s.Days, []rules.StatsDay{{Day: "2026-11-22"}})

	f.round(f.id, "limbo", 10, 0, msOf("2026-11-22T08:00:00Z"), 0)
	s = f.stats("7d", "")
	if sum := s.Summary; sum.Rounds != 1 || sum.Net != -10 || sum.ReturnRate == nil || *sum.ReturnRate != 0 || sum.BiggestWin != 0 || sum.BiggestWinGame != nil || sum.BiggestWinDay != nil {
		t.Errorf("%+v", sum)
	}
}

func TestStatsRangesAreAmsterdamDays(t *testing.T) {
	f := newStatsFixture(t)
	start := msOf("2026-11-15T23:00:00Z")
	f.round(f.id, "dice", 10, 0, start-1, 0)
	f.round(f.id, "dice", 20, 0, start, 0)
	f.round(f.id, "dice", 30, 0, msOf("2026-11-22T22:59:59Z")+999, 0)
	// Midnight in Amsterdam: tomorrow, outside every range ending today.
	f.round(f.id, "dice", 40, 0, msOf("2026-11-22T23:00:00Z"), 0)

	week := f.stats("7d", "")
	if week.Summary.Wagered != 50 || week.Days[0].Wagered != 20 || week.Days[6].Wagered != 30 {
		t.Errorf("week %+v", week)
	}
	month := f.stats("30d", "")
	if month.From != "2026-10-24" || len(month.Days) != 30 || month.Summary.Wagered != 60 || month.Days[22] != (rules.StatsDay{Day: "2026-11-15", Rounds: 1, Wagered: 10, Net: -10}) {
		t.Errorf("month %+v", month)
	}
	all := f.stats("all", "")
	if all.From != "2026-11-15" || len(all.Days) != 8 || all.Summary.Wagered != 60 {
		t.Errorf("all %+v", all)
	}

	// Summer time: 23:59 on 9 July and 00:30 on 10 July.
	f.round(f.id, "dice", 1, 0, msOf("2026-07-09T21:59:59Z"), 0)
	f.round(f.id, "dice", 2, 0, msOf("2026-07-09T22:30:00Z"), 0)
	f.now.Store(msOf("2026-07-10T12:00:00Z"))
	july := f.stats("7d", "")
	if july.Days[5].Day != "2026-07-09" || july.Days[5].Wagered != 1 || july.Days[6].Day != "2026-07-10" || july.Days[6].Wagered != 2 {
		t.Errorf("july %+v", july.Days)
	}
}

func TestStatsForOneGame(t *testing.T) {
	f := newStatsFixture(t)
	f.round(f.id, "dice", 100, 196, msOf("2026-11-20T10:00:00Z"), 0)
	f.round(f.id, "roulette", 500, 0, msOf("2026-11-20T10:05:00Z"), 0)
	f.round(f.id, "roulette", 500, 18_000, msOf("2026-11-21T10:05:00Z"), 0)

	dice := f.stats("7d", "dice")
	if sum := dice.Summary; *dice.Game != "dice" || sum.Rounds != 1 || sum.Wagered != 100 || sum.PaidOut != 196 || sum.BiggestWin != 96 || deref(sum.BiggestWinGame) != "dice" {
		t.Errorf("%+v", sum)
	}
	same(t, "nets", daysOf(dice, func(d rules.StatsDay) float64 { return d.Net }), []float64{0, 0, 0, 0, 96, 0, 0})
	if len(dice.Games) != 2 || dice.Games[0].Game != "roulette" {
		t.Errorf("games %+v", dice.Games)
	}
	none := f.stats("7d", "limbo")
	if none.Summary.Rounds != 0 || none.Summary.ReturnRate != nil || len(none.Games) != 2 {
		t.Errorf("%+v", none)
	}
}

func TestStatsFlowsAndBalances(t *testing.T) {
	f := newStatsFixture(t)
	f.ledger(f.id, "allowance", "credit", 2_500, 2_500, "2026-10-30T08:00:00Z", false)
	f.ledger(f.id, "allowance", "credit", 2_500, 2_500, "2026-11-20T08:00:00Z", false)
	f.ledger(f.id, "convert", "credit", 5_000, 7_500, "2026-11-20T08:10:00Z", false)
	f.ledger(f.id, "convert", "credit", 1_000, 8_500, "2026-11-21T08:10:00Z", false)
	// A blackjack hand lost to a restart: staked, then refunded, never a round.
	f.ledger(f.id, "blackjack", "debit", 400, 8_100, "2026-11-21T09:00:00Z", false)
	f.ledger(f.id, "blackjack", "credit", 400, 8_500, "2026-11-21T09:01:00Z", true)
	f.ledger(f.id, "blackjack", "debit", 100, 8_400, "2026-11-21T10:00:00Z", false)
	f.ledger(f.id, "mission", "credit", 800, 9_200, "2026-11-21T22:59:59Z", false)
	// 00:30 on the 22nd in Amsterdam.
	f.ledger(f.id, "mission", "credit", 600.5, 9_800.5, "2026-11-21T23:30:00Z", false)
	f.round(f.id, "blackjack", 100, 200, msOf("2026-11-21T10:01:00Z"), 0)
	// Another player's rows never count.
	other := f.seed(t, seedOptions{})
	f.round(other, "dice", 100, 0, msOf("2026-11-20T10:00:00Z"), 0)
	f.ledger(other, "allowance", "credit", 2_500, 2_500, "2026-11-20T08:00:00Z", false)

	s := f.stats("7d", "")
	if s.Summary.Rounds != 1 || s.Summary.Wagered != 100 || s.Summary.PaidOut != 200 || deref(s.Summary.ReturnRate) != 2 || len(s.Games) != 1 {
		t.Errorf("%+v", s.Summary)
	}
	same(t, "flows", s.Flows, []rules.StatsFlow{{Category: "allowance", Count: 1, Amount: 2_500}, {Category: "convert", Count: 2, Amount: 6_000}, {Category: "cage"}, {Category: "rakeback"}, {Category: "mission", Count: 2, Amount: 1_400.5}})
	same(t, "balances", daysOf(s, func(d rules.StatsDay) float64 { return d.Balance }), []float64{2_500, 2_500, 2_500, 2_500, 7_500, 9_200, 9_800.5})
	same(t, "start and end", []float64{s.Balance.Start, s.Balance.End}, []float64{2_500, 9_800.5})
}

func TestStatsMatchRealRounds(t *testing.T) {
	ta := newTestApp(t)
	// Rounds and ledger rows are stamped by the database: the clock is the real one here.
	ta.App.Now = func() int64 { return time.Now().UnixMilli() }
	id := ta.seed(t, seedOptions{dev: true})
	if _, err := ta.Transact(context.Background(), id, func(u *Unit) error {
		_, err := u.Credit(CoinChange{PlayerID: id, Amount: 1_000, Category: "cage"})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	paid := 0.0
	for range 20 {
		r, err := ta.PlayRound(context.Background(), id, "dice", map[string]any{"bet": 25.5, "options": map[string]any{"chance": 50.0}})
		if err != nil {
			t.Fatal(err)
		}
		paid = money.Sum(paid, r.Payout)
	}
	s, err := ta.PlayerStats(id, StatsQuery{Range: "7d"})
	if err != nil {
		t.Fatal(err)
	}
	coins := ta.held(t, id).Coins
	if s.Summary.Rounds != 20 || s.Summary.Wagered != 510 || s.Summary.PaidOut != paid || len(s.Games) != 1 || s.Flows[2] != (rules.StatsFlow{Category: "cage", Count: 1, Amount: 1_000}) || s.Balance.End != coins || s.Days[6].Balance != coins {
		t.Errorf("%+v, %v coins held", s, coins)
	}
}

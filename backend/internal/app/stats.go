package app

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"net/url"
	"regexp"
	"slices"
	"strings"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// A player's results over a range of Amsterdam days, for the stats page.
//
// Game results come from game_rounds: one row per settled round (instant games and
// live tables alike) with its total stake and payout. The ledger can't give them on
// its own: a live-table stake is debited when betting closes and may come back as a
// refund with no round at all, and an open hand's stake has no payout yet. Refunded
// and open stakes therefore never count as wagered. The ledger gives the balance at
// each day's end and the non-game flows, which stay out of wagered, paid out and
// return.
//
// Every aggregate runs in SQL as index seeks, so the cost follows the rows in range,
// never the whole ledger: rounds are summed per game and Amsterdam day as one range
// each of a covering index, the balances are one seek per day, the flows one per
// category. Sums are read as database units and converted at the end, so totals are
// exact.

var gameSlug = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)

// StatsQuery is a range (rules.StatsRanges) and the game to narrow to (nil: every game).
type StatsQuery struct {
	Range string
	Game  *string
}

// ParseStatsQuery reads GET /api/me/stats' query string. A 400 for a range or game that can't be one.
func ParseStatsQuery(query url.Values) (StatsQuery, error) {
	out := StatsQuery{Range: "30d"}
	if v, ok := query["range"]; ok {
		if len(v) != 1 || !rules.IsStatsRange(v[0]) {
			return out, apierr.New(400, "Unknown range")
		}
		out.Range = v[0]
	}
	if v, ok := query["game"]; ok {
		if len(v) != 1 || !gameSlug.MatchString(v[0]) {
			return out, apierr.New(400, "Unknown game")
		}
		out.Game = &v[0]
	}
	return out, nil
}

// roundUnits is round totals in database units.
type roundUnits struct {
	rounds                         int
	stake, chipStake, payout, best int64
}

func (u *roundUnits) add(o roundUnits) {
	u.rounds += o.rounds
	u.stake += o.stake
	u.chipStake += o.chipStake
	u.payout += o.payout
	u.best = max(u.best, o.best)
}

func (u roundUnits) totals() rules.RoundTotals {
	t := rules.RoundTotals{
		Rounds:       u.rounds,
		Wagered:      money.FromUnits(u.stake),
		WageredCoins: money.FromUnits(u.stake - u.chipStake),
		WageredChips: money.FromUnits(u.chipStake),
		PaidOut:      money.FromUnits(u.payout),
		Net:          money.FromUnits(u.payout - u.stake),
		BiggestWin:   money.FromUnits(max(0, u.best)),
	}
	if u.stake > 0 {
		rate := float64(u.payout) / float64(u.stake)
		t.ReturnRate = &rate
	}
	return t
}

// PlayerStats is the player's results over the range, up to now.
func (a *App) PlayerStats(playerID string, query StatsQuery) (stats *rules.PlayerStats, err error) {
	err = a.Store.Read(func(q *store.Conn) error {
		stats, err = playerStats(q, playerID, query, a.Now())
		return err
	})
	return stats, err
}

func playerStats(q *store.Conn, playerID string, query StatsQuery, now int64) (*rules.PlayerStats, error) {
	to := rules.AmsterdamDay(now)
	played, err := playedGames(q, playerID)
	if err != nil {
		return nil, err
	}
	playedJSON := jsonText(append([]string{}, played...))
	from := to
	if query.Range == "all" {
		first, err := firstDay(q, playerID, playedJSON)
		if err != nil {
			return nil, err
		}
		if first != "" && first < to {
			from = first
		}
	} else {
		from = rules.AddDays(to, 1-rules.RangeDays[query.Range])
	}

	stats := &rules.PlayerStats{Range: query.Range, Game: query.Game, From: from, To: to, Games: []rules.GameStats{}, Days: []rules.StatsDay{}, Flows: []rules.StatsFlow{}}
	// starts[i] is when day i begins; the last entry is the end of `to`.
	var starts []int64
	for day := from; day <= to; day = rules.AddDays(day, 1) {
		stats.Days = append(stats.Days, rules.StatsDay{Day: day})
		starts = append(starts, rules.AmsterdamDayStart(day))
	}
	starts = append(starts, rules.AmsterdamDayStart(rules.AddDays(to, 1)))

	if err := addRounds(q, stats, playerID, playedJSON, starts); err != nil {
		return nil, err
	}
	if err := addBalances(q, stats, playerID, starts); err != nil {
		return nil, err
	}
	return stats, addFlows(q, stats, playerID, starts[0], starts[len(starts)-1])
}

// addRounds fills in the summary, the games and the days' rounds.
func addRounds(q *store.Conn, stats *rules.PlayerStats, playerID, played string, starts []int64) error {
	spans := make([][2]int64, len(stats.Days))
	for i := range spans {
		spans[i] = [2]int64{starts[i], starts[i+1]}
	}
	type gameDay struct {
		game string
		day  int
		roundUnits
	}
	rows, err := store.All(q, func(row *sql.Rows) (gameDay, error) {
		var r gameDay
		// Rounds, stake, chip stake, payout, best; the sums are null on a day without rounds.
		var sums store.JSON[[5]int64]
		err := row.Scan(&r.game, &r.day, &sums)
		r.roundUnits = roundUnits{int(sums.V[0]), sums.V[1], sums.V[2], sums.V[3], sums.V[4]}
		return r, err
	}, `
		SELECT g.value, b.key, (
			SELECT json_array(count(*), sum(stake), sum(stake_chips), sum(payout), max(payout - stake))
			FROM game_rounds
			WHERE player_id = ? AND game = g.value
				AND created_at >= json_extract(b.value, '$[0]') AND created_at < json_extract(b.value, '$[1]')
		)
		FROM json_each(?) g, json_each(?) b`, playerID, played, jsonText(spans))
	if err != nil {
		return err
	}

	type gameUnits struct {
		slug string
		roundUnits
	}
	var perGame []gameUnits
	perDay := make([]roundUnits, len(stats.Days))
	var selected roundUnits
	var biggest int64
	for _, r := range rows {
		if r.rounds == 0 {
			continue
		}
		i := slices.IndexFunc(perGame, func(g gameUnits) bool { return g.slug == r.game })
		if i < 0 {
			i = len(perGame)
			perGame = append(perGame, gameUnits{slug: r.game, roundUnits: roundUnits{}})
		}
		perGame[i].add(r.roundUnits)
		if stats.Game != nil && *stats.Game != r.game {
			continue
		}
		selected.add(r.roundUnits)
		perDay[r.day].add(r.roundUnits)
		if r.best > biggest {
			biggest = r.best
			stats.Summary.BiggestWinGame, stats.Summary.BiggestWinDay = &r.game, &stats.Days[r.day].Day
		}
	}

	stats.Summary.RoundTotals = selected.totals()
	for i, units := range perDay {
		t, day := units.totals(), &stats.Days[i]
		day.Rounds, day.Wagered, day.PaidOut, day.Net = t.Rounds, t.Wagered, t.PaidOut, t.Net
	}
	for _, g := range perGame {
		name := g.slug
		if info, ok := games.Find(g.slug); ok {
			name = info.Name
		}
		stats.Games = append(stats.Games, rules.GameStats{RoundTotals: g.totals(), Game: g.slug, Name: name})
	}
	slices.SortStableFunc(stats.Games, func(a, b rules.GameStats) int {
		return cmp.Or(cmp.Compare(b.Wagered, a.Wagered), strings.Compare(sortName(a.Name), sortName(b.Name)))
	})
	return nil
}

// sortName is a game's name as an alphabetical list reads it: without case or accents.
func sortName(name string) string { return strings.ReplaceAll(strings.ToLower(name), "ñ", "n") }

// addBalances fills in the coins at each day's end: the last ledger row before each boundary, one index seek each.
func addBalances(q *store.Conn, stats *rules.PlayerStats, playerID string, starts []int64) error {
	rows, err := store.All(q, func(row *sql.Rows) (sql.NullInt64, error) {
		var units sql.NullInt64
		return units, row.Scan(&units)
	}, `
		SELECT (
			SELECT balance_after FROM coin_transactions
			WHERE player_id = ? AND created_at < b.value
			ORDER BY created_at DESC, id DESC
			LIMIT 1
		)
		FROM json_each(?) b ORDER BY b.key`, playerID, jsonText(starts))
	if err != nil {
		return err
	}
	last := 0.0
	for i, units := range rows {
		if units.Valid {
			last = money.FromUnits(units.Int64)
		}
		if i == 0 {
			stats.Balance.Start = last
		} else {
			stats.Days[i-1].Balance = last
		}
	}
	stats.Balance.End = last
	return nil
}

// addFlows fills in the coins that came in without a game.
func addFlows(q *store.Conn, stats *rules.PlayerStats, playerID string, from, to int64) error {
	for _, category := range rules.FlowCategories {
		flow := rules.StatsFlow{Category: category}
		_, err := q.Get(`SELECT count(*), sum(CASE WHEN type = 'credit' THEN amount ELSE -amount END) FROM coin_transactions
			WHERE player_id = ? AND category = ? AND created_at >= ? AND created_at < ?`,
			[]any{playerID, category, from, to}, &flow.Count, (*store.Coins)(&flow.Amount))
		if err != nil {
			return err
		}
		stats.Flows = append(stats.Flows, flow)
	}
	return nil
}

// firstDay is the Amsterdam day of the player's first ledger row or round, or "" if they have none.
func firstDay(q *store.Conn, playerID, played string) (string, error) {
	var first sql.NullInt64
	_, err := q.Get(`
		SELECT min(at) FROM (
			SELECT min(created_at) AS at FROM coin_transactions WHERE player_id = ?1
			UNION ALL
			SELECT (SELECT min(created_at) FROM game_rounds WHERE player_id = ?1 AND game = g.value) FROM json_each(?2) g
		)`, []any{playerID, played}, &first)
	if err != nil || !first.Valid {
		return "", err
	}
	return rules.AmsterdamDay(first.Int64), nil
}

// jsonText is a list bound to a json_each(?).
func jsonText(v any) string {
	raw, err := json.Marshal(v)
	if err != nil {
		panic(err) // only lists of numbers and strings come here
	}
	return string(raw)
}

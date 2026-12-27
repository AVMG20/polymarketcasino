package app

import (
	"database/sql"
	"math"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

const (
	hourMS = 60 * 60_000
	// History rows older than this are pruned on write.
	historyKeepMS = 4 * 24 * hourMS
)

// mergeHours adds pieces up per hour, oldest first.
func mergeHours(pieces []rules.HourPiece) []rules.HourPiece {
	var hours []rules.HourPiece
	at := map[int64]int{}
	for _, piece := range pieces {
		i, seen := at[piece.At]
		if !seen {
			at[piece.At] = len(hours)
			hours = append(hours, piece)
			continue
		}
		hour := &hours[i]
		hour.GuestHours.Add(piece.GuestHours, 1)
		hour.Ms += piece.Ms
		hour.Income = money.Sum(hour.Income, piece.Income)
		hour.Lost = money.Sum(hour.Lost, piece.Lost)
	}
	slices.SortFunc(hours, func(a, b rules.HourPiece) int { return int(a.At - b.At) })
	return hours
}

// flushHistory writes the hours accrued (each hour adds up) and prunes old rows.
func (c *Casino) flushHistory(q *store.Conn) error {
	if len(c.pending) == 0 {
		return nil
	}
	hours := mergeHours(c.pending)
	c.pending = nil
	keepFrom := hours[len(hours)-1].At - historyKeepMS
	for _, hour := range hours {
		if hour.At < keepFrom {
			continue
		}
		g := hour.GuestHours
		_, err := q.Exec(`INSERT INTO casino_history (player_id, hour, tourist_hours, regular_hours, highroller_hours, whale_hours, covered_ms, income, lost)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (player_id, hour) DO UPDATE SET
				tourist_hours = tourist_hours + excluded.tourist_hours, regular_hours = regular_hours + excluded.regular_hours,
				highroller_hours = highroller_hours + excluded.highroller_hours, whale_hours = whale_hours + excluded.whale_hours,
				covered_ms = covered_ms + excluded.covered_ms, income = income + excluded.income, lost = lost + excluded.lost`,
			c.PlayerID, hour.At, g.Tourist, g.Regular, g.Highroller, g.Whale, hour.Ms, store.Coins(hour.Income), store.Coins(hour.Lost))
		if err != nil {
			return err
		}
	}
	_, err := q.Exec(`DELETE FROM casino_history WHERE player_id = ? AND hour < ?`, c.PlayerID, keepFrom)
	return err
}

// historyHours is the floor hour by hour from `from` to now, whole hours, oldest first:
// the stored history plus the stretch the cage hasn't accrued for good yet (worked out
// now). Hours with nothing are zeros.
func (a *App) historyHours(q *store.Conn, playerID string, from, now int64) ([]rules.HistoryHour, error) {
	first := from / hourMS * hourMS
	casino, err := a.peekRecording(q, playerID, now, true, first)
	if err != nil {
		return nil, err
	}
	casino.accrue(now)
	stored, err := store.All(q, func(row *sql.Rows) (h rules.HourPiece, err error) {
		g := &h.GuestHours
		return h, row.Scan(&h.At, &g.Tourist, &g.Regular, &g.Highroller, &g.Whale, &h.Ms, (*store.Coins)(&h.Income), (*store.Coins)(&h.Lost))
	}, `SELECT hour, tourist_hours, regular_hours, highroller_hours, whale_hours, covered_ms, income, lost FROM casino_history WHERE player_id = ? AND hour >= ?`, playerID, first)
	if err != nil {
		return nil, err
	}
	byHour := map[int64]rules.HourPiece{}
	for _, hour := range mergeHours(append(stored, casino.pending...)) {
		byHour[hour.At] = hour
	}
	hours := []rules.HistoryHour{}
	for at := first; at <= now; at += hourMS {
		hour := byHour[at]
		out := rules.HistoryHour{At: at, Income: math.Floor(hour.Income), Lost: math.Floor(hour.Lost)}
		if hour.Ms > 0 {
			covered := float64(hour.Ms) / hourMS
			average := func(guestHours float64) float64 { return js.Round(guestHours/covered*100) / 100 }
			g := hour.GuestHours
			out.Visitors = rules.VisitorCounts{Tourist: average(g.Tourist), Regular: average(g.Regular), Highroller: average(g.Highroller), Whale: average(g.Whale)}
		}
		hours = append(hours, out)
	}
	return hours, nil
}

// ParseHistoryRange reads the `range` query of GET /api/tycoon/history: 24h (default, nil) or 3d.
func ParseHistoryRange(value any) (string, error) {
	switch value {
	case nil, "24h":
		return "24h", nil
	case "3d":
		return "3d", nil
	}
	return "", apierr.New(400, "range is 24h or 3d")
}

// History is the last 24 hours or 3 days of the player's own floor.
func (a *App) History(playerID, span string, now int64) (*rules.HistoryResponse, error) {
	hours := int64(24)
	if span == "3d" {
		hours = 72
	}
	res := &rules.HistoryResponse{Range: span}
	err := a.Store.Read(func(q *store.Conn) (err error) {
		res.Hours, err = a.historyHours(q, playerID, now-(hours-1)*hourMS, now)
		return err
	})
	return res, err
}

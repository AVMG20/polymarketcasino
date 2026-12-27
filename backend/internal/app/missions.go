package app

import (
	"context"
	"database/sql"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Daily missions. The day's missions are drawn on the first read or event of the
// Amsterdam day, with their rewards fixed from the casino as it is then. Events bump
// progress in the unit of the thing that happened; a claim pays once.

const bonusTitle = "Clear all three"

// eligibleMissions are the ones this casino can do today.
func eligibleMissions(q *store.Conn, c *Casino, now int64) ([]string, error) {
	var other string
	company, err := q.Get(`SELECT player_id FROM casino_profiles WHERE player_id <> ? LIMIT 1`, []any{c.PlayerID}, &other)
	if err != nil {
		return nil, err
	}
	can := map[string]bool{
		"table-hands": slices.ContainsFunc(rules.TycoonGames, func(def rules.TycoonGameDef) bool {
			info, _ := games.Find(def.Slug)
			return info.Live && c.Games[def.Slug] >= 1
		}),
		"build": rules.ProgressOf(&c.View) < 1,
		// Flyers need no Marketing; only a full week of queued ads leaves nothing to start.
		"campaign": slices.ContainsFunc(rules.Campaigns, func(def rules.CampaignDef) bool {
			return rules.CampaignBlocker(&c.View, def.ID, now) == ""
		}),
		"visit": company,
	}
	eligible := []string{}
	for _, mission := range rules.Missions {
		if ok, depends := can[mission.ID]; ok || !depends {
			eligible = append(eligible, mission.ID)
		}
	}
	return eligible, nil
}

// ensureMissions draws today's missions if the player has none yet. Returns the day.
func (a *App) ensureMissions(q *store.Conn, playerID string, now int64) (string, error) {
	day := rules.AmsterdamDay(now)
	if n := 0; true {
		if have, err := q.Get(`SELECT 1 FROM daily_missions WHERE player_id = ? AND day = ? LIMIT 1`, []any{playerID, day}, &n); have || err != nil {
			return day, err
		}
	}
	casino, err := a.peekCasino(q, playerID, now)
	if err != nil {
		return day, err
	}
	eligible, err := eligibleMissions(q, casino, now)
	if err != nil {
		return day, err
	}
	add := func(id string, slot, target int, hours float64) error {
		_, err := q.Exec(`INSERT INTO daily_missions (player_id, day, mission, slot, target, reward) VALUES (?, ?, ?, ?, ?, ?)`,
			playerID, day, id, slot, target, store.Coins(rules.MissionReward(&casino.View, hours)))
		return err
	}
	picked := rules.PickMissions(a.Rng, eligible)
	for slot, id := range picked {
		def := rules.FindMission(id)
		if err := add(id, slot, def.Target, def.Hours); err != nil {
			return day, err
		}
	}
	return day, add(rules.BonusMission, rules.MissionsPerDay, len(picked), rules.BonusHours)
}

// bumpMission counts one event toward a mission, capped at its target; a claimed one stays as it is.
const bumpMission = `UPDATE daily_missions SET progress = min(target, progress + 1) WHERE player_id = ? AND day = ? AND mission = ? AND claimed_at IS NULL`

// recordMissions counts events toward today's missions, inside the unit of the thing that happened.
func (a *App) recordMissions(q *store.Conn, playerID string, events []string, now int64) error {
	if len(events) == 0 {
		return nil
	}
	day, err := a.ensureMissions(q, playerID, now)
	if err != nil {
		return err
	}
	for _, id := range events {
		if _, err := q.Exec(bumpMission, playerID, day, id); err != nil {
			return err
		}
	}
	return nil
}

// missionsState is today's missions as the API sends them (drawn first when missing).
func (a *App) missionsState(q *store.Conn, playerID string, now int64) (rules.MissionsState, error) {
	day, err := a.ensureMissions(q, playerID, now)
	if err != nil {
		return rules.MissionsState{}, err
	}
	state := rules.MissionsState{Day: day, EndsAt: rules.NextAmsterdamMidnight(now), Missions: []rules.MissionView{}, Bonus: rules.MissionView{ID: rules.BonusMission, Title: bonusTitle, Target: rules.MissionsPerDay}}
	rows, err := store.All(q, func(row *sql.Rows) (m rules.MissionView, err error) {
		return m, row.Scan(&m.ID, &m.Target, &m.Progress, (*store.Coins)(&m.Reward), &m.Claimed)
	}, `SELECT mission, target, progress, reward, claimed_at IS NOT NULL FROM daily_missions WHERE player_id = ? AND day = ? ORDER BY slot`, playerID, day)
	for _, m := range rows {
		if m.ID == rules.BonusMission {
			m.Title = bonusTitle
			state.Bonus = m
		} else if def := rules.FindMission(m.ID); def != nil {
			m.Title = def.Title
			state.Missions = append(state.Missions, m)
		}
	}
	return state, err
}

// ParseMissionBody reads POST /api/tycoon/mission: `{ id }`, one of today's missions or "bonus".
func ParseMissionBody(body any) (string, error) {
	id, _ := js.Object(body)["id"].(string)
	if !rules.IsMissionKey(id) {
		return "", apierr.New(400, "id names a mission")
	}
	return id, nil
}

// ClaimMission claims a finished mission of today: the flip of claimed_at (guarded by
// progress >= target) and the coin credit are one unit, so a burst of claims pays once.
// Claiming one of the three counts toward the bonus.
func (a *App) ClaimMission(ctx context.Context, playerID, id string, now int64) (*TycoonActionResponse, error) {
	return a.act(ctx, playerID, now, func(u *Unit, _ *Casino, res *TycoonActionResponse) error {
		day, err := a.ensureMissions(u.Q, playerID, now)
		if err != nil {
			return err
		}
		claimed, err := u.Q.Get(`UPDATE daily_missions SET claimed_at = ? WHERE player_id = ? AND day = ? AND mission = ? AND claimed_at IS NULL AND progress >= target RETURNING reward`,
			[]any{now, playerID, day, id}, (*store.Coins)(&res.Reward))
		if err != nil {
			return err
		}
		if !claimed {
			var done bool
			mine, err := u.Q.Get(`SELECT claimed_at IS NOT NULL FROM daily_missions WHERE player_id = ? AND day = ? AND mission = ?`, []any{playerID, day, id}, &done)
			switch {
			case err != nil:
				return err
			case !mine:
				return apierr.New(404, "That is not one of today's missions")
			case done:
				return apierr.New(409, "Claimed already")
			}
			return apierr.New(400, "Not done yet")
		}
		if id != rules.BonusMission {
			if _, err := u.Q.Exec(bumpMission, playerID, day, rules.BonusMission); err != nil {
				return err
			}
		}
		balance, err := u.Credit(CoinChange{PlayerID: playerID, Amount: res.Reward, Category: "mission"})
		res.Coins = &balance.Coins
		return err
	})
}

package app

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"sync"

	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Star levels at the hub. A player's level is the number of casino goals reached
// (rules.StarGoals), 0-10, worked out from the database: the build (finished
// constructions count the moment they are ready, applied or not), the specials
// owned, the games played, the cosmetics bought and the casinos sold; never under
// the level the hub confirmed before. Whenever it differs from what the hub last
// confirmed (players.stars_reported) it is set at the hub with a ms-timestamp
// `seq` always above the stored one, so the hub drops a stale set that arrives
// after a newer one; a retry of the same level resends the same seq
// (stars_pending_level/seq). Reports of one player run one at a time. Unconfirmed
// levels retry lazily (the next unit, the next wallet read, the sweep).
//
// Celebrations: players.stars_seen is the level the player has been shown. A
// report never hands its change to anyone by itself; a response does, with
// ownStarChange, which claims every rise above stars_seen (a guarded update), so a
// rise reported in the background reaches the owner's next casino or wallet read,
// and exactly one response carries each rise.

// StarChange is a star level that moved.
type StarChange struct {
	PlayerID string `json:"playerId"`
	// Level is now confirmed at the hub.
	Level int `json:"level"`
	// Previous is what the hub held before (handed to a player: the level they were last shown).
	Previous int `json:"previous"`
	// Bounty is the gems the hub paid for a new best level.
	Bounty int `json:"bounty"`
	// Goals are the ones done when the level was reported (the client works out which is new).
	Goals []string `json:"goals"`
	// Late: some of it was reported before this response (its bounty is in a gem count read since).
	Late bool `json:"late,omitempty"`
}

// starReports is the in-memory side of reporting. mu guards the maps and is never
// held across a store or hub call.
type starReports struct {
	mu sync.Mutex
	// queues holds one lock per player with a report running or waiting.
	queues map[string]*starQueue
	// tried is the level each player was last reported at inline, while it stays due: a
	// level the hub has not confirmed is retried in the background, never inline again.
	tried map[string]int
	// retrying holds the players with a background report running.
	retrying map[string]bool
}

type starQueue struct {
	mu      sync.Mutex
	waiting int
}

// Reports are the star reports a committed unit made due. A nil *Reports has none.
type Reports struct {
	done    chan struct{}
	changes []StarChange
}

// Wait returns once the hub has heard about every level that moved: the changes it
// confirmed. Reported, not yet handed over: a response gives its player ownStarChange.
func (r *Reports) Wait() []StarChange {
	if r == nil {
		return nil
	}
	<-r.done
	return r.changes
}

// Pending is whether there is anything to wait for.
func (r *Reports) Pending() bool { return r != nil }

// reportStars reports the levels that are due among the touched players. With own
// set, other players' levels always go in the background.
func (a *App) reportStars(touched []string, own string) *Reports {
	var inline []string
	for _, playerID := range touched {
		due, ok := a.dueLevel(playerID)
		if own != "" && playerID != own {
			if ok {
				a.reportInBackground(playerID)
			}
			continue
		}
		a.stars.mu.Lock()
		last, seen := a.stars.tried[playerID]
		if !ok {
			delete(a.stars.tried, playerID)
		} else if !seen || last != due {
			if a.stars.tried == nil {
				a.stars.tried = map[string]int{}
			}
			// A new level: report it now, so the response can celebrate it.
			a.stars.tried[playerID] = due
			inline = append(inline, playerID)
		}
		a.stars.mu.Unlock()
		if ok && seen && last == due {
			a.reportInBackground(playerID)
		}
	}
	if len(inline) == 0 {
		return nil
	}
	reports := &Reports{done: make(chan struct{})}
	a.goBackground(func() {
		defer close(reports.done)
		for _, playerID := range inline {
			if change := a.SyncStars(context.Background(), playerID); change != nil {
				reports.changes = append(reports.changes, *change)
			}
		}
	})
	return reports
}

// reportInBackground reports a player's level without anyone waiting, one at a time.
func (a *App) reportInBackground(playerID string) {
	a.stars.mu.Lock()
	defer a.stars.mu.Unlock()
	if a.stars.retrying[playerID] {
		return
	}
	if a.stars.retrying == nil {
		a.stars.retrying = map[string]bool{}
	}
	a.stars.retrying[playerID] = true
	a.goBackground(func() {
		defer func() {
			a.stars.mu.Lock()
			delete(a.stars.retrying, playerID)
			a.stars.mu.Unlock()
		}()
		a.SyncStars(context.Background(), playerID)
	})
}

// dueLevel is the level a report is due at; false when none is, or the goals could not be read.
func (a *App) dueLevel(playerID string) (level int, due bool) {
	err := a.Store.Read(func(q *store.Conn) (err error) {
		level, due, err = a.dueStarLevel(q, playerID)
		return err
	})
	if err != nil {
		a.Log.Error("could not work out a star level", "player", playerID, "error", err)
		return 0, false
	}
	return level, due
}

// dueStarLevel is the level a hub player should be reported at; false when the hub
// holds it already, or for a dev-login player (who never touches the hub).
func (a *App) dueStarLevel(q *store.Conn, playerID string) (int, bool, error) {
	var origin string
	var reported int
	ok, err := q.Get(`SELECT origin, stars_reported FROM players WHERE id = ?`, []any{playerID}, &origin, &reported)
	if err != nil || !ok || origin != "hub" {
		return 0, false, err
	}
	// At the top there is nothing left to report: the level never goes down.
	if reported >= rules.MaxStarLevel {
		return 0, false, nil
	}
	view, err := a.starView(q, playerID, a.Now())
	if err != nil {
		return 0, false, err
	}
	level := rules.StarLevel(rules.GoalLevel(view), reported)
	return level, level != reported, nil
}

// playedGames is every game the player has a settled round of (anywhere), skipping
// through the index one game at a time.
func playedGames(q *store.Conn, playerID string) ([]string, error) {
	return store.Strings(q, `
		WITH RECURSIVE g(game) AS (
			SELECT min(game) FROM game_rounds WHERE player_id = ?1
			UNION ALL
			SELECT (SELECT min(game) FROM game_rounds WHERE player_id = ?1 AND game > g.game) FROM g WHERE g.game IS NOT NULL
		)
		SELECT game FROM g WHERE game IS NOT NULL`, playerID)
}

// lockStars waits for the player's turn to report and returns the release.
func (a *App) lockStars(playerID string) func() {
	a.stars.mu.Lock()
	if a.stars.queues == nil {
		a.stars.queues = map[string]*starQueue{}
	}
	queue := a.stars.queues[playerID]
	if queue == nil {
		queue = &starQueue{}
		a.stars.queues[playerID] = queue
	}
	queue.waiting++
	a.stars.mu.Unlock()
	queue.mu.Lock()
	return func() {
		queue.mu.Unlock()
		a.stars.mu.Lock()
		if queue.waiting--; queue.waiting == 0 {
			delete(a.stars.queues, playerID)
		}
		a.stars.mu.Unlock()
	}
}

// SyncStars brings the hub up to date with this player's level. It returns the
// change when the hub confirmed a new level, nil when nothing was due or the hub
// could not be reached (it stays due).
func (a *App) SyncStars(ctx context.Context, playerID string) *StarChange {
	defer a.lockStars(playerID)()
	change, err := a.reportLevel(ctx, playerID)
	if err != nil {
		if e, ok := errors.AsType[*hub.Error](err); !ok || !e.Backoff {
			a.Log.Warn("could not set a star level", "player", playerID, "error", err)
		}
		return nil
	}
	return change
}

func (a *App) reportLevel(ctx context.Context, playerID string) (*StarChange, error) {
	var (
		origin                 string
		reported, pendingLevel int
		storedSeq, pendingSeq  int64
		found                  bool
		goals                  []string
		level                  int
	)
	err := a.Store.Read(func(q *store.Conn) (err error) {
		found, err = q.Get(`SELECT origin, stars_reported, stars_seq, stars_pending_level, stars_pending_seq FROM players WHERE id = ?`,
			[]any{playerID}, &origin, &reported, &storedSeq, &pendingLevel, &pendingSeq)
		if err != nil || !found || origin != "hub" {
			return err
		}
		goals, err = a.goalsDone(q, playerID, a.Now())
		return err
	})
	// Dev-login players don't exist at the hub: nothing to report.
	if err != nil || !found || origin != "hub" {
		return nil, err
	}
	if level = rules.StarLevel(len(goals), reported); level == reported {
		return nil, nil
	}
	// A retry of the level still on its way resends its seq (the hub may have applied it
	// already); a new level gets one above every seq sent before.
	seq := pendingSeq
	if pendingLevel != level || pendingSeq <= storedSeq {
		seq = max(a.Now(), storedSeq+1, pendingSeq+1)
		err := a.Store.Write(func(q *store.Conn) error {
			_, err := q.Exec(`UPDATE players SET stars_pending_level = ?, stars_pending_seq = ? WHERE id = ? AND stars_pending_seq < ?`, level, seq, playerID, seq)
			return err
		})
		if err != nil {
			return nil, err
		}
	}
	set, err := a.Hub.SetStars(ctx, hub.StarsInput{PlayerID: playerID, Game: rules.CasinoGameSlug, Stars: level, Seq: seq})
	if err != nil {
		return nil, err
	}
	// Record what the hub holds now; the seq guard keeps a slower, older report from
	// overwriting a newer one. A rise waits above stars_seen (with its bounty) until a
	// response hands it over; a drop is never celebrated, so the seen level follows it.
	var updated int64
	err = a.Store.Write(func(q *store.Conn) (err error) {
		updated, err = q.Exec(`UPDATE players SET stars_reported = ?, stars_seq = ?, stars_seen = min(stars_seen, ?), stars_unseen_bounty = stars_unseen_bounty + ? WHERE id = ? AND stars_seq < ?`,
			set.Stars, seq, set.Stars, set.Bounty, playerID, seq)
		return err
	})
	if err != nil || updated == 0 || set.Stars == reported {
		return nil, err
	}
	return &StarChange{PlayerID: playerID, Level: set.Stars, Previous: reported, Bounty: set.Bounty, Goals: goals}, nil
}

// goalsDone is the keys of the goals the player has reached.
func (a *App) goalsDone(q *store.Conn, playerID string, now int64) ([]string, error) {
	view, err := a.starView(q, playerID, now)
	if err != nil {
		return nil, err
	}
	return rules.DoneGoals(rules.StarGoals(view)), nil
}

// takeUnseenStars hands the player the star rise they have not been shown, with the
// gems the hub paid for it: the guarded update makes exactly one response carry it,
// however many race. nil when there is none.
func (a *App) takeUnseenStars(playerID string) (rise *StarChange, err error) {
	const read = `SELECT stars_reported, stars_seen, stars_unseen_bounty FROM players WHERE id = ? AND stars_reported > stars_seen`
	unseen := false
	err = a.Store.Read(func(q *store.Conn) (err error) {
		var c StarChange
		unseen, err = q.Get(read, []any{playerID}, &c.Level, &c.Previous, &c.Bounty)
		return err
	})
	if err != nil || !unseen {
		return nil, err
	}
	err = a.Store.Write(func(q *store.Conn) error {
		c := StarChange{PlayerID: playerID}
		ok, err := q.Get(read, []any{playerID}, &c.Level, &c.Previous, &c.Bounty)
		if err != nil || !ok {
			return err
		}
		if _, err := q.Exec(`UPDATE players SET stars_seen = stars_reported, stars_unseen_bounty = 0 WHERE id = ?`, playerID); err != nil {
			return err
		}
		c.Goals, err = a.goalsDone(q, playerID, a.Now())
		rise = &c
		return err
	})
	if err != nil {
		return nil, err
	}
	return rise, nil
}

// ownStarChange is the star change a response hands its own player: the rise they
// have not been shown yet (claimed: no other response carries it), else a drop the
// unit just reported (never celebrated, nothing to claim), else nil. Every
// StarChange that reaches a client goes through here. The money has moved by now, so
// a rise that can't be read is logged and left for the next read.
func (a *App) ownStarChange(playerID string, reported []StarChange) *StarChange {
	var mine *StarChange
	if i := slices.IndexFunc(reported, func(c StarChange) bool { return c.PlayerID == playerID }); i >= 0 {
		mine = &reported[i]
	}
	rise, err := a.takeUnseenStars(playerID)
	if err != nil {
		a.Log.Error("could not hand over a star rise", "player", playerID, "error", err)
		return nil
	}
	if rise != nil {
		rise.Late = mine == nil || mine.Previous > rise.Previous || mine.Level != rise.Level
		return rise
	}
	if mine != nil && mine.Level < mine.Previous {
		return mine
	}
	return nil
}

// SyncAllStars reports every hub player whose level is out of date (boot and the
// ten-minute sweep). Returns how many the hub confirmed.
func (a *App) SyncAllStars(ctx context.Context) (int, error) {
	var players []string
	err := a.Store.Read(func(q *store.Conn) (err error) {
		players, err = store.Strings(q, `SELECT id FROM players WHERE origin = 'hub'`)
		return err
	})
	if err != nil {
		return 0, err
	}
	synced := 0
	for _, playerID := range players {
		if _, due := a.dueLevel(playerID); due && a.SyncStars(ctx, playerID) != nil {
			synced++
		}
	}
	return synced, nil
}

// starView is what the goals read of a player as of now. A missing casino reads as a new one.
func (a *App) starView(q *store.Conn, playerID string, now int64) (*rules.StarView, error) {
	var zones store.JSON[[]string]
	var games, upgrades store.JSON[map[string]int]
	var tour store.JSON[any]
	found, err := q.Get(`SELECT zones, games, upgrades, legacy FROM casino_profiles WHERE player_id = ?`, []any{playerID}, &zones, &games, &upgrades, &tour)
	if err != nil {
		return nil, err
	}
	view := &rules.StarView{Casino: rules.View{Zones: zones.V, Games: games.V, Upgrades: upgrades.V}}
	legacy := rules.ReadLegacy(tour.V)
	view.Casino.Legacy, view.Kept = &legacy, rules.KeptGoals(tour.V)
	if found {
		err = applyReady(q, &view.Casino, playerID, now)
	} else {
		view.Casino.Zones, view.Casino.Games = []string{"backroom"}, map[string]int{}
		for _, slug := range rules.StarterGames(rules.HomeCity) {
			view.Casino.Games[slug] = 1
		}
	}
	if err != nil {
		return nil, err
	}
	if view.Specials, err = store.Strings(q, `SELECT special FROM casino_decor WHERE player_id = ? AND special IS NOT NULL`, playerID); err != nil {
		return nil, err
	}
	if view.Cosmetics, err = store.Strings(q, `SELECT item FROM casino_cosmetics WHERE player_id = ?`, playerID); err != nil {
		return nil, err
	}
	view.Played, err = playedGames(q, playerID)
	return view, err
}

// applyReady counts the constructions that are ready, applied to the row or not
// (advanceCasino applies them on the owner's next casino unit).
func applyReady(q *store.Conn, casino *rules.View, playerID string, now int64) error {
	ready, err := store.All(q, func(row *sql.Rows) (rules.Construction, error) {
		var c rules.Construction
		return c, row.Scan(&c.Kind, &c.ID, &c.Level)
	}, `SELECT kind, target, level FROM casino_constructions WHERE player_id = ? AND ready_at <= ?`, playerID, now)
	if err != nil {
		return err
	}
	for _, c := range ready {
		switch {
		case c.Kind == rules.KindZone && rules.FindZone(c.ID) != nil:
			if !slices.Contains(casino.Zones, c.ID) {
				casino.Zones = append(casino.Zones, c.ID)
			}
		case c.Kind == rules.KindGame && rules.FindTycoonGame(c.ID) != nil:
			casino.Games[c.ID] = max(casino.Games[c.ID], c.Level)
		case c.Kind == rules.KindUpgrade && rules.FindUpgrade(c.ID) != nil:
			casino.Upgrades[c.ID] = max(casino.Upgrades[c.ID], c.Level)
		}
	}
	return nil
}

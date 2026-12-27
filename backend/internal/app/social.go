package app

import (
	"cmp"
	"database/sql"
	"regexp"
	"slices"
	"sync"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// The casino leaderboard and visits. Reads only, except the heart: one per visitor, casino
// and Amsterdam day, the primary key is the guard. Nothing here touches coins, chips or gems.

// The ranking reads every casino, so a burst of leaderboard opens shares one.
const rankCacheMS = 5_000

// leaderboard caches the ranking. mu is held while the ranking is read, so one request
// makes it and the rest wait for it: never ask for the ranking inside a store unit.
type leaderboard struct {
	mu      sync.Mutex
	at      int64
	entries []rules.LeaderboardEntry
}

// ranking is every casino, most valuable first, and when that was worked out. Read only.
func (a *App) ranking(now int64) ([]rules.LeaderboardEntry, int64, error) {
	b := &a.board
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.entries != nil && now >= b.at && now-b.at < rankCacheMS {
		return b.entries, b.at, nil
	}
	entries, err := a.rankCasinos(now)
	if err != nil {
		return nil, 0, err
	}
	b.entries, b.at = entries, now
	return entries, now, nil
}

func (a *App) rankCasinos(now int64) ([]rules.LeaderboardEntry, error) {
	type row struct {
		id, name  string
		image     *string
		avatar    any
		view      rules.View
		likes     int
		createdAt int64
	}
	var rows []row
	err := a.Store.Read(func(q *store.Conn) (err error) {
		rows, err = store.All(q, func(r *sql.Rows) (row, error) {
			var zones store.JSON[[]string]
			var built, upgrades store.JSON[map[string]int]
			var tour, avatar store.JSON[any]
			var c row
			err := r.Scan(&c.id, &c.name, &c.image, &c.createdAt, &zones, &built, &upgrades, &tour, &avatar, &c.likes)
			legacy := rules.ReadLegacy(tour.V)
			c.avatar = avatar.V
			c.view = rules.View{Zones: zones.V, Games: built.V, Upgrades: upgrades.V, Legacy: &legacy}
			return c, err
		}, `SELECT p.id, p.name, p.image, c.created_at, c.zones, c.games, c.upgrades, c.legacy, c.avatar,
				(SELECT count(*) FROM casino_likes l WHERE l.owner_id = c.player_id)
			FROM casino_profiles c JOIN players p ON p.id = c.player_id`)
		if err != nil {
			return err
		}
		// Constructions are applied on the owner's next read: count the finished ones now.
		waiting, err := store.Strings(q, `SELECT DISTINCT player_id FROM casino_constructions WHERE ready_at <= ?`, now)
		for i := range rows {
			if err == nil && slices.Contains(waiting, rows[i].id) {
				err = applyReady(q, &rows[i].view, rows[i].id, now)
			}
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	value := func(c *row) float64 { return c.view.Legacy.Value + rules.CasinoValue(&c.view) }
	values := make(map[string]float64, len(rows))
	for i := range rows {
		values[rows[i].id] = value(&rows[i])
	}
	// Ties go to more hearts, then to the older casino.
	slices.SortFunc(rows, func(a, b row) int {
		return cmp.Or(cmp.Compare(values[b.id], values[a.id]), b.likes-a.likes, cmp.Compare(a.createdAt, b.createdAt), cmp.Compare(a.id, b.id))
	})
	entries := make([]rules.LeaderboardEntry, len(rows))
	for i, c := range rows {
		built := 0
		for _, level := range c.view.Games {
			if level >= 1 {
				built++
			}
		}
		entries[i] = rules.LeaderboardEntry{
			Rank:  i + 1,
			Owner: rules.CasinoOwner{ID: c.id, Name: c.name, Image: c.image, Avatar: rules.NormalizeAvatar(c.avatar)},
			// Casinos sold on the World Tour keep counting.
			Value: values[c.id], City: c.view.Legacy.City, Sold: c.view.Legacy.Sold,
			Tier: rules.CasinoTier(c.view.Zones), Zones: rules.ZonesInOrder(c.view.Zones), Games: built,
			Progress: rules.ProgressOf(&c.view), Likes: c.likes,
		}
	}
	return entries, nil
}

// rankOf is a player's row in the ranking, nil without a casino in it.
func rankOf(entries []rules.LeaderboardEntry, playerID string) *rules.LeaderboardEntry {
	i := slices.IndexFunc(entries, func(e rules.LeaderboardEntry) bool { return e.Owner.ID == playerID })
	if i < 0 {
		return nil
	}
	return &entries[i]
}

// Leaderboard is the top casinos and the player's own row.
func (a *App) Leaderboard(playerID string, now int64) (*rules.LeaderboardResponse, error) {
	entries, at, err := a.ranking(now)
	if err != nil {
		return nil, err
	}
	return &rules.LeaderboardResponse{
		Entries: entries[:min(len(entries), rules.LeaderboardSize)], Me: rankOf(entries, playerID), Total: len(entries), RankedAt: at,
	}, nil
}

var playerID = regexp.MustCompile(`^[\w-]{1,128}$`)

// ParsePlayerParam checks the player id in a path.
func ParsePlayerParam(value string) (string, error) {
	if !playerID.MatchString(value) {
		return "", apierr.New(400, "No such player")
	}
	return value, nil
}

// parseHost reads the `host` of a round or a seat: the casino the player is visiting,
// whose games they may play with their own coins and chips. "" is no host (missing or null).
func parseHost(value any) (string, error) {
	if value == nil {
		return "", nil
	}
	host, _ := value.(string)
	if !playerID.MatchString(host) {
		return "", apierr.New(400, "host names the casino you are visiting")
	}
	return host, nil
}

// hostHasGame is whether the host's casino has slug built and on its floor (nobody plays a
// game that is put away). A player without a casino has nothing built.
func (a *App) hostHasGame(q *store.Conn, hostID, slug string) (bool, error) {
	exists, err := hasCasino(q, hostID)
	if err != nil || !exists {
		return false, err
	}
	c, err := a.peekCasino(q, hostID, a.Now())
	return err == nil && c.Games[slug] >= 1 && !slices.Contains(c.StoredGames, slug), err
}

func hasCasino(q *store.Conn, playerID string) (bool, error) {
	n := 0
	return q.Get(`SELECT 1 FROM casino_profiles WHERE player_id = ?`, []any{playerID}, &n)
}

var errNoCasino = apierr.New(404, "That casino does not exist")

// CasinoVisit is the public, read-only view of a casino.
func (a *App) CasinoVisit(visitorID, ownerID string, now int64) (*rules.CasinoVisit, error) {
	entries, _, err := a.ranking(now)
	if err != nil {
		return nil, err
	}
	v := &rules.CasinoVisit{ServerNow: now, Owner: rules.CasinoOwner{ID: ownerID}, Games: map[string]int{}, Building: []string{}, Golden: []string{}, Decorations: []rules.OwnedDecor{}}
	if mine := rankOf(entries, ownerID); mine != nil {
		v.Rank = &mine.Rank
	}
	err = a.Store.Read(func(q *store.Conn) error {
		exists, err := hasCasino(q, ownerID)
		if err == nil && exists {
			exists, err = q.Get(`SELECT name, image FROM players WHERE id = ?`, []any{ownerID}, &v.Owner.Name, &v.Owner.Image)
		}
		if err != nil {
			return err
		}
		if !exists {
			return errNoCasino
		}
		if v.Owner.Avatar, v.Skins, err = wornBy(q, ownerID); err != nil {
			return err
		}
		if _, err := q.Get(`SELECT count(*), coalesce(sum(visitor_id = ? AND day = ?), 0) > 0 FROM casino_likes WHERE owner_id = ?`,
			[]any{visitorID, rules.AmsterdamDay(now), ownerID}, &v.Likes, &v.LikedToday); err != nil {
			return err
		}
		c, err := a.peekCasino(q, ownerID, now)
		if err != nil {
			return err
		}
		c.fillVisit(v, now)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return v, nil
}

// fillVisit adds what anyone may see of the casino.
func (c *Casino) fillVisit(v *rules.CasinoVisit, now int64) {
	v.Value, v.City, v.Sold = c.Legacy.Value+rules.CasinoValue(&c.View), c.Legacy.City, c.Legacy.Sold
	v.Tier, v.Zones = rules.CasinoTier(c.Zones), rules.ZonesInOrder(c.Zones)
	v.Level = rules.CasinoLevelOf(&c.View).Level
	v.Look = rules.RoomLook(v.Level)
	// The games on the floor: put-away ones are private (the value and level still count them).
	for slug, level := range rules.FloorGames(c.Games, c.StoredGames) {
		if level >= 1 {
			v.Games[slug] = level
		}
	}
	// Games being built for the first time already stand on the floor (the walk grid blocks them too).
	for _, r := range c.Constructions {
		if r.Kind == rules.KindGame && c.Games[r.ID] < 1 {
			v.Building = append(v.Building, r.ID)
		}
	}
	v.Placements = rules.GameSpots(&c.View)
	for _, slug := range c.Golden {
		if v.Games[slug] >= 1 {
			v.Golden = append(v.Golden, slug)
		}
	}
	for _, item := range c.Decor {
		if item.Placed() {
			v.Decorations = append(v.Decorations, item)
		}
	}
	for zone := range v.Skins {
		if !slices.Contains(c.Zones, zone) {
			delete(v.Skins, zone)
		}
	}
	// A rush (a gem purchase) changes income, not visitors: it stays the owner's.
	view := c.Floor()
	view.RushUntil = nil
	floor := rules.FloorAt(&view, c.seed, now)
	v.Visitors, v.Seats, v.Queue = rules.SeatedTotal(floor.Visitors), floor.Seats, floor.TurnedAway
	v.Floor = rules.VisitFloor{Visitors: floor.Visitors, Seats: floor.Seats, TurnedAway: floor.TurnedAway}
	if running := rules.ActiveCampaign(c.Campaigns, now); running != nil {
		v.Campaign = &running.ID
	}
}

// LikeCasino leaves a heart on a casino, once a day per visitor: the insert on the
// (owner, visitor, day) key is the guard.
func (a *App) LikeCasino(visitorID, ownerID string, now int64) (*rules.LikeResponse, error) {
	if visitorID == ownerID {
		return nil, apierr.New(400, "You can't heart your own casino")
	}
	res := &rules.LikeResponse{}
	err := a.Store.Write(func(q *store.Conn) error {
		exists, err := hasCasino(q, ownerID)
		if err != nil {
			return err
		}
		if !exists {
			return errNoCasino
		}
		added, err := q.Exec(`INSERT INTO casino_likes (owner_id, visitor_id, day) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, ownerID, visitorID, rules.AmsterdamDay(now))
		if err != nil {
			return err
		}
		res.Liked = added > 0
		_, err = q.Get(`SELECT count(*) FROM casino_likes WHERE owner_id = ?`, []any{ownerID}, &res.Likes)
		return err
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

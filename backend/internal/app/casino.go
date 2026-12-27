package app

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// My Casino's profile: one row per player, created on first use with the starters
// built and some coins already in the cage.
//
//   - Finished constructions are applied lazily, by advanceCasino, on every read and
//     action. The cage accrues at the old rate up to the moment each one finished, so
//     the result doesn't depend on when it is read.
//   - The cage accrues through the per-tick visitor model (rules.RunFloor), always up
//     to a change first (a build finishing, a rush, a campaign, a rule or a special), so
//     every stretch runs at one build and one set of rules. A saved accrual also writes
//     the hour-by-hour history.
//   - Whatever writes runs in one write unit that read the row itself: it holds the
//     write lock, so what it read can't move under it.

// Casino is a player's casino in memory: the build, and what only the server knows.
type Casino struct {
	rules.View
	PlayerID string
	Chips    float64
	Golden   []string
	// GemBuilder: the permanent extra builder is hired (stored as builders = 2).
	GemBuilder bool

	cageStored float64
	cageAt     int64
	// The rakeback pots. Never written by save: only their own guarded updates move them.
	potOwn, potVisitors float64
	// rulesAt is when the house rules last changed.
	rulesAt *int64
	// granted are the keys of the free furniture (and trophies) it was given.
	granted map[string]bool
	// Levels of the removed Decor upgrade still on the row, and whether one was left
	// under construction: both wait for refundDecor.
	decorLevel    int
	decorBuilding bool
	seed          uint32

	// recording keeps the hours accrued from recordFrom on in pending, for the history.
	// Without it a run stops once the cage is full.
	recording  bool
	recordFrom int64
	pending    []rules.HourPiece
}

const (
	insertCasino = `INSERT INTO casino_profiles (player_id, zones, games, upgrades, golden, cage_stored, cage_at) VALUES (?, ?, ?, ?, '[]', ?, ?) ON CONFLICT DO NOTHING`
	selectCasino = `SELECT chips, zones, games, upgrades, golden, builders, cage_stored, cage_at, cage_rakeback, cage_visitors,
		rush_until, campaigns, door, rules_at, placements, legacy FROM casino_profiles WHERE player_id = ?`
	saveCasino = `UPDATE casino_profiles SET zones = ?, games = ?, upgrades = ?, golden = ?, builders = ?, cage_stored = ?, cage_at = ?,
		rush_until = ?, campaign = ?, campaign_until = ?, campaigns = ?, placements = ? WHERE player_id = ?`
)

// upgradeLevels is a level for every upgrade there is (0 when not built).
func upgradeLevels(built map[string]int) map[string]int {
	levels := make(map[string]int, len(rules.Upgrades))
	for _, upgrade := range rules.Upgrades {
		levels[upgrade.ID] = built[upgrade.ID]
	}
	return levels
}

func starterBuild(city string) map[string]int {
	build := map[string]int{}
	for _, slug := range rules.StarterGames(city) {
		build[slug] = 1
	}
	return build
}

// ensureCasino creates the player's casino if it doesn't exist yet.
func (a *App) ensureCasino(q *store.Conn, playerID string, now int64) error {
	_, err := q.Exec(insertCasino, playerID, store.JSON[any]{V: []string{"backroom"}}, store.JSON[any]{V: starterBuild(rules.HomeCity)},
		store.JSON[any]{V: upgradeLevels(nil)}, store.Coins(rules.StarterCage), now)
	return err
}

// newCasino is what a player without a row has.
func (a *App) newCasino(playerID string, now int64) *Casino {
	tour := rules.NewLegacy()
	return &Casino{
		PlayerID: playerID,
		View: rules.View{
			Zones: []string{"backroom"}, Games: starterBuild(rules.HomeCity), Upgrades: upgradeLevels(nil), Constructions: []rules.Construction{},
			Builders: 1, Campaigns: []rules.RunningCampaignRef{}, Placements: map[string]rules.Tile{}, StoredGames: []string{}, Decor: []rules.OwnedDecor{}, Legacy: &tour,
		},
		Golden:     []string{},
		cageStored: rules.StarterCage,
		cageAt:     now,
		granted:    map[string]bool{},
		seed:       a.luckSeed(playerID),
	}
}

// luckSeed is a player's luck seed: the id salted with the server's secret. Never send it to a client.
func (a *App) luckSeed(playerID string) uint32 { return rules.SeedOf(playerID, a.Config.LuckSalt) }

// loadCasino reads a casino as it was last saved; nil when there is none.
func (a *App) loadCasino(q *store.Conn, playerID string) (*Casino, error) {
	c := a.newCasino(playerID, 0)
	var (
		builders         int
		zones, golden    store.JSON[[]string]
		built, upgrades  store.JSON[map[string]int]
		placements, tour store.JSON[any]
		campaigns        string
	)
	found, err := q.Get(selectCasino, []any{playerID}, (*store.Coins)(&c.Chips), &zones, &built, &upgrades, &golden, &builders,
		(*store.Coins)(&c.cageStored), &c.cageAt, (*store.Coins)(&c.potOwn), (*store.Coins)(&c.potVisitors),
		&c.RushUntil, &campaigns, &c.Rules.Door, &c.rulesAt, &placements, &tour)
	if err != nil || !found {
		return nil, err
	}
	c.Zones, c.Games, c.Upgrades = zones.V, built.V, upgradeLevels(upgrades.V)
	if golden.V != nil {
		c.Golden = golden.V
	}
	c.GemBuilder = builders >= 2
	c.Builders = rules.BuilderCount(c.Upgrades, c.GemBuilder)
	c.Campaigns = readCampaigns(campaigns)
	*c.Legacy = rules.ReadLegacy(tour.V)
	c.decorLevel = upgrades.V["decor"]
	c.readPlacements(placements.V)
	if err := c.readConstructions(q); err != nil {
		return nil, err
	}
	return c, c.readDecor(q)
}

// readCampaigns reads the stored campaigns. A malformed value reads as none, so one bad
// row can't lock a player out of their casino.
func readCampaigns(raw string) []rules.RunningCampaignRef {
	out := []rules.RunningCampaignRef{}
	var stored []rules.RunningCampaignRef
	if json.Unmarshal([]byte(raw), &stored) != nil {
		return out
	}
	for _, c := range stored {
		if rules.FindCampaign(c.ID) != nil {
			out = append(out, c)
		}
	}
	return out
}

// readPlacements reads the placements column: a tile per game, null for one that is put
// away (only a built game can be). Anything else reads as standing at home.
func (c *Casino) readPlacements(raw any) {
	for slug, at := range js.Object(raw) {
		if rules.FindTycoonGame(slug) == nil {
			continue
		}
		if at == nil {
			if c.Games[slug] >= 1 {
				c.StoredGames = append(c.StoredGames, slug)
			}
		} else if tile, ok := wholeTile(js.Object(at)); ok {
			c.Placements[slug] = tile
		}
	}
	slices.Sort(c.StoredGames)
}

func (c *Casino) readConstructions(q *store.Conn) error {
	rows, err := store.All(q, func(row *sql.Rows) (r rules.Construction, err error) {
		return r, row.Scan(&r.RowID, &r.Kind, &r.ID, &r.Level, &r.StartedAt, &r.ReadyAt)
	}, `SELECT id, kind, target, level, started_at, ready_at FROM casino_constructions WHERE player_id = ? ORDER BY ready_at, rowid`, c.PlayerID)
	for _, r := range rows {
		if known(r.Kind, r.ID) {
			c.Constructions = append(c.Constructions, r)
		} else if r.Kind == rules.KindUpgrade && r.ID == "decor" {
			c.decorBuilding = true
		}
	}
	return err
}

// known is whether something is still in the catalog (upgrades have left it).
func known(kind, id string) bool {
	switch kind {
	case rules.KindZone:
		return rules.FindZone(id) != nil
	case rules.KindGame:
		return rules.FindTycoonGame(id) != nil
	}
	return rules.FindUpgrade(id) != nil
}

func (c *Casino) readDecor(q *store.Conn) error {
	type row struct {
		rules.OwnedDecor
		grant *string
	}
	rows, err := store.All(q, func(r *sql.Rows) (d row, err error) {
		return d, r.Scan(&d.ID, &d.Type, &d.X, &d.Y, &d.grant)
	}, `SELECT id, type, x, y, grant_key FROM casino_decor WHERE player_id = ? ORDER BY id`, c.PlayerID)
	for _, d := range rows {
		if d.grant != nil {
			c.granted[*d.grant] = true
		}
		if rules.FindDecor(d.Type) == nil {
			continue
		}
		if !d.Placed() {
			d.X, d.Y = nil, nil
		}
		c.Decor = append(c.Decor, d.OwnedDecor)
	}
	return err
}

// advanceCasino is the player's casino as of now, in a write unit: created if missing,
// finished constructions applied and saved. Call it first in every action.
func (a *App) advanceCasino(q *store.Conn, playerID string, now int64) (*Casino, error) {
	c, err := a.loadCasino(q, playerID)
	if err == nil && c == nil {
		if err = a.ensureCasino(q, playerID, now); err == nil {
			c, err = a.loadCasino(q, playerID)
		}
	}
	if err != nil {
		return nil, err
	}
	if c == nil {
		return nil, fmt.Errorf("no casino for %s", playerID)
	}
	c.recording = true
	finished := c.applyFinished(now)
	if finished {
		// A Decor level left building (the upgrade is gone) waits for its refund instead.
		if _, err := q.Exec(`DELETE FROM casino_constructions WHERE player_id = ? AND ready_at <= ? AND NOT (kind = 'upgrade' AND target = 'decor')`, playerID, now); err != nil {
			return nil, err
		}
	}
	moved, err := c.clearDoorways(q, now)
	if err != nil {
		return nil, err
	}
	if finished || moved {
		if err := c.save(q); err != nil {
			return nil, err
		}
	}
	granted, err := c.grantFurniture(q)
	if err != nil {
		return nil, err
	}
	if finished || moved || granted {
		a.OnFloorChange(playerID)
	}
	return c, nil
}

// peekCasino is the casino as of now without writing anything; a missing one reads as new.
func (a *App) peekCasino(q *store.Conn, playerID string, now int64) (*Casino, error) {
	return a.peekRecording(q, playerID, now, false, 0)
}

// peekRecording is peekCasino that keeps the hours from `from` on in pending (never written).
func (a *App) peekRecording(q *store.Conn, playerID string, now int64, recording bool, from int64) (*Casino, error) {
	c, err := a.loadCasino(q, playerID)
	if err != nil {
		return nil, err
	}
	if c == nil {
		c = a.newCasino(playerID, now)
	}
	c.recording, c.recordFrom = recording, from
	c.applyFinished(now)
	_, err = c.grantFurniture(nil)
	return c, err
}

// accrue brings the cage up to `to` at the casino's current build and rules, capped at
// its capacity.
func (c *Casino) accrue(to int64) {
	if c.recording && c.recordFrom > c.cageAt {
		// Only the hours from recordFrom are wanted: before it, just the cage (fast once it is full).
		c.run(min(to, c.recordFrom), false)
	}
	c.run(to, c.recording)
}

func (c *Casino) run(to int64, hours bool) {
	if to <= c.cageAt {
		return
	}
	floor := c.Floor()
	run := rules.RunFloor(&floor, c.seed, c.cageAt, to, rules.FloorRunOptions{
		Cage: &rules.Cage{Stored: c.cageStored, Capacity: c.capacity()}, Hours: hours, StopWhenFull: !hours,
	})
	c.cageStored = max(c.cageStored, run.Stored)
	c.cageAt = to
	c.pending = append(c.pending, run.Hours...)
}

func (c *Casino) capacity() float64 { return rules.CageCapacity(c.Upgrades["cage"], c.Legacy) }

// apply puts kind:id at level (a zone at 1 is owned).
func (c *Casino) apply(kind, id string, level int) {
	switch kind {
	case rules.KindZone:
		if !slices.Contains(c.Zones, id) {
			c.Zones = append(c.Zones, id)
		}
	case rules.KindGame:
		c.Games[id] = max(c.Games[id], level)
	default:
		c.Upgrades[id] = max(c.Upgrades[id], level)
		c.Builders = rules.BuilderCount(c.Upgrades, c.GemBuilder)
	}
}

// applyFinished applies the constructions that are ready, oldest first, each after the
// cage ran up to its moment.
func (c *Casino) applyFinished(now int64) bool {
	n := 0
	for n < len(c.Constructions) && c.Constructions[n].ReadyAt <= now {
		done := c.Constructions[n]
		c.accrue(done.ReadyAt)
		c.apply(done.Kind, done.ID, done.Level)
		n++
	}
	c.Constructions = c.Constructions[n:]
	return n > 0
}

// save writes the build, the cage and the history it accrued. Not chips (they move
// through a Unit), the house rules (SetHouseRules) or the tour (legacy.go).
func (c *Casino) save(q *store.Conn) error {
	// Campaigns that ran out by the time they were accrued are dropped; the first one ending also goes to the old columns.
	c.Campaigns = slices.DeleteFunc(c.Campaigns, func(r rules.RunningCampaignRef) bool { return r.Until <= c.cageAt })
	var campaign *string
	var campaignUntil *int64
	if first := rules.ActiveCampaign(c.Campaigns, c.cageAt); first != nil {
		campaign, campaignUntil = &first.ID, &first.Until
	}
	upgrades := c.Upgrades
	if c.decorLevel > 0 {
		upgrades = upgradeLevels(c.Upgrades)
		upgrades["decor"] = c.decorLevel
	}
	builders := 1
	if c.GemBuilder {
		builders = 2
	}
	_, err := q.Exec(saveCasino, store.JSON[any]{V: c.Zones}, store.JSON[any]{V: c.Games}, store.JSON[any]{V: upgrades}, store.JSON[any]{V: c.Golden}, builders,
		store.Coins(c.cageStored), c.cageAt, c.RushUntil, campaign, campaignUntil, store.JSON[any]{V: c.Campaigns}, c.placementsColumn(), c.PlayerID)
	if err != nil {
		return err
	}
	return c.flushHistory(q)
}

// placementsColumn is the stored spots, and null for every game put away.
func (c *Casino) placementsColumn() store.JSON[any] {
	column := make(map[string]*rules.Tile, len(c.Placements)+len(c.StoredGames))
	for slug, at := range c.Placements {
		column[slug] = &at
	}
	for _, slug := range c.StoredGames {
		column[slug] = nil
	}
	return store.JSON[any]{V: column}
}

func (c *Casino) savePlacements(q *store.Conn) error {
	_, err := q.Exec(`UPDATE casino_profiles SET placements = ? WHERE player_id = ?`, c.placementsColumn(), c.PlayerID)
	return err
}

// moveDecor puts a decoration at a tile, or away (nil).
func (c *Casino) moveDecor(q *store.Conn, item *rules.OwnedDecor, at *rules.Tile) error {
	item.X, item.Y = nil, nil
	if at != nil {
		item.X, item.Y = &at.X, &at.Y
	}
	_, err := q.Exec(`UPDATE casino_decor SET x = ?, y = ? WHERE id = ? AND player_id = ?`, item.X, item.Y, item.ID, c.PlayerID)
	return err
}

// grantFurniture gives the casino the free furniture it is due: every piece of a room it
// owns, at its own spot when that is free, else put away. The unique (player, grant_key)
// index gives each one once, whatever became of it since. With q nil (a read-only peek)
// the pieces are only added in memory, with ids below zero.
func (c *Casino) grantFurniture(q *store.Conn) (bool, error) {
	due := rules.FurnitureGrants(rules.LayoutOf(&c.View), c.granted)
	for i, grant := range due {
		item := rules.OwnedDecor{ID: int64(-1 - i), Type: grant.Type}
		if grant.At != nil {
			item.X, item.Y = &grant.At.X, &grant.At.Y
		}
		if q != nil {
			added, err := q.Get(`INSERT INTO casino_decor (player_id, type, x, y, grant_key) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`,
				[]any{c.PlayerID, item.Type, item.X, item.Y, grant.Key}, &item.ID)
			if err != nil {
				return false, err
			}
			if !added {
				continue
			}
		}
		c.granted[grant.Key] = true
		c.Decor = append(c.Decor, item)
	}
	return len(due) > 0, nil
}

// clearDoorways moves whatever stands in a doorway out of it. Nothing can be put there,
// but a new room brings a new door where a casino may already have furnished: a game goes
// to the nearest free spot (it stays when there is none), a decoration into storage.
func (c *Casino) clearDoorways(q *store.Conn, now int64) (moved bool, err error) {
	for i := range c.Decor {
		item := &c.Decor[i]
		if !item.Placed() || !rules.DoorwayProblem(rules.PlaceTarget{DecorID: item.ID, DecorType: item.Type}, item.At()) {
			continue
		}
		// A special put away changes the rate: the cage runs up to now first.
		if rules.IsSpecial(item.Type) {
			c.accrue(now)
		}
		if err := c.moveDecor(q, item, nil); err != nil {
			return false, err
		}
		moved = true
	}
	spots := rules.GameSpots(&c.View)
	for _, game := range rules.TycoonGames {
		at, standing := spots[game.Slug]
		target := rules.PlaceTarget{Game: game.Slug}
		if !standing || !rules.DoorwayProblem(target, at) {
			continue
		}
		if spot := rules.LayoutOf(&c.View).FindSpot(target, at); spot != nil {
			c.Placements[game.Slug] = *spot
			moved = true
		}
	}
	return moved, nil
}

// hasBuiltGame is whether the player has built slug (live tables check this before seating).
func (a *App) hasBuiltGame(q *store.Conn, playerID, slug string) (bool, error) {
	c, err := a.peekCasino(q, playerID, a.Now())
	return err == nil && c.Games[slug] >= 1, err
}

// notBuiltError refuses a game the player hasn't built yet.
func notBuiltError(slug string) error {
	name := slug
	if info, ok := games.Find(slug); ok {
		name = info.Name
	}
	return apierr.Newf(403, "Build %s in your casino first", name)
}

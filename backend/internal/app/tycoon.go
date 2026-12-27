package app

import (
	"context"
	"maps"
	"math"
	"regexp"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// My Casino: reading it, and everything its owner does with chips.

// TycoonRead is GET /api/tycoon: the casino, and the star rise the owner has not been
// shown yet (one this read reported, or one reported earlier in the background).
type TycoonRead struct {
	rules.TycoonState
	Stars *StarChange `json:"stars"`
}

// TycoonActionResponse answers every action in the casino with the casino after it.
type TycoonActionResponse struct {
	State *rules.TycoonState `json:"state"`
	// Coins is the coin balance after, when coins moved, Gems the gems after a gem purchase.
	Coins *float64 `json:"coins"`
	Gems  *float64 `json:"gems"`
	// Collected is the coins the action collected from the cage, rakeback pots included.
	Collected float64 `json:"collected"`
	// Reward is the coins a mission claim paid.
	Reward float64 `json:"reward,omitempty"`
	// Stars is the star level change the action caused, once the hub confirmed it.
	Stars *StarChange `json:"stars"`
}

// state is the API view of a casino at now. It leaves c as it is.
func (c *Casino) state(now int64) *rules.TycoonState {
	view := *c
	view.recording = false
	view.accrue(now)
	if view.RushUntil != nil && *view.RushUntil <= now {
		view.RushUntil = nil
	}
	running := []rules.RunningCampaignRef{}
	for _, campaign := range view.Campaigns {
		if campaign.Until > now {
			running = append(running, campaign)
		}
	}
	slices.SortStableFunc(running, func(a, b rules.RunningCampaignRef) int { return int(a.Until - b.Until) })
	view.Campaigns = running
	floor := view.Floor()
	s := &rules.TycoonState{
		ServerNow: now, Chips: view.Chips, Zones: view.Zones, Games: view.Games, Upgrades: view.Upgrades,
		Constructions: view.Constructions, Builders: view.Builders, GemBuilder: view.GemBuilder,
		Floor: rules.FloorAt(&floor, view.seed, now), House: rules.HouseStateOf(&floor, now, view.rulesAt),
		RushUntil: view.RushUntil, Campaigns: running, Golden: view.Golden,
		Placements: rules.GameSpots(&view.View), StoredGames: view.StoredGames, Decor: view.Decor,
		Progress: rules.ProgressOf(&view.View), Legacy: *view.Legacy,
	}
	s.Cage = rules.CageView{Stored: view.cageStored, Capacity: view.capacity(), PerHour: s.Floor.PerHour, Rakeback: view.potOwn, Visitors: view.potVisitors}
	if len(running) > 0 {
		s.Campaign = &running[0]
	}
	return s
}

// readCasino is the owner's read, in a coin unit: it applies finished builds (which can
// reach a star goal), pays back the removed Decor upgrade once, and counts as a visit.
func (a *App) readCasino(playerID string, now int64, welcome bool) (*rules.TycoonState, *Reports, error) {
	var state *rules.TycoonState
	reports, err := a.Commit(playerID, func(u *Unit) error {
		casino, err := a.advanceCasino(u.Q, playerID, now)
		if err != nil {
			return err
		}
		refunded, err := u.refundDecor(casino)
		if err != nil {
			return err
		}
		state = casino.state(now)
		state.DecorRefund = refunded
		var origin string
		if _, err := u.Q.Get(`SELECT origin FROM players WHERE id = ?`, []any{playerID}, &origin); err != nil {
			return err
		}
		state.GemsEnabled = origin == "hub"
		if state.Welcome, err = a.noteVisit(u.Q, casino, state, welcome); err != nil {
			return err
		}
		if state.Cosmetics, err = cosmeticsOf(u.Q, playerID); err != nil {
			return err
		}
		if state.Missions, err = a.missionsState(u.Q, playerID, now); err != nil {
			return err
		}
		u.CheckStars(playerID)
		state.StarGoals, err = a.starSummary(u.Q, playerID, now)
		return err
	})
	return state, reports, err
}

// starSummary is the goals and levels the Stars sheet shows.
func (a *App) starSummary(q *store.Conn, playerID string, now int64) (rules.StarSummary, error) {
	var reported int
	if _, err := q.Get(`SELECT stars_reported FROM players WHERE id = ?`, []any{playerID}, &reported); err != nil {
		return rules.StarSummary{}, err
	}
	view, err := a.starView(q, playerID, now)
	if err != nil {
		return rules.StarSummary{}, err
	}
	return rules.GoalSummary(view, reported), nil
}

// ReadTycoonState is the casino as of now. With welcome, a read ten minutes or more after
// the last one also says what happened while the owner was away.
func (a *App) ReadTycoonState(_ context.Context, playerID string, now int64, welcome bool) (*TycoonRead, error) {
	state, reports, err := a.readCasino(playerID, now, welcome)
	if err != nil {
		return nil, err
	}
	return &TycoonRead{TycoonState: *state, Stars: a.ownStarChange(playerID, reports.Wait())}, nil
}

// act runs an action that can move coins or chips: one coin unit on the casino as of now,
// then the owner's read. work fills in what it moved on the response.
func (a *App) act(ctx context.Context, playerID string, now int64, work func(u *Unit, c *Casino, res *TycoonActionResponse) error) (*TycoonActionResponse, error) {
	res := &TycoonActionResponse{}
	stars, err := a.Transact(ctx, playerID, func(u *Unit) error {
		casino, err := a.advanceCasino(u.Q, playerID, now)
		if err != nil {
			return err
		}
		return work(u, casino, res)
	})
	if err != nil {
		return nil, err
	}
	if res.State, _, err = a.readCasino(playerID, now, false); err != nil {
		return nil, err
	}
	res.Stars = a.ownStarChange(playerID, stars)
	return res, nil
}

// arrange runs an action that moves no money: one write unit on the casino as of now,
// then the owner's read.
func (a *App) arrange(playerID string, now int64, work func(q *store.Conn, c *Casino) error) (*TycoonActionResponse, error) {
	err := a.Store.Write(func(q *store.Conn) error {
		casino, err := a.advanceCasino(q, playerID, now)
		if err != nil {
			return err
		}
		return work(q, casino)
	})
	if err != nil {
		return nil, err
	}
	state, _, err := a.readCasino(playerID, now, false)
	return &TycoonActionResponse{State: state}, err
}

// refundDecor pays back the removed Decor upgrade, once: the chips its levels cost, and a
// level still under construction. Returns the chips paid.
func (u *Unit) refundDecor(c *Casino) (float64, error) {
	if c.decorLevel <= 0 && !c.decorBuilding {
		return 0, nil
	}
	chips := rules.DecorRefund(c.decorLevel)
	if _, err := u.Q.Exec(`UPDATE casino_profiles SET upgrades = json_remove(upgrades, '$.decor') WHERE player_id = ?`, c.PlayerID); err != nil {
		return 0, err
	}
	var building int
	left, err := u.Q.Get(`DELETE FROM casino_constructions WHERE player_id = ? AND kind = 'upgrade' AND target = 'decor' RETURNING level`, []any{c.PlayerID}, &building)
	if err != nil {
		return 0, err
	}
	if left {
		chips += rules.DecorRefund(building) - rules.DecorRefund(building-1)
	}
	c.decorLevel, c.decorBuilding = 0, false
	if chips > 0 {
		c.Chips, err = u.CreditChips(c.PlayerID, chips, "refund:decor")
	}
	return chips, err
}

// CollectCage empties the cage into the coin balance: the guest income (whole coins; the
// fraction stays, category "cage") and both rakeback pots in full (category "rakeback").
func (a *App) CollectCage(ctx context.Context, playerID string, now int64) (*TycoonActionResponse, error) {
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, res *TycoonActionResponse) error {
		c.accrue(now)
		income := math.Floor(c.cageStored)
		if income <= 0 && c.potOwn <= 0 && c.potVisitors <= 0 {
			return nil
		}
		if err := a.recordMissions(u.Q, playerID, []string{"collects"}, now); err != nil {
			return err
		}
		return u.emptyCage(c, income, res)
	})
}

// emptyCage pays out income and both pots, and saves the cage and its history.
func (u *Unit) emptyCage(c *Casino, income float64, res *TycoonActionResponse) error {
	pots := money.Sum(c.potOwn, c.potVisitors)
	c.cageStored, c.potOwn, c.potVisitors = money.RoundCoins(c.cageStored-income), 0, 0
	if _, err := u.Q.Exec(`UPDATE casino_profiles SET cage_stored = ?, cage_at = ?, cage_rakeback = 0, cage_visitors = 0 WHERE player_id = ?`,
		store.Coins(c.cageStored), c.cageAt, c.PlayerID); err != nil {
		return err
	}
	if err := c.flushHistory(u.Q); err != nil {
		return err
	}
	for _, part := range []CoinChange{{Amount: income, Category: "cage"}, {Amount: pots, Category: "rakeback"}} {
		if part.Amount <= 0 {
			continue
		}
		part.PlayerID = c.PlayerID
		balance, err := u.Credit(part)
		if err != nil {
			return err
		}
		res.Coins = &balance.Coins
	}
	res.Collected = money.Sum(income, pots)
	return nil
}

var buildID = regexp.MustCompile(`^[a-z][a-zA-Z0-9-]{0,39}$`)

// BuildBody names what to build.
type BuildBody struct{ Kind, ID string }

// ParseBuildBody reads POST /api/tycoon/build: `{ kind, id }`.
func ParseBuildBody(body any) (BuildBody, error) {
	input := js.Object(body)
	kind, _ := input["kind"].(string)
	if kind != rules.KindZone && kind != rules.KindGame && kind != rules.KindUpgrade {
		return BuildBody{}, apierr.New(400, "kind is zone, game or upgrade")
	}
	id, _ := input["id"].(string)
	if !buildID.MatchString(id) {
		return BuildBody{}, apierr.New(400, "id names what to build")
	}
	return BuildBody{kind, id}, nil
}

// StartBuild starts the next step of a zone, game or upgrade: the chips are debited (the
// affordability guard) and the construction row inserted in one unit; the unique (player,
// kind, target) index stops a second construction of the same thing.
func (a *App) StartBuild(ctx context.Context, playerID string, body BuildBody, now int64) (*TycoonActionResponse, error) {
	kind, id := body.Kind, body.ID
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, _ *TycoonActionResponse) error {
		if blocker := rules.BuildBlocker(&c.View, kind, id); blocker != "" {
			return apierr.New(400, blocker)
		}
		cost := rules.NextCost(&c.View, kind, id)
		if cost == nil {
			return apierr.New(400, "Nothing left to build there")
		}
		level := rules.LevelOf(&c.View, kind, id) + 1
		if cost.Chips > 0 {
			if _, err := u.DebitChips(playerID, cost.Chips, "build:"+kind+":"+id); err != nil {
				return err
			}
		}
		if kind == rules.KindGame && level == 1 {
			// Old Blueprints (a World Tour perk): a new game opens a level up, for the price of the first.
			if c.Legacy.PerkRank("blueprints") > 0 {
				level = 2
			}
			// A new game takes its spot now, so the construction stands where the game will.
			if _, stored := c.Placements[id]; !stored {
				spot := rules.NewGameSpot(&c.View, id)
				if spot == nil {
					return apierr.New(400, rules.NoRoomBlocker)
				}
				c.Placements[id] = *spot
				if err := c.savePlacements(u.Q); err != nil {
					return err
				}
			}
		}
		if cost.BuildMs <= 0 {
			c.accrue(now)
			c.apply(kind, id, level)
			if err := c.save(u.Q); err != nil {
				return err
			}
		} else if _, err := u.Q.Exec(`INSERT INTO casino_constructions (id, player_id, kind, target, level, started_at, ready_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			store.NewID(), playerID, kind, id, level, now, now+cost.BuildMs); err != nil {
			return err
		}
		u.AfterCommit(func() { a.OnFloorChange(playerID) })
		return a.recordMissions(u.Q, playerID, []string{"build"}, now)
	})
}

// finishConstruction finishes one running construction now (a gem skip), in the caller's
// write unit. False when it isn't running (any more).
func (a *App) finishConstruction(q *store.Conn, playerID, rowID string, now int64) (bool, error) {
	c, err := a.advanceCasino(q, playerID, now)
	if err != nil {
		return false, err
	}
	i := slices.IndexFunc(c.Constructions, func(r rules.Construction) bool { return r.RowID == rowID })
	if i < 0 {
		return false, nil
	}
	done := c.Constructions[i]
	if _, err := q.Exec(`DELETE FROM casino_constructions WHERE id = ?`, rowID); err != nil {
		return false, err
	}
	c.accrue(now)
	c.apply(done.Kind, done.ID, done.Level)
	c.Constructions = slices.Delete(c.Constructions, i, i+1)
	a.OnFloorChange(playerID)
	return true, c.save(q)
}

// ParseCampaignBody reads POST /api/tycoon/campaign: `{ id }`, a campaign id.
func ParseCampaignBody(body any) (string, error) {
	id, _ := js.Object(body)["id"].(string)
	if rules.FindCampaign(id) == nil {
		return "", apierr.New(400, "id names a campaign")
	}
	return id, nil
}

// StartCampaign runs an ad campaign: pay its chips, and more (or richer) guests come until
// it ends. Different kinds run side by side; the same one again extends it.
func (a *App) StartCampaign(ctx context.Context, playerID, id string, now int64) (*TycoonActionResponse, error) {
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, _ *TycoonActionResponse) error {
		if blocker := rules.CampaignBlocker(&c.View, id, now); blocker != "" {
			return apierr.New(400, blocker)
		}
		if _, err := u.DebitChips(playerID, rules.CampaignCost(&c.View, id, now), "campaign:"+id); err != nil {
			return err
		}
		c.accrue(now)
		from := now
		c.Campaigns = slices.DeleteFunc(c.Campaigns, func(r rules.RunningCampaignRef) bool {
			if r.ID == id {
				from = max(from, r.Until)
			}
			return r.ID == id || r.Until <= now
		})
		c.Campaigns = append(c.Campaigns, rules.RunningCampaignRef{ID: id, Until: from + rules.FindCampaign(id).Ms})
		if err := c.save(u.Q); err != nil {
			return err
		}
		return a.recordMissions(u.Q, playerID, []string{"campaign"}, now)
	})
}

// ParseRulesBody reads POST /api/tycoon/rules: `{ door }` (open, limit, closed).
func ParseRulesBody(body any) (rules.HouseRules, error) {
	input := js.Object(body)
	if len(input) == 0 {
		return rules.HouseRules{}, apierr.New(400, "Send the rules to change")
	}
	for _, key := range slices.Sorted(maps.Keys(input)) {
		if key != rules.RuleDoor {
			return rules.HouseRules{}, apierr.New(400, "Unknown rule "+js.Slice(key, 20))
		}
	}
	door, _ := input[rules.RuleDoor].(string)
	if !rules.IsDoor(door) {
		return rules.HouseRules{}, apierr.New(400, "door is open, limit or closed")
	}
	return rules.HouseRules{Door: door}, nil
}

// SetHouseRules changes the house rules: the cage runs up to now at the old ones first. A
// rule the casino hasn't unlocked is a 403, a change within the cooldown a 429; the same
// rules again change nothing (and start no cooldown).
func (a *App) SetHouseRules(_ context.Context, playerID string, body rules.HouseRules, now int64) (*TycoonActionResponse, error) {
	return a.arrange(playerID, now, func(q *store.Conn, c *Casino) error {
		if !slices.Contains(rules.UnlockedRules(c.Zones), rules.RuleDoor) {
			return apierr.Newf(403, "Open the %s first", rules.FindZone(rules.DoorZone).Name)
		}
		if body == c.Rules {
			return nil
		}
		if c.rulesAt != nil {
			if wait := *c.rulesAt + rules.RulesCooldownMs - now; wait > 0 {
				return apierr.Newf(429, "The rules can change again in %d min", (wait+59_999)/60_000)
			}
		}
		c.accrue(now)
		if _, err := q.Exec(`UPDATE casino_profiles SET door = ?, rules_at = ? WHERE player_id = ?`, body.Door, now, playerID); err != nil {
			return err
		}
		return c.save(q)
	})
}

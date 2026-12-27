package rules_test

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/rng"
	. "polynuxcasino/internal/rules"
)

// casinoCase is one casino and every answer. What the API sends is kept raw, so the JSON keys are checked too.
type casinoCase struct {
	Player string
	Now    int64
	View   View
	Want   struct {
		From int64
		Cage Cage
		Run  struct {
			Income, Stored, Lost float64
			Hours                []HourPiece
			Notable              json.RawMessage
		}
		Full           struct{ Stored float64 }
		Floor          json.RawMessage
		Odds           VisitorCounts
		Expected       [2]float64
		House          json.RawMessage
		Unlocked       []string
		FullIncome     float64
		RushGems       int
		Campaigns      []struct{ Cost, Blocker any }
		Active         string
		Rewards        []float64
		Value          float64
		Level          json.RawMessage
		Look           int
		Progress       float64
		Tier           string
		Capacity       float64
		Seats, Unlocks []int
		Build          []struct {
			Kind, ID string
			Cost     *Cost
			Blocker  string
			Spot     *Tile
		}
		Standing map[string]Tile
		Walkable []string
		Spots    []struct {
			Game      string
			DecorID   int64
			DecorType string
			At        Tile
			Problem   string
			Doorway   bool
			Near      *Tile
		}
		Given     []string
		Furniture []struct {
			Key, Type string
			At        *Tile
		}
		Sale []struct {
			Chips       float64
			Every       bool
			Crowns      int
			Keep, Leave float64
		}
		Cities, Perks []string
		Stars         struct {
			Specials, Played, Cosmetics, Kept []string
			Reported                          int
			Summary                           json.RawMessage
		}
	}
}

func TestCasinosMatchTypeScript(t *testing.T) {
	var cases []casinoCase
	golden.Load(t, "rules-casinos.json.gz", &cases)
	for i := range cases {
		c := &cases[i]
		t.Run(c.Player, func(t *testing.T) { checkCasino(t, c) })
	}
}

func checkCasino(t *testing.T, c *casinoCase) {
	v, w, now := &c.View, &c.Want, c.Now
	seed := SeedOf(c.Player, "salt")
	floor := v.Floor()

	run := RunFloor(&floor, seed, w.From, now, FloorRunOptions{Cage: &w.Cage, Hours: true, Notable: true})
	golden.Equal(t, "income, stored, lost", []float64{run.Income, run.Stored, run.Lost}, []float64{w.Run.Income, w.Run.Stored, w.Run.Lost})
	golden.Equal(t, "hours", run.Hours, w.Run.Hours)
	golden.Equal(t, "whales", run.Notable, w.Run.Notable)
	golden.Equal(t, "full cage", RunFloor(&floor, seed, w.From, now, FloorRunOptions{Cage: &w.Cage, StopWhenFull: true}).Stored, w.Full.Stored)
	golden.Equal(t, "floor", FloorAt(&floor, seed, now), w.Floor)
	golden.Equal(t, "odds", TierOdds(&floor, NoMoment), w.Odds)
	golden.Equal(t, "expected", []float64{ExpectedPerHour(&floor, now), ExpectedPerHour(&floor, NoMoment)}, w.Expected)
	changed := now - 4*60_000
	golden.Equal(t, "house", HouseStateOf(&floor, now, &changed), w.House)
	golden.Equal(t, "unlocked rules", UnlockedRules(v.Zones), w.Unlocked)

	// Prices and the build.
	golden.Equal(t, "full income", FullIncomePerHour(v), w.FullIncome)
	golden.Equal(t, "rush", RushGems(v), w.RushGems)
	for i, def := range Campaigns {
		golden.Equal(t, def.ID, []any{CampaignCost(v, def.ID, now), CampaignBlocker(v, def.ID, now)}, []any{w.Campaigns[i].Cost, w.Campaigns[i].Blocker})
	}
	active := ""
	if running := ActiveCampaign(v.Campaigns, now); running != nil {
		active = running.ID
	}
	golden.Equal(t, "active campaign", active, w.Active)
	for i, hours := range []float64{0.5, 0.75, 1, 3} {
		golden.Equal(t, "reward", MissionReward(v, hours), w.Rewards[i])
	}
	golden.Equal(t, "value", CasinoValue(v), w.Value)
	golden.Equal(t, "level", CasinoLevelOf(v), w.Level)
	golden.Equal(t, "look", RoomLook(CasinoLevelOf(v).Level), w.Look)
	golden.Equal(t, "progress", ProgressOf(v), w.Progress)
	golden.Equal(t, "tier", CasinoTier(v.Zones), w.Tier)
	golden.Equal(t, "capacity", CageCapacity(v.Upgrades["cage"], v.Legacy), w.Capacity)
	for i, def := range TycoonGames {
		golden.Equal(t, def.Slug, []int{SeatsOf(def.Slug, v.Games[def.Slug], v.Legacy), GameUnlockLevel(def.Slug, v.Legacy)}, []int{w.Seats[i], w.Unlocks[i]})
	}
	for _, b := range w.Build {
		golden.Equal(t, "cost of "+b.Kind+" "+b.ID, NextCost(v, b.Kind, b.ID), b.Cost)
		golden.Equal(t, "blocker of "+b.Kind+" "+b.ID, BuildBlocker(v, b.Kind, b.ID), b.Blocker)
		if b.Kind == KindGame && v.Games[b.ID] == 0 {
			golden.Equal(t, "spot of "+b.ID, NewGameSpot(v, b.ID), b.Spot)
		}
	}

	// Where things stand.
	layout := LayoutOf(v)
	golden.Equal(t, "standing", GameSpots(v), w.Standing)
	nav := NewNavGrid(layout)
	for y, row := range w.Walkable {
		for x := range row {
			if got := nav.IsWalkable(x, y); got != (row[x] == '.') {
				t.Errorf("walkable %d,%d = %v", x, y, got)
			}
		}
	}
	for _, s := range w.Spots {
		target := PlaceTarget{Game: s.Game, DecorID: s.DecorID, DecorType: s.DecorType}
		golden.Equal(t, fmt.Sprintf("%+v at %v", target, s.At), []any{layout.PlacementProblem(target, s.At), DoorwayProblem(target, s.At)}, []any{s.Problem, s.Doorway})
		if s.Near != nil {
			golden.Equal(t, "nearest spot", layout.FindSpot(target, s.At), s.Near)
		}
	}
	given := map[string]bool{}
	for _, key := range w.Given {
		given[key] = true
	}
	golden.Equal(t, "furniture", FurnitureGrants(layout, given), w.Furniture)

	// The World Tour and the stars.
	for _, s := range w.Sale {
		golden.Equal(t, "sale", SaleOfferFor(v.Legacy, s.Chips, s.Every), SaleOffer{Crowns: s.Crowns, Keep: s.Keep, Leave: s.Leave})
	}
	for i, blocker := range w.Cities {
		id := "atlantis"
		if i < len(Cities) {
			id = Cities[i].ID
		}
		golden.Equal(t, "city "+id, CityBlocker(v.Legacy, id), blocker)
	}
	for i, blocker := range w.Perks {
		id := "luck"
		if i < len(Perks) {
			id = Perks[i].ID
		}
		golden.Equal(t, "perk "+id, PerkBlocker(v.Legacy, id), blocker)
	}
	golden.Equal(t, "specials", OwnedSpecials(v.Decor), w.Stars.Specials)
	stars := &StarView{Casino: *v, Specials: w.Stars.Specials, Played: w.Stars.Played, Cosmetics: w.Stars.Cosmetics, Kept: w.Stars.Kept}
	golden.Equal(t, "stars", GoalSummary(stars, w.Stars.Reported), w.Stars.Summary)
}

func TestSmallRulesMatchTypeScript(t *testing.T) {
	var want struct {
		Consts map[string]float64
		Days   []struct {
			At          int64
			Day, Back   string
			Start, Next int64
		}
		Seeds []struct {
			ID           string
			Bare, Salted uint32
		}
		Skips []struct {
			Ms   int64
			Gems int
		}
		Refunds  []float64
		Levels   []struct{ Xp, Level int }
		Starters []struct {
			City            string
			Starters, Games []string
		}
		Rounds []struct {
			PlayerID, Game string
			Stake, Payout  float64
			Multiple       *float64
			Host           string
			Events         []string
		}
		Picks  []struct{ Eligible, Picked []string }
		Stakes []struct {
			Stake, Coins, Chips float64
			Split               *StakeSplit
			Bankroll, Rakeback  float64
		}
		Tours []struct {
			Raw    any
			Legacy json.RawMessage
			Kept   []string
		}
		Looks []struct {
			Raw  any
			Look json.RawMessage
		}
		Skins []struct {
			Raw   any
			Skins map[string]string
		}
	}
	golden.Load(t, "rules-small.json", &want)
	golden.Equal(t, "constants", map[string]float64{
		"STARTER_CAGE": StarterCage, "RUSH_MS": RushMs, "BUILDER_GEMS": BuilderGems, "GOLDEN_GEMS": GoldenGems, "TICK_MS": TickMs,
		"RULES_COOLDOWN_MS": RulesCooldownMs, "WELCOME_AFTER_MS": WelcomeAfterMs, "BONUS_HOURS": BonusHours,
		"COINS_PER_GEM": CoinsPerGem, "CONVERT_MIN_GEMS": ConvertMinGems, "CONVERT_MAX_GEMS": ConvertMaxGems,
	}, want.Consts)
	for _, w := range want.Days {
		day := AmsterdamDay(w.At)
		golden.Equal(t, w.Day, []any{day, AmsterdamDayStart(day), NextAmsterdamMidnight(w.At), AddDays(day, -40)}, []any{w.Day, w.Start, w.Next, w.Back})
	}
	for _, w := range want.Seeds {
		golden.Equal(t, "seed "+w.ID, []uint32{SeedOf(w.ID, ""), SeedOf(w.ID, "pepper")}, []uint32{w.Bare, w.Salted})
	}
	for _, w := range want.Skips {
		golden.Equal(t, fmt.Sprintf("skip %d ms", w.Ms), SkipGems(w.Ms), w.Gems)
	}
	for i, w := range want.Refunds {
		golden.Equal(t, "decor refund", DecorRefund(i-1), w)
	}
	for _, w := range want.Levels {
		golden.Equal(t, "level", LevelForXp(w.Xp), w.Level)
	}
	for _, w := range want.Starters {
		golden.Equal(t, w.City, [][]string{StarterGames(w.City), CityGames(w.City)}, [][]string{w.Starters, w.Games})
	}
	for _, w := range want.Rounds {
		round := MissionRound{PlayerID: w.PlayerID, Game: w.Game, Stake: w.Stake, Payout: w.Payout, Multiple: w.Multiple, Host: w.Host}
		golden.Equal(t, fmt.Sprintf("%+v", round), RoundMissionEvents(round), w.Events)
	}
	draws := rng.NewSeeded(99)
	for _, w := range want.Picks {
		golden.Equal(t, "missions", PickMissions(draws, w.Eligible), w.Picked)
	}
	for _, w := range want.Stakes {
		golden.Equal(t, "stake", []any{SplitStake(w.Stake, w.Coins, w.Chips), Bankroll(w.Coins, w.Chips), RakebackOf(w.Stake)}, []any{w.Split, w.Bankroll, w.Rakeback})
	}
	for _, w := range want.Tours {
		golden.Equal(t, "tour", ReadLegacy(w.Raw), w.Legacy)
		golden.Equal(t, "kept goals", KeptGoals(w.Raw), w.Kept)
	}
	for _, w := range want.Looks {
		golden.Equal(t, "look", NormalizeAvatar(w.Raw), w.Look)
	}
	for _, w := range want.Skins {
		golden.Equal(t, "skins", NormalizeSkins(w.Raw), w.Skins)
	}
}

// Any split of a stretch earns the same: the cage may be read at any moment.
func TestRunFloorIsAdditive(t *testing.T) {
	var cases []casinoCase
	golden.Load(t, "rules-casinos.json.gz", &cases)
	for i := range cases[:40] {
		c := &cases[i]
		floor, seed := c.View.Floor(), SeedOf(c.Player, "salt")
		from, to := c.Want.From, c.Now
		cage := &Cage{Capacity: 1e9}
		whole := RunFloor(&floor, seed, from, to, FloorRunOptions{Cage: cage})
		split := from + (to-from)*int64(i+1)/41
		first := RunFloor(&floor, seed, from, split, FloorRunOptions{Cage: cage})
		second := RunFloor(&floor, seed, split, to, FloorRunOptions{Cage: &Cage{Stored: first.Stored, Capacity: 1e9}})
		if whole.Stored != second.Stored {
			t.Errorf("%s: %v in one go, %v split", c.Player, whole.Stored, second.Stored)
		}
	}
}

func TestCatalogIsComplete(t *testing.T) {
	if len(Zones) != 7 || len(TycoonGames) == 0 || len(Upgrades) != 4 || len(Campaigns) != 5 || len(StarGoalDefs) != 10 || len(StarLevels) != 10 || !strings.HasPrefix(CasinoIcon, "<svg") {
		t.Fatal("catalog.json misses something: run bun scripts/golden/catalog.ts")
	}
	for _, city := range Cities {
		if !slices.Contains(StarterGames(city.ID), CityGames(city.ID)[0]) {
			t.Errorf("%s opens without its first game", city.ID)
		}
	}
}

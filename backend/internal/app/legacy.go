package app

import (
	"context"
	"math"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// The World Tour: selling a finished casino and opening one in another city, and the perks
// crowns buy. A sale is one coin unit on the casino as read inside it, so of a burst of
// sales the first empties the building and the rest find an unfinished casino. Crowns and
// perks live in casino_profiles.legacy, written only here.

// saveLegacy writes the tour, with the star goals kept from casinos sold.
func (c *Casino) saveLegacy(q *store.Conn, goals []string) error {
	_, err := q.Exec(`UPDATE casino_profiles SET legacy = ? WHERE player_id = ?`, store.JSON[any]{V: struct {
		rules.LegacyState
		Goals []string `json:"goals"`
	}{*c.Legacy, goals}}, c.PlayerID)
	return err
}

// ParseReopenBody reads POST /api/tycoon/legacy/reopen: `{ city }`.
func ParseReopenBody(body any) (string, error) {
	city, _ := js.Object(body)["city"].(string)
	if rules.FindCity(city) == nil {
		return "", apierr.New(400, "city names a city")
	}
	return city, nil
}

// ParsePerkBody reads POST /api/tycoon/legacy/perk: `{ perk }`.
func ParsePerkBody(body any) (string, error) {
	perk, _ := js.Object(body)["perk"].(string)
	if rules.FindPerk(perk) == nil {
		return "", apierr.New(400, "perk names a perk")
	}
	return perk, nil
}

// ReopenCasino sells the finished casino and opens a new one in city. The cage is paid out
// like a collect; chips over the suitcase stay behind (`legacy:sale`). What goes along:
// coins, the suitcase, cosmetics, golden skins, the gem builder, bought decorations (into
// storage; the free furniture comes again with each room), stars, crowns and perks. The
// build, the campaigns and the house rule start over.
func (a *App) ReopenCasino(ctx context.Context, playerID, city string, now int64) (*TycoonActionResponse, error) {
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, res *TycoonActionResponse) error {
		if rules.ProgressOf(&c.View) < 1 || len(c.Constructions) > 0 {
			return apierr.New(403, "Finish building everything first")
		}
		if blocker := rules.CityBlocker(c.Legacy, city); blocker != "" {
			return apierr.New(403, blocker)
		}
		stars, err := a.starView(u.Q, playerID, now)
		if err != nil {
			return err
		}
		goals := rules.DoneGoals(rules.StarGoals(stars)) // the ones kept before are done too
		everySpecial := len(rules.OwnedSpecials(c.Decor)) == len(rules.SpecialTypes)
		offer := rules.SaleOfferFor(c.Legacy, c.Chips, everySpecial)
		// The last collect.
		c.accrue(now)
		if err := u.emptyCage(c, math.Floor(c.cageStored), res); err != nil {
			return err
		}
		if offer.Leave > 0 {
			if _, err := u.DebitChips(playerID, money.RoundCoins(offer.Leave), "legacy:sale"); err != nil {
				return err
			}
		}

		// The free furniture is handed out again room by room; the rest goes into storage, with the trophy.
		for _, statement := range []string{
			`DELETE FROM casino_decor WHERE player_id = ? AND grant_key IS NOT NULL AND grant_key NOT LIKE 'trophy:%'`,
			`UPDATE casino_decor SET x = NULL, y = NULL WHERE player_id = ?`,
		} {
			if _, err := u.Q.Exec(statement, playerID); err != nil {
				return err
			}
		}
		old := c.Legacy
		if _, err := u.Q.Exec(`INSERT INTO casino_decor (player_id, type, grant_key) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, playerID, "trophy-"+old.City, "trophy:"+old.City); err != nil {
			return err
		}

		tour := old.Clone()
		if !slices.Contains(tour.Done, old.City) {
			tour.Done = append(tour.Done, old.City)
		}
		tour.City, tour.Sold, tour.Crowns, tour.Since = city, old.Sold+1, old.Crowns+offer.Crowns, &now
		tour.Value = old.Value + rules.CasinoValue(&c.View)
		c.open(&tour)
		if err := c.save(u.Q); err != nil {
			return err
		}
		if _, err := u.Q.Exec(`UPDATE casino_profiles SET door = 'open', rules_at = NULL WHERE player_id = ?`, playerID); err != nil {
			return err
		}
		u.CheckStars(playerID)
		u.AfterCommit(func() { a.OnFloorChange(playerID) })
		return c.saveLegacy(u.Q, goals)
	})
}

// open starts the build over in the tour's city.
func (c *Casino) open(tour *rules.LegacyState) {
	crew := map[string]int{}
	if tour.PerkRank("crew") > 0 {
		crew["crew"] = 1
	}
	c.View = rules.View{
		Zones: []string{"backroom"}, Games: map[string]int{}, Upgrades: upgradeLevels(crew), Constructions: []rules.Construction{}, RushUntil: c.RushUntil,
		Campaigns: []rules.RunningCampaignRef{}, Placements: map[string]rules.Tile{}, StoredGames: []string{}, Decor: []rules.OwnedDecor{}, Legacy: tour,
	}
	c.Builders = rules.BuilderCount(c.Upgrades, c.GemBuilder)
	c.cageStored = rules.StarterCage
	// The starters may belong to rooms that aren't there yet: each takes the free spot
	// nearest to its own (an empty backroom has room for every city's, see the test).
	for _, slug := range rules.StarterGames(tour.City) {
		if spot := rules.NewGameSpot(&c.View, slug); spot != nil {
			c.Placements[slug] = *spot
		}
		c.Games[slug] = 1
	}
}

// BuyPerk buys the next rank of a perk with crowns. A perk can change the guests, so the
// cage runs up to now first; Crew on Speed Dial also brings the crew into the casino
// standing now.
func (a *App) BuyPerk(ctx context.Context, playerID, perk string, now int64) (*TycoonActionResponse, error) {
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, _ *TycoonActionResponse) error {
		if blocker := rules.PerkBlocker(c.Legacy, perk); blocker != "" {
			return apierr.New(400, blocker)
		}
		var stored store.JSON[any]
		if _, err := u.Q.Get(`SELECT legacy FROM casino_profiles WHERE player_id = ?`, []any{playerID}, &stored); err != nil {
			return err
		}
		c.accrue(now)
		rank := c.Legacy.PerkRank(perk)
		c.Legacy.Crowns -= rules.FindPerk(perk).Cost[rank]
		c.Legacy.Perks[perk] = rank + 1
		if perk == "crew" && !slices.ContainsFunc(c.Constructions, func(r rules.Construction) bool { return r.Kind == rules.KindUpgrade && r.ID == "crew" }) {
			c.apply(rules.KindUpgrade, "crew", 1)
		}
		if err := c.save(u.Q); err != nil {
			return err
		}
		u.CheckStars(playerID)
		return c.saveLegacy(u.Q, rules.KeptGoals(stored.V))
	})
}

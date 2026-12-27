package rules

import (
	"math"
	"slices"

	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
)

const (
	minCampaignChips = 100
	// Each run already stacked on a campaign makes the next one this much dearer.
	campaignStackFactor = 1.5
	// Campaigns stack up to a week ahead.
	maxCampaignQueueMs = 7 * 24 * hourMs
	// Each Marketing level makes a wealth campaign this much stronger.
	marketingCampaign = 0.1

	// RushMs is how long a guest rush doubles guest income.
	RushMs = 4 * hourMs
	// A rush costs at least rushGems and at most rushMaxGems (what the most
	// it can add is worth), and rushPremium more than converting gems into the same coins.
	rushMinGems = 5
	rushMaxGems = 200
	rushPremium = 1.25
	// BuilderGems is the permanent gem builder, GoldenGems a golden skin for one built game.
	BuilderGems = 60
	GoldenGems  = 30
)

func roundChips(chips float64) float64 {
	switch {
	case chips < 100:
		return js.Round(chips)
	case chips < 1_000:
		return js.Round(chips/10) * 10
	}
	return js.Round(chips/100) * 100
}

// activeCampaigns are the campaigns running at now, soonest to end first.
func activeCampaigns(all []RunningCampaignRef, now int64) []RunningCampaignRef {
	var running []RunningCampaignRef
	for _, c := range all {
		if now < c.Until && FindCampaign(c.ID) != nil {
			running = append(running, c)
		}
	}
	slices.SortStableFunc(running, func(a, b RunningCampaignRef) int { return int(a.Until - b.Until) })
	return running
}

// ActiveCampaign is the running campaign that ends first at now, or nil.
func ActiveCampaign(all []RunningCampaignRef, now int64) *RunningCampaignRef {
	if running := activeCampaigns(all, now); len(running) > 0 {
		return &running[0]
	}
	return nil
}

type effect struct{ fills, prestige, whales float64 }

// campaignEffect is what a campaign does at this Marketing level: the share of the seats
// a guests ad adds (Marketing brings the crowd itself), or the prestige and Whale odds a
// wealth ad adds.
func campaignEffect(id string, marketing int) effect {
	def := FindCampaign(id)
	strength := 1 + float64(marketingCampaign*float64(max(0, min(MaxLevel, marketing))))
	return effect{fills: def.Fills, prestige: def.Prestige * strength, whales: 1 + float64((def.Whales-1)*strength)}
}

// queuedUntil is when the campaign of kind id runs out, or now when it isn't running.
func queuedUntil(all []RunningCampaignRef, id string, now int64) int64 {
	for _, c := range all {
		if c.ID == id {
			return max(now, c.Until)
		}
	}
	return now
}

// CampaignBlocker is why a campaign can't start now, or "". Campaigns of different kinds
// run side by side; running the same one again extends it (up to a week queued).
func CampaignBlocker(v *View, id string, now int64) string {
	def := FindCampaign(id)
	if def == nil {
		return "No such campaign"
	}
	if def.RequiresZone != "" && v.Zones != nil && !slices.Contains(v.Zones, def.RequiresZone) {
		return "Open the " + FindZone(def.RequiresZone).Name + " first"
	}
	if v.Upgrades["marketing"] < def.RequiresMarketing {
		return "Needs Marketing " + itoa(def.RequiresMarketing)
	}
	if queuedUntil(v.Campaigns, id, now)+def.Ms-now > maxCampaignQueueMs {
		return "A week of this campaign is queued already"
	}
	return ""
}

// CampaignCost is the price of a campaign now, in chips: hours of full income, dearer for
// every run already queued, so a long idle costs real chips.
func CampaignCost(v *View, id string, now int64) float64 {
	def := FindCampaign(id)
	if def == nil {
		return 0
	}
	base := max(minCampaignChips, roundChips(FullIncomePerHour(v)*def.CostHours))
	queued := queuedUntil(v.Campaigns, id, now) - now
	runs := int((queued + def.Ms - 1) / def.Ms)
	return roundChips(base * power(campaignStackFactor, runs))
}

// everything is the casino as prices read it: every built game and every special it owns
// as if placed, so putting one away never makes anything cheaper.
func (v *View) everything() FloorView {
	return FloorView{Zones: v.Zones, Games: v.Games, Upgrades: v.Upgrades, Specials: SpecialBonusOf(OwnedSpecials(v.Decor)), Legacy: v.Legacy}
}

// FullIncomePerHour is what the floor spends an hour with every seat taken, at the
// expected tier mix and the default rules: what campaigns and mission rewards are priced from.
func FullIncomePerHour(v *View) float64 { return fullFloorPerHour(v.everything(), DoorOpen, nil) }

// RushGems is the price of a rush: the most extra coins it can bring this casino (every
// seat taken by the richest guests it can draw, for its four hours) at the convert rate
// plus a premium, so it is never a cheaper way to coins than converting.
func RushGems(v *View) int {
	extra := money.RoundCoins(min(bestFullFloorPerHour(v.everything()), m.RushExtra) * RushMs / hourMs)
	fair := math.Ceil(extra / CoinsPerGem * rushPremium)
	return int(max(rushMinGems, min(rushMaxGems, fair)))
}

// SkipGems is the gems to finish a construction now, from the time it has left: about 4
// for ten minutes, 12 for an hour, 51 for eight hours.
func SkipGems(remainingMs int64) int {
	minutes := float64(max(0, remainingMs)) / 60_000
	return int(max(1, min(200, math.Ceil(0.71*math.Pow(minutes, 0.69)))))
}

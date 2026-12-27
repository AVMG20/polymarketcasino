package rules

import (
	"slices"

	"polynuxcasino/internal/games"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rng"
)

// Daily missions: three a player per Amsterdam day (one to play, one for the casino,
// one more of anything), plus a bonus for clearing all three. Rewards are coins, sized
// from the casino's full guest income when the day's missions are drawn.

const (
	// BonusMission is the key of the bonus for clearing all three.
	BonusMission   = "bonus"
	MissionsPerDay = 3
	// BonusHours is the bonus in hours of full guest income.
	BonusHours = 0.75
	// A young casino earns little: rewards are at least this many coins per reward hour.
	missionFloorPerHour = 3_500
	// WelcomeAfterMs: away this long (or more), and the next read says what happened.
	WelcomeAfterMs = 10 * 60_000
)

// hardMissions: at most one of these a day.
var hardMissions = []string{"win-25x", "win-50x", "win-75x", "win-100x"}

// MissionView is one mission (or the bonus) as the API sends it.
type MissionView struct {
	ID       string  `json:"id"`
	Title    string  `json:"title"`
	Target   int     `json:"target"`
	Progress int     `json:"progress"`
	Reward   float64 `json:"reward"` // coins
	Claimed  bool    `json:"claimed"`
}

// MissionsState is the day's missions. Bonus.Progress counts the claimed ones.
type MissionsState struct {
	Day      string        `json:"day"`    // Amsterdam day, YYYY-MM-DD
	EndsAt   int64         `json:"endsAt"` // when the next day's missions come
	Missions []MissionView `json:"missions"`
	Bonus    MissionView   `json:"bonus"`
}

// WelcomeBack is "while you were away".
type WelcomeBack struct {
	AwayMs int64 `json:"awayMs"`
	// Earned is the coins that came into the cage, Lost what it had no room for.
	Earned float64 `json:"earned"`
	Lost   float64 `json:"lost"`
	Full   bool    `json:"full"`
	// Stored is the coins in the cage now, Capacity what it holds.
	Stored   float64 `json:"stored"`
	Capacity float64 `json:"capacity"`
	// Finished are the constructions that finished while away.
	Finished []FinishedBuild `json:"finished"`
	// CampaignEnded is the ad campaign that ran out while away.
	CampaignEnded *string `json:"campaignEnded"`
	Visitors      float64 `json:"visitors"`
	Seats         int     `json:"seats"`
	// Hours is the floor hour by hour while away (at most the last three days).
	Hours []HistoryHour `json:"hours"`
	// Notable are the biggest spending Whales, oldest first; Whales counts them all.
	Notable []NotableGuest `json:"notable"`
	Whales  int            `json:"whales"`
	// VisitorCoins is what other players' bets put in this casino's cage (their rakeback).
	VisitorCoins float64 `json:"visitorCoins"`
}

type FinishedBuild struct {
	Kind  string `json:"kind"`
	ID    string `json:"id"`
	Level int    `json:"level"`
}

// IsMissionKey is whether id is a mission or the bonus.
func IsMissionKey(id string) bool { return id == BonusMission || FindMission(id) != nil }

// MissionReward is the coins for hours of the casino's full guest income (whole tens, at least the floor).
func MissionReward(v *View, hours float64) float64 {
	return js.Round(max(missionFloorPerHour*hours, FullIncomePerHour(v)*hours)/10) * 10
}

// PickMissions draws the day's three missions from the eligible ones (what this casino can do).
func PickMissions(r rng.Rng, eligible []string) []string {
	picked := []string{}
	take := func(fits func(*MissionDef) bool) {
		hardTaken := slices.ContainsFunc(picked, func(id string) bool { return slices.Contains(hardMissions, id) })
		var left []*MissionDef
		total := 0.0
		for i := range Missions {
			m := &Missions[i]
			if !slices.Contains(eligible, m.ID) || !fits(m) || slices.Contains(picked, m.ID) || hardTaken && slices.Contains(hardMissions, m.ID) {
				continue
			}
			left = append(left, m)
			total += m.Weight
		}
		if len(left) == 0 {
			return
		}
		roll := float64(r.Next() * total)
		for _, m := range left {
			roll -= m.Weight
			if roll < 0 {
				picked = append(picked, m.ID)
				return
			}
		}
		picked = append(picked, left[len(left)-1].ID)
	}
	take(func(m *MissionDef) bool { return m.Group == "play" })
	take(func(m *MissionDef) bool { return m.Group == "casino" })
	for len(picked) < MissionsPerDay {
		before := len(picked)
		take(func(*MissionDef) bool { return true })
		if len(picked) == before {
			break
		}
	}
	return picked
}

// MissionRound is what the missions read of a settled round.
type MissionRound struct {
	PlayerID, Game string
	Stake, Payout  float64
	// Multiple is the best return of one bet in the round, in multiples of that bet (a
	// ball, a hand, a spot on the layout), for rounds of several bets; else nil.
	Multiple *float64
	// Host is the casino it was played in when visiting, else "".
	Host string
}

// RoundMissionEvents are the missions one settled round counts toward.
func RoundMissionEvents(round MissionRound) []string {
	events := []string{"rounds"}
	info, known := games.Find(round.Game)
	if known && info.Kind == "slot" && round.Payout > round.Stake {
		events = append(events, "slot-wins")
	}
	multiple := 0.0
	if round.Multiple != nil {
		multiple = *round.Multiple
	}
	if round.Stake > 0 && round.Payout > 0 {
		multiple = max(multiple, round.Payout/round.Stake)
	}
	for _, m := range Missions {
		// Payouts round down to 0.0001: a hair under 5× is still the 5× the game showed.
		if m.Multiple > 0 && multiple >= m.Multiple-1e-6 {
			events = append(events, m.ID)
		}
	}
	if known && info.Live {
		events = append(events, "table-hands")
	}
	if round.Host != "" && round.Host != round.PlayerID {
		events = append(events, "visit")
	}
	return events
}

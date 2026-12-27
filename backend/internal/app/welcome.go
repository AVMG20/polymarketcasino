package app

import (
	"cmp"
	"encoding/json"
	"math"
	"slices"

	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// "While you were away". Every read of the owner's casino stores what the casino looked
// like (casino_profiles.last_seen). A read ten minutes or more later replays the floor
// from that snapshot tick by tick (the same seeded luck the cage ran on) and compares its
// income with what the cage gained: the difference is what a full cage turned away. The
// replay also finds the Whales that came by.

const (
	// A plain read refreshes the snapshot at most this often.
	lastSeenEveryMS = 60_000
	// The welcome card's hours go back at most this far, and list this many guests at most.
	welcomeHours   = 72
	welcomeNotable = 8
)

// snapshot is the casino as its owner last saw it.
type snapshot struct {
	At   int64   `json:"at"`
	Cage float64 `json:"cage"`
	// Visitors is the cage's visitors pot.
	Visitors float64  `json:"visitors"`
	Zones    []string `json:"zones"`
	// Games are the ones on the floor (put-away ones take no guests).
	Games         map[string]int             `json:"games"`
	Upgrades      map[string]int             `json:"upgrades"`
	Constructions []snapshotBuild            `json:"constructions"`
	RushUntil     *int64                     `json:"rushUntil"`
	Campaigns     []rules.RunningCampaignRef `json:"campaigns"`
	Rules         rules.HouseRules           `json:"rules"`
	// Specials are the ones standing on the floor.
	Specials []string `json:"specials"`
}

type snapshotBuild struct {
	rules.FinishedBuild
	ReadyAt int64 `json:"readyAt"`
}

func snapshotOf(c *Casino, state *rules.TycoonState) *snapshot {
	s := &snapshot{
		At: state.ServerNow, Cage: state.Cage.Stored, Visitors: state.Cage.Visitors, Zones: state.Zones, Games: rules.FloorGames(state.Games, state.StoredGames),
		Upgrades: state.Upgrades, Constructions: []snapshotBuild{}, RushUntil: state.RushUntil, Campaigns: state.Campaigns, Rules: c.Rules, Specials: rules.PlacedSpecials(state.Decor),
	}
	for _, b := range state.Constructions {
		s.Constructions = append(s.Constructions, snapshotBuild{rules.FinishedBuild{Kind: b.Kind, ID: b.ID, Level: b.Level}, b.ReadyAt})
	}
	slices.Sort(s.Specials)
	return s
}

// readSnapshot reads a stored snapshot; nil when there is none that makes sense. Only
// constructions still in the catalog count.
func readSnapshot(raw []byte) *snapshot {
	var s snapshot
	if json.Unmarshal(raw, &s) != nil || s.At == 0 || s.Games == nil || s.Upgrades == nil {
		return nil
	}
	s.Constructions = slices.DeleteFunc(s.Constructions, func(b snapshotBuild) bool { return !known(b.Kind, b.ID) })
	return &s
}

// follows is whether s still replays to next: only guest income came in since. A collect
// (the cage or the visitors pot went down), a rush, a campaign, a rule change or a build
// breaks the replay.
func (s *snapshot) follows(next *snapshot) bool {
	if next.Cage < s.Cage || next.Visitors < s.Visitors {
		return false
	}
	a, b := *s, *next
	a.At, a.Cage, a.Visitors = b.At, b.Cage, b.Visitors
	before, _ := json.Marshal(a)
	after, _ := json.Marshal(b)
	return string(before) == string(after)
}

// replay is the floor from the snapshot to `to` with no cage cap, constructions applied as
// they finished: the income, and every Whale that came by, oldest first.
func (s *snapshot) replay(seed uint32, to int64, tour *rules.LegacyState) (income float64, whales []rules.NotableGuest) {
	view := rules.FloorView{Zones: s.Zones, Games: s.Games, Upgrades: s.Upgrades, RushUntil: s.RushUntil, Campaigns: s.Campaigns, Rules: s.Rules, Specials: rules.SpecialBonusOf(s.Specials), Legacy: tour}
	at := s.At
	// A Whale whose stay spans a finished construction shows up in both stretches: merge on its id.
	run := func(until int64) {
		part := rules.RunFloor(&view, seed, at, until, rules.FloorRunOptions{Notable: true})
		income += part.Income
		for _, guest := range part.Notable {
			if i := slices.IndexFunc(whales, func(w rules.NotableGuest) bool { return w.ID == guest.ID }); i >= 0 {
				whales[i].Spent += guest.Spent
			} else {
				whales = append(whales, guest)
			}
		}
		at = until
	}
	for _, b := range s.finishedBy(to) {
		run(b.ReadyAt)
		switch b.Kind {
		case rules.KindZone:
			if view.Zones != nil && !slices.Contains(view.Zones, b.ID) {
				view.Zones = append(view.Zones, b.ID)
			}
		case rules.KindGame:
			view.Games[b.ID] = max(view.Games[b.ID], b.Level)
		default:
			view.Upgrades[b.ID] = max(view.Upgrades[b.ID], b.Level)
		}
	}
	run(to)
	slices.SortStableFunc(whales, byArrival)
	return income, whales
}

func byArrival(a, b rules.NotableGuest) int { return cmp.Compare(a.At, b.At) }

// finishedBy are the constructions that became ready between the snapshot and `to`, oldest first.
func (s *snapshot) finishedBy(to int64) []snapshotBuild {
	done := slices.DeleteFunc(slices.Clone(s.Constructions), func(b snapshotBuild) bool { return b.ReadyAt <= s.At || b.ReadyAt > to })
	slices.SortStableFunc(done, func(a, b snapshotBuild) int { return cmp.Compare(a.ReadyAt, b.ReadyAt) })
	return done
}

// noteVisit stores this read as the owner's last visit, and when welcome is asked for and
// the last one was long enough ago, says what happened since. c is as of now (finished
// builds applied and saved), state its view (cage accrued).
func (a *App) noteVisit(q *store.Conn, c *Casino, state *rules.TycoonState, welcome bool) (*rules.WelcomeBack, error) {
	now := state.ServerNow
	var raw []byte
	if _, err := q.Get(`SELECT last_seen FROM casino_profiles WHERE player_id = ?`, []any{c.PlayerID}, &raw); err != nil {
		return nil, err
	}
	last, next := readSnapshot(raw), snapshotOf(c, state)
	// Reads come often (polls, every action): skip the write while the last one is under a
	// minute old and still replays to now.
	if !welcome && last != nil && now-last.At < lastSeenEveryMS && last.follows(next) {
		return nil, nil
	}
	if _, err := q.Exec(`UPDATE casino_profiles SET last_seen_at = ?, last_seen = ? WHERE player_id = ?`, now, store.JSON[any]{V: next}, c.PlayerID); err != nil {
		return nil, err
	}
	if !welcome || last == nil || now-last.At < rules.WelcomeAfterMs {
		return nil, nil
	}

	gained := max(0, state.Cage.Stored-last.Cage)
	res := &rules.WelcomeBack{
		AwayMs: now - last.At, Earned: math.Floor(gained), Full: state.Cage.Stored >= state.Cage.Capacity-0.5, Stored: math.Floor(state.Cage.Stored), Capacity: state.Cage.Capacity,
		Finished: []rules.FinishedBuild{}, Visitors: rules.SeatedTotal(state.Floor.Visitors), Seats: state.Floor.Seats,
		VisitorCoins: money.Normalize(max(0, next.Visitors-last.Visitors)),
	}
	for _, b := range last.Constructions {
		running := slices.ContainsFunc(next.Constructions, func(n snapshotBuild) bool { return n.FinishedBuild == b.FinishedBuild })
		if b.ReadyAt <= now && !running {
			res.Finished = append(res.Finished, b.FinishedBuild)
		}
	}
	if first := rules.ActiveCampaign(last.Campaigns, last.At); first != nil && first.Until <= now {
		res.CampaignEnded = &first.ID
	}
	income, whales := last.replay(c.seed, now, c.Legacy)
	res.Lost = max(0, js.Round(income-gained))
	res.Whales = len(whales)
	slices.SortStableFunc(whales, func(a, b rules.NotableGuest) int { return cmp.Compare(b.Spent, a.Spent) })
	res.Notable = append([]rules.NotableGuest{}, whales[:min(len(whales), welcomeNotable)]...)
	slices.SortStableFunc(res.Notable, byArrival)
	var err error
	res.Hours, err = a.historyHours(q, c.PlayerID, max(last.At, now-(welcomeHours-1)*hourMS), now)
	return res, err
}

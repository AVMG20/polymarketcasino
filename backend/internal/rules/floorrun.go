package rules

import (
	"math"
	"slices"
	"strconv"

	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
)

// HourPiece is an hour's share of a stretch of floor time (what the history table adds up).
type HourPiece struct {
	// At is the start of the hour.
	At int64
	// GuestHours per tier: seated guests × the hours covered. Ms is how much of the hour is covered.
	GuestHours VisitorCounts
	Ms         int64
	// Income is the coins earned before the cage cap, Lost what a full cage had no room for.
	Income, Lost float64
}

// Cage is what a run fills.
type Cage struct{ Stored, Capacity float64 }

// FloorRunOptions says what a run keeps track of.
type FloorRunOptions struct {
	// Cage fills up to its capacity; nil: no cage, nothing is lost.
	Cage           *Cage
	Hours, Notable bool
	// StopWhenFull ends the run once the cage is full (a read that only needs the cage).
	StopWhenFull bool
}

// FloorRun is what a stretch of floor time brought.
type FloorRun struct {
	// Income is the coins earned (before the cage cap), Stored what is in the cage after, Lost what it had no room for.
	Income, Stored, Lost float64
	// Hours, oldest first (with Hours); Notable, one entry a Whale visit, oldest first (with Notable).
	Hours   []HourPiece
	Notable []NotableGuest
}

// RunFloor runs the floor from `from` to `to` at one build and one set of rules, split
// where a rush or campaign ends and at every tick. Additive: any split point gives the
// same income. Build changes are the caller's: run up to each.
func RunFloor(v *FloorView, seed uint32, from, to int64, options FloorRunOptions) FloorRun {
	run := FloorRun{Notable: []NotableGuest{}}
	stored, capacity := 0.0, math.Inf(1)
	if options.Cage != nil {
		run.Stored = options.Cage.Stored
		stored, capacity = js.Round(options.Cage.Stored*money.Units), js.Round(options.Cage.Capacity*money.Units)
	}
	if to <= from {
		return run
	}
	cuts := []int64{from, to}
	cut := func(at int64) {
		if at > from && at < to {
			cuts = append(cuts, at)
		}
	}
	if v.RushUntil != nil {
		cut(*v.RushUntil)
	}
	for _, c := range v.Campaigns {
		cut(c.Until)
	}
	slices.Sort(cuts)

	income, lost := 0.0, 0.0
	visits := map[string]int{}
stretches:
	for c := range len(cuts) - 1 {
		end := cuts[c+1]
		p := prepare(v, cuts[c])
		for t := cuts[c]; t < end; {
			tick := t / TickMs
			start := tick * TickMs
			next := min(end, start+TickMs)
			r := p.roll(seed, tick)
			// Whole units a tick, and floor(units × elapsed) for part of one.
			units := math.Floor(float64(r.rate*money.Units*TickMs/hourMs) + 1e-6)
			earned := math.Floor(units*float64(next-start)/TickMs) - math.Floor(units*float64(t-start)/TickMs)
			gained := min(earned, max(0, capacity-stored))
			stored += gained
			income += earned
			lost += earned - gained
			hours := float64(next-t) / hourMs
			if options.Hours {
				at := t / hourMs * hourMs
				if n := len(run.Hours); n == 0 || run.Hours[n-1].At != at {
					run.Hours = append(run.Hours, HourPiece{At: at})
				}
				hour := &run.Hours[len(run.Hours)-1]
				hour.GuestHours.Add(countsOf(r.visitors), hours)
				hour.Ms += next - t
				hour.Income += earned / money.Units
				hour.Lost += (earned - gained) / money.Units
			}
			if options.Notable {
				for _, w := range r.whales {
					id := strconv.FormatInt(w.arrival, 10) + ":" + strconv.Itoa(w.index)
					i, seen := visits[id]
					if !seen {
						i = len(run.Notable)
						visits[id] = i
						run.Notable = append(run.Notable, NotableGuest{ID: id, At: w.arrival * TickMs, Until: (w.arrival + int64(w.stay)) * TickMs, Tier: "whale"})
					}
					run.Notable[i].Spent += w.spend * float64(next-t) / hourMs
				}
			}
			t = next
			if options.StopWhenFull && stored >= capacity {
				break stretches
			}
		}
	}
	for i := range run.Hours {
		hour := &run.Hours[i]
		hour.Income, hour.Lost = money.Normalize(hour.Income), money.Normalize(hour.Lost)
	}
	for i := range run.Notable {
		run.Notable[i].Spent = math.Floor(run.Notable[i].Spent)
	}
	slices.SortStableFunc(run.Notable, func(a, b NotableGuest) int { return int(a.At - b.At) })
	run.Income, run.Stored, run.Lost = income/money.Units, stored/money.Units, lost/money.Units
	return run
}

// HistoryHour is one hour of the floor's history.
type HistoryHour struct {
	At int64 `json:"at"`
	// Visitors is the average seated guests over the hour.
	Visitors VisitorCounts `json:"visitors"`
	// Income is the coins earned (before the cage cap), Lost what the full cage had no room for.
	Income float64 `json:"income"`
	Lost   float64 `json:"lost"`
}

// HistoryResponse is GET /api/tycoon/history. Range is 24h or 3d.
type HistoryResponse struct {
	Range string        `json:"range"`
	Hours []HistoryHour `json:"hours"`
}

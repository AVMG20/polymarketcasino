package rules

import (
	"time"
	_ "time/tzdata" // the image has no zoneinfo
)

const (
	// CoinsPerGem: one gem converts into this many coins. One-way.
	CoinsPerGem = 1_000
	// ConvertMinGems and ConvertMaxGems bound one conversion (the hub caps a pile at 100).
	ConvertMinGems = 1
	ConvertMaxGems = 100
)

// Missions, hearts and the stats days follow the Amsterdam calendar.
var amsterdam = func() *time.Location {
	loc, err := time.LoadLocation("Europe/Amsterdam")
	if err != nil {
		panic(err)
	}
	return loc
}()

// AmsterdamDay is the calendar day (YYYY-MM-DD) in Amsterdam at `at`.
func AmsterdamDay(at int64) string {
	return time.UnixMilli(at).In(amsterdam).Format(time.DateOnly)
}

// AddDays is the calendar day `days` after day (YYYY-MM-DD; negative goes back).
func AddDays(day string, days int) string {
	at, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return at.AddDate(0, 0, days).Format(time.DateOnly)
}

// AmsterdamDayStart is the instant the Amsterdam day (YYYY-MM-DD) starts.
func AmsterdamDayStart(day string) int64 {
	at, err := time.ParseInLocation(time.DateOnly, day, amsterdam)
	if err != nil {
		return 0
	}
	return at.UnixMilli()
}

// NextAmsterdamMidnight is the instant the next Amsterdam day starts, after `at`.
func NextAmsterdamMidnight(at int64) int64 {
	return AmsterdamDayStart(AddDays(AmsterdamDay(at), 1))
}

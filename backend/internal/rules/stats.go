package rules

import "slices"

// StatsRanges are the ranges of the player stats page.
var StatsRanges = []string{"7d", "30d", "90d", "all"}

// RangeDays is how many Amsterdam days a range covers, today included ("all": since the first ledger row).
var RangeDays = map[string]int{"7d": 7, "30d": 30, "90d": 90}

// FlowCategories are the ledger categories that move coins without a game. They are
// listed apart and never count toward wagered, paid out or return.
var FlowCategories = []string{"allowance", "convert", "cage", "rakeback", "mission"}

func IsStatsRange(value string) bool { return slices.Contains(StatsRanges, value) }

// RoundTotals adds up settled rounds. A stake is coins and chips; every payout is chips.
type RoundTotals struct {
	Rounds       int     `json:"rounds"`
	Wagered      float64 `json:"wagered"`
	WageredCoins float64 `json:"wageredCoins"`
	WageredChips float64 `json:"wageredChips"`
	PaidOut      float64 `json:"paidOut"`
	Net          float64 `json:"net"` // paidOut − wagered
	// ReturnRate is paidOut ÷ wagered; nil when nothing was wagered.
	ReturnRate *float64 `json:"returnRate"`
	// BiggestWin is the largest single-round profit, 0 when no round won.
	BiggestWin float64 `json:"biggestWin"`
}

type GameStats struct {
	RoundTotals
	Game string `json:"game"`
	Name string `json:"name"`
}

type StatsDay struct {
	Day     string  `json:"day"` // Amsterdam day, YYYY-MM-DD
	Rounds  int     `json:"rounds"`
	Wagered float64 `json:"wagered"`
	PaidOut float64 `json:"paidOut"`
	Net     float64 `json:"net"`
	// Balance is the player's coins at the end of the day.
	Balance float64 `json:"balance"`
}

type StatsFlow struct {
	Category string  `json:"category"`
	Count    int     `json:"count"`
	Amount   float64 `json:"amount"`
}

type StatsSummary struct {
	RoundTotals
	// BiggestWinGame and BiggestWinDay say where the biggest win was, when there was one.
	BiggestWinGame *string `json:"biggestWinGame"`
	BiggestWinDay  *string `json:"biggestWinDay"`
}

// PlayerStats is GET /api/me/stats.
type PlayerStats struct {
	Range string `json:"range"`
	// Game is the one the summary and days are narrowed to, or nil for every game.
	Game *string `json:"game"`
	// From and To are the first and last Amsterdam day covered.
	From    string       `json:"from"`
	To      string       `json:"to"`
	Summary StatsSummary `json:"summary"`
	Games   []GameStats  `json:"games"`
	Days    []StatsDay   `json:"days"`
	Flows   []StatsFlow  `json:"flows"`
	Balance struct {
		Start float64 `json:"start"`
		End   float64 `json:"end"`
	} `json:"balance"`
}

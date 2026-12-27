package rules

import "slices"

// LeaderboardSize is how many casinos the leaderboard lists.
const LeaderboardSize = 50

// CasinoTier is the furthest zone a casino owns (its tier badge).
func CasinoTier(zones []string) string {
	tier := "backroom"
	for _, zone := range Zones {
		if slices.Contains(zones, zone.ID) {
			tier = zone.ID
		}
	}
	return tier
}

// ZonesInOrder are the zones owned, in catalog order.
func ZonesInOrder(owned []string) []string {
	zones := []string{}
	for _, zone := range Zones {
		if slices.Contains(owned, zone.ID) {
			zones = append(zones, zone.ID)
		}
	}
	return zones
}

// CasinoOwner is who owns a casino, as other players see them.
type CasinoOwner struct {
	ID     string     `json:"id"`
	Name   string     `json:"name"`
	Image  *string    `json:"image"`
	Avatar AvatarLook `json:"avatar"`
}

// LeaderboardEntry is one row of the leaderboard; Rank 1 is the most valuable casino.
type LeaderboardEntry struct {
	Rank  int         `json:"rank"`
	Owner CasinoOwner `json:"owner"`
	// Value is the casino value in chips, casinos sold on the World Tour included.
	Value    float64  `json:"value"`
	City     string   `json:"city"`
	Sold     int      `json:"sold"`
	Tier     string   `json:"tier"`
	Zones    []string `json:"zones"`
	Games    int      `json:"games"` // built
	Progress float64  `json:"progress"`
	Likes    int      `json:"likes"`
}

// LeaderboardResponse is GET /api/tycoon/leaderboard: the top casinos and the player's own
// row (nil without a casino). RankedAt is when the ranking was made.
type LeaderboardResponse struct {
	Entries  []LeaderboardEntry `json:"entries"`
	Me       *LeaderboardEntry  `json:"me"`
	Total    int                `json:"total"`
	RankedAt int64              `json:"rankedAt"`
}

// VisitFloor is the part of FloorNow a visitor may see (the owner's income stays private).
type VisitFloor struct {
	Visitors   VisitorCounts `json:"visitors"`
	Seats      int           `json:"seats"`
	TurnedAway int           `json:"turnedAway"`
}

// CasinoVisit is what anyone may see of a casino: no balances, no gem purchases, and of
// the constructions only the games being built for the first time (they take floor space).
type CasinoVisit struct {
	ServerNow int64       `json:"serverNow"`
	Owner     CasinoOwner `json:"owner"`
	Rank      *int        `json:"rank"`
	Value     float64     `json:"value"`
	City      string      `json:"city"`
	Sold      int         `json:"sold"`
	Tier      string      `json:"tier"`
	Zones     []string    `json:"zones"`
	// Games built and standing on the floor, and their level; put-away ones are private.
	Games       map[string]int    `json:"games"`
	Golden      []string          `json:"golden"`
	Level       int               `json:"level"`
	Look        int               `json:"look"`
	Placements  map[string]Tile   `json:"placements"`
	Building    []string          `json:"building"`
	Decorations []OwnedDecor      `json:"decorations"`
	Skins       map[string]string `json:"skins"`
	Visitors    float64           `json:"visitors"`
	Seats       int               `json:"seats"`
	Queue       int               `json:"queue"`
	Floor       VisitFloor        `json:"floor"`
	Campaign    *string           `json:"campaign"`
	Likes       int               `json:"likes"`
	LikedToday  bool              `json:"likedToday"`
}

// LikeResponse: Liked says this request left the heart (false: one was already left today).
type LikeResponse struct {
	Likes int  `json:"likes"`
	Liked bool `json:"liked"`
}

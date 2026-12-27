package tablerules

import (
	"slices"

	"polynuxcasino/internal/money"
)

// Casino Hold'em: five-card evaluation (best five of seven), the two paytables,
// dealer qualification and the settlement of one seat. Seats play the dealer, never
// each other.

// The spots of a hold'em seat.
const (
	ChAnte = "ante"
	ChAA   = "aa"
)

// ChCallMultiplier: the call is twice the ante.
const ChCallMultiplier = 2

// ChCategory ranks a five-card hand; a higher one wins.
type ChCategory int

const (
	ChHighCard ChCategory = iota + 1
	ChPair
	ChTwoPair
	ChThreeOfAKind
	ChStraight
	ChFlush
	ChFullHouse
	ChFourOfAKind
	ChStraightFlush
	ChRoyalFlush
)

// ChHand is a five-card hand's worth.
type ChHand struct {
	Category ChCategory
	// Tiebreak is the rank values that separate two hands of a category, best first (zeroes at the end).
	Tiebreak [5]int
	Label    string
}

var (
	rankNames   = [...]string{"Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"}
	rankPlurals = [...]string{"Twos", "Threes", "Fours", "Fives", "Sixes", "Sevens", "Eights", "Nines", "Tens", "Jacks", "Queens", "Kings", "Aces"}
)

func rankName(v int) string   { return rankNames[v-2] }
func rankPlural(v int) string { return rankPlurals[v-2] }

func evaluateFive(cards [5]Face) ChHand {
	var values [5]int
	flush := true
	for i, c := range cards {
		values[i] = highValue(c.Rank)
		flush = flush && c.Suit == cards[0].Suit
	}
	slices.SortFunc(values[:], func(a, b int) int { return b - a })

	// The ranks by count, then rank: exactly the tiebreak order of every paired hand.
	type group struct{ rank, count int }
	groups := make([]group, 0, 5)
	for i, v := range values {
		if i > 0 && v == values[i-1] {
			groups[len(groups)-1].count++
		} else {
			groups = append(groups, group{v, 1})
		}
	}
	slices.SortStableFunc(groups, func(a, b group) int { return b.count - a.count })
	var ordered [5]int
	for i, g := range groups {
		ordered[i] = g.rank
	}

	high := 0
	if len(groups) == 5 {
		if values[0]-values[4] == 4 {
			high = values[0]
		} else if values[0] == 14 && values[1] == 5 {
			// The wheel: the ace plays low, and it is the weakest straight.
			high = 5
		}
	}
	first, second := groups[0].count, 0
	if len(groups) > 1 {
		second = groups[1].count
	}
	switch {
	case flush && high == 14:
		return ChHand{ChRoyalFlush, [5]int{14}, "Royal flush"}
	case flush && high > 0:
		return ChHand{ChStraightFlush, [5]int{high}, "Straight flush, " + rankName(high) + " high"}
	case first == 4:
		return ChHand{ChFourOfAKind, ordered, "Four " + rankPlural(ordered[0])}
	case first == 3 && second == 2:
		return ChHand{ChFullHouse, ordered, rankPlural(ordered[0]) + " full of " + rankPlural(ordered[1])}
	case flush:
		return ChHand{ChFlush, values, "Flush, " + rankName(values[0]) + " high"}
	case high > 0:
		return ChHand{ChStraight, [5]int{high}, "Straight, " + rankName(high) + " high"}
	case first == 3:
		return ChHand{ChThreeOfAKind, ordered, "Three " + rankPlural(ordered[0])}
	case first == 2 && second == 2:
		return ChHand{ChTwoPair, ordered, rankPlural(ordered[0]) + " and " + rankPlural(ordered[1])}
	case first == 2:
		return ChHand{ChPair, ordered, "Pair of " + rankPlural(ordered[0])}
	}
	return ChHand{ChHighCard, values, rankName(values[0]) + " high"}
}

// Compare is positive when h beats other, negative when it loses, 0 on a tie.
func (h ChHand) Compare(other ChHand) int {
	if h.Category != other.Category {
		return int(h.Category - other.Category)
	}
	return slices.Compare(h.Tiebreak[:], other.Tiebreak[:])
}

// ChBest is the best five-card hand from the seven of a seat and the board (or from five).
func ChBest(cards []Face) ChHand {
	if len(cards) == 5 {
		return evaluateFive([5]Face(cards))
	}
	var best ChHand
	for a := range cards {
		for b := a + 1; b < len(cards); b++ {
			var five [5]Face
			n := 0
			for i, c := range cards {
				if i != a && i != b {
					five[n] = c
					n++
				}
			}
			if hand := evaluateFive(five); best.Category == 0 || hand.Compare(best) > 0 {
				best = hand
			}
		}
	}
	return best
}

// antePays is what the ante pays on the player's own hand when the seat wins.
func (h ChHand) antePays() float64 {
	switch h.Category {
	case ChRoyalFlush:
		return 100
	case ChStraightFlush:
		return 20
	case ChFourOfAKind:
		return 10
	case ChFullHouse:
		return 3
	case ChFlush:
		return 2
	}
	return 1
}

// aaPays is the AA bonus, which reads the two hole cards and the flop: a pair of aces or better.
func (h ChHand) aaPays() float64 {
	switch h.Category {
	case ChRoyalFlush:
		return 100
	case ChStraightFlush:
		return 50
	case ChFourOfAKind:
		return 40
	case ChFullHouse:
		return 30
	case ChFlush:
		return 20
	case ChStraight, ChThreeOfAKind, ChTwoPair:
		return 7
	case ChPair:
		if h.Tiebreak[0] == 14 {
			return 7
		}
	}
	return 0
}

// DealerQualifies: the dealer plays with a pair of fours or better.
func (h ChHand) DealerQualifies() bool {
	return h.Category > ChPair || h.Category == ChPair && h.Tiebreak[0] >= 4
}

// The outcomes of a hold'em seat.
const (
	ChWin    = "win"
	ChLose   = "lose"
	ChPush   = "push"
	ChFolded = "folded"
)

// ChBets is what a seat put up.
type ChBets struct{ Ante, Call, AA float64 }

// ChResolution is how a seat came out.
type ChResolution struct {
	Outcome string
	// AAMultiplier is 0 when the bonus lost or was not bet; AAReturn is what it returned, stake included.
	AAMultiplier, AAReturn float64
	Staked, Payout, Net    float64
}

// ChResolve settles one seat against the dealer. player is nil for a folded seat: it
// loses the ante (and has no call) but still collects its AA bonus, which was decided
// on the flop (aa, nil when not bet). A dealer who doesn't qualify pays the ante by
// the paytable and pushes the call.
func ChResolve(bets ChBets, player *ChHand, dealer ChHand, aa *ChHand) ChResolution {
	r := ChResolution{Staked: money.Sum(bets.Ante, bets.Call, bets.AA)}
	if bets.AA > 0 && aa != nil {
		if r.AAMultiplier = aa.aaPays(); r.AAMultiplier > 0 {
			r.AAReturn = money.PayFor(bets.AA, 1+r.AAMultiplier)
		}
	}
	legs := 0.0
	if player == nil {
		r.Outcome = ChFolded
	} else {
		ante := money.PayFor(bets.Ante, 1+player.antePays())
		verdict := player.Compare(dealer)
		switch {
		case !dealer.DealerQualifies():
			r.Outcome, legs = ChWin, money.Sum(ante, bets.Call)
		case verdict > 0:
			r.Outcome, legs = ChWin, money.Sum(ante, money.PayFor(bets.Call, 2))
		case verdict == 0:
			r.Outcome, legs = ChPush, money.Sum(bets.Ante, bets.Call)
		default:
			r.Outcome = ChLose
		}
	}
	r.Payout = money.Sum(legs, r.AAReturn)
	r.Net = money.Normalize(r.Payout - r.Staked)
	return r
}

// ChSeat is a hold'em seat as the table shows it.
type ChSeat struct {
	// PendingAnte and PendingAA are the chips on the layout during betting; staked when betting closes.
	PendingAnte float64      `json:"pendingAnte"`
	PendingAA   float64      `json:"pendingAa"`
	Chips       []PlacedChip `json:"chips"`
	Ante        float64      `json:"ante"`
	AA          float64      `json:"aa"`
	Call        float64      `json:"call"`
	LastAnte    float64      `json:"lastAnte"`
	LastAA      float64      `json:"lastAa"`
	// Cards are face down to everyone but the seat itself until the showdown.
	Cards []Card `json:"cards"`
	// Decision is "call" or "fold", nil until made.
	Decision     *string  `json:"decision"`
	HandLabel    *string  `json:"handLabel"`
	Outcome      *string  `json:"outcome"`
	Net          *float64 `json:"net"`
	AALabel      *string  `json:"aaLabel"`
	AAMultiplier *float64 `json:"aaMultiplier"`
}

// ChDealer is the dealer as the table shows them: face down until the showdown.
type ChDealer struct {
	Cards     []Card  `json:"cards"`
	Label     *string `json:"label"`
	Qualified *bool   `json:"qualified"`
}

// ChShared is the table-wide half of a hold'em snapshot.
type ChShared struct {
	Board  []Card   `json:"board"`
	Dealer ChDealer `json:"dealer"`
}

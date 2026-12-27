package tablerules

import (
	"slices"

	"polynuxcasino/internal/money"
)

// Three card poker. Three-card ranking is not five-card ranking: a straight beats a
// flush, because three cards make fewer straights.

// The spots of a three card poker seat.
const (
	TcpAnte     = "ante"
	TcpPairPlus = "pairPlus"
)

// TcpCategory names a three-card hand.
type TcpCategory string

const (
	TcpHighCard      TcpCategory = "highCard"
	TcpPair          TcpCategory = "pair"
	TcpFlush         TcpCategory = "flush"
	TcpStraight      TcpCategory = "straight"
	TcpTrips         TcpCategory = "trips"
	TcpStraightFlush TcpCategory = "straightFlush"
)

// tcpRanking is weakest first.
var tcpRanking = [...]TcpCategory{TcpHighCard, TcpPair, TcpFlush, TcpStraight, TcpTrips, TcpStraightFlush}

// TcpHand is a three-card hand's worth. As JSON it is what the table shows of it.
type TcpHand struct {
	Category TcpCategory `json:"category"`
	Label    string      `json:"label"`
	// values break ties, most significant first (zeroes at the end).
	values [3]int
}

// TcpEvaluate ranks three cards.
func TcpEvaluate(cards []Card) TcpHand {
	var v [3]int
	for i := range v {
		v[i] = highValue(cards[i].Rank)
	}
	slices.SortFunc(v[:], func(a, b int) int { return b - a })
	high, mid, low := v[0], v[1], v[2]
	flush := cards[0].Suit == cards[1].Suit && cards[1].Suit == cards[2].Suit
	run := 0
	if high-mid == 1 && mid-low == 1 {
		run = high
	} else if high == 14 && mid == 3 && low == 2 {
		// A-2-3 is the lowest straight.
		run = 3
	}
	switch {
	case run > 0 && flush:
		return TcpHand{TcpStraightFlush, "Straight flush, " + rankName(run) + " high", [3]int{run}}
	case high == low:
		return TcpHand{TcpTrips, "Three " + rankPlural(high), [3]int{high}}
	case run > 0:
		return TcpHand{TcpStraight, "Straight, " + rankName(run) + " high", [3]int{run}}
	case flush:
		return TcpHand{TcpFlush, "Flush, " + rankName(high) + " high", v}
	case high == mid:
		return TcpHand{TcpPair, "Pair of " + rankPlural(high), [3]int{high, low}}
	case mid == low:
		return TcpHand{TcpPair, "Pair of " + rankPlural(mid), [3]int{mid, high}}
	}
	return TcpHand{TcpHighCard, rankName(high) + " high", v}
}

// Compare is positive when h beats other, negative when it loses, 0 on a tie.
func (h TcpHand) Compare(other TcpHand) int {
	if h.Category != other.Category {
		return slices.Index(tcpRanking[:], h.Category) - slices.Index(tcpRanking[:], other.Category)
	}
	return slices.Compare(h.values[:], other.values[:])
}

// DealerQualifies: the dealer plays with queen high or better.
func (h TcpHand) DealerQualifies() bool {
	return h.Category != TcpHighCard || h.values[0] >= highValue("Q")
}

// pairPlusPays and anteBonusPays are paid on top of the stake; 0 is a loss.
func (h TcpHand) pairPlusPays() float64 {
	switch h.Category {
	case TcpStraightFlush:
		return 40
	case TcpTrips:
		return 30
	case TcpStraight:
		return 6
	case TcpFlush:
		return 4
	case TcpPair:
		return 1
	}
	return 0
}

func (h TcpHand) anteBonusPays() float64 {
	switch h.Category {
	case TcpStraightFlush:
		return 8
	case TcpTrips:
		return 5
	case TcpStraight:
		return 1
	}
	return 0
}

// How a leg of a three card poker seat came out.
const (
	TcpWin  = "win"
	TcpLose = "lose"
	TcpPush = "push"
	TcpFold = "fold"
	TcpNone = "none"
)

// TcpResult is how a seat came out, as the table shows it.
type TcpResult struct {
	Net             float64 `json:"net"`
	DealerQualified bool    `json:"dealerQualified"`
	Ante            string  `json:"ante"`
	Play            string  `json:"play"`
	AnteBonus       float64 `json:"anteBonus"`
	// PairPlus is what the pair plus returned, stake included.
	PairPlus float64 `json:"pairPlus"`
	Staked   float64 `json:"-"`
	Payout   float64 `json:"-"`
}

// TcpResolve settles one seat against the dealer. Pair plus never looks at the
// dealer, so it pays a folded seat too. The ante bonus rides on the ante, so folding
// loses it. A dealer who doesn't qualify pays the ante even money and pushes the play.
func TcpResolve(ante, pairPlus float64, played bool, player, dealer TcpHand) TcpResult {
	r := TcpResult{DealerQualified: dealer.DealerQualifies()}
	if pays := player.pairPlusPays(); pairPlus > 0 && pays > 0 {
		r.PairPlus = money.PayFor(pairPlus, 1+pays)
	}
	if !played {
		r.Ante, r.Play = TcpFold, TcpNone
		r.Staked, r.Payout = money.Sum(ante, pairPlus), r.PairPlus
		r.Net = money.Normalize(r.Payout - r.Staked)
		return r
	}
	r.AnteBonus = money.PayFor(ante, player.anteBonusPays())
	verdict := player.Compare(dealer)
	legs := 0.0
	switch {
	case !r.DealerQualified:
		r.Ante, r.Play, legs = TcpWin, TcpPush, money.PayFor(ante, 3)
	case verdict > 0:
		r.Ante, r.Play, legs = TcpWin, TcpWin, money.PayFor(ante, 4)
	case verdict == 0:
		r.Ante, r.Play, legs = TcpPush, TcpPush, money.PayFor(ante, 2)
	default:
		r.Ante, r.Play = TcpLose, TcpLose
	}
	r.Staked = money.Sum(ante, ante, pairPlus)
	r.Payout = money.Sum(legs, r.AnteBonus, r.PairPlus)
	r.Net = money.Normalize(r.Payout - r.Staked)
	return r
}

// TcpSeat is a three card poker seat as the table shows it.
type TcpSeat struct {
	// PendingAnte and PendingPairPlus are the chips on the layout during betting; staked when betting closes.
	PendingAnte     float64      `json:"pendingAnte"`
	PendingPairPlus float64      `json:"pendingPairPlus"`
	Chips           []PlacedChip `json:"chips"`
	Ante            float64      `json:"ante"`
	PairPlus        float64      `json:"pairPlus"`
	Play            float64      `json:"play"`
	LastAnte        float64      `json:"lastAnte"`
	LastPairPlus    float64      `json:"lastPairPlus"`
	// Cards are face down to everyone but the seat itself until the showdown.
	Cards []Card   `json:"cards"`
	Hand  *TcpHand `json:"hand"`
	// Decision is "play" or "fold", nil until made.
	Decision *string    `json:"decision"`
	Result   *TcpResult `json:"result"`
}

// TcpDealer is the dealer as the table shows them: face down until the showdown.
type TcpDealer struct {
	Cards     []Card   `json:"cards"`
	Hand      *TcpHand `json:"hand"`
	Qualified *bool    `json:"qualified"`
}

// TcpShared is the table-wide half of a three card poker snapshot.
type TcpShared struct {
	Dealer TcpDealer `json:"dealer"`
}

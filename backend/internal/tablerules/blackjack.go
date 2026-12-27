package tablerules

import "polynuxcasino/internal/money"

// Live blackjack: six decks, the dealer stands on all 17s, blackjack pays 3:2,
// double on any two cards (also after a split), split to four hands, split aces take
// one card each, late surrender on the first two cards, insurance 2:1.
const (
	BjDecks         = 6
	BjPenetration   = 0.75
	BjSeats         = 5
	bjMaxHands      = 4
	BjInsurancePays = 2
)

// The spots of a blackjack seat. Side bets ride on a main bet.
const (
	BjMain               = "main"
	BjPerfectPairs       = "perfectPairs"
	BjTwentyOnePlusThree = "twentyOnePlusThree"
)

// BjSides is one amount per side bet.
type BjSides struct {
	PerfectPairs       float64 `json:"perfectPairs"`
	TwentyOnePlusThree float64 `json:"twentyOnePlusThree"`
}

// Total is both side bets together.
func (s BjSides) Total() float64 { return s.PerfectPairs + s.TwentyOnePlusThree }

// BjHandStatus is where a hand stands.
type BjHandStatus string

const (
	BjPlaying     BjHandStatus = "playing"
	BjStood       BjHandStatus = "stood"
	BjBusted      BjHandStatus = "busted"
	BjBlackjack   BjHandStatus = "blackjack"
	BjSurrendered BjHandStatus = "surrendered"
	BjWon         BjHandStatus = "won"
	BjLost        BjHandStatus = "lost"
	BjPush        BjHandStatus = "push"
)

// BjHand is one hand of a seat.
type BjHand struct {
	ID        string       `json:"id"`
	Cards     []Card       `json:"cards"`
	Bet       float64      `json:"bet"`
	Status    BjHandStatus `json:"status"`
	Doubled   bool         `json:"doubled"`
	FromSplit bool         `json:"fromSplit"`
	// Score is the best total of the face-up cards. Filled in for a snapshot only.
	Score int  `json:"score"`
	Soft  bool `json:"soft"`
	// Payout is returned once settled, stake included.
	Payout *float64 `json:"payout,omitempty"`
	Net    *float64 `json:"net,omitempty"`
}

// BjValue is a rank's value, an ace counting 11.
func BjValue(r Rank) int {
	if r == Ace {
		return 11
	}
	return min(10, highValue(r))
}

// BjScore is the best total of the face-up cards, and whether an ace still counts 11.
func BjScore(cards []Card) (total int, soft bool) {
	aces := 0
	for _, c := range cards {
		if c.Rank == "" || c.Hidden {
			continue
		}
		if c.Rank == Ace {
			aces++
		}
		total += BjValue(c.Rank)
	}
	for total > 21 && aces > 0 {
		total -= 10
		aces--
	}
	return total, aces > 0
}

// turned is the cards with every one face up.
func turned(cards []Card) []Card {
	out := make([]Card, len(cards))
	for i, c := range cards {
		c.Hidden = false
		out[i] = c
	}
	return out
}

// IsBlackjack is a two-card 21 that did not come from a split.
func (h *BjHand) IsBlackjack() bool {
	total, _ := BjScore(h.Cards)
	return !h.FromSplit && len(h.Cards) == 2 && total == 21
}

// CanDouble is whether the hand may double now.
func (h *BjHand) CanDouble() bool {
	return h.Status == BjPlaying && !h.Doubled && len(h.Cards) == 2
}

// CanSplit is whether the hand may split now, at a seat that holds hands hands.
func (h *BjHand) CanSplit(hands int) bool {
	if h.Status != BjPlaying || len(h.Cards) != 2 || hands >= bjMaxHands {
		return false
	}
	a, b := h.Cards[0].Rank, h.Cards[1].Rank
	// Split aces take one card and stand, so a split ace never gets here playing;
	// the check keeps resplitting aces off even if that changes.
	return BjValue(a) == BjValue(b) && !(h.FromSplit && a == Ace && b == Ace)
}

// CanSurrender is whether the hand may surrender now, at a seat that holds hands hands.
func (h *BjHand) CanSurrender(hands int) bool {
	return h.Status == BjPlaying && len(h.Cards) == 2 && !h.FromSplit && hands == 1
}

// Stake is what the hand put up: its bet, twice over once doubled.
func (h *BjHand) Stake() float64 {
	if h.Doubled {
		return money.Sum(h.Bet, h.Bet)
	}
	return h.Bet
}

// BjDealerHits: the dealer draws to 16 and stands on every 17, soft ones too.
func BjDealerHits(cards []Card) bool {
	total, _ := BjScore(cards)
	return total < 17
}

// BjDealerHasBlackjack looks under the hole card too.
func BjDealerHasBlackjack(cards []Card) bool {
	if len(cards) != 2 {
		return false
	}
	total, _ := BjScore(turned(cards))
	return total == 21
}

// Settle works the hand out against the dealer's final cards: its closing status and
// what comes back, stake included, rounded down to 0.0001 coin.
func (h *BjHand) Settle(dealer []Card) (status BjHandStatus, payout float64) {
	staked := h.Stake()
	if h.Status == BjSurrendered {
		return BjSurrendered, money.PayFor(staked, 0.5)
	}
	player, _ := BjScore(h.Cards)
	if player > 21 {
		return BjBusted, 0
	}
	dealerBj := BjDealerHasBlackjack(dealer)
	if h.IsBlackjack() {
		if dealerBj {
			return BjPush, staked
		}
		return BjBlackjack, money.PayFor(staked, 2.5)
	}
	if dealerBj {
		return BjLost, 0
	}
	total, _ := BjScore(turned(dealer))
	switch {
	case total > 21 || player > total:
		return BjWon, money.PayFor(staked, 2)
	case player == total:
		return BjPush, staked
	}
	return BjLost, 0
}

// BjInsuranceCost is half the bet, rounded down to 0.0001 coin.
func BjInsuranceCost(bet float64) float64 { return money.PayFor(bet, 0.5) }

// BjSideResult is how one side bet came out.
type BjSideResult struct {
	Key   string  `json:"key"`
	Stake float64 `json:"stake"`
	// Label is the winning combination, nil when the bet lost.
	Label *string `json:"label"`
	// Multiplier is paid on top of the returned stake.
	Multiplier float64 `json:"multiplier"`
	// Payout is stake plus winnings, zero on a loss.
	Payout float64 `json:"payout"`
}

// Name is the side bet as the table announces it.
func (r BjSideResult) Name() string {
	if r.Key == BjPerfectPairs {
		return "Perfect Pairs"
	}
	return "21+3"
}

// sidePay is a winning combination; the zero value is a loss.
type sidePay struct {
	label      string
	multiplier float64
}

func perfectPairs(a, b Card) sidePay {
	switch {
	case a.Rank != b.Rank:
		return sidePay{}
	case a.Suit == b.Suit:
		return sidePay{"Perfect pair", 25}
	case a.Suit.red() == b.Suit.red():
		return sidePay{"Coloured pair", 12}
	}
	return sidePay{"Mixed pair", 6}
}

func isRun(a, b, c int) bool {
	low, high := min(a, b, c), max(a, b, c)
	return high-low == 2 && a != b && b != c && a != c
}

// isStraight: the ace plays at both ends, so A-2-3 and Q-K-A are both straights.
func isStraight(a, b, c Rank) bool {
	low := func(r Rank) int {
		if r == Ace {
			return 1
		}
		return highValue(r)
	}
	return isRun(low(a), low(b), low(c)) || isRun(highValue(a), highValue(b), highValue(c))
}

func twentyOnePlusThree(a, b, up Card) sidePay {
	flush := a.Suit == b.Suit && b.Suit == up.Suit
	trips := a.Rank == b.Rank && b.Rank == up.Rank
	straight := isStraight(a.Rank, b.Rank, up.Rank)
	switch {
	case trips && flush:
		return sidePay{"Suited trips", 100}
	case straight && flush:
		return sidePay{"Straight flush", 40}
	case trips:
		return sidePay{"Three of a kind", 30}
	case straight:
		return sidePay{"Straight", 10}
	case flush:
		return sidePay{"Flush", 5}
	}
	return sidePay{}
}

func (p sidePay) result(key string, stake float64) BjSideResult {
	r := BjSideResult{Key: key, Stake: stake}
	if p.multiplier > 0 {
		r.Label, r.Multiplier, r.Payout = &p.label, p.multiplier, money.PayFor(stake, 1+p.multiplier)
	}
	return r
}

// BjSettleSides reads only the player's first two cards and the dealer's upcard.
func BjSettleSides(stakes BjSides, first, second, up Card) []BjSideResult {
	return []BjSideResult{
		perfectPairs(first, second).result(BjPerfectPairs, stakes.PerfectPairs),
		twentyOnePlusThree(first, second, up).result(BjTwentyOnePlusThree, stakes.TwentyOnePlusThree),
	}
}

// BjSeat is a blackjack seat as the table shows it.
type BjSeat struct {
	// PendingBet and PendingSide are the chips on the layout during betting; staked when betting closes.
	PendingBet  float64      `json:"pendingBet"`
	PendingSide BjSides      `json:"pendingSide"`
	Chips       []PlacedChip `json:"chips"`
	LastBet     float64      `json:"lastBet"`
	LastSide    BjSides      `json:"lastSide"`
	Hands       []*BjHand    `json:"hands"`
	// SideResults is nil until the opening cards are out.
	SideResults      []BjSideResult `json:"sideResults"`
	Insurance        float64        `json:"insurance"`
	InsuranceDecided bool           `json:"insuranceDecided"`
}

// BjDealer is the dealer's hand as the table shows it.
type BjDealer struct {
	Cards     []Card `json:"cards"`
	Score     int    `json:"score"`
	Soft      bool   `json:"soft"`
	Blackjack bool   `json:"blackjack"`
	Busted    bool   `json:"busted"`
}

// BjShared is the table-wide half of a blackjack snapshot.
type BjShared struct {
	Dealer     BjDealer `json:"dealer"`
	ActiveSeat *int     `json:"activeSeat"`
	ActiveHand *int     `json:"activeHand"`
	Shoe       ShoeInfo `json:"shoe"`
}

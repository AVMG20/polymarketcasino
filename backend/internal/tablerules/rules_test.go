package tablerules

import (
	"strings"
	"testing"

	"polynuxcasino/internal/money"
)

func normalize(x float64) float64 { return money.Normalize(x) }

// deal reads cards from codes: "10h Ad".
func deal(text string) (cards []Card) {
	named := map[byte]Suit{'h': Hearts, 'd': Diamonds, 'c': Clubs, 's': Spades}
	for _, code := range strings.Fields(text) {
		n := len(code) - 1
		cards = append(cards, Card{ID: "t", Rank: Rank(code[:n]), Suit: named[code[n]]})
	}
	return cards
}

func TestBlackjackScore(t *testing.T) {
	for _, c := range []struct {
		cards string
		total int
		soft  bool
	}{{"Ah 6d", 17, true}, {"Ah 6d 9c", 16, false}, {"Ah Ad Ac", 13, true}} {
		if total, soft := BjScore(deal(c.cards)); total != c.total || soft != c.soft {
			t.Errorf("%s: %d %v", c.cards, total, soft)
		}
	}
	hidden := deal("Ks Ah")
	hidden[1].Hidden = true
	if total, soft := BjScore(hidden); total != 10 || soft {
		t.Errorf("a face-down ace counts: %d %v", total, soft)
	}
	if BjDealerHits(deal("Ah 6d")) || !BjDealerHits(deal("10h 6d")) {
		t.Error("the dealer stands on soft 17 and hits 16")
	}
}

func TestBlackjackSettle(t *testing.T) {
	for _, c := range []struct {
		cards, dealer string
		hand          BjHand
		status        BjHandStatus
		payout        float64
	}{
		{"Ah Kd", "9s 8c", BjHand{Bet: 100}, BjBlackjack, 250},
		{"Ah Kd", "9s 8c", BjHand{Bet: 101}, BjBlackjack, 252.5},
		{"Ah Kd", "9s 8c", BjHand{Bet: 0.0003}, BjBlackjack, 0.0007},
		{"Ah Kd", "As Qc", BjHand{Bet: 100}, BjPush, 100},
		// A split 21 is not a blackjack.
		{"Ah Kd", "10s 9c", BjHand{Bet: 100, FromSplit: true}, BjWon, 200},
		{"10h 9d", "10s 8c", BjHand{Bet: 100}, BjWon, 200},
		{"10h 8d", "10s 8c", BjHand{Bet: 100}, BjPush, 100},
		{"10h 7d", "10s 8c", BjHand{Bet: 100}, BjLost, 0},
		{"10h 6d 9c", "10s 6c 9d", BjHand{Bet: 100}, BjBusted, 0},
		{"10h 6d", "10s 6c 9d", BjHand{Bet: 100}, BjWon, 200},
		{"5h 6d 9c", "10s 8c", BjHand{Bet: 100, Doubled: true}, BjWon, 400},
		{"10h 6d", "10s 8c", BjHand{Bet: 151, Status: BjSurrendered}, BjSurrendered, 75.5},
	} {
		c.hand.Cards = deal(c.cards)
		if status, payout := c.hand.Settle(deal(c.dealer)); status != c.status || payout != c.payout {
			t.Errorf("%s against %s: %s %v, want %s %v", c.cards, c.dealer, status, payout, c.status, c.payout)
		}
	}
}

func TestBlackjackSides(t *testing.T) {
	for _, c := range []struct {
		cards, up     string
		pairs, plus   float64
		pairsL, plusL string
	}{
		{"8h 8h", "8h", 2_600, 10_100, "Perfect pair", "Suited trips"},
		{"8h 8d", "2c", 1_300, 0, "Coloured pair", ""},
		{"8h 8s", "2c", 700, 0, "Mixed pair", ""},
		{"Qh Kh", "Ah", 0, 4_100, "", "Straight flush"},
		{"Ah 2d", "3c", 0, 1_100, "", "Straight"},
		{"Kh 2d", "3c", 0, 0, "", ""},
	} {
		cards := deal(c.cards)
		r := BjSettleSides(BjSides{100, 100}, cards[0], cards[1], deal(c.up)[0])
		label := func(s *string) string {
			if s == nil {
				return ""
			}
			return *s
		}
		if r[0].Payout != c.pairs || r[1].Payout != c.plus || label(r[0].Label) != c.pairsL || label(r[1].Label) != c.plusL {
			t.Errorf("%s/%s: %+v", c.cards, c.up, r)
		}
	}
}

func TestBaccarat(t *testing.T) {
	for _, c := range []struct {
		total, third int
		draws        bool
	}{{3, 8, false}, {3, 7, true}, {4, 1, false}, {5, 4, true}, {6, 6, true}, {6, -1, false}, {5, -1, true}} {
		if bankerDraws(c.total, c.third) != c.draws {
			t.Errorf("banker on %d after %d", c.total, c.third)
		}
	}
	banker := BacHistoryEntry{Winner: BacBanker, BankerPair: true}
	for bet, want := range map[float64]float64{100: 195, 150: 292.5, 50: 97.5} {
		if got := banker.SpotReturn(BacBanker, bet); got != want {
			t.Errorf("banker on %v returns %v", bet, got)
		}
	}
	if got, _ := banker.Resolve(BacBets{Banker: 150, BankerPair: 50}); got != 892.5 {
		t.Errorf("banker with its pair returns %v", got)
	}
	tie := BacHistoryEntry{Winner: BacTie}
	if got, _ := tie.Resolve(BacBets{Player: 100, Banker: 200, Tie: 100}); got != 1_200 {
		t.Errorf("a tie returns %v", got)
	}
}

func TestThreeCard(t *testing.T) {
	hand := func(text string) TcpHand { return TcpEvaluate(deal(text)) }
	if hand("4h 5d 6c").Compare(hand("2h 9h Kh")) <= 0 {
		t.Error("a straight beats a flush")
	}
	if hand("Ah 2d 3c").Compare(hand("2h 3d 4c")) >= 0 {
		t.Error("A-2-3 is the lowest straight")
	}
	if !hand("Qh 5d 2c").DealerQualifies() || hand("Jh 10d 8c").DealerQualifies() {
		t.Error("the dealer plays with queen high")
	}
	straight := hand("4h 5d 6c")
	for _, c := range []struct {
		ante, pairPlus float64
		played         bool
		player, dealer TcpHand
		payout         float64
	}{
		{100, 100, true, straight, hand("Jh 9d 2c"), 300 + 100 + 700},
		{100, 0, true, straight, hand("Kh Kd 2c"), 400 + 100},
		{100, 100, false, hand("9h 9d 2c"), hand("Ah Kd 2c"), 200},
		{0, 100, false, hand("2h 9h Kh"), hand("Ah Kd 2c"), 500},
	} {
		if r := TcpResolve(c.ante, c.pairPlus, c.played, c.player, c.dealer); r.Payout != c.payout {
			t.Errorf("%+v: %v", c, r.Payout)
		}
	}
}

func TestHoldem(t *testing.T) {
	best := func(text string) ChHand { return ChBest(Faces(deal(text))) }
	if h := best("Ah 2d 3c 4s 5h"); h.Category != ChStraight || h.Tiebreak[0] != 5 {
		t.Errorf("the wheel: %+v", h)
	}
	if best("Ah Kh Qh Jh 10h 2c 3d").Category != ChRoyalFlush || best("9h 9d 9c 4s 4h 2c 3d").Category != ChFullHouse {
		t.Error("best five of seven")
	}
	if best("Ah Kd 7c 7s 2h 3c 9d").Compare(best("Qh Jd 7c 7s 2h 3c 9d")) <= 0 {
		t.Error("kickers decide")
	}
	if !best("4h 4d 9c Js 2h").DealerQualifies() || best("3h 3d 9c Js 2h").DealerQualifies() {
		t.Error("the dealer plays with a pair of fours")
	}
	flush, low, good := best("2h 5h 9h Jh Kh"), best("3s 3d 9c Js 2c"), best("Qs Qd 9c Js 2c")
	aces, kings := best("Ah Ad 9c 4s 2h"), best("Kh Kd 9c 4s 2h")
	for _, c := range []struct {
		bets    ChBets
		player  *ChHand
		dealer  ChHand
		aa      *ChHand
		outcome string
		payout  float64
	}{
		{ChBets{Ante: 100, Call: 200}, &flush, low, nil, ChWin, 500},
		{ChBets{Ante: 100, Call: 200}, &flush, good, nil, ChWin, 700},
		{ChBets{Ante: 100, AA: 100}, nil, good, &aces, ChFolded, 800},
		{ChBets{Ante: 100, AA: 100}, nil, good, &kings, ChFolded, 0},
	} {
		if r := ChResolve(c.bets, c.player, c.dealer, c.aa); r.Outcome != c.outcome || r.Payout != c.payout {
			t.Errorf("%+v: %+v", c.bets, r)
		}
	}
}

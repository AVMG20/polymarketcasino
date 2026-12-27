package tablerules

import (
	"cmp"
	"fmt"
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/rng"
)

// The hands of scripts/golden/tables.ts, dealt again from the same seeds.

var goldenBets = []float64{100, 250, 350, 101, 151, 0.0003, 1_000_000, 137.4242}

type obj = map[string]any

func codes(cards []Card) []string {
	out := []string{}
	for _, c := range cards {
		s := string(c.Rank)
		if c.Suit != "" {
			s += string(c.Suit[:1])
		}
		if c.Hidden {
			s += "?"
		}
		out = append(out, s)
	}
	return out
}

func draw(s *Shoe, n int) (cards []Card) {
	for range n {
		cards = append(cards, s.Draw())
	}
	return cards
}

func score(cards []Card) obj {
	total, soft := BjScore(cards)
	return obj{"total": total, "soft": soft}
}

func goldenBlackjack(i int) any {
	r := rng.NewSeeded(uint32(i))
	shoe := NewShoe(r, 6, 0.75)
	cards := draw(shoe, rng.Int(r, 2, 4))
	dealer := []Card{shoe.Draw(), shoe.DrawHidden()}
	h := BjHand{Cards: cards, Bet: rng.Pick(r, goldenBets), Status: rng.Pick(r, []BjHandStatus{BjPlaying, BjStood, BjBusted, BjSurrendered, BjBlackjack})}
	h.Doubled, h.FromSplit = r.Next() < 0.3, r.Next() < 0.3
	hands := rng.Int(r, 1, 4)
	flags := []bool{h.CanDouble(), h.CanSplit(hands), h.CanSurrender(hands), h.IsBlackjack(), BjDealerHasBlackjack(dealer), BjDealerHits(dealer)}
	seen := []any{score(cards), score(dealer), codes(Redact(dealer))}
	up := dealer[0]
	for BjDealerHits(turned(dealer)) {
		dealer = append(dealer, shoe.Draw())
	}
	sides := BjSettleSides(BjSides{h.Bet, rng.Pick(r, []float64{0, 100, 0.0003})}, cards[0], cards[1], up)
	status, payout := h.Settle(dealer)
	settled := obj{"status": status, "payout": payout, "net": normalize(payout - h.Stake())}
	return obj{"cards": codes(cards), "dealer": codes(dealer), "bet": h.Bet, "flags": flags, "seen": seen, "stake": h.Stake(), "insurance": BjInsuranceCost(h.Bet), "settled": settled, "sides": sides}
}

func goldenBaccarat() func(int) any {
	shoe, r := NewShoe(rng.NewSeeded(77), 8, 0.85), rng.NewSeeded(78)
	return func(int) any {
		if shoe.NeedsShuffle() {
			shoe.Shuffle()
		}
		round := DealBaccarat(shoe)
		var bets BacBets
		for _, spot := range BacSpots {
			*bets.Spot(spot) = rng.Pick(r, append([]float64{0}, goldenBets...))
		}
		payout, each := round.Resolve(bets)
		returns := []float64{}
		for _, b := range each {
			returns = append(returns, b.Payout)
		}
		view := obj{"winner": round.Winner, "playerPair": round.PlayerPair, "bankerPair": round.BankerPair, "playerTotal": round.PlayerTotal, "bankerTotal": round.BankerTotal, "natural": round.Natural}
		return obj{"player": codes(round.PlayerCards), "banker": codes(round.BankerCards), "round": view, "bets": bets, "total": bets.Total(), "returns": returns, "payout": payout}
	}
}

func goldenHoldem(i int) any {
	r := rng.NewSeeded(uint32(i))
	faces := Faces(draw(NewShoe(r, 1, 0), 9))
	if i%4 == 0 {
		suit, low := faces[0].Suit, rng.Int(r, 0, 8)
		for c := 4; c < 8; c++ {
			faces[c] = Face{ranks[(low+c-4)%13], suit}
		}
		faces[0] = Face{ranks[(low+12)%13], suit}
	}
	join := func(groups ...[]Face) (out []Face) {
		for _, g := range groups {
			out = append(out, g...)
		}
		return out
	}
	hole, dealerHole, board := faces[:2], faces[2:4], faces[4:]
	player, dealer, aa := ChBest(join(hole, board)), ChBest(join(dealerHole, board)), ChBest(join(hole, board[:3]))
	ante := rng.Pick(r, goldenBets)
	bets := ChBets{Ante: ante, Call: ante * 2, AA: rng.Pick(r, []float64{0, 100, 0.0003})}
	played, bonus := &player, &aa
	if r.Next() < 0.2 {
		played = nil
	}
	if bets.AA == 0 {
		bonus = nil
	}
	res := ChResolve(bets, played, dealer, bonus)
	show := func(h ChHand) []any { return []any{h.Category, h.Label, h.DealerQualifies()} }
	text := []string{}
	for _, f := range faces {
		text = append(text, string(f.Rank)+string(f.Suit[:1]))
	}
	return obj{
		"faces": text, "player": show(player), "dealer": show(dealer), "aa": show(aa),
		"verdict": cmp.Compare(player.Compare(dealer), 0),
		"bets":    obj{"ante": bets.Ante, "call": bets.Call, "aa": bets.AA},
		"result":  obj{"outcome": res.Outcome, "aaMultiplier": res.AAMultiplier, "staked": res.Staked, "payout": res.Payout, "net": res.Net},
	}
}

func goldenThreeCard(i int) any {
	r := rng.NewSeeded(uint32(i))
	cards := draw(NewShoe(r, 1, 0), 6)
	player, dealer := TcpEvaluate(cards[:3]), TcpEvaluate(cards[3:])
	ante, pairPlus, played := rng.Pick(r, goldenBets), rng.Pick(r, []float64{0, 100, 0.0003}), r.Next() < 0.7
	res := TcpResolve(ante, pairPlus, played, player, dealer)
	show := func(h TcpHand) []any { return []any{h.Category, h.Label, h.DealerQualifies()} }
	return obj{
		"cards": codes(cards), "player": show(player), "dealer": show(dealer),
		"verdict": cmp.Compare(player.Compare(dealer), 0),
		"bets":    obj{"ante": ante, "pairPlus": pairPlus, "played": played},
		"result": obj{"staked": res.Staked, "payout": res.Payout, "net": res.Net, "dealerQualified": res.DealerQualified,
			"ante": res.Ante, "play": res.Play, "anteBonus": res.AnteBonus, "pairPlus": res.PairPlus},
	}
}

func TestGolden(t *testing.T) {
	type rounds struct {
		Samples []any
		Blocks  []string
	}
	var want struct {
		Shoes []struct {
			Decks       int
			Penetration float64
			First       []string
			Hash        string
		}
		Chips                                  [][]any
		Blackjack, Baccarat, Holdem, ThreeCard rounds
	}
	golden.Load(t, "tables.json", &want)

	for s, w := range want.Shoes {
		shoe := NewShoe(rng.NewSeeded(uint32(100+s)), w.Decks, w.Penetration)
		golden.Equal(t, "first cards", codes(draw(shoe, 8)), w.First)
		var lines []any
		for i := range 1_000 {
			if shoe.NeedsShuffle() && i%3 == 0 {
				shoe.Shuffle()
			}
			card := shoe.Draw()
			card.Hidden = i%7 == 0
			lines = append(lines, []any{codes([]Card{card}), shoe.Info(), shoe.NeedsShuffle()})
		}
		if golden.Hash(lines...) != w.Hash {
			t.Errorf("shoe %d deals differently", s)
		}
	}
	for _, c := range want.Chips {
		v := c[0].(float64)
		golden.Equal(t, "chip", []any{v, IsChip(v), ScaleAmount(v, 0.5), ScaleAmount(v, 2)}, c)
	}
	for _, game := range []struct {
		name string
		want rounds
		play func(int) any
	}{
		{"blackjack", want.Blackjack, goldenBlackjack},
		{"baccarat", want.Baccarat, goldenBaccarat()},
		{"holdem", want.Holdem, goldenHoldem},
		{"three card", want.ThreeCard, goldenThreeCard},
	} {
		if len(game.want.Blocks) == 0 {
			t.Fatalf("%s: no golden blocks", game.name)
		}
		for b, block := range game.want.Blocks {
			hands := make([]any, 500)
			for i := range hands {
				hands[i] = game.play(b*500 + i)
				if b == 0 && i < len(game.want.Samples) {
					golden.Equal(t, fmt.Sprintf("%s %d", game.name, i), hands[i], game.want.Samples[i])
				}
			}
			if golden.Hash(hands...) != block {
				t.Errorf("%s: block %d differs", game.name, b)
			}
		}
	}
}

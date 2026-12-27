package live

import (
	"slices"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/tablerules"
)

const (
	tcpBettingCut  = 3_000 * time.Millisecond // once every seat has an ante down
	tcpDealing     = 1_800 * time.Millisecond
	tcpDecision    = 20 * time.Second
	tcpDecisionCut = 700 * time.Millisecond // once every seat has decided
	tcpReveal      = 1_500 * time.Millisecond

	tcpPayoutBase         = 3_500 * time.Millisecond
	tcpPayoutPerExtraSeat = 600 * time.Millisecond
	tcpPayoutMax          = 6_000 * time.Millisecond
)

type tcpPlayer = player[tablerules.TcpSeat]

// threeCard is three card poker. Every seat plays its own three cards against the
// dealer, so there is no turn order: one shared play-or-fold window, and a seat that
// lets it run out folds. A fresh deck every hand.
type threeCard struct {
	table[tablerules.TcpSeat]
	shoe       *tablerules.Shoe
	dealer     []tablerules.Card
	dealerHand tablerules.TcpHand // set by the deal
}

func newThreeCard(env environment, r rng.Rng) *threeCard {
	t := &threeCard{shoe: tablerules.NewShoe(r, 1, 0)}
	t.init(env, tableConfig{slug: "three-card-poker", name: "Three Card Poker", seats: 5, secret: true}, t)
	return t
}

func (t *threeCard) showdown() bool { return t.phase == "reveal" || t.phase == phasePayout }

func (t *threeCard) newSeat() tablerules.TcpSeat {
	return tablerules.TcpSeat{Chips: []tablerules.PlacedChip{}, Cards: []tablerules.Card{}}
}

func (t *threeCard) seat(p *tcpPlayer, own bool) any {
	view := p.at
	if !own && !t.showdown() {
		view.Cards, view.Hand = tablerules.FaceDown(view.Cards), nil
	}
	return view
}

func (t *threeCard) shared() any {
	if !t.showdown() {
		return tablerules.TcpShared{Dealer: tablerules.TcpDealer{Cards: tablerules.FaceDown(t.dealer)}}
	}
	qualified := t.dealerHand.DealerQualifies()
	return tablerules.TcpShared{Dealer: tablerules.TcpDealer{Cards: t.dealer, Hand: &t.dealerHand, Qualified: &qualified}}
}

func (t *threeCard) start() { t.enterBetting() }

func (t *threeCard) act(p *tcpPlayer, a action) error {
	if a["t"] == "decide" {
		return t.decide(p, a.yes("play"))
	}
	if t.phase != phaseBetting {
		return errBettingClosed
	}
	seat := &p.at
	switch a["t"] {
	case "bet":
		spot := a.text("spot")
		if spot != tablerules.TcpAnte && spot != tablerules.TcpPairPlus {
			return errSpot
		}
		amount, err := a.chip()
		if err != nil {
			return err
		}
		ante, pairPlus := seat.PendingAnte, seat.PendingPairPlus
		if spot == tablerules.TcpAnte {
			ante += amount
		} else {
			pairPlus += amount
		}
		if err := t.check(p, ante, pairPlus); err != nil {
			return err
		}
		seat.PendingAnte, seat.PendingPairPlus = ante, pairPlus
		seat.Chips = append(seat.Chips, tablerules.PlacedChip{Spot: spot, Amount: amount})
		t.maybeCut()
	case "undo":
		n := len(seat.Chips)
		if n == 0 {
			return nil
		}
		last := seat.Chips[n-1]
		seat.Chips = seat.Chips[:n-1]
		if last.Spot == tablerules.TcpAnte {
			seat.PendingAnte -= last.Amount
		} else {
			seat.PendingPairPlus -= last.Amount
		}
		if seat.PendingAnte == 0 {
			p.voted = false
		}
	case "clear":
		seat.PendingAnte, seat.PendingPairPlus, seat.Chips = 0, 0, []tablerules.PlacedChip{}
		p.voted = false
	case "repeat":
		if seat.LastAnte == 0 {
			return errNoLastBet
		}
		return t.setLayout(p, seat.LastAnte, seat.LastPairPlus)
	case "scale":
		factor, err := a.factor()
		if err != nil {
			return err
		}
		ante, pairPlus := seat.PendingAnte, seat.PendingPairPlus
		if ante <= 0 {
			ante, pairPlus = seat.LastAnte, seat.LastPairPlus
		}
		if ante == 0 {
			return errNothingToScale
		}
		return t.setLayout(p, tablerules.ScaleAmount(ante, factor), scaleSide(pairPlus, factor))
	default:
		return errUnknownAction
	}
	return nil
}

// check: playing costs a second ante, so the layout keeps room for it.
func (t *threeCard) check(p *tcpPlayer, ante, pairPlus float64) error {
	if max(ante, pairPlus) > tablerules.MaxBet {
		return errMaximum
	}
	if float64(ante*2)+pairPlus > p.balance {
		return refusef("%s (playing costs another ante)", errNotEnough)
	}
	return nil
}

func (t *threeCard) setLayout(p *tcpPlayer, ante, pairPlus float64) error {
	if ante < tablerules.MinBet {
		return refusef("Minimum ante is %d", tablerules.MinBet)
	}
	if err := t.check(p, ante, pairPlus); err != nil {
		return err
	}
	p.at.PendingAnte, p.at.PendingPairPlus = ante, pairPlus
	p.at.Chips = layoutChips(tablerules.PlacedChip{Spot: tablerules.TcpAnte, Amount: ante}, tablerules.PlacedChip{Spot: tablerules.TcpPairPlus, Amount: pairPlus})
	t.maybeCut()
	return nil
}

// maybeCut: everyone playing along has an ante down, so no need to sit through the whole clock.
func (t *threeCard) maybeCut() {
	if t.allIn(false) {
		t.shorten(tcpBettingCut)
	}
}

func (t *threeCard) hasBet(p *tcpPlayer) bool { return p.at.PendingAnte > 0 }

func (t *threeCard) again(p *tcpPlayer) tablerules.TcpSeat {
	next := t.newSeat()
	next.LastAnte, next.LastPairPlus = p.at.LastAnte, p.at.LastPairPlus
	return next
}

func (t *threeCard) phaseEnd(phase string) {
	switch phase {
	case phaseBetting:
		t.deal()
	case "dealing":
		t.text = "Play or fold"
		t.advance("decision", tcpDecision)
		t.maybeEndDecision()
	case "decision":
		t.closeDecision()
	case "reveal":
		t.payRound()
	case phasePayout:
		t.enterBetting()
	}
}

func (t *threeCard) enterBetting() {
	if !t.newRound() {
		return
	}
	t.dealer = nil
	t.text = "Place your ante"
	t.openBetting()
}

func (t *threeCard) deal() {
	for _, p := range t.inSeats() {
		seat := &p.at
		if seat.PendingAnte <= 0 || !p.connected {
			continue
		}
		stakes := []app.TableStake{{Amount: seat.PendingAnte, Kind: tablerules.TcpAnte}}
		if seat.PendingPairPlus > 0 {
			stakes = append(stakes, app.TableStake{Amount: seat.PendingPairPlus, Kind: tablerules.TcpPairPlus})
		}
		if err := t.stake(p, stakes...); err != nil {
			t.sitOut(p, err)
		} else {
			seat.Ante, seat.PairPlus = seat.PendingAnte, seat.PendingPairPlus
			seat.LastAnte, seat.LastPairPlus = seat.Ante, seat.PairPlus
		}
		seat.PendingAnte, seat.PendingPairPlus, seat.Chips = 0, 0, []tablerules.PlacedChip{}
	}
	if !t.closeBetting() {
		return
	}
	t.shoe.Shuffle()
	for range 3 {
		for _, p := range t.playing() {
			p.at.Cards = append(p.at.Cards, t.shoe.Draw())
		}
		t.dealer = append(t.dealer, t.shoe.Draw())
	}
	for _, p := range t.playing() {
		p.at.Hand = new(tablerules.TcpEvaluate(p.at.Cards))
	}
	t.dealerHand = tablerules.TcpEvaluate(t.dealer)
	t.text = "Dealing"
	t.advance("dealing", tcpDealing)
}

// inRound is every seat with an ante on this round.
func (t *threeCard) inRound() []*tcpPlayer {
	return slices.DeleteFunc(t.inSeats(), func(p *tcpPlayer) bool { return p.at.Ante == 0 })
}

func (t *threeCard) decide(p *tcpPlayer, play bool) error {
	if t.phase != "decision" {
		return errNotDeciding
	}
	seat := &p.at
	if seat.Ante == 0 {
		return errNotInHand
	}
	if seat.Decision != nil {
		return errDecided
	}
	decision := "fold"
	if play {
		// Staked before the decision is recorded: a seat that can't cover it can still fold.
		if err := t.stake(p, app.TableStake{Amount: seat.Ante, Kind: "play"}); err != nil {
			return err
		}
		seat.Play, decision = seat.Ante, "play"
	}
	seat.Decision = &decision
	t.maybeEndDecision()
	return nil
}

// maybeEndDecision: everyone still able to answer has, so show the dealer after a beat.
func (t *threeCard) maybeEndDecision() {
	if !slices.ContainsFunc(t.inRound(), func(p *tcpPlayer) bool { return p.at.Decision == nil && p.connected }) {
		t.shorten(tcpDecisionCut)
	}
}

func (t *threeCard) closeDecision() {
	for _, p := range t.inRound() {
		seat := &p.at
		if seat.Decision == nil {
			seat.Decision = new("fold")
		}
		seat.Result = new(tablerules.TcpResolve(seat.Ante, seat.PairPlus, *seat.Decision == "play", *seat.Hand, t.dealerHand))
	}
	t.text = dealerText(t.dealerHand.Label, t.dealerHand.DealerQualifies())
	t.nextRoundAt = nowMs() + (tcpReveal + t.payoutHold()).Milliseconds()
	t.advance("reveal", tcpReveal)
}

func (t *threeCard) payoutHold() time.Duration {
	return min(tcpPayoutMax, tcpPayoutBase+time.Duration(max(0, len(t.inRound())-1))*tcpPayoutPerExtraSeat)
}

func (t *threeCard) payRound() {
	var payouts []payout
	for _, p := range t.inRound() {
		seat, r := &p.at, p.at.Result
		payouts = append(payouts, payout{
			playerID: p.ID, staked: r.Staked, paid: r.Payout,
			multiple: tablerules.BestMultiple(
				tablerules.BetReturn{Stake: seat.PairPlus, Payout: r.PairPlus},
				tablerules.BetReturn{Stake: seat.Ante + seat.Play, Payout: r.Payout - r.PairPlus}),
			summary: map[string]any{"hand": seat.Hand.Label, "dealer": t.dealerHand.Label, "decision": *seat.Decision, "ante": seat.Ante, "pairPlus": seat.PairPlus},
		})
	}
	hold := t.payoutHold()
	t.settle(payouts)
	if !t.empty() {
		t.showResult(hold)
	}
}

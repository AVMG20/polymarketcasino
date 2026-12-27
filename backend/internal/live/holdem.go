package live

import (
	"slices"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/tablerules"
)

const (
	chBettingCut  = 3_000 * time.Millisecond // once every seat has an ante down
	chDeal        = 2_400 * time.Millisecond
	chDecision    = 20 * time.Second
	chDecisionCut = 700 * time.Millisecond // once every seat has decided
	chBoard       = 2_600 * time.Millisecond
	chReveal      = 1_500 * time.Millisecond

	chPayoutBase         = 3_200 * time.Millisecond
	chPayoutPerExtraSeat = 600 * time.Millisecond
	chPayoutMax          = 6_000 * time.Millisecond
)

type chPlayer = player[tablerules.ChSeat]

// holdem is Casino Hold'em. Every seat plays the dealer, never another seat: two hole
// cards and the flop, then one call-or-fold decision for everyone on the same clock,
// then the turn and river and the showdown. A fresh deck every hand.
type holdem struct {
	table[tablerules.ChSeat]
	shoe       *tablerules.Shoe
	board      []tablerules.Card
	dealer     []tablerules.Card
	dealerHand tablerules.ChHand // set at the showdown
}

func newHoldem(env environment, r rng.Rng) *holdem {
	t := &holdem{shoe: tablerules.NewShoe(r, 1, 0), board: []tablerules.Card{}}
	t.init(env, tableConfig{slug: "casino-holdem", name: "Casino Hold'em", seats: 5, secret: true}, t)
	return t
}

func (t *holdem) showdown() bool { return t.phase == "reveal" || t.phase == phasePayout }

func (t *holdem) newSeat() tablerules.ChSeat {
	return tablerules.ChSeat{Chips: []tablerules.PlacedChip{}, Cards: []tablerules.Card{}}
}

func (t *holdem) seat(p *chPlayer, own bool) any {
	view := p.at
	if !own && !t.showdown() {
		view.Cards = tablerules.FaceDown(view.Cards)
	}
	return view
}

func (t *holdem) shared() any {
	view := tablerules.ChShared{Board: t.board}
	if t.showdown() {
		qualified := t.dealerHand.DealerQualifies()
		view.Dealer = tablerules.ChDealer{Cards: t.dealer, Label: &t.dealerHand.Label, Qualified: &qualified}
	} else {
		view.Dealer.Cards = tablerules.FaceDown(t.dealer)
	}
	return view
}

func (t *holdem) start() { t.enterBetting() }

func (t *holdem) act(p *chPlayer, a action) error {
	if a["t"] == "decide" {
		return t.decide(p, a.yes("call"))
	}
	if t.phase != phaseBetting {
		return errBettingClosed
	}
	seat := &p.at
	switch a["t"] {
	case "bet":
		spot := a.text("spot")
		if spot != tablerules.ChAnte && spot != tablerules.ChAA {
			return errSpot
		}
		amount, err := a.chip()
		if err != nil {
			return err
		}
		ante, aa := seat.PendingAnte, seat.PendingAA
		if spot == tablerules.ChAnte {
			ante += amount
		} else if ante == 0 {
			return refusal("Place an ante first")
		} else {
			aa += amount
		}
		if err := t.check(p, ante, aa); err != nil {
			return err
		}
		seat.PendingAnte, seat.PendingAA = ante, aa
		seat.Chips = append(seat.Chips, tablerules.PlacedChip{Spot: spot, Amount: amount})
		t.maybeCut()
	case "undo":
		n := len(seat.Chips)
		if n == 0 {
			return nil
		}
		last := seat.Chips[n-1]
		seat.Chips = seat.Chips[:n-1]
		if last.Spot == tablerules.ChAnte {
			seat.PendingAnte -= last.Amount
		} else {
			seat.PendingAA -= last.Amount
		}
		// The bonus can't outgrow the ante left behind it.
		seat.PendingAA = min(seat.PendingAA, seat.PendingAnte)
		if seat.PendingAnte == 0 {
			seat.Chips = []tablerules.PlacedChip{}
			p.voted = false
		}
	case "clear":
		seat.PendingAnte, seat.PendingAA, seat.Chips = 0, 0, []tablerules.PlacedChip{}
		p.voted = false
	case "repeat":
		if seat.LastAnte == 0 {
			return errNoLastBet
		}
		return t.setLayout(p, seat.LastAnte, seat.LastAA)
	case "scale":
		factor, err := a.factor()
		if err != nil {
			return err
		}
		ante, aa := seat.PendingAnte, seat.PendingAA
		if ante == 0 {
			ante, aa = seat.LastAnte, seat.LastAA
		}
		if ante == 0 {
			return errNothingToScale
		}
		return t.setLayout(p, tablerules.ScaleAmount(ante, factor), scaleSide(aa, factor))
	default:
		return errUnknownAction
	}
	return nil
}

// check: the call costs twice the ante, so the layout has to leave room for it.
func (t *holdem) check(p *chPlayer, ante, aa float64) error {
	if ante > tablerules.MaxBet {
		return errMaximum
	}
	if aa > ante {
		return refusal("The AA bonus can't exceed your ante")
	}
	if ante+aa+float64(ante*tablerules.ChCallMultiplier) > p.balance {
		return refusef("%s (the call costs %d× your ante)", errNotEnough, tablerules.ChCallMultiplier)
	}
	return nil
}

func (t *holdem) setLayout(p *chPlayer, ante, aa float64) error {
	if ante < tablerules.MinBet {
		return refusef("Minimum ante is %d", tablerules.MinBet)
	}
	if err := t.check(p, ante, aa); err != nil {
		return err
	}
	p.at.PendingAnte, p.at.PendingAA = ante, aa
	p.at.Chips = layoutChips(tablerules.PlacedChip{Spot: tablerules.ChAnte, Amount: ante}, tablerules.PlacedChip{Spot: tablerules.ChAA, Amount: aa})
	t.maybeCut()
	return nil
}

// maybeCut: everyone playing along has an ante down, so no need to sit through the whole clock.
func (t *holdem) maybeCut() {
	if t.allIn(false) {
		t.shorten(chBettingCut)
	}
}

func (t *holdem) hasBet(p *chPlayer) bool { return p.at.PendingAnte > 0 }

func (t *holdem) again(p *chPlayer) tablerules.ChSeat {
	next := t.newSeat()
	next.LastAnte, next.LastAA = p.at.LastAnte, p.at.LastAA
	return next
}

func (t *holdem) phaseEnd(phase string) {
	switch phase {
	case phaseBetting:
		t.deal()
	case "deal":
		t.text = "Call or fold"
		t.advance("decision", chDecision)
		t.maybeEndDecision()
	case "decision":
		t.dealTurnAndRiver()
	case "board":
		t.reveal()
	case "reveal":
		t.payRound()
	case phasePayout:
		t.enterBetting()
	}
}

func (t *holdem) enterBetting() {
	if !t.newRound() {
		return
	}
	t.board = []tablerules.Card{}
	t.dealer = nil
	t.text = "Place your ante"
	t.openBetting()
}

func (t *holdem) deal() {
	for _, p := range t.inSeats() {
		seat := &p.at
		if seat.PendingAnte <= 0 || !p.connected {
			continue
		}
		ante := app.TableStake{Amount: seat.PendingAnte, Kind: tablerules.ChAnte}
		stakes := []app.TableStake{ante}
		if seat.PendingAA > 0 {
			stakes = append(stakes, app.TableStake{Amount: seat.PendingAA, Kind: tablerules.ChAA})
		}
		if t.stake(p, stakes...) == nil {
			seat.Ante, seat.AA = seat.PendingAnte, seat.PendingAA
		} else if err := t.stake(p, ante); err == nil {
			// Short for the bonus: the ante alone fitted.
			seat.Ante = seat.PendingAnte
		} else {
			t.sitOut(p, err)
		}
		if seat.Ante > 0 {
			seat.LastAnte, seat.LastAA = seat.Ante, seat.AA
		}
		seat.PendingAnte, seat.PendingAA, seat.Chips = 0, 0, []tablerules.PlacedChip{}
	}
	if !t.closeBetting() {
		return
	}
	t.shoe.Shuffle()
	for range 2 {
		for _, p := range t.playing() {
			p.at.Cards = append(p.at.Cards, t.shoe.Draw())
		}
		t.dealer = append(t.dealer, t.shoe.Draw())
	}
	t.board = []tablerules.Card{t.shoe.Draw(), t.shoe.Draw(), t.shoe.Draw()}
	t.text = "The flop is out"
	t.advance("deal", chDeal)
}

// inHand is every seat with cards this round.
func (t *holdem) inHand() []*chPlayer {
	return slices.DeleteFunc(t.inSeats(), func(p *chPlayer) bool { return len(p.at.Cards) == 0 })
}

func (t *holdem) decide(p *chPlayer, call bool) error {
	if t.phase != "decision" {
		return errNotDeciding
	}
	seat := &p.at
	if len(seat.Cards) == 0 {
		return errNotInHand
	}
	if seat.Decision != nil {
		return errDecided
	}
	decision := "fold"
	if call {
		// Staked before the decision is recorded: a seat that can't cover it can still fold.
		amount := seat.Ante * tablerules.ChCallMultiplier
		if err := t.stake(p, app.TableStake{Amount: amount, Kind: "call"}); err != nil {
			return err
		}
		seat.Call, decision = amount, "call"
	}
	seat.Decision = &decision
	t.maybeEndDecision()
	return nil
}

// maybeEndDecision: everyone still able to answer has.
func (t *holdem) maybeEndDecision() {
	if !slices.ContainsFunc(t.inHand(), func(p *chPlayer) bool { return p.at.Decision == nil && p.connected }) {
		t.shorten(chDecisionCut)
	}
}

func (t *holdem) dealTurnAndRiver() {
	for _, p := range t.inHand() {
		if p.at.Decision == nil {
			// Running out the clock is a fold.
			p.at.Decision = new("fold")
		}
	}
	t.board = append(t.board, t.shoe.Draw(), t.shoe.Draw())
	t.text = "Turn and river"
	t.advance("board", chBoard)
}

// resolve settles a seat against the dealer's hand. aa is nil without a bonus bet.
func (t *holdem) resolve(p *chPlayer) (hand tablerules.ChHand, aa *tablerules.ChHand, r tablerules.ChResolution) {
	seat := &p.at
	hand = tablerules.ChBest(tablerules.Faces(seat.Cards, t.board))
	if seat.AA > 0 {
		aa = new(tablerules.ChBest(tablerules.Faces(seat.Cards, t.board[:3])))
	}
	var played *tablerules.ChHand
	if *seat.Decision == "call" {
		played = &hand
	}
	return hand, aa, tablerules.ChResolve(tablerules.ChBets{Ante: seat.Ante, Call: seat.Call, AA: seat.AA}, played, t.dealerHand, aa)
}

func (t *holdem) reveal() {
	t.dealerHand = tablerules.ChBest(tablerules.Faces(t.dealer, t.board))
	for _, p := range t.inHand() {
		hand, aa, r := t.resolve(p)
		p.at.HandLabel, p.at.Outcome, p.at.Net = &hand.Label, &r.Outcome, &r.Net
		if aa != nil {
			p.at.AALabel, p.at.AAMultiplier = &aa.Label, &r.AAMultiplier
		}
	}
	t.text = dealerText(t.dealerHand.Label, t.dealerHand.DealerQualifies())
	t.nextRoundAt = nowMs() + (chReveal + t.payoutHold()).Milliseconds()
	t.advance("reveal", chReveal)
}

func dealerText(label string, qualifies bool) string {
	if qualifies {
		return "Dealer: " + label
	}
	return "Dealer doesn't qualify: " + label
}

func (t *holdem) payoutHold() time.Duration {
	return min(chPayoutMax, chPayoutBase+time.Duration(max(0, len(t.inHand())-1))*chPayoutPerExtraSeat)
}

func (t *holdem) payRound() {
	var payouts []payout
	for _, p := range t.inHand() {
		hand, _, r := t.resolve(p)
		seat := &p.at
		payouts = append(payouts, payout{
			playerID: p.ID, staked: r.Staked, paid: r.Payout,
			multiple: tablerules.BestMultiple(
				tablerules.BetReturn{Stake: seat.AA, Payout: r.AAReturn},
				tablerules.BetReturn{Stake: seat.Ante + seat.Call, Payout: r.Payout - r.AAReturn}),
			summary: map[string]any{"hand": hand.Label, "dealer": t.dealerHand.Label, "outcome": r.Outcome, "ante": seat.Ante, "call": seat.Call, "aa": seat.AA},
		})
	}
	hold := t.payoutHold()
	t.settle(payouts)
	if !t.empty() {
		t.showResult(hold)
	}
}

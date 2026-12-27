package live

import (
	"fmt"
	"slices"
	"strconv"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/tablerules"
)

const (
	bjDealing    = 2_200 * time.Millisecond
	bjInsurance  = 10 * time.Second
	bjTurn       = 20 * time.Second
	bjTurnGone   = 2 * time.Second // nobody to wait for: a dropped player's hands stand after a moment
	bjDealerDraw = 900 * time.Millisecond
	bjActionBeat = 900 * time.Millisecond // before the turn moves on from a finished hand

	bjPayoutBase         = 3_000 * time.Millisecond
	bjPayoutPerExtraSeat = 800 * time.Millisecond
	bjPayoutMax          = 6_000 * time.Millisecond
)

type bjPlayer = player[tablerules.BjSeat]

// blackjack is up to five seats against one dealer. Chips sit on the layout during
// betting and are escrowed when betting closes; doubles, splits and insurance are
// escrowed when taken. Turns run seat by seat on a clock that stands the hand when it
// runs out, so a player who drops still gets settled.
type blackjack struct {
	table[tablerules.BjSeat]
	shoe   *tablerules.Shoe
	dealer []tablerules.Card
	// turn is whose hand is up, nil outside the players' turns.
	turn    *bjTurnAt
	handSeq int
}

type bjTurnAt struct{ seat, hand int }

func newBlackjack(env environment, r rng.Rng) *blackjack {
	t := &blackjack{shoe: tablerules.NewShoe(r, tablerules.BjDecks, tablerules.BjPenetration)}
	t.init(env, tableConfig{slug: "blackjack", name: "Blackjack", seats: tablerules.BjSeats}, t)
	return t
}

type bjActionEvent struct {
	Type   string `json:"type"` // "action"
	Seat   int    `json:"seat"`
	Name   string `json:"name"`
	Action string `json:"action"`
}

// bjSideEvent announces a side bet that won.
type bjSideEvent struct {
	Type   string  `json:"type"` // "side"
	Seat   int     `json:"seat"`
	Name   string  `json:"name"`
	Label  string  `json:"label"`
	Payout float64 `json:"payout"`
}

func (t *blackjack) newSeat() tablerules.BjSeat {
	return tablerules.BjSeat{Chips: []tablerules.PlacedChip{}, Hands: []*tablerules.BjHand{}}
}

func (t *blackjack) seat(p *bjPlayer, _ bool) any {
	view := p.at
	view.Hands = make([]*tablerules.BjHand, len(p.at.Hands))
	for i, hand := range p.at.Hands {
		scored := *hand
		scored.Score, scored.Soft = tablerules.BjScore(hand.Cards)
		view.Hands[i] = &scored
	}
	return view
}

func (t *blackjack) shared() any {
	cards := tablerules.Redact(t.dealer)
	total, soft := tablerules.BjScore(cards)
	hidden := slices.ContainsFunc(cards, func(c tablerules.Card) bool { return c.Hidden })
	view := tablerules.BjShared{
		Dealer: tablerules.BjDealer{Cards: cards, Score: total, Soft: soft, Blackjack: !hidden && tablerules.BjDealerHasBlackjack(cards), Busted: total > 21},
		Shoe:   t.shoe.Info(),
	}
	if t.turn != nil {
		at := *t.turn
		view.ActiveSeat, view.ActiveHand = &at.seat, &at.hand
	}
	return view
}

func (t *blackjack) start() { t.enterBetting() }

func (t *blackjack) act(p *bjPlayer, a action) error {
	switch a["t"] {
	case "bet":
		return t.bet(p, a)
	case "undo":
		return t.undo(p)
	case "clear":
		return t.clear(p)
	case "repeat":
		if err := t.requireBetting(p); err != nil {
			return err
		}
		if p.at.LastBet == 0 {
			return errNoLastBet
		}
		return t.setLayout(p, p.at.LastBet, p.at.LastSide)
	case "scale":
		return t.scale(p, a)
	case "insurance":
		return t.insure(p, a.yes("take"))
	case "play":
		return t.play(p, a.text("action"))
	}
	return errUnknownAction
}

func (t *blackjack) phaseEnd(phase string) {
	switch phase {
	case phaseBetting:
		t.deal()
	case "dealing":
		t.afterDeal()
	case "insurance":
		t.peek()
	case "playing":
		if hand := t.activeHand(); hand != nil {
			hand.Status = tablerules.BjStood
		}
		t.beat()
	case phasePayout:
		t.enterBetting()
	}
}

// ─── betting ─────────────────────────────────────────────────────────────────

func (t *blackjack) requireBetting(p *bjPlayer) error {
	// A player alone can skip the short payout pause by betting again.
	if t.phase == phasePayout && t.alone(p) {
		t.enterBetting()
		return nil
	}
	if t.phase != phaseBetting {
		return errBettingClosed
	}
	return nil
}

// bjSpot is the pending bet on a spot, nil when there is no such spot.
func bjSpot(seat *tablerules.BjSeat, spot string) *float64 {
	switch spot {
	case tablerules.BjMain:
		return &seat.PendingBet
	case tablerules.BjPerfectPairs:
		return &seat.PendingSide.PerfectPairs
	case tablerules.BjTwentyOnePlusThree:
		return &seat.PendingSide.TwentyOnePlusThree
	}
	return nil
}

func (t *blackjack) bet(p *bjPlayer, a action) error {
	if err := t.requireBetting(p); err != nil {
		return err
	}
	amount, err := a.chip()
	if err != nil {
		return err
	}
	seat, spot := &p.at, a.text("spot")
	bet := bjSpot(seat, spot)
	if bet == nil {
		return errSpot
	}
	if spot != tablerules.BjMain && seat.PendingBet <= 0 {
		return refusal("Place your main bet first")
	}
	if *bet+amount > tablerules.MaxBet {
		return errMaximum
	}
	if seat.PendingBet+seat.PendingSide.Total()+amount > p.balance {
		return errNotEnough
	}
	*bet += amount
	seat.Chips = append(seat.Chips, tablerules.PlacedChip{Spot: spot, Amount: amount})
	return nil
}

func (t *blackjack) undo(p *bjPlayer) error {
	if err := t.requireBetting(p); err != nil {
		return err
	}
	seat := &p.at
	if len(seat.Chips) == 0 {
		return nil
	}
	last := seat.Chips[len(seat.Chips)-1]
	seat.Chips = seat.Chips[:len(seat.Chips)-1]
	*bjSpot(seat, last.Spot) -= last.Amount
	// Side bets ride on a main bet.
	if seat.PendingBet <= 0 {
		return t.clear(p)
	}
	return nil
}

func (t *blackjack) clear(p *bjPlayer) error {
	if err := t.requireBetting(p); err != nil {
		return err
	}
	p.at.PendingBet, p.at.PendingSide, p.at.Chips = 0, tablerules.BjSides{}, []tablerules.PlacedChip{}
	p.voted = false
	return nil
}

func (t *blackjack) setLayout(p *bjPlayer, bet float64, sides tablerules.BjSides) error {
	if bet < tablerules.MinBet {
		return refusef("Minimum bet is %d", tablerules.MinBet)
	}
	for _, amount := range []float64{bet, sides.PerfectPairs, sides.TwentyOnePlusThree} {
		if amount > tablerules.MaxBet {
			return errMaximum
		}
		if amount > 0 && amount < tablerules.MinBet {
			return refusef("Minimum bet is %d", tablerules.MinBet)
		}
	}
	if bet+sides.Total() > p.balance {
		return errNotEnough
	}
	p.at.PendingBet, p.at.PendingSide = bet, sides
	p.at.Chips = layoutChips(
		tablerules.PlacedChip{Spot: tablerules.BjMain, Amount: bet},
		tablerules.PlacedChip{Spot: tablerules.BjPerfectPairs, Amount: sides.PerfectPairs},
		tablerules.PlacedChip{Spot: tablerules.BjTwentyOnePlusThree, Amount: sides.TwentyOnePlusThree})
	return nil
}

// layoutChips is a whole layout put down at once: one entry per spot with a bet on it.
func layoutChips(bets ...tablerules.PlacedChip) []tablerules.PlacedChip {
	chips := []tablerules.PlacedChip{}
	for _, bet := range bets {
		if bet.Amount > 0 {
			chips = append(chips, bet)
		}
	}
	return chips
}

func (t *blackjack) scale(p *bjPlayer, a action) error {
	if err := t.requireBetting(p); err != nil {
		return err
	}
	factor, err := a.factor()
	if err != nil {
		return err
	}
	bet, sides := p.at.PendingBet, p.at.PendingSide
	if bet <= 0 {
		bet, sides = p.at.LastBet, p.at.LastSide
	}
	if bet == 0 {
		return errNothingToScale
	}
	return t.setLayout(p, tablerules.ScaleAmount(bet, factor), tablerules.BjSides{
		PerfectPairs:       scaleSide(sides.PerfectPairs, factor),
		TwentyOnePlusThree: scaleSide(sides.TwentyOnePlusThree, factor),
	})
}

// scaleSide: a side bet halved under the minimum drops off rather than blocking the rest.
func scaleSide(bet, factor float64) float64 {
	if scaled := tablerules.ScaleAmount(bet, factor); scaled >= tablerules.MinBet {
		return scaled
	}
	return 0
}

func (t *blackjack) hasBet(p *bjPlayer) bool { return p.at.PendingBet > 0 }

func (t *blackjack) again(p *bjPlayer) tablerules.BjSeat {
	next := t.newSeat()
	next.LastBet, next.LastSide = p.at.LastBet, p.at.LastSide
	return next
}

func (t *blackjack) enterBetting() {
	if !t.newRound() {
		return
	}
	t.dealer = nil
	t.turn = nil
	t.text = "Place your bets"
	t.openBetting()
}

func (t *blackjack) deal() {
	for _, p := range t.inSeats() {
		seat := &p.at
		if seat.PendingBet <= 0 || !p.connected {
			continue
		}
		main := app.TableStake{Amount: seat.PendingBet, Kind: "bet"}
		stakes := []app.TableStake{main}
		if seat.PendingSide.PerfectPairs > 0 {
			stakes = append(stakes, app.TableStake{Amount: seat.PendingSide.PerfectPairs, Kind: tablerules.BjPerfectPairs})
		}
		if seat.PendingSide.TwentyOnePlusThree > 0 {
			stakes = append(stakes, app.TableStake{Amount: seat.PendingSide.TwentyOnePlusThree, Kind: tablerules.BjTwentyOnePlusThree})
		}
		if t.stake(p, stakes...) != nil {
			// Short for the side bets: play the main bet alone if it fits.
			if err := t.stake(p, main); err != nil {
				t.sitOut(p, err)
				continue
			}
			seat.PendingSide = tablerules.BjSides{}
		}
		seat.Hands = []*tablerules.BjHand{t.newHand(seat.PendingBet, false)}
		seat.LastBet, seat.LastSide = seat.PendingBet, seat.PendingSide
		seat.Chips = []tablerules.PlacedChip{}
	}
	if t.closeBetting() {
		t.dealCards()
	}
}

// inPlay is every seat with a hand this round.
func (t *blackjack) inPlay() []*bjPlayer {
	return slices.DeleteFunc(t.inSeats(), func(p *bjPlayer) bool { return len(p.at.Hands) == 0 })
}

func (t *blackjack) newHand(bet float64, fromSplit bool) *tablerules.BjHand {
	t.handSeq++
	return &tablerules.BjHand{ID: "h" + strconv.Itoa(t.handSeq), Bet: bet, Status: tablerules.BjPlaying, FromSplit: fromSplit}
}

func (t *blackjack) dealCards() {
	if t.shoe.NeedsShuffle() {
		t.shoe.Shuffle()
		t.event(shuffleEvent{"shuffle"})
	}
	seats := t.inPlay()
	for round := range 2 {
		for _, p := range seats {
			p.at.Hands[0].Cards = append(p.at.Hands[0].Cards, t.shoe.Draw())
		}
		if round == 0 {
			t.dealer = append(t.dealer, t.shoe.Draw())
		} else {
			t.dealer = append(t.dealer, t.shoe.DrawHidden())
		}
	}
	for _, p := range seats {
		if hand := p.at.Hands[0]; hand.IsBlackjack() {
			hand.Status = tablerules.BjBlackjack
		}
	}
	t.text = "Dealing"
	t.advance("dealing", bjDealing)
}

func (t *blackjack) afterDeal() {
	up := t.dealer[0]
	// Side bets are decided by the opening cards; their money moves at settlement.
	for _, p := range t.inPlay() {
		seat := &p.at
		if seat.PendingSide.Total() == 0 {
			continue
		}
		seat.SideResults = tablerules.BjSettleSides(seat.PendingSide, seat.Hands[0].Cards[0], seat.Hands[0].Cards[1], up)
		for _, r := range seat.SideResults {
			if r.Payout > 0 {
				t.event(bjSideEvent{"side", p.index, p.Name, r.Name() + ": " + *r.Label, r.Payout})
			}
		}
	}
	switch tablerules.BjValue(up.Rank) {
	case 11:
		t.text = "Insurance?"
		t.advance("insurance", bjInsurance)
	case 10:
		t.peek()
	default:
		t.nextTurn()
	}
}

func (t *blackjack) insure(p *bjPlayer, take bool) error {
	if t.phase != "insurance" {
		return refusal("Insurance is closed")
	}
	seat := &p.at
	if len(seat.Hands) == 0 {
		return refusal("You are not in this round")
	}
	if seat.InsuranceDecided {
		return refusal("Already decided")
	}
	if take {
		cost := tablerules.BjInsuranceCost(seat.Hands[0].Bet)
		if err := t.stake(p, app.TableStake{Amount: cost, Kind: "insurance"}); err != nil {
			return err
		}
		seat.Insurance = cost
	}
	seat.InsuranceDecided = true
	if !slices.ContainsFunc(t.inPlay(), func(p *bjPlayer) bool { return !p.at.InsuranceDecided && p.connected }) {
		t.peek()
	}
	return nil
}

// peek looks under the hole card once insurance is closed.
func (t *blackjack) peek() {
	if !tablerules.BjDealerHasBlackjack(t.dealer) {
		t.nextTurn()
		return
	}
	t.revealHole()
	t.text = "Dealer has blackjack"
	t.dealerPause(t.settleRound)
}

func (t *blackjack) revealHole() { t.dealer[1].Hidden = false }

func (t *blackjack) dealerPause(then func()) {
	t.setPhase("dealer", bjDealerDraw)
	t.schedule(bjDealerDraw, then)
}

// ─── turns ───────────────────────────────────────────────────────────────────

// nextTurn moves to the next hand still playing, in seat order, or to the dealer.
func (t *blackjack) nextTurn() {
	for _, p := range t.inPlay() {
		from := 0
		if t.turn != nil {
			if p.index < t.turn.seat {
				continue
			}
			if p.index == t.turn.seat {
				from = t.turn.hand
			}
		}
		for i := from; i < len(p.at.Hands); i++ {
			if p.at.Hands[i].Status == tablerules.BjPlaying {
				t.turn = &bjTurnAt{p.index, i}
				t.startTurn(p)
				return
			}
		}
	}
	t.dealerTurn()
}

func (t *blackjack) startTurn(p *bjPlayer) {
	t.text = p.Name + " to act"
	clock := bjTurn
	if !p.connected {
		clock = bjTurnGone
	}
	t.advance("playing", clock)
}

// activeHand is the hand whose turn it is, nil when there is none.
func (t *blackjack) activeHand() *tablerules.BjHand {
	if t.turn == nil {
		return nil
	}
	p := t.players[t.turn.seat]
	if p == nil || t.turn.hand >= len(p.at.Hands) {
		return nil
	}
	return p.at.Hands[t.turn.hand]
}

// beat holds on the hand that just finished before moving on.
func (t *blackjack) beat() {
	t.setPhase("beat", 0)
	t.schedule(bjActionBeat, t.nextTurn)
}

func (t *blackjack) play(p *bjPlayer, move string) error {
	hand := t.activeHand()
	if t.phase != "playing" || hand == nil || t.turn.seat != p.index {
		return refusal("Not your turn")
	}
	seat := &p.at
	draw := func() int {
		hand.Cards = append(hand.Cards, t.shoe.Draw())
		total, _ := tablerules.BjScore(hand.Cards)
		return total
	}
	// finish ends the hand; a hand not finished gets a fresh clock.
	finish := func(status tablerules.BjHandStatus) {
		hand.Status = status
		t.beat()
	}
	switch move {
	case "hit":
		switch total := draw(); {
		case total > 21:
			finish(tablerules.BjBusted)
		case total == 21:
			finish(tablerules.BjStood)
		default:
			t.startTurn(p)
		}
	case "stand":
		finish(tablerules.BjStood)
	case "double":
		if !hand.CanDouble() {
			return refusal("You can't double now")
		}
		if err := t.stake(p, app.TableStake{Amount: hand.Bet, Kind: "double"}); err != nil {
			return err
		}
		hand.Doubled = true
		if draw() > 21 {
			finish(tablerules.BjBusted)
		} else {
			finish(tablerules.BjStood)
		}
	case "split":
		if !hand.CanSplit(len(seat.Hands)) {
			return refusal("You can't split now")
		}
		if err := t.stake(p, app.TableStake{Amount: hand.Bet, Kind: "split"}); err != nil {
			return err
		}
		sibling := t.newHand(hand.Bet, true)
		sibling.Cards = []tablerules.Card{hand.Cards[1]}
		hand.FromSplit = true
		hand.Cards = hand.Cards[:1]
		total := draw()
		sibling.Cards = append(sibling.Cards, t.shoe.Draw())
		if other, _ := tablerules.BjScore(sibling.Cards); other == 21 {
			// Like any other 21: it stands, its turn never comes.
			sibling.Status = tablerules.BjStood
		}
		seat.Hands = slices.Insert(seat.Hands, t.turn.hand+1, sibling)
		switch {
		case hand.Cards[0].Rank == tablerules.Ace:
			// Split aces take one card each.
			sibling.Status = tablerules.BjStood
			finish(tablerules.BjStood)
		case total == 21:
			finish(tablerules.BjStood)
		default:
			t.startTurn(p)
		}
	case "surrender":
		if !hand.CanSurrender(len(seat.Hands)) {
			return refusal("You can't surrender now")
		}
		finish(tablerules.BjSurrendered)
	default:
		return errUnknownAction
	}
	t.event(bjActionEvent{"action", p.index, p.Name, move})
	return nil
}

// ─── dealer and settlement ───────────────────────────────────────────────────

func (t *blackjack) dealerTurn() {
	t.turn = nil
	t.revealHole()
	t.text = "Dealer plays"
	// The dealer only draws when a standing hand could still be beaten.
	contested := slices.ContainsFunc(t.inPlay(), func(p *bjPlayer) bool {
		return slices.ContainsFunc(p.at.Hands, func(h *tablerules.BjHand) bool { return h.Status == tablerules.BjStood })
	})
	if contested {
		t.dealerPause(t.dealerStep)
	} else {
		t.dealerPause(t.settleRound)
	}
}

func (t *blackjack) dealerStep() {
	if !tablerules.BjDealerHits(t.dealer) {
		t.settleRound()
		return
	}
	t.dealer = append(t.dealer, t.shoe.Draw())
	t.dealerPause(t.dealerStep)
}

func (t *blackjack) settleRound() {
	t.revealHole()
	dealerBj := tablerules.BjDealerHasBlackjack(t.dealer)
	dealer, _ := tablerules.BjScore(t.dealer)
	var payouts []payout
	for _, p := range t.inPlay() {
		seat := &p.at
		r := payout{playerID: p.ID}
		var bets []tablerules.BetReturn
		add := func(stake, paid float64) {
			r.staked += stake
			r.paid += paid
			bets = append(bets, tablerules.BetReturn{Stake: stake, Payout: paid})
		}
		hands := []map[string]any{}
		for _, hand := range seat.Hands {
			status, paid := hand.Settle(t.dealer)
			net := money.Normalize(paid - hand.Stake())
			hand.Status, hand.Payout, hand.Net = status, &paid, &net
			add(hand.Stake(), paid)
			cards := []string{}
			for _, c := range hand.Cards {
				cards = append(cards, c.Code())
			}
			hands = append(hands, map[string]any{"cards": cards, "status": status, "bet": hand.Bet, "doubled": hand.Doubled})
		}
		if seat.Insurance > 0 {
			// Not one of the bets the win missions look at.
			r.staked += seat.Insurance
			if dealerBj {
				r.paid += money.PayFor(seat.Insurance, 1+tablerules.BjInsurancePays)
			}
		}
		for _, side := range seat.SideResults {
			add(side.Stake, side.Payout)
		}
		r.multiple = tablerules.BestMultiple(bets...)
		r.summary = map[string]any{"hands": hands, "dealer": dealer, "insurance": seat.Insurance}
		payouts = append(payouts, r)
	}
	t.settle(payouts)
	seats := len(t.inSeats())
	if seats == 0 {
		return
	}
	switch {
	case dealerBj:
		t.text = "Dealer has blackjack"
	case dealer > 21:
		t.text = fmt.Sprintf("Dealer busts with %d", dealer)
	default:
		t.text = fmt.Sprintf("Dealer stands on %d", dealer)
	}
	t.showResult(min(bjPayoutMax, bjPayoutBase+time.Duration(seats-1)*bjPayoutPerExtraSeat))
}

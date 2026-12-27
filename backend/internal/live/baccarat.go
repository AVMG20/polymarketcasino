package live

import (
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/tablerules"
)

const (
	bacDealing = 4_000 * time.Millisecond
	bacResolve = 2_500 * time.Millisecond
	bacPayout  = 3_500 * time.Millisecond
	// bacHistory is how many hands the roads remember.
	bacHistory = 72
)

type bacPlayer = player[tablerules.BacSeat]

// baccarat (punto banco) has no decisions: a round is betting, then one hand dealt in
// full and revealed at the client's pace, then settlement. Eight decks, reshuffled at
// the cut card; the roads reset with the shoe.
type baccarat struct {
	table[tablerules.BacSeat]
	shoe    *tablerules.Shoe
	hand    *tablerules.BacRound
	history []tablerules.BacHistoryEntry
}

func newBaccarat(env environment, r rng.Rng) *baccarat {
	t := &baccarat{shoe: tablerules.NewShoe(r, 8, 0.85), history: []tablerules.BacHistoryEntry{}}
	t.init(env, tableConfig{slug: "baccarat", name: "Baccarat", seats: 5}, t)
	return t
}

func (t *baccarat) newSeat() tablerules.BacSeat {
	return tablerules.BacSeat{Chips: []tablerules.PlacedChip{}}
}

func (t *baccarat) seat(p *bacPlayer, _ bool) any { return p.at }

func (t *baccarat) shared() any {
	return tablerules.BacShared{Round: t.hand, History: t.history, Shoe: t.shoe.Info()}
}

func (t *baccarat) start() { t.enterBetting() }

func (t *baccarat) act(p *bacPlayer, a action) error {
	if t.phase != phaseBetting {
		return errBettingClosed
	}
	seat := &p.at
	switch a["t"] {
	case "bet":
		spot := a.text("spot")
		bet := seat.Bets.Spot(spot)
		if bet == nil {
			return refusal("Invalid bet")
		}
		amount, err := a.chip()
		if err != nil {
			return err
		}
		if *bet+amount > tablerules.MaxBet {
			return errMaximum
		}
		if seat.Bets.Total()+amount > p.balance {
			return errNotEnough
		}
		*bet += amount
		seat.Chips = append(seat.Chips, tablerules.PlacedChip{Spot: spot, Amount: amount})
	case "undo":
		if n := len(seat.Chips); n > 0 {
			*seat.Bets.Spot(seat.Chips[n-1].Spot) -= seat.Chips[n-1].Amount
			seat.Chips = seat.Chips[:n-1]
		}
		if seat.Bets.Total() == 0 {
			p.voted = false
		}
	case "clear":
		seat.Bets, seat.Chips = tablerules.BacBets{}, []tablerules.PlacedChip{}
		p.voted = false
	case "repeat":
		if seat.LastBets.Total() == 0 {
			return errNoLastBet
		}
		return t.setLayout(p, seat.LastBets)
	case "scale":
		factor, err := a.factor()
		if err != nil {
			return err
		}
		bets := seat.Bets
		if bets.Total() == 0 {
			bets = seat.LastBets
		}
		if bets.Total() == 0 {
			return errNothingToScale
		}
		for _, spot := range tablerules.BacSpots {
			bet := bets.Spot(spot)
			*bet = scaleSide(*bet, factor)
		}
		return t.setLayout(p, bets)
	default:
		return errUnknownAction
	}
	return nil
}

func (t *baccarat) setLayout(p *bacPlayer, bets tablerules.BacBets) error {
	total := bets.Total()
	if total == 0 {
		return refusef("Minimum bet is %d", tablerules.MinBet)
	}
	var chips [len(tablerules.BacSpots)]tablerules.PlacedChip
	for i, spot := range tablerules.BacSpots {
		chips[i] = tablerules.PlacedChip{Spot: spot, Amount: *bets.Spot(spot)}
		if chips[i].Amount > tablerules.MaxBet {
			return errMaximum
		}
	}
	if total > p.balance {
		return errNotEnough
	}
	p.at.Bets, p.at.Chips = bets, layoutChips(chips[:]...)
	return nil
}

func (t *baccarat) hasBet(p *bacPlayer) bool { return p.at.Bets.Total() > 0 }

func (t *baccarat) again(p *bacPlayer) tablerules.BacSeat {
	next := t.newSeat()
	next.LastBets = p.at.LastBets
	return next
}

func (t *baccarat) phaseEnd(phase string) {
	switch phase {
	case phaseBetting:
		t.deal()
	case "dealing":
		t.advance("resolve", bacResolve)
	case "resolve":
		t.settleRound()
	case phasePayout:
		t.enterBetting()
	}
}

func (t *baccarat) enterBetting() {
	if !t.newRound() {
		return
	}
	if t.shoe.NeedsShuffle() {
		t.shoe.Shuffle()
		t.history = []tablerules.BacHistoryEntry{}
		t.event(shuffleEvent{"shuffle"})
	}
	t.hand = nil
	t.text = "Place your bets"
	t.openBetting()
}

func (t *baccarat) deal() {
	for _, p := range t.inSeats() {
		seat := &p.at
		if seat.Bets.Total() == 0 || !p.connected {
			continue
		}
		var stakes []app.TableStake
		for _, spot := range tablerules.BacSpots {
			if bet := *seat.Bets.Spot(spot); bet > 0 {
				stakes = append(stakes, app.TableStake{Amount: bet, Kind: spot})
			}
		}
		if err := t.stake(p, stakes...); err != nil {
			t.sitOut(p, err)
		} else {
			seat.Staked, seat.LastBets = seat.Bets, seat.Bets
		}
		seat.Bets, seat.Chips = tablerules.BacBets{}, []tablerules.PlacedChip{}
	}
	if !t.closeBetting() {
		return
	}
	t.hand = tablerules.DealBaccarat(t.shoe)
	switch t.hand.Winner {
	case tablerules.BacPlayer:
		t.text = "Player wins"
	case tablerules.BacBanker:
		t.text = "Banker wins"
	default:
		t.text = "Tie"
	}
	t.advance("dealing", bacDealing)
}

func (t *baccarat) settleRound() {
	var payouts []payout
	for _, p := range t.inSeats() {
		bets := p.at.Staked
		staked := bets.Total()
		if staked == 0 {
			continue
		}
		paid, returns := t.hand.Resolve(bets)
		payouts = append(payouts, payout{
			playerID: p.ID, staked: staked, paid: paid, multiple: tablerules.BestMultiple(returns...),
			summary: map[string]any{"bets": bets, "winner": t.hand.Winner, "player": t.hand.PlayerTotal, "banker": t.hand.BankerTotal},
		})
	}
	t.settle(payouts)
	if len(t.history) == bacHistory {
		t.history = append(t.history[:0], t.history[1:]...)
	}
	t.history = append(t.history, t.hand.BacHistoryEntry)
	if !t.empty() {
		t.showResult(bacPayout)
	}
}

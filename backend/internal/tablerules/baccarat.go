package tablerules

import "polynuxcasino/internal/money"

// Punto banco. There is no player decision anywhere, so a round is one call to DealBaccarat.

// The five spots, in the order everything runs through them.
const (
	BacPlayer     = "player"
	BacBanker     = "banker"
	BacTie        = "tie"
	BacPlayerPair = "playerPair"
	BacBankerPair = "bankerPair"
)

var BacSpots = [...]string{BacPlayer, BacBanker, BacTie, BacPlayerPair, BacBankerPair}

// BacBets is one amount per spot.
type BacBets struct {
	Player     float64 `json:"player"`
	Banker     float64 `json:"banker"`
	Tie        float64 `json:"tie"`
	PlayerPair float64 `json:"playerPair"`
	BankerPair float64 `json:"bankerPair"`
}

// Spot is the amount on a spot, nil when there is no such spot.
func (b *BacBets) Spot(spot string) *float64 {
	switch spot {
	case BacPlayer:
		return &b.Player
	case BacBanker:
		return &b.Banker
	case BacTie:
		return &b.Tie
	case BacPlayerPair:
		return &b.PlayerPair
	case BacBankerPair:
		return &b.BankerPair
	}
	return nil
}

// Total is every spot together.
func (b BacBets) Total() float64 {
	return money.Sum(b.Player, b.Banker, b.Tie, b.PlayerPair, b.BankerPair)
}

// bacValue is a card's pips: tens and faces count zero, an ace one.
func bacValue(r Rank) int {
	if r == Ace {
		return 1
	}
	if v := highValue(r); v < 10 {
		return v
	}
	return 0
}

func bacTotal(cards []Card) int {
	sum := 0
	for _, c := range cards {
		sum += bacValue(c.Rank)
	}
	return sum % 10
}

// bankerDraws is the banker's third-card rule. playerThird is the value of the
// player's third card, or -1 when the player stood.
func bankerDraws(total, playerThird int) bool {
	switch {
	case total >= 7:
		return false
	case total <= 2:
		return true
	case playerThird < 0:
		return total <= 5
	}
	switch total {
	case 3:
		return playerThird != 8
	case 4:
		return playerThird >= 2 && playerThird <= 7
	case 5:
		return playerThird >= 4 && playerThird <= 7
	}
	return playerThird == 6 || playerThird == 7
}

// BacHistoryEntry is one past hand on the roads.
type BacHistoryEntry struct {
	// Winner is "player", "banker" or "tie".
	Winner     string `json:"winner"`
	PlayerPair bool   `json:"playerPair"`
	BankerPair bool   `json:"bankerPair"`
}

// BacRound is one complete hand.
type BacRound struct {
	BacHistoryEntry
	PlayerCards []Card `json:"playerCards"`
	BankerCards []Card `json:"bankerCards"`
	PlayerTotal int    `json:"playerTotal"`
	BankerTotal int    `json:"bankerTotal"`
	Natural     bool   `json:"natural"`
}

// DealBaccarat deals one complete hand. Cards come off the shoe in table order: P, B, P, B, then thirds.
func DealBaccarat(shoe *Shoe) *BacRound {
	player, banker := make([]Card, 0, 3), make([]Card, 0, 3)
	for range 2 {
		player = append(player, shoe.Draw())
		banker = append(banker, shoe.Draw())
	}
	// A two-card 8 or 9 ends the hand before either side draws.
	natural := bacTotal(player) >= 8 || bacTotal(banker) >= 8
	if !natural {
		third := -1
		if bacTotal(player) <= 5 {
			c := shoe.Draw()
			player = append(player, c)
			third = bacValue(c.Rank)
		}
		if bankerDraws(bacTotal(banker), third) {
			banker = append(banker, shoe.Draw())
		}
	}
	r := &BacRound{PlayerCards: player, BankerCards: banker, PlayerTotal: bacTotal(player), BankerTotal: bacTotal(banker), Natural: natural}
	r.Winner = BacTie
	if r.PlayerTotal > r.BankerTotal {
		r.Winner = BacPlayer
	} else if r.BankerTotal > r.PlayerTotal {
		r.Winner = BacBanker
	}
	// The pair bets look at the first two cards only: same rank, any suits.
	r.PlayerPair = player[0].Rank == player[1].Rank
	r.BankerPair = banker[0].Rank == banker[1].Rank
	return r
}

// SpotReturn is what amount on a spot returns, stake included, rounded down to
// 0.0001 coin. Player and Banker push on a tie. Banker pays 0.95: the 5% commission
// keeps its edge near Player's even though it wins more often.
func (e BacHistoryEntry) SpotReturn(spot string, amount float64) float64 {
	if amount <= 0 {
		return 0
	}
	pays, won := 11.0, false
	switch spot {
	case BacPlayer, BacBanker:
		if e.Winner == BacTie {
			return amount
		}
		pays, won = 1, e.Winner == spot
		if spot == BacBanker {
			pays = 0.95
		}
	case BacTie:
		pays, won = 8, e.Winner == BacTie
	case BacPlayerPair:
		won = e.PlayerPair
	case BacBankerPair:
		won = e.BankerPair
	}
	if !won {
		return 0
	}
	return money.Sum(amount, money.PayFor(amount, pays))
}

// Resolve is what every spot returned together, and each bet on its own.
func (e BacHistoryEntry) Resolve(bets BacBets) (payout float64, returns []BetReturn) {
	var paid [len(BacSpots)]float64
	for i, spot := range BacSpots {
		amount := *bets.Spot(spot)
		paid[i] = e.SpotReturn(spot, amount)
		returns = append(returns, BetReturn{amount, paid[i]})
	}
	return money.Sum(paid[:]...), returns
}

// BacSeat is a baccarat seat as the table shows it.
type BacSeat struct {
	// Bets are the chips on the layout during betting; staked when betting closes.
	Bets     BacBets      `json:"bets"`
	Chips    []PlacedChip `json:"chips"`
	LastBets BacBets      `json:"lastBets"`
	// Staked is what this seat had riding on the hand being dealt.
	Staked BacBets `json:"staked"`
}

// BacShared is the table-wide half of a baccarat snapshot.
type BacShared struct {
	Round   *BacRound         `json:"round"`
	History []BacHistoryEntry `json:"history"`
	Shoe    ShoeInfo          `json:"shoe"`
}

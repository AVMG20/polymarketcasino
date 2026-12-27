package live

import (
	"errors"
	"net/http"
	"strconv"
	"sync"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/app"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
)

// fakeHouse is a casino in memory: the ledger's rules without a database, and
// switches to make things fail.
type fakeHouse struct {
	mu      sync.Mutex
	players map[string]*fakePlayer
	wagers  []*fakeWager
	settled []app.Settlement
	// refuseSettle makes every settle fail, as a broken database would.
	refuseSettle bool
	// stars is handed out (once) by OwnStarChange.
	stars map[string]*app.StarChange
	// gridReads counts Walkable calls; look is each player's avatar.
	gridReads int
	looks     map[string]rules.AvatarLook
	// onVisitorRakeback hears a visitor's settle, as app.App.OnVisitorRakeback does.
	onVisitorRakeback func(app.VisitorRakeback)
}

type fakePlayer struct {
	coins, chips          float64
	built                 bool
	rakeback, fromVisitor float64
}

type fakeWager struct {
	id, playerID  string
	amount, chips float64
	open          bool
}

func newFakeHouse() *fakeHouse {
	return &fakeHouse{players: map[string]*fakePlayer{}, stars: map[string]*app.StarChange{}, looks: map[string]rules.AvatarLook{}, onVisitorRakeback: func(app.VisitorRakeback) {}}
}

func (h *fakeHouse) add(id string, coins, chips float64) {
	h.players[id] = &fakePlayer{coins: coins, chips: chips, built: true}
}

func (h *fakeHouse) held(id string) app.Balances {
	p := h.players[id]
	return app.Balances{Coins: p.coins, Chips: p.chips}
}

func (h *fakeHouse) Balances(id string) (app.Balances, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.held(id), nil
}

func (h *fakeHouse) StakeWagers(id, game string, round int, stakes []app.TableStake) (app.StakedWagers, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	p := h.players[id]
	before, taken := *p, []*fakeWager{}
	var ids []string
	for _, s := range stakes {
		split := rules.SplitStake(s.Amount, p.coins, p.chips)
		if split == nil {
			*p = before
			return app.StakedWagers{}, apierr.New(400, "Not enough coins or chips")
		}
		p.coins, p.chips = money.Normalize(p.coins-split.Coins), money.Normalize(p.chips-split.Chips)
		w := &fakeWager{id: strconv.Itoa(len(h.wagers) + len(taken)), playerID: id, amount: s.Amount, chips: split.Chips, open: true}
		taken, ids = append(taken, w), append(ids, w.id)
	}
	h.wagers = append(h.wagers, taken...)
	return app.StakedWagers{Balances: h.held(id), WagerIDs: ids}, nil
}

func (h *fakeHouse) claim(ids []string) (n int, amount, chips float64) {
	for _, id := range ids {
		i, _ := strconv.Atoi(id)
		if w := h.wagers[i]; w.open {
			w.open = false
			n, amount, chips = n+1, amount+w.amount, chips+w.chips
		}
	}
	return n, money.Normalize(amount), money.Normalize(chips)
}

func (h *fakeHouse) SettleWagers(s app.Settlement) (app.SettledWagers, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.refuseSettle {
		return app.SettledWagers{}, errors.New("disk full")
	}
	p := h.players[s.PlayerID]
	n, amount, chips := h.claim(s.WagerIDs)
	if n == 0 {
		return app.SettledWagers{Outcome: app.SettleClosed}, nil
	}
	if n != len(s.WagerIDs) || !money.Same(amount, s.Staked) {
		p.coins, p.chips = money.Normalize(p.coins+amount-chips), money.Normalize(p.chips+chips)
		return app.SettledWagers{Balances: h.held(s.PlayerID), Outcome: app.SettleReturned}, nil
	}
	h.settled = append(h.settled, s)
	p.chips = money.Normalize(p.chips + s.Payout)
	out := app.SettledWagers{Balances: h.held(s.PlayerID)}
	back := rules.RakebackOf(s.Staked)
	if s.Host != "" && back > 0 {
		host := h.players[s.Host]
		host.fromVisitor = money.Normalize(host.fromVisitor + back)
		h.onVisitorRakeback(app.VisitorRakeback{Host: s.Host, PlayerID: s.PlayerID, Game: s.Game, Amount: back, Pot: host.fromVisitor})
	} else if back > 0 {
		p.rakeback = money.Normalize(p.rakeback + back)
		out.RakebackPot = new(p.rakeback)
	}
	return out, nil
}

func (h *fakeHouse) RefundWagers(id, _ string, ids []string) (app.RefundedWagers, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	_, amount, chips := h.claim(ids)
	if amount == 0 {
		return app.RefundedWagers{}, nil
	}
	p := h.players[id]
	p.coins, p.chips = money.Normalize(p.coins+amount-chips), money.Normalize(p.chips+chips)
	return app.RefundedWagers{Balances: h.held(id), Amount: amount}, nil
}

func (h *fakeHouse) open(id string) (ids []string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, w := range h.wagers {
		if w.open && w.playerID == id {
			ids = append(ids, w.id)
		}
	}
	return ids
}

func (h *fakeHouse) OwnStarChange(id string, _ []app.StarChange) *app.StarChange {
	h.mu.Lock()
	defer h.mu.Unlock()
	change := h.stars[id]
	delete(h.stars, id)
	return change
}

func (h *fakeHouse) MaySit(id, _, host string) (may, via bool, err error) {
	if p := h.players[host]; p != nil && p.built {
		return true, true, nil
	}
	return h.players[id].built, false, nil
}

func (h *fakeHouse) EnsureCasino(string) error { return nil }

func (h *fakeHouse) CasinoExists(id string) (bool, error) { return h.players[id] != nil, nil }

// Walkable is 10×10 open tiles with (5, 5) blocked.
func (h *fakeHouse) Walkable(string) (func(x, y int) bool, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.gridReads++
	return func(x, y int) bool { return x >= 0 && y >= 0 && x < 10 && y < 10 && (x != 5 || y != 5) }, nil
}

// PlayerFromCookie trusts the header "Player".
func (h *fakeHouse) PlayerFromCookie(r *http.Request) (*app.Player, error) {
	return h.Player(r.Header.Get("Player"))
}

func (h *fakeHouse) Player(id string) (*app.Player, error) {
	if h.players[id] == nil {
		return nil, nil
	}
	return &app.Player{ID: id, Name: "Player " + id}, nil
}

func (h *fakeHouse) Avatar(id string) rules.AvatarLook {
	h.mu.Lock()
	defer h.mu.Unlock()
	if look, ok := h.looks[id]; ok {
		return look
	}
	return rules.DefaultAvatar
}

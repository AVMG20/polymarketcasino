package games

import (
	"encoding/json"
	"fmt"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/rng"
)

const (
	minesTiles         = 25
	minesRTP           = 0.975
	minesMaxMultiplier = 1_000_000
)

// Mines is Gem Dig: a 5×5 field hides 1-24 bombs, the rest are gems. After k
// gems with m bombs the multiplier is RTP × C(25, k) / C(25 - m, k), so cashing
// out at any point returns 97.5%: no strategy beats it. The bombs are placed at
// the start and stay on the server until the round ends. Digging every gem, or
// reaching the cap, cashes out on its own.
var Mines StepGame = minesGame{}

type minesGame struct{}

type minesState struct {
	Phase string `json:"status"`
	Mines int    `json:"mines"`
	// Bombs are the bomb tiles (0-24, row × 5 + column). Secret until the round ends.
	Bombs []int `json:"bombs"`
	// Revealed are the gem tiles dug, in order.
	Revealed []int `json:"revealed"`
	// Hit is the bomb that ended the round, if one did.
	Hit *int `json:"hit"`
}

type minesView struct {
	Mines    int    `json:"mines"`
	Revealed []int  `json:"revealed"`
	Status   string `json:"status"`
	// Multiplier is the cash-out multiplier now, Next after one more gem (null when no gem is left).
	Multiplier float64  `json:"multiplier"`
	Next       *float64 `json:"next"`
	// Bombs is null until the round is over.
	Bombs []int `json:"bombs"`
	Hit   *int  `json:"hit"`
}

func minesMultiplier(mines, gems int) float64 {
	if gems <= 0 {
		return 1
	}
	fair := 1.0
	for i := range gems {
		fair *= float64(minesTiles-i) / float64(minesTiles-mines-i)
	}
	return min(minesMaxMultiplier, floorMultiplier(minesRTP*fair))
}

func (minesGame) Slug() string { return "mines" }

func (minesGame) Start(r rng.Rng, options map[string]any) (StepState, error) {
	count, ok := whole(option(options, "mines", 3.0), 1, minesTiles-1)
	if !ok {
		return nil, apierr.Rangef("Bombs must be 1 to %d", minesTiles-1)
	}
	tiles := make([]int, minesTiles)
	for i := range tiles {
		tiles[i] = i
	}
	bombs := rng.Sample(r, tiles, count)
	slices.Sort(bombs)
	return &minesState{Phase: StepOpen, Mines: count, Bombs: bombs, Revealed: []int{}}, nil
}

func (minesGame) Decode(raw []byte) (StepState, error) {
	s := &minesState{Bombs: []int{}, Revealed: []int{}}
	if err := json.Unmarshal(raw, s); err != nil {
		return nil, fmt.Errorf("mines state: %w", err)
	}
	return s, nil
}

func (s *minesState) gemsLeft() int { return minesTiles - s.Mines - len(s.Revealed) }

func (s *minesState) Status() string { return s.Phase }

func (minesGame) Act(state StepState, action map[string]any, _ rng.Rng) (StepState, error) {
	s := state.(*minesState)
	if s.Phase != StepOpen {
		return nil, apierr.Range("The round is over")
	}
	if action["type"] != "reveal" {
		return nil, apierr.Range("Dig a tile")
	}
	tile, ok := whole(action["tile"], 0, minesTiles-1)
	if !ok {
		return nil, apierr.Range("Pick a tile from 0 to 24")
	}
	if slices.Contains(s.Revealed, tile) {
		return nil, apierr.Range("That tile is already dug")
	}
	next := *s
	if slices.Contains(s.Bombs, tile) {
		next.Phase, next.Hit = StepLost, &tile
		return &next, nil
	}
	next.Revealed = append(slices.Clone(s.Revealed), tile)
	if next.gemsLeft() == 0 || minesMultiplier(next.Mines, len(next.Revealed)) >= minesMaxMultiplier {
		next.Phase = StepCashed
	}
	return &next, nil
}

func (minesGame) CanCashOut(state StepState) bool {
	s := state.(*minesState)
	return s.Phase == StepOpen && len(s.Revealed) > 0
}

func (g minesGame) CashOut(state StepState) (StepState, error) {
	s := state.(*minesState)
	if !g.CanCashOut(s) {
		return nil, apierr.Range("Dig a gem first")
	}
	next := *s
	next.Phase = StepCashed
	return &next, nil
}

func (minesGame) Multiplier(state StepState) float64 {
	s := state.(*minesState)
	if s.Phase == StepLost {
		return 0
	}
	return minesMultiplier(s.Mines, len(s.Revealed))
}

func (g minesGame) View(state StepState) any {
	s := state.(*minesState)
	view := minesView{Mines: s.Mines, Revealed: s.Revealed, Status: s.Phase, Multiplier: g.Multiplier(s), Hit: s.Hit}
	if s.Phase != StepOpen {
		view.Bombs = s.Bombs
	} else if s.gemsLeft() > 0 {
		next := minesMultiplier(s.Mines, len(s.Revealed)+1)
		view.Next = &next
	}
	return view
}

func (g minesGame) Summary(state StepState) map[string]any {
	s := state.(*minesState)
	return map[string]any{"mines": s.Mines, "gems": len(s.Revealed), "status": s.Phase, "multiplier": g.Multiplier(s)}
}

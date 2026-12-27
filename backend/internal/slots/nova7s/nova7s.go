// Package nova7s plays Supernova 7s (shared/slots/nova7s): a three-reel stepper
// with one payline. Every stop on a strip is equally likely, and so is every wedge
// on a wheel ring: what the machine shows is the maths.
//
//   - Novas (×2, ×3, ×5, ×10) are wild, multiply the line and multiply each other.
//   - Nudge: a Nova that stops one off the payline may step onto it.
//   - Aftershock: two cherries, or a Nova with a partner, hold; the third reel
//     spins once more and the line can only get better.
//   - BONUS on reel 3 spins the three-ring Supernova wheel.
//   - Nova Spins swap the drums for strips loaded with Novas that always nudge.
//     Enough Novas melt the core down: one more pull with ×10 on the middle reel.
//
// All amounts are × bet.
package nova7s

import (
	"maps"
	"math"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	reels       = 3
	maxWin      = 10_000
	nudgeChance = 0.2 // outside Nova Spins, where a Nova always nudges
	novaSpins   = 7
	meltdownAt  = 5 // Novas on the line in one feature

	wheelCost = 35
	novaCost  = 81

	buyWheel = "wheel"
	buyNova  = "nova"
)

type symbol string

const (
	blank  symbol = "blank"
	cherry symbol = "cherry"
	bar1   symbol = "bar1"
	bar2   symbol = "bar2"
	bar3   symbol = "bar3"
	bell   symbol = "bell"
	seven  symbol = "seven"
	blaze  symbol = "blaze"
	nova2  symbol = "nova2"
	nova3  symbol = "nova3"
	nova5  symbol = "nova5"
	nova10 symbol = "nova10"
	bonus  symbol = "bonus"
)

// nova is a Nova's multiplier; 0 for every other symbol.
func (s symbol) nova() int {
	switch s {
	case nova2:
		return 2
	case nova3:
		return 3
	case nova5:
		return 5
	case nova10:
		return 10
	}
	return 0
}

type strip []symbol

func newStrip(codes string) strip {
	symbols := map[rune]symbol{
		'-': blank, 'c': cherry, '1': bar1, '2': bar2, '3': bar3, 'b': bell, '7': seven, 'z': blaze,
		'd': nova2, 't': nova3, 'f': nova5, 'x': nova10, '*': bonus,
	}
	var out strip
	for _, code := range codes {
		out = append(out, symbols[code])
	}
	return out
}

// at is the symbol `offset` stops past `stop`; the strip wraps round.
func (s strip) at(stop, offset int) symbol { return s[(stop+offset+len(s))%len(s)] }

var (
	// A Nova and the BONUS always sit between blanks.
	baseStrips = [reels]strip{
		newStrip("2-2-2z-1-1-7-3-z-1-2-7-2-3-b-7-3-b-3-7-1-2-31-1-1-7-1-1-3-c-2c-c1-1-f-c2-c-c-c2-3-1-2-2-21-2-1-1-3-3b-b-1-1-c-b3-b-b-1-1-2-d-1c-"),
		newStrip("3-b-7-c3-1-3-3c-2-z2-c-2-b-2-1-1-1-3-c-1-1-2-2-c-17-d-2-2-2-2-1-3-31-b-3-c1-1-1-7c-1-2-2-2-b-c-3-x-b-7-2-1-1-13b-z-b-1-1-c-7-1-1"),
		newStrip("1-7-12-b7-1-t-2-2-z-c3-c-7-32-1-c-2c-12-3-c-c-b-1-3-c-*-1-1-1b-2-b-7-1-b-2-b1-b-z-13-12-d-1-2-7-2-2-c-1-3-3-31-c1-2-1-3-3-1-2-1-"),
	}
	// The Nova Spins drums: more Novas, more sevens, no BONUS.
	featureStrips = [reels]strip{
		newStrip("2-2-1-d-1-2-1-7c-7-2-1-32-1-d-1-7-2-z-3-3-31-1-c-t-7-1-1-2-3-c-7-2-32-2-d-b-32-b-2-3-b-1-2-f-3-1-b1-1-3-b-b-b-z-d-1z-2-1-7-1-7-b"),
		newStrip("-3-1-3-7-31-1-12-z-b-3-1-d-23-1-7-2-3-c-7-1-b-1-1b-1-d-c-1-3-b-7-1-2-x-2-b-2-1-b-1-7-c-1-z-b-2-32-7-2-d-7-1-3-2-3-1-z2-2-2-2-t-b"),
		newStrip("c-1-1-3-b-b3-2-b-3-d-1-7-27-3-1-2-12-d-1-2-1-1-3-12-7-b-z-2-z-1-d-1-2-7-3-z-b-7-b-1-1-1-1-2-t-2-2-2-3-3-3-2-1-37-c-b-7-b-d-c-1-2"),
	}
)

// Wedges of the wheel that are not a prize.
const (
	wedgeArrow = -iota - 1 // a ring inwards
	wedgeDouble
	wedgePlus // another spin
	wedgeNova // Nova Spins
)

// wheelRings from the outside in, clockwise from the pointer.
var wheelRings = [...][]int{
	{4, 8, wedgeArrow, 5, 6, wedgeDouble, 4, 7, wedgeArrow, 5, 4, wedgeNova, 6, wedgeArrow, 7, wedgePlus},
	{10, 25, wedgeArrow, 15, 40, wedgeDouble, 12, 20, wedgeArrow, 15, 30, wedgePlus},
	{1000, 30, 75, wedgeDouble, 25, 100, 40, 50},
}

// threes are the pays of a full line, best first.
var threes = [...]struct {
	kind    string
	pay     float64
	symbols []symbol
}{
	{"blaze3", 40, []symbol{blaze}},
	{"seven3", 15, []symbol{seven}},
	{"bell3", 10, []symbol{bell}},
	{"sevens", 6, []symbol{seven, blaze}},
	{"bar33", 6, []symbol{bar3}},
	{"cherry3", 5, []symbol{cherry}},
	{"bar23", 4, []symbol{bar2}},
	{"bar13", 2, []symbol{bar1}},
	{"bars", 1, []symbol{bar1, bar2, bar3}},
}

// partners is what a Nova holds on to for an aftershock, best first.
var partners = []symbol{blaze, seven, bell, bar3, bar2, bar1, cherry}

type linePay struct {
	Kind  string  `json:"kind"`
	Pay   float64 `json:"pay"`  // before the Novas multiply it
	Mult  int     `json:"mult"` // the Novas on the line multiplied together
	Total float64 `json:"total"`
	Reels []int   `json:"reels"`
}

type aftershock struct {
	Reel  int      `json:"reel"` // spins again; the other two hold
	Stop  int      `json:"stop"`
	Nudge int      `json:"nudge"`
	Line  []symbol `json:"line"`
	Pay   *linePay `json:"pay"`
	// Gain is what the line gained: it replaces the first win only when it pays more.
	Gain float64 `json:"gain"`
}

// pull is one pull of the lever.
type pull struct {
	Stops []int `json:"stops"` // the strip index on the payline
	// Nudges: per reel, the Nova at stop + nudge steps onto the line.
	Nudges     []int       `json:"nudges"`
	Line       []symbol    `json:"line"` // after the nudges
	Pay        *linePay    `json:"pay"`
	Aftershock *aftershock `json:"aftershock"`
	Win        float64     `json:"win"`
}

// finalLine is the line a pull ends on, after its aftershock.
func (p *pull) finalLine() []symbol {
	if p.Aftershock != nil {
		return p.Aftershock.Line
	}
	return p.Line
}

type wheelSpin struct {
	Ring      int `json:"ring"`
	Wedge     int `json:"wedge"`
	Mult      int `json:"mult"`
	SpinsLeft int `json:"spinsLeft"`
	Bank      int `json:"bank"`
}

type wheel struct {
	Spins []wheelSpin `json:"spins"`
	// Mult is the wheel's multiplier at the end; Nova Spins won on it pay × this too.
	Mult      int `json:"mult"`
	Prize     int `json:"prize"`
	NovaSpins int `json:"novaSpins"`
}

type feature struct {
	Spins    []*pull `json:"spins"`
	Heat     []int   `json:"heat"` // Novas on the line so far, after each spin
	Meltdown *pull   `json:"meltdown"`
	Mult     int     `json:"mult"`
	Win      float64 `json:"win"`
}

type result struct {
	Bought *string  `json:"bought"`
	Spin   *pull    `json:"spin"` // null when Nova Spins were bought
	Wheel  *wheel   `json:"wheel"`
	Nova   *feature `json:"nova"`
	Win    float64  `json:"win"`
	Capped bool     `json:"capped"`
}

type summary struct {
	Bet       float64 `json:"bet"`
	Buy       *string `json:"buy"`
	Win       float64 `json:"win"`
	Wheel     bool    `json:"wheel"`
	Ring      *int    `json:"ring"` // the innermost one reached
	FreeSpins int     `json:"freeSpins"`
	Meltdown  bool    `json:"meltdown"`
	Capped    bool    `json:"capped"`
}

// Play is one round; { buy: 'wheel' | 'nova' } buys a feature.
func Play(in play.Input) (play.Outcome, error) {
	buy, err := parseBuy(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	res := playRound(in.Rng, buy)
	stake := in.Bet
	switch buy {
	case buyWheel:
		stake = money.CostFor(in.Bet, wheelCost)
	case buyNova:
		stake = money.CostFor(in.Bet, novaCost)
	}
	sum := summary{Bet: in.Bet, Buy: res.Bought, Win: res.Win, Capped: res.Capped}
	if res.Wheel != nil {
		ring := 0
		for _, s := range res.Wheel.Spins {
			ring = max(ring, s.Ring)
		}
		sum.Wheel, sum.Ring = true, &ring
	}
	if res.Nova != nil {
		sum.FreeSpins, sum.Meltdown = len(res.Nova.Spins), res.Nova.Meltdown != nil
	}
	return play.Outcome{Stake: stake, Payout: money.PayFor(in.Bet, res.Win), Result: res, Summary: sum}, nil
}

// parseBuy returns "" without a buy.
func parseBuy(options map[string]any) (string, error) {
	for _, name := range slices.Sorted(maps.Keys(options)) {
		if name != "buy" {
			return "", apierr.Range("Unknown option " + name)
		}
	}
	value, given := options["buy"]
	if !given {
		return "", nil
	}
	if value != buyWheel && value != buyNova {
		return "", apierr.Range("buy must be wheel or nova")
	}
	return value.(string), nil
}

func playRound(r rng.Rng, buy string) result {
	var res result
	if buy != "" {
		res.Bought = &buy
	}
	total := 0.0
	spins, mult := 0, 1
	switch buy {
	case buyNova:
		spins = novaSpins
	case buyWheel:
		res.Spin = bonusPull(r)
	default:
		res.Spin = pullLever(r, &baseStrips, nudgeChance, false)
	}
	if res.Spin != nil {
		total = res.Spin.Win
		if res.Spin.finalLine()[2] == bonus {
			res.Wheel = spinWheel(r)
			spins, mult = res.Wheel.NovaSpins, res.Wheel.Mult
			total += float64(res.Wheel.Prize)
		}
	}
	if spins > 0 {
		res.Nova = playNovaSpins(r, spins, mult)
		total += res.Nova.Win
	}
	res.Win, res.Capped = math.Min(maxWin, total), total >= maxWin
	return res
}

// pullLever is one pull with its nudges and its aftershock. welded keeps the ×10 Nova on the middle reel.
func pullLever(r rng.Rng, strips *[reels]strip, nudgeChance float64, welded bool) *pull {
	p := &pull{Stops: make([]int, reels), Nudges: make([]int, reels), Line: make([]symbol, reels)}
	for i, s := range strips {
		if welded && i == 1 {
			p.Stops[i], p.Line[i] = slices.Index(s, nova10), nova10
			continue
		}
		p.Stops[i], p.Nudges[i], p.Line[i] = drawReel(r, s, nudgeChance)
	}
	p.Pay = payOf(p.Line)
	if p.Pay != nil {
		p.Win = p.Pay.Total
	}
	if reel := aftershockReel(p.Line, p.Pay); reel >= 0 {
		a := &aftershock{Reel: reel, Line: slices.Clone(p.Line)}
		a.Stop, a.Nudge, a.Line[reel] = drawReel(r, strips[reel], nudgeChance)
		a.Pay = payOf(a.Line)
		if a.Pay != nil {
			a.Gain = math.Max(0, a.Pay.Total-p.Win)
		}
		p.Aftershock = a
		p.Win += a.Gain
	}
	return p
}

func drawReel(r rng.Rng, s strip, nudgeChance float64) (stop, nudge int, landed symbol) {
	stop = rng.Int(r, 0, len(s)-1)
	// Novas sit between blanks, so a nudge never takes a symbol off the line.
	if s[stop] == blank {
		side := 0
		if s.at(stop, -1).nova() > 0 {
			side = -1
		} else if s.at(stop, 1).nova() > 0 {
			side = 1
		}
		if side != 0 && r.Next() < nudgeChance {
			nudge = side
		}
	}
	return stop, nudge, s.at(stop, nudge)
}

// payOf is the best pay on a line, or nil. Novas stand in for anything but the BONUS, so a Nova alone still pays as a cherry.
func payOf(line []symbol) *linePay {
	mult := 1
	for _, s := range line {
		mult *= max(1, s.nova())
	}
	pay := func(kind string, pay float64, reels []int) *linePay {
		return &linePay{Kind: kind, Pay: pay, Mult: mult, Total: float64(pay * float64(mult)), Reels: reels}
	}
	for _, three := range threes {
		if !slices.ContainsFunc(line, func(s symbol) bool { return s.nova() == 0 && !slices.Contains(three.symbols, s) }) {
			return pay(three.kind, three.pay, []int{0, 1, 2})
		}
	}
	var cherries []int
	for reel, s := range line {
		if s == cherry || s.nova() > 0 {
			cherries = append(cherries, reel)
		}
	}
	switch len(cherries) {
	case 2:
		return pay("cherry2", 1, cherries)
	case 1:
		return pay("cherry1", 0.5, cherries)
	}
	return nil
}

// aftershockReel is the reel that spins again, or -1. The BONUS never spins away.
func aftershockReel(line []symbol, pay *linePay) int {
	if slices.Contains(line, bonus) || pay == nil || (pay.Kind != "cherry2" && pay.Kind != "cherry1") {
		return -1
	}
	nova, novas := -1, 0
	for reel, s := range line {
		if s.nova() > 0 {
			novas++
			if nova < 0 {
				nova = reel
			}
		}
	}
	if pay.Kind == "cherry2" && novas != 1 {
		// Two cherries or two Novas hold as they are; a Nova with a cherry may prefer a better partner.
		return reels - pay.Reels[0] - pay.Reels[1]
	}
	if nova < 0 {
		return -1
	}
	partner, best := -1, len(partners)
	for reel, s := range line {
		if rank := slices.Index(partners, s); rank >= 0 && rank < best {
			partner, best = reel, rank
		}
	}
	if partner < 0 {
		return -1
	}
	return reels - nova - partner
}

// spinWheel spins the outer ring until the spins run out; arrows step a ring inwards.
func spinWheel(r rng.Rng) *wheel {
	w := &wheel{Mult: 1}
	ring, left := 0, 1
	// The bank stops at the round's cap: nothing past it could pay.
	for left > 0 && w.Prize < maxWin {
		from := ring
		wedge := rng.Int(r, 0, len(wheelRings[ring])-1)
		switch landed := wheelRings[ring][wedge]; landed {
		case wedgeArrow:
			ring++
		case wedgeDouble:
			w.Mult *= 2
		case wedgePlus:
			left++
		case wedgeNova:
			left--
			w.NovaSpins += novaSpins
		default:
			left--
			w.Prize += landed * w.Mult
		}
		w.Spins = append(w.Spins, wheelSpin{Ring: from, Wedge: wedge, Mult: w.Mult, SpinsLeft: left, Bank: w.Prize})
	}
	return w
}

func playNovaSpins(r rng.Rng, count, mult int) *feature {
	f := &feature{Mult: mult}
	heat := 0
	for range count {
		p := pullLever(r, &featureStrips, 1, false)
		for _, s := range p.finalLine() {
			if s.nova() > 0 {
				heat++
			}
		}
		f.Spins = append(f.Spins, p)
		f.Heat = append(f.Heat, heat)
	}
	win := 0.0
	if heat >= meltdownAt {
		f.Meltdown = pullLever(r, &featureStrips, 1, true)
		win = f.Meltdown.Win
	}
	for _, p := range f.Spins {
		win += p.Win
	}
	f.Win = float64(win * float64(mult))
	return f
}

// bonusPull is a bought wheel's pull: the BONUS on reel 3 and a line that pays nothing.
func bonusPull(r rng.Rng) *pull {
	p := &pull{Stops: make([]int, reels), Nudges: make([]int, reels), Line: make([]symbol, reels)}
	for i, s := range baseStrips {
		stop := slices.Index(s, bonus)
		for i < 2 {
			stop = rng.Int(r, 0, len(s)-1)
			if s[stop] != cherry && s[stop].nova() == 0 {
				break
			}
		}
		p.Stops[i], p.Line[i] = stop, s[stop]
	}
	return p
}

// Package krakenways plays Kraken Ways (shared/slots/krakenways): six reels whose
// symbols change height every spin, under a top reel that lies across reels 2 to 5.
//
// Matching symbols on neighbouring reels from the left pay `pay × ways × multiplier`.
// Winners tumble away and the multiplier goes up by one. The Kraken can strike when a
// spin lands: Slam tears reels open to seven high, Ink turns a share of the board into
// one symbol, Grab holds wilds in place for the next tumbles.
//
// Four scatters start The Deep: free spins on which the multiplier never resets.
// Every tumble is a step down, and every depth mark adds something for the rest of the
// dive; reaching the Trench earns one last spin with every move at once.
//
// All amounts are × bet. Reels count from 0 here.
package krakenways

import (
	"maps"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	reels     = 6
	topCells  = 4 // over reels 1..4
	maxHeight = 7
	maxWin    = 20_000
	// maxTumbles is a safety net only.
	maxTumbles = 200

	scattersForDeep = 4
	grabTumbles     = 3 // how long a grabbed wild stays held
	midnightSpins   = 6 // the Midnight buy starts deep, on fewer spins

	buyDeep     = "deep"
	buyMidnight = "midnight"
)

// Symbols are numbers in the result: ten, jack, queen, king, ace, pearl, doubloon, compass, angler, helmet, wild, scatter.
const (
	paySymbols = 10
	wild       = 10
	scatter    = 11
	symbols    = 12
)

// pays holds the pay per way for 2, 3, 4, 5 and 6 reels in a row. Only the helmet pays from two.
var pays = [paySymbols][5]float64{
	{0, 0.05, 0.08, 0.12, 0.15},
	{0, 0.05, 0.08, 0.12, 0.15},
	{0, 0.06, 0.1, 0.15, 0.2},
	{0, 0.07, 0.12, 0.18, 0.25},
	{0, 0.08, 0.15, 0.2, 0.3},
	{0, 0.12, 0.2, 0.3, 0.5},
	{0, 0.15, 0.25, 0.4, 0.6},
	{0, 0.2, 0.3, 0.5, 0.8},
	{0, 0.25, 0.5, 0.8, 1.5},
	{0.15, 0.5, 1, 2, 4},
}

// weights are cumulative, so a draw is one roll and a short scan for the index.
type weights []float64

func newWeights(each ...float64) weights {
	out := make(weights, len(each))
	sum := 0.0
	for i, w := range each {
		sum += w
		out[i] = sum
	}
	return out
}

func (w weights) draw(r rng.Rng) int {
	roll := r.Next() * w[len(w)-1]
	i := 0
	for i < len(w)-1 && roll >= w[i] {
		i++
	}
	return i
}

// world is what differs between the base game and The Deep.
type world struct {
	reel, top weights // symbols; only the top reel draws wilds, and The Deep has no scatters
	// outer and inner draw a reel's height above its lowest: 2-7 on the outer reels, 1-6 on the inner ones.
	outer, inner    weights
	slam, ink, grab float64    // chance of each move when a spin lands
	inkShare        [2]float64 // of the board
}

var (
	base = world{
		reel:  newWeights(17, 17, 16, 15, 14, 11.5, 10, 8.5, 7, 5, 0, 2.33),
		top:   newWeights(17, 17, 16, 15, 14, 11.5, 10, 8.5, 7, 5, 3, 2.33),
		outer: newWeights(16, 24, 23, 17, 12, 8),
		inner: newWeights(16, 24, 23, 17, 12, 8),
		slam:  0.025, ink: 0.02, grab: 0.025,
		inkShare: [2]float64{0.18, 0.42},
	}
	// Pressure: in The Deep the reels land lower, until a depth mark or the Kraken opens them.
	theDeep = world{
		reel:  newWeights(17, 17, 16, 15, 14, 11.5, 10, 8.5, 7, 5),
		top:   newWeights(17, 17, 16, 15, 14, 11.5, 10, 8.5, 7, 5, 3),
		outer: newWeights(28, 29, 20, 12, 7, 4),
		inner: newWeights(28, 29, 20, 12, 7, 4),
		slam:  0.05, ink: 0.04, grab: 0.05,
		inkShare: [2]float64{0.12, 0.26},
	}
	finaleInkShare = [2]float64{0.1, 0.18}

	slamReels  = newWeights(62, 28, 10) // 1, 2 or 3 reels
	grabWilds  = newWeights(60, 30, 10) // 1, 2 or 3 wilds
	inkSymbols = newWeights(20, 20, 18, 14, 12, 7, 5, 3, 1.6, 0.6)
)

// marks are the depth marks: the tumbles that pass each, the free spins it adds and
// whether it locks a reel fully open.
var marks = [...]struct {
	tumbles, spins int
	lock           bool
}{
	twilight: {4, 2, false},
	midnight: {10, 2, true},
	abyss:    {18, 2, true},
	trench:   {26, 0, false},
}

const (
	twilight = iota // the Kraken strikes on every spin from here
	midnight
	abyss
	trench
)

type board struct {
	Reels [][]int `json:"reels"` // the main windows, top to bottom
	Top   []int   `json:"top"`   // left to right
}

func (b board) clone() board {
	out := board{Reels: make([][]int, reels), Top: slices.Clone(b.Top)}
	for i, column := range b.Reels {
		out.Reels[i] = slices.Clone(column)
	}
	return out
}

// at points at a cell's symbol.
func (b board) at(c int) *int {
	reel, row := c>>3, c&7
	if row == 0 {
		return &b.Top[reel-1]
	}
	return &b.Reels[reel][row-1]
}

// paying lists the cells of a reel, its top cell first, that hold a pay symbol.
func (b board) paying(reel int) []int {
	var out []int
	if hasTop(reel) && b.Top[reel-1] < paySymbols {
		out = append(out, cell(reel, 0))
	}
	for i, s := range b.Reels[reel] {
		if s < paySymbols {
			out = append(out, cell(reel, i+1))
		}
	}
	return out
}

func (b board) scatters() int {
	n := 0
	for _, column := range append(b.Reels[:reels:reels], b.Top) {
		for _, s := range column {
			if s == scatter {
				n++
			}
		}
	}
	return n
}

// cell is a position as one number: row 0 is the top reel's cell over the reel, row 1 the first of its main window.
func cell(reel, row int) int { return reel*8 + row }

func hasTop(reel int) bool { return reel > 0 && reel < reels-1 }

func maxRows(reel int) int {
	if hasTop(reel) {
		return maxHeight - 1
	}
	return maxHeight
}

// cellSet is a bit per cell.
type cellSet uint64

func (s cellSet) has(c int) bool { return s>>c&1 != 0 }

func setOf(cells []int) cellSet {
	var s cellSet
	for _, c := range cells {
		s |= 1 << c
	}
	return s
}

type slamReel struct {
	Reel int   `json:"reel"`
	Add  []int `json:"add"` // what appears below, top to bottom
}

// move is a Kraken move. Slam sets Reels; Ink sets Cells and Symbol; Grab sets Cells and Tumbles.
type move struct {
	Kind    string     `json:"kind"`
	Reels   []slamReel `json:"reels,omitempty"`
	Cells   []int      `json:"cells,omitempty"`
	Symbol  *int       `json:"symbol,omitempty"`
	Tumbles int        `json:"tumbles,omitempty"`
}

type win struct {
	Symbol int     `json:"symbol"`
	Count  int     `json:"count"` // reels in a row
	Ways   int     `json:"ways"`
	Pay    float64 `json:"pay"` // before the multiplier
}

type step struct {
	Wins       []win   `json:"wins"`
	Multiplier int     `json:"multiplier"`
	Pay        float64 `json:"pay"`
	Drops      board   `json:"drops"` // what fell and slid in
}

type spin struct {
	Board      board   `json:"board"` // as it lands, before the Kraken moves
	Moves      []move  `json:"moves"`
	Steps      []step  `json:"steps"`
	Multiplier int     `json:"multiplier"` // the first tumble's
	Win        float64 `json:"win"`
	// Marks passed on this spin, and the reels locked open from the next one.
	Marks  []int `json:"marks,omitempty"`
	Locks  []int `json:"locks,omitzero"`
	Finale bool  `json:"finale,omitempty"`
}

type deep struct {
	Awarded      int     `json:"awarded"`
	StartTumbles int     `json:"startTumbles"`
	StartLocks   []int   `json:"startLocks"`
	Spins        []*spin `json:"spins"`
	Tumbles      int     `json:"tumbles"`
	Win          float64 `json:"win"` // before the round's cap
}

type result struct {
	Buy      *string `json:"buy"`
	Win      float64 `json:"win"`
	Capped   bool    `json:"capped"`
	Base     *spin   `json:"base"`
	Scatters int     `json:"scatters"` // when the base spin came to rest
	Deep     *deep   `json:"deep"`
}

type summary struct {
	Bet       float64  `json:"bet"`
	Buy       *string  `json:"buy"`
	Win       float64  `json:"win"`
	Capped    bool     `json:"capped"`
	Scatters  int      `json:"scatters"`
	Moves     []string `json:"moves"`
	Feature   bool     `json:"feature"`
	FreeSpins int      `json:"freeSpins"`
	Tumbles   int      `json:"tumbles"`
}

// Play is one round; { buy: 'deep' | 'midnight' } buys a dive.
func Play(in play.Input) (play.Outcome, error) {
	for _, name := range slices.Sorted(maps.Keys(in.Options)) {
		if name != "buy" {
			return play.Outcome{}, apierr.Range("Unknown option " + name)
		}
	}
	var buy *string
	stake := in.Bet
	if value, given := in.Options["buy"]; given {
		switch value {
		case buyDeep:
			buy, stake = new(buyDeep), money.CostFor(in.Bet, 162)
		case buyMidnight:
			buy, stake = new(buyMidnight), money.CostFor(in.Bet, 356)
		default:
			return play.Outcome{}, apierr.Range("Unknown buy")
		}
	}
	res := playRound(in.Rng, buy)
	sum := summary{Bet: in.Bet, Buy: buy, Win: res.Win, Capped: res.Capped, Scatters: res.Scatters, Moves: []string{}, Tumbles: len(res.Base.Steps)}
	for _, m := range res.Base.Moves {
		sum.Moves = append(sum.Moves, m.Kind)
	}
	if res.Deep != nil {
		sum.Feature, sum.FreeSpins, sum.Tumbles = true, len(res.Deep.Spins), res.Deep.Tumbles
	}
	return play.Outcome{Stake: stake, Payout: money.PayFor(in.Bet, res.Win), Result: res, Summary: sum}, nil
}

func playRound(r rng.Rng, buy *string) result {
	setup := spinSetup{world: &base, slam: base.slam, ink: base.ink, grab: base.grab, multiplier: 1, room: maxWin}
	if buy != nil {
		setup.slam, setup.ink, setup.grab = 0, 0, 0
		setup.scatters = scattersForDeep
	}
	first, rest, capped := playSpin(r, setup)
	res := result{Buy: buy, Win: first.Win, Capped: capped, Base: first, Scatters: rest.scatters()}
	if !capped && res.Scatters >= scattersForDeep {
		awarded, startTumbles := [...]int{10, 12, 15}[min(res.Scatters-scattersForDeep, 2)], 0
		if buy != nil && *buy == buyMidnight {
			awarded, startTumbles = midnightSpins, marks[midnight].tumbles
		}
		res.Deep, res.Capped = dive(r, awarded, startTumbles, maxWin-first.Win)
		res.Win = round6(first.Win + res.Deep.Win)
	}
	if res.Capped {
		res.Win = maxWin
	}
	return res
}

// dive plays The Deep in full, and says whether it reached room.
func dive(r rng.Rng, awarded, startTumbles int, room float64) (d *deep, capped bool) {
	d = &deep{Awarded: awarded, StartTumbles: startTumbles, StartLocks: []int{}, Tumbles: startTumbles}
	var locks []int
	lockReel := func() int {
		free := slices.DeleteFunc([]int{1, 2, 3, 4}, func(reel int) bool { return slices.Contains(locks, reel) })
		reel := rng.Pick(r, free)
		locks = append(locks, reel)
		return reel
	}
	reached := func(mark int) bool { return d.Tumbles >= marks[mark].tumbles }
	for i, m := range marks {
		if m.lock && reached(i) {
			d.StartLocks = append(d.StartLocks, lockReel())
		}
	}

	left := awarded
	run := func(finale bool) (capped bool) {
		s, _, capped := playSpin(r, spinSetup{
			world: &theDeep, slam: theDeep.slam, ink: theDeep.ink, grab: theDeep.grab,
			guaranteed: reached(twilight), locks: locks, finale: finale, multiplier: d.Tumbles + 1, room: room - d.Win,
		})
		before := d.Tumbles
		d.Tumbles += len(s.Steps)
		d.Win = round6(d.Win + s.Win)
		s.Finale = finale
		d.Spins = append(d.Spins, s)
		if capped || finale {
			return capped
		}
		for i, m := range marks {
			if before >= m.tumbles || d.Tumbles < m.tumbles {
				continue
			}
			if s.Marks == nil {
				s.Locks = []int{}
			}
			s.Marks = append(s.Marks, i)
			left += m.spins
			if m.lock {
				s.Locks = append(s.Locks, lockReel())
			}
		}
		return false
	}
	for left > 0 {
		left--
		if run(false) {
			return d, true
		}
	}
	return d, reached(trench) && run(true)
}

type spinSetup struct {
	world           *world
	slam, ink, grab float64
	guaranteed      bool  // at least one move strikes
	locks           []int // reels that land fully open
	finale          bool  // the last spin at the Trench: every move strikes
	scatters        int   // forced onto the board (a buy)
	multiplier      int
	room            float64 // what the round can still pay
}

// playSpin plays a spin until it rests on `rest`, or capped when it filled setup.room.
func playSpin(r rng.Rng, setup spinSetup) (s *spin, rest board, capped bool) {
	s = &spin{Board: landBoard(r, setup), Moves: []move{}, Steps: []step{}, Multiplier: setup.multiplier}
	b := s.Board.clone() // the replay keeps the landed board

	slam := r.Next() < setup.slam
	ink := r.Next() < setup.ink
	grab := r.Next() < setup.grab
	if setup.guaranteed && !slam && !ink && !grab {
		roll := r.Next()
		slam = roll < 0.38
		ink = !slam && roll < 0.66
		grab = !slam && !ink
	}
	var held cellSet
	holdLeft := 0
	if slam || setup.finale {
		if m, ok := slamMove(r, b, setup); ok {
			s.Moves = append(s.Moves, m)
		}
	}
	if ink || setup.finale {
		if m, ok := inkMove(r, b, setup); ok {
			s.Moves = append(s.Moves, m)
		}
	}
	if grab || setup.finale {
		if m, ok := grabMove(r, b, setup); ok {
			s.Moves = append(s.Moves, m)
			held, holdLeft = setOf(m.Cells), m.Tumbles
		}
	}

	multiplier := setup.multiplier
	for range maxTumbles {
		wins := findWins(b)
		if len(wins) == 0 {
			break
		}
		pay := 0.0
		for _, w := range wins {
			pay += w.Pay
		}
		pay = round6(float64(pay * float64(multiplier)))
		drops := settle(r, b, winCells(b, wins)&^held, held, setup.world)
		s.Steps = append(s.Steps, step{Wins: wins, Multiplier: multiplier, Pay: pay, Drops: drops})
		s.Win = round6(s.Win + pay)
		multiplier++
		holdLeft--
		if holdLeft <= 0 {
			held = 0
		}
		if s.Win >= setup.room {
			return s, b, true
		}
	}
	return s, b, false
}

func landBoard(r rng.Rng, setup spinSetup) board {
	b := board{Reels: make([][]int, reels), Top: make([]int, topCells)}
	for reel := range b.Reels {
		var height int
		if hasTop(reel) {
			height = 1 + setup.world.inner.draw(r)
		} else {
			height = 2 + setup.world.outer.draw(r)
		}
		if slices.Contains(setup.locks, reel) {
			height = maxRows(reel)
		}
		b.Reels[reel] = drawSymbols(r, setup.world.reel, height)
	}
	copy(b.Top, drawSymbols(r, setup.world.top, topCells))
	if setup.scatters > 0 {
		// A buy: that many reels get a scatter; whatever the draw brought stays.
		missing := max(0, setup.scatters-b.scatters())
		free := slices.DeleteFunc([]int{0, 1, 2, 3, 4, 5}, func(reel int) bool { return slices.Contains(b.Reels[reel], scatter) })
		for _, reel := range rng.Sample(r, free, missing) {
			b.Reels[reel][rng.Int(r, 0, len(b.Reels[reel])-1)] = scatter
		}
	}
	return b
}

func drawSymbols(r rng.Rng, w weights, count int) []int {
	out := make([]int, count)
	for i := range out {
		out[i] = w.draw(r)
	}
	return out
}

// slamMove tears reels of b open to their full height.
func slamMove(r rng.Rng, b board, setup spinSetup) (move, bool) {
	open := slices.DeleteFunc([]int{0, 1, 2, 3, 4, 5}, func(reel int) bool { return len(b.Reels[reel]) >= maxRows(reel) })
	if len(open) == 0 {
		return move{}, false
	}
	if !setup.finale {
		open = rng.Sample(r, open, 1+slamReels.draw(r))
		slices.Sort(open)
	}
	m := move{Kind: "slam"}
	for _, reel := range open {
		add := drawSymbols(r, setup.world.reel, maxRows(reel)-len(b.Reels[reel]))
		b.Reels[reel] = append(b.Reels[reel], add...)
		m.Reels = append(m.Reels, slamReel{reel, add})
	}
	return m, true
}

// inkMove turns a share of b's pay symbols into one symbol.
func inkMove(r rng.Rng, b board, setup spinSetup) (move, bool) {
	var cells []int
	for reel := range reels {
		cells = append(cells, b.paying(reel)...)
	}
	if len(cells) == 0 {
		return move{}, false
	}
	share := setup.world.inkShare
	if setup.finale {
		share = finaleInkShare
	}
	part := share[0] + float64(r.Next()*(share[1]-share[0]))
	cells = rng.Sample(r, cells, max(4, int(js.Round(float64(float64(len(cells))*part)))))
	slices.Sort(cells)
	symbol := inkSymbols.draw(r)
	for _, c := range cells {
		*b.at(c) = symbol
	}
	return move{Kind: "ink", Cells: cells, Symbol: &symbol}, true
}

// grabMove puts held wilds on b, one per reel.
func grabMove(r rng.Rng, b board, setup spinSetup) (move, bool) {
	count := 2
	if !setup.finale {
		count = 1 + grabWilds.draw(r)
	}
	var cells []int
	for _, reel := range rng.Sample(r, []int{1, 2, 3, 4}, count) {
		if free := b.paying(reel); len(free) > 0 {
			cells = append(cells, rng.Pick(r, free))
		}
	}
	if len(cells) == 0 {
		return move{}, false
	}
	slices.Sort(cells)
	for _, c := range cells {
		*b.at(c) = wild
	}
	return move{Kind: "grab", Cells: cells, Tumbles: grabTumbles}, true
}

// findWins lists every winning symbol. Wilds stand in for all pay symbols; reel 0 never holds one.
func findWins(b board) []win {
	var counts [reels][symbols]int
	for reel, column := range b.Reels {
		for _, s := range column {
			counts[reel][s]++
		}
		if hasTop(reel) {
			counts[reel][b.Top[reel-1]]++
		}
	}
	var out []win
	for s := range paySymbols {
		ways, count := 1, 0
		for reel := range counts {
			n := counts[reel][s] + counts[reel][wild]
			if n == 0 {
				break
			}
			ways *= n
			count++
		}
		if count < 2 {
			continue
		}
		if each := pays[s][count-2]; each > 0 {
			out = append(out, win{Symbol: s, Count: count, Ways: ways, Pay: round6(float64(each * float64(ways)))})
		}
	}
	return out
}

// winCells are the cells that make up the wins, wilds included as far as the longest win reaches.
func winCells(b board, wins []win) cellSet {
	var reach [symbols]int
	for _, w := range wins {
		reach[w.Symbol] = w.Count
		reach[wild] = max(reach[wild], w.Count)
	}
	var out cellSet
	for reel, column := range b.Reels {
		if hasTop(reel) && reel < reach[b.Top[reel-1]] {
			out |= 1 << cell(reel, 0)
		}
		for i, s := range column {
			if reel < reach[s] {
				out |= 1 << cell(reel, i+1)
			}
		}
	}
	return out
}

// settle clears the removed cells of b, lets the rest fall and fills the gaps from
// above; the top reel slides left and fills from the right. Held cells don't move:
// the others pass them. It returns what came in.
func settle(r rng.Rng, b board, removed, held cellSet, w *world) board {
	drops := board{Reels: make([][]int, reels), Top: []int{}}
	for reel, column := range b.Reels {
		drops.Reels[reel] = []int{}
		// Reels fill from the bottom up, so the lowest drop is drawn first.
		slots := make([]int, 0, maxHeight)
		for i := len(column) - 1; i >= 0; i-- {
			slots = append(slots, cell(reel, i+1))
		}
		fill(b, slots, removed, held, func() int {
			s := w.reel.draw(r)
			drops.Reels[reel] = append(drops.Reels[reel], s)
			return s
		})
		slices.Reverse(drops.Reels[reel])
	}
	fill(b, []int{cell(1, 0), cell(2, 0), cell(3, 0), cell(4, 0)}, removed, held, func() int {
		s := w.top.draw(r)
		drops.Top = append(drops.Top, s)
		return s
	})
	return drops
}

// fill moves the surviving symbols of a line of cells to its front, past the held ones, and calls next for each gap behind them.
func fill(b board, slots []int, removed, held cellSet, next func() int) {
	slots = slices.DeleteFunc(slots, held.has)
	write := 0
	for _, c := range slots {
		if !removed.has(c) {
			*b.at(slots[write]) = *b.at(c)
			write++
		}
	}
	for ; write < len(slots); write++ {
		*b.at(slots[write]) = next()
	}
}

// round6 strips float noise: every amount is kept to a millionth of the bet.
func round6(v float64) float64 { return js.Round(float64(v*1e6)) / 1e6 }

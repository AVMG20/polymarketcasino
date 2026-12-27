// Package emberportals plays Ember Portals (shared/slots/emberportals): a 7×7
// cluster-pays tumble slot built around portal wilds that grow, wander and merge.
//
// A win is 5+ cells of one symbol joined horizontally or vertically; portals join
// any cluster they touch. A cluster pays its table pay × the sum of the portals
// in it. Paying symbols burn away and new ones fall in; portals hold their cell.
//
// A cluster without a portal opens a ×1 portal on one of its cells. A portal in a
// win grows by one and jumps to a cell of that win; portals that share a win merge
// into one, worth their product. Free spins (3+ scatters on the settled screen)
// keep every portal open. All amounts are × bet.
package emberportals

import (
	"cmp"
	"math"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/play"
	"polynuxcasino/internal/rng"
)

const (
	cols, rows  = 7, 7
	minCluster  = 5
	maxWin      = 10_000
	wildMaxMult = 256
	maxTumbles  = 200 // safety bound per spin

	trigger        = 3
	retriggerSpins = 5
	maxSpins       = 60

	anteCost = 1.25
	buyCost  = 103

	// payScale is the RTP knob (scripts/emberportals-rtp.ts).
	payScale = 1
)

type symbol string

const (
	wildSymbol symbol = "wild"
	scatter    symbol = "scatter"
)

// brackets holds the smallest cluster size of each paytable column.
var brackets = [...]int{5, 6, 7, 8, 9, 10, 11, 13, 15}

// paytable is × bet per cluster before payScale, low symbols first: the order clusters are found in.
var paytable = [...]struct {
	symbol symbol
	pays   [len(brackets)]float64
}{
	{"ember", [...]float64{0.3, 0.4, 0.5, 0.7, 0.8, 1.4, 2.8, 5.5, 14}},
	{"rune", [...]float64{0.4, 0.5, 0.7, 0.8, 1.1, 1.6, 3.3, 6.6, 16}},
	{"potion", [...]float64{0.5, 0.7, 0.8, 1.1, 1.4, 2.2, 4.4, 8, 22}},
	{"hourglass", [...]float64{0.7, 0.8, 1.1, 1.4, 1.6, 2.8, 5.5, 11, 28}},
	{"chalice", [...]float64{0.8, 1.1, 1.4, 1.6, 2.8, 3.3, 6.6, 16, 44}},
	{"amulet", [...]float64{1.1, 1.4, 1.6, 2.8, 3.3, 5.5, 11, 28, 70}},
	{"grimoire", [...]float64{1.4, 1.6, 2.8, 3.3, 5.5, 8, 16, 40, 140}},
	{"phoenix", [...]float64{1.6, 2.8, 3.3, 5.5, 8, 14, 28, 70, 275}},
}

// awards holds the free spins for 3, 4, 5, 6 and 7+ scatters.
var awards = [...]int{10, 12, 14, 16, 18}

// table is a cumulative weight table over the paying symbols and the scatter.
type table struct {
	items []symbol
	cum   []float64
}

func newTable(scatters float64, pay [len(paytable)]float64) table {
	var t table
	total := 0.0
	add := func(s symbol, w float64) {
		if w > 0 {
			total += w
			t.items = append(t.items, s)
			t.cum = append(t.cum, total)
		}
	}
	for i, p := range paytable {
		add(p.symbol, pay[i])
	}
	add(scatter, scatters)
	return t
}

func (t table) pick(r rng.Rng) symbol {
	roll := r.Next() * t.cum[len(t.cum)-1]
	for i, c := range t.cum {
		if roll < c {
			return t.items[i]
		}
	}
	return t.items[len(t.items)-1]
}

var (
	basePay   = [...]float64{150, 145, 135, 125, 100, 85, 70, 55}
	baseTable = newTable(6.4, basePay)
	// The ante only makes scatters land more often.
	anteTable = newTable(7.12, basePay)
	// A bought trigger screen: its scatters are placed, never drawn.
	plainTable = newTable(0, basePay)
	// Free spins drop the embers, so clusters (and portals) land more often.
	freeTable = newTable(4, [...]float64{0, 218, 160, 140, 110, 90, 70, 50})
)

type cell struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

func (c cell) key() int { return c.Col*rows + c.Row }

type wild struct {
	// ID is stable for the animation: a merged portal keeps the id of the biggest one.
	ID   int `json:"id"`
	Col  int `json:"col"`
	Row  int `json:"row"`
	Mult int `json:"mult"`
}

func (w wild) cell() cell { return cell{w.Col, w.Row} }

type cluster struct {
	Symbol symbol `json:"symbol"`
	Cells  []cell `json:"cells"` // wilds included
	Size   int    `json:"size"`
	Wilds  []int  `json:"wilds"`
	// Mult is the sum of the wilds' multipliers, 1 without wilds.
	Mult   int     `json:"mult"`
	Base   float64 `json:"base"`
	Amount float64 `json:"amount"`
}

type wildChange struct {
	ID       int    `json:"id"`
	Kind     string `json:"kind"` // spawn or grow
	Merged   []int  `json:"merged"`
	From     *cell  `json:"from"`
	To       cell   `json:"to"`
	PrevMult int    `json:"prevMult"`
	Mult     int    `json:"mult"`
}

type fall struct {
	Col  int `json:"col"`
	From int `json:"from"`
	To   int `json:"to"`
}

type drop struct {
	Col    int    `json:"col"`
	Row    int    `json:"row"`
	Symbol symbol `json:"symbol"`
}

type tumble struct {
	Grid        [][]symbol   `json:"grid"`
	Clusters    []cluster    `json:"clusters"`
	Win         float64      `json:"win"`
	Wilds       []wild       `json:"wilds"` // after this step
	WildChanges []wildChange `json:"wildChanges"`
	Removed     []cell       `json:"removed"`
	Falls       []fall       `json:"falls"`
	Fresh       []drop       `json:"fresh"`
}

type spin struct {
	Grid       [][]symbol `json:"grid"`
	WildsStart []wild     `json:"wildsStart"`
	Tumbles    []tumble   `json:"tumbles"`
	FinalGrid  [][]symbol `json:"finalGrid"`
	WildsEnd   []wild     `json:"wildsEnd"`
	Win        float64    `json:"win"`
	Scatters   []cell     `json:"scatters"`
}

type freeSpin struct {
	spin
	Index        int     `json:"index"`
	Retrigger    int     `json:"retrigger"`
	TotalSpins   int     `json:"totalSpins"`
	RunningTotal float64 `json:"runningTotal"`
}

type freeSpins struct {
	Source  string     `json:"source"`
	Awarded int        `json:"awarded"`
	Spins   []freeSpin `json:"spins"`
	Total   float64    `json:"total"`
	Capped  bool       `json:"capped"`
}

type result struct {
	Mode           string     `json:"mode"`
	Base           spin       `json:"base"`
	FreeSpins      *freeSpins `json:"freeSpins"`
	BonusTriggered bool       `json:"bonusTriggered"`
	Win            float64    `json:"win"`
	Capped         bool       `json:"capped"`
}

type summary struct {
	Bet       float64 `json:"bet"`
	Mode      string  `json:"mode"`
	Win       float64 `json:"win"`
	FreeSpins int     `json:"freeSpins"`
	Capped    bool    `json:"capped"`
}

const (
	modeNormal = "normal"
	modeAnte   = "ante"
	modeBuy    = "buy"
)

// Play is one round: { ante: true } or { buy: true }, never both.
func Play(in play.Input) (play.Outcome, error) {
	mode, err := parseMode(in.Options)
	if err != nil {
		return play.Outcome{}, err
	}
	res := playRound(in.Rng, mode)
	stake := in.Bet
	switch mode {
	case modeBuy:
		stake = money.CostFor(in.Bet, buyCost)
	case modeAnte:
		stake = money.CostFor(in.Bet, anteCost)
	}
	sum := summary{Bet: in.Bet, Mode: mode, Win: res.Win, Capped: res.Capped}
	if res.FreeSpins != nil {
		sum.FreeSpins = len(res.FreeSpins.Spins)
	}
	return play.Outcome{Stake: stake, Payout: money.PayFor(in.Bet, res.Win), Result: res, Summary: sum}, nil
}

func parseMode(options map[string]any) (string, error) {
	ante, err := flag(options, "ante")
	if err != nil {
		return "", err
	}
	buy, err := flag(options, "buy")
	if err != nil {
		return "", err
	}
	switch {
	case ante && buy:
		return "", apierr.Range("A feature buy has no ante")
	case buy:
		return modeBuy, nil
	case ante:
		return modeAnte, nil
	}
	return modeNormal, nil
}

func flag(options map[string]any, name string) (bool, error) {
	value, given := options[name]
	on, ok := value.(bool)
	if given && !ok {
		return false, apierr.Range(name + " is true or false")
	}
	return on, nil
}

func playRound(r rng.Rng, mode string) result {
	t := baseTable
	if mode == modeAnte {
		t = anteTable
	}
	nextID := 1
	var grid [][]symbol
	if mode == modeBuy {
		grid = buyGrid(r)
	} else {
		grid = drawGrid(t, r, nil)
	}
	base := runTumbles(grid, nil, t, maxWin, &nextID, r)

	// Scatters count on the settled screen; a buy always has its three.
	scatters := len(base.Scatters)
	source := "scatter"
	if mode == modeBuy {
		scatters = max(scatters, trigger)
		source = "buy"
	}
	res := result{Mode: mode, Base: base, BonusTriggered: scatters >= trigger}
	win := base.Win
	room := round4(maxWin - base.Win)
	if res.BonusTriggered && room > 0 {
		award := awards[min(scatters, 7)-trigger]
		res.FreeSpins = runFreeSpins(award, source, room, r, &nextID, base.WildsEnd)
		win += res.FreeSpins.Total
	}
	res.Win = math.Min(maxWin, round4(win))
	res.Capped = res.Win >= maxWin
	return res
}

// runFreeSpins plays the feature. wilds are the portals the triggering spin left open; they carry over.
func runFreeSpins(awarded int, source string, room float64, r rng.Rng, nextID *int, wilds []wild) *freeSpins {
	fs := &freeSpins{Source: source, Awarded: awarded, Spins: []freeSpin{}}
	total := min(awarded, maxSpins)
	for i := 0; i < total && !fs.Capped; i++ {
		s := runTumbles(drawGrid(freeTable, r, wilds), wilds, freeTable, round4(room-fs.Total), nextID, r)
		fs.Total = round4(fs.Total + s.Win)
		fs.Capped = fs.Total >= room
		wilds = s.WildsEnd

		retrigger := 0
		if !fs.Capped && len(s.Scatters) >= trigger {
			retrigger = min(retriggerSpins, maxSpins-total)
			total += retrigger
		}
		fs.Spins = append(fs.Spins, freeSpin{spin: s, Index: i, Retrigger: retrigger, TotalSpins: total, RunningTotal: fs.Total})
	}
	return fs
}

// runTumbles plays a spin until no cluster is left. start already shows its wilds;
// room is what the spin may still pay before the max win.
func runTumbles(start [][]symbol, startWilds []wild, t table, room float64, nextID *int, r rng.Rng) spin {
	s := spin{Grid: start, WildsStart: append([]wild{}, startWilds...), Tumbles: []tumble{}}
	grid, wilds := start, s.WildsStart
	for len(s.Tumbles) < maxTumbles {
		clusters := findClusters(grid, wilds)
		if len(clusters) == 0 || s.Win >= room {
			break
		}
		stepWin := 0.0
		for _, c := range clusters {
			stepWin += c.Amount
		}
		stepWin = round4(stepWin)
		if s.Win+stepWin > room {
			// The max win cuts this step short: scale each cluster down so
			// the amounts shown still add up to what is paid.
			scale := (room - s.Win) / stepWin
			for i := range clusters {
				clusters[i].Amount = round4(clusters[i].Amount * scale)
			}
			stepWin = round4(room - s.Win)
		}
		s.Win = round4(s.Win + stepWin)

		step := tumble{Grid: grid, Clusters: clusters, Win: stepWin}
		wilds = moveWilds(&step, wilds, nextID, r)
		grid = refill(&step, t, r)
		s.Tumbles = append(s.Tumbles, step)
	}
	s.FinalGrid, s.WildsEnd = grid, wilds
	s.Scatters = scattersOn(grid)
	return s
}

// moveWilds spawns, grows, merges and moves the portals of a step's wins, and notes the cells they and the wins empty.
func moveWilds(step *tumble, wilds []wild, nextID *int, r rng.Rng) []wild {
	var emptied []int
	var isEmptied [cols * rows]bool
	empty := func(c cell) {
		if k := c.key(); !isEmptied[k] {
			isEmptied[k] = true
			emptied = append(emptied, k)
		}
	}
	for _, c := range step.Clusters {
		for _, at := range c.Cells {
			if step.Grid[at.Col][at.Row] != wildSymbol {
				empty(at)
			}
		}
	}

	next := slices.Clone(wilds) // a moved portal goes to the back
	step.WildChanges = []wildChange{}
	for _, members := range groups(step.Clusters) {
		var area []cell
		var inArea [cols * rows]bool
		var group []wild
		for _, i := range members {
			for _, at := range step.Clusters[i].Cells {
				if !inArea[at.key()] {
					inArea[at.key()] = true
					area = append(area, at)
				}
			}
			for _, id := range step.Clusters[i].Wilds {
				if !slices.ContainsFunc(group, func(w wild) bool { return w.ID == id }) {
					group = append(group, wilds[slices.IndexFunc(wilds, func(w wild) bool { return w.ID == id })])
				}
			}
		}
		target := rng.Pick(r, area)
		if len(group) == 0 {
			w := wild{ID: *nextID, Col: target.Col, Row: target.Row, Mult: 1}
			*nextID++
			next = append(next, w)
			step.WildChanges = append(step.WildChanges, wildChange{ID: w.ID, Kind: "spawn", Merged: []int{}, To: target, Mult: 1})
			continue
		}
		slices.SortFunc(group, func(a, b wild) int { return cmp.Or(b.Mult-a.Mult, a.ID-b.ID) })
		for _, w := range group {
			next = slices.DeleteFunc(next, func(o wild) bool { return o.ID == w.ID })
			empty(w.cell())
		}
		keep := group[0]
		from := keep.cell()
		merged := []int{}
		for _, w := range group[1:] {
			merged = append(merged, w.ID)
		}
		grown := wild{ID: keep.ID, Col: target.Col, Row: target.Row, Mult: mergedMult(group)}
		next = append(next, grown)
		step.WildChanges = append(step.WildChanges, wildChange{ID: keep.ID, Kind: "grow", Merged: merged, From: &from, To: target, PrevMult: keep.Mult, Mult: grown.Mult})
	}

	for _, w := range next {
		isEmptied[w.cell().key()] = false
	}
	step.Removed = []cell{}
	for _, k := range emptied {
		if isEmptied[k] {
			step.Removed = append(step.Removed, cell{k / rows, k % rows})
		}
	}
	step.Wilds = next
	return next
}

// groups joins the clusters that share a portal, directly or through others.
func groups(clusters []cluster) [][]int {
	parent := make([]int, len(clusters))
	var find func(int) int
	find = func(i int) int {
		if parent[i] != i {
			parent[i] = find(parent[i])
		}
		return parent[i]
	}
	owner := map[int]int{} // portal id → the first cluster that holds it
	for i, c := range clusters {
		parent[i] = i
		for _, id := range c.Wilds {
			if o, ok := owner[id]; ok {
				parent[find(i)] = find(o)
			} else {
				owner[id] = i
			}
		}
	}
	var out [][]int
	index := map[int]int{}
	for i := range clusters {
		root := find(i)
		g, ok := index[root]
		if !ok {
			g = len(out)
			index[root] = g
			out = append(out, nil)
		}
		out[g] = append(out[g], i)
	}
	return out
}

// mergedMult is what the portals of one win become together: their product, never less than their sum + 1.
func mergedMult(group []wild) int {
	sum, product := 0, 1
	for _, w := range group {
		sum += w.Mult
		product = min(wildMaxMult, product*w.Mult)
	}
	grown := sum + 1
	if len(group) > 1 {
		grown = max(product, grown)
	}
	return min(wildMaxMult, grown)
}

// refill lets the symbols fall past the portals into the emptied cells and draws new ones on top.
func refill(step *tumble, t table, r rng.Rng) [][]symbol {
	var isWild, removed [cols * rows]bool
	for _, w := range step.Wilds {
		isWild[w.cell().key()] = true
	}
	for _, c := range step.Removed {
		removed[c.key()] = true
	}
	step.Falls, step.Fresh = []fall{}, []drop{}
	next := make([][]symbol, cols)
	for col := range next {
		next[col] = make([]symbol, rows)
		from := rows - 1 // the lowest cell that may still fall
		for row := rows - 1; row >= 0; row-- {
			if isWild[cell{col, row}.key()] {
				next[col][row] = wildSymbol
				continue
			}
			for from >= 0 && (isWild[cell{col, from}.key()] || removed[cell{col, from}.key()]) {
				from--
			}
			if from < 0 {
				next[col][row] = t.pick(r)
				step.Fresh = append(step.Fresh, drop{col, row, next[col][row]})
				continue
			}
			next[col][row] = step.Grid[col][from]
			if from != row {
				step.Falls = append(step.Falls, fall{col, from, row})
			}
			from--
		}
	}
	return next
}

// findClusters returns every paying cluster, symbol by symbol. Two clusters can share a wild.
func findClusters(grid [][]symbol, wilds []wild) []cluster {
	var out []cluster
	for _, p := range paytable {
		var seen [cols * rows]bool
		for col := range cols {
			for row := range rows {
				if grid[col][row] != p.symbol || seen[cell{col, row}.key()] {
					continue
				}
				var cells []cell
				var wildSeen [cols * rows]bool
				inside := []int{}
				mult := 0
				stack := []cell{{col, row}}
				seen[cell{col, row}.key()] = true
				for len(stack) > 0 {
					c := stack[len(stack)-1]
					stack = stack[:len(stack)-1]
					cells = append(cells, c)
					for _, n := range [...]cell{{c.Col + 1, c.Row}, {c.Col - 1, c.Row}, {c.Col, c.Row + 1}, {c.Col, c.Row - 1}} {
						if n.Col < 0 || n.Row < 0 || n.Col >= cols || n.Row >= rows {
							continue
						}
						k := n.key()
						switch s := grid[n.Col][n.Row]; {
						case s == p.symbol && !seen[k]:
							seen[k] = true
							stack = append(stack, n)
						case s == wildSymbol && !wildSeen[k]:
							wildSeen[k] = true
							stack = append(stack, n)
							w := wilds[slices.IndexFunc(wilds, func(w wild) bool { return w.cell() == n })]
							inside = append(inside, w.ID)
							mult += w.Mult
						}
					}
				}
				if len(cells) < minCluster {
					continue
				}
				if len(inside) == 0 {
					mult = 1
				}
				base := clusterPay(p.pays, len(cells))
				out = append(out, cluster{Symbol: p.symbol, Cells: cells, Size: len(cells), Wilds: inside, Mult: mult, Base: base, Amount: round4(base * float64(mult))})
			}
		}
	}
	return out
}

func clusterPay(pays [len(brackets)]float64, size int) float64 {
	bracket := 0
	for i, from := range brackets {
		if size >= from {
			bracket = i
		}
	}
	return round4(pays[bracket] * payScale)
}

func drawGrid(t table, r rng.Rng, wilds []wild) [][]symbol {
	grid := make([][]symbol, cols)
	for col := range grid {
		grid[col] = make([]symbol, rows)
		for row := range grid[col] {
			grid[col][row] = t.pick(r)
		}
	}
	for _, w := range wilds {
		grid[w.Col][w.Row] = wildSymbol
	}
	return grid
}

// buyGrid is a screen with exactly three scatters, on random cells.
func buyGrid(r rng.Rng) [][]symbol {
	grid := drawGrid(plainTable, r, nil)
	keys := make([]int, cols*rows)
	for i := range keys {
		keys[i] = i
	}
	for _, k := range rng.Sample(r, keys, trigger) {
		grid[k/rows][k%rows] = scatter
	}
	return grid
}

func scattersOn(grid [][]symbol) []cell {
	out := []cell{}
	for col := range grid {
		for row, s := range grid[col] {
			if s == scatter {
				out = append(out, cell{col, row})
			}
		}
	}
	return out
}

// round4 keeps amounts to 0.0001 × bet.
func round4(v float64) float64 { return js.Round(float64(v*10000)) / 10000 }

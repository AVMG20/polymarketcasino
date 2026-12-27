package rules

// The casino's floor plan, in grid tiles. Every later zone lies behind (lower x or y) one
// already owned, so a wall between owned and unowned is always a back wall.

type Tile struct {
	X int `json:"x"`
	Y int `json:"y"`
}

type Size struct{ W, H int }

type Rect struct{ X, Y, W, H int }

func (r Rect) holds(t Tile) bool {
	return t.X >= r.X && t.Y >= r.Y && t.X < r.X+r.W && t.Y < r.Y+r.H
}

func (r Rect) overlaps(o Rect) bool {
	return r.X < o.X+o.W && o.X < r.X+r.W && r.Y < o.Y+o.H && o.Y < r.Y+r.H
}

// tiles are the rect's tiles, row by row.
func (r Rect) tiles() []Tile {
	out := make([]Tile, 0, r.W*r.H)
	for y := r.Y; y < r.Y+r.H; y++ {
		for x := r.X; x < r.X+r.W; x++ {
			out = append(out, Tile{x, y})
		}
	}
	return out
}

// frontRow is the row of tiles in front of a machine (machines face +y): where guests stand to play.
func (r Rect) frontRow() []Tile { return Rect{X: r.X, Y: r.Y + r.H, W: r.W, H: 1}.tiles() }

// doorway is a gap in the wall between two areas: axis "x" is a wall on the line x = At
// (between columns At-1 and At) spanning y From..To-1, "y" the line y = At spanning x.
type doorway struct {
	Axis         string
	At, From, To int
}

// tiles are the doorway's tiles on both sides.
func (d doorway) tiles() []Tile {
	if d.Axis == "x" {
		return Rect{X: d.At - 1, Y: d.From, W: 2, H: d.To - d.From}.tiles()
	}
	return Rect{X: d.From, Y: d.At - 1, W: d.To - d.From, H: 2}.tiles()
}

const (
	gridW = 22
	gridH = 23
	// porch is the area in front of the entrance, outside the building.
	porch = "porch"
)

func inGrid(t Tile) bool { return t.X >= 0 && t.Y >= 0 && t.X < gridW && t.Y < gridH }

func (t Tile) cell() int { return t.Y*gridW + t.X }

func tileOf(cell int) Tile { return Tile{X: cell % gridW, Y: cell / gridW} }

// plan is the grid worked out once: whose area each tile is, which tiles are doorway or
// porch, and the steps through a doorway.
var plan = func() (p struct {
	area    [gridW * gridH]string
	noStand [gridW * gridH]bool
	rects   map[string]Rect
	doors   []Tile
	through map[[2]int]bool
}) {
	floor := &catalog.Floor
	if floor.Width != gridW || floor.Height != gridH {
		panic("rules: the floor grid changed size")
	}
	p.rects, p.through = map[string]Rect{}, map[[2]int]bool{}
	for _, zone := range floor.Zones {
		p.rects[zone.Zone] = zone.Rect
		for _, t := range zone.Rect.tiles() {
			p.area[t.cell()] = zone.Zone
		}
	}
	for _, t := range floor.Porch {
		p.area[t.cell()] = porch
		p.noStand[t.cell()] = true
	}
	for _, door := range floor.Doorways {
		step := Tile{X: 1}
		if door.Axis == "y" {
			step = Tile{Y: 1}
		}
		for _, t := range door.tiles() {
			p.doors = append(p.doors, t)
			p.noStand[t.cell()] = true
			next := Tile{t.X + step.X, t.Y + step.Y}
			if door.Axis == "x" && t.X == door.At-1 || door.Axis == "y" && t.Y == door.At-1 {
				p.through[[2]int{t.cell(), next.cell()}] = true
				p.through[[2]int{next.cell(), t.cell()}] = true
			}
		}
	}
	return p
}()

// areaAt is the zone (or the porch) a tile lies in, "" outside.
func areaAt(t Tile) string {
	if !inGrid(t) {
		return ""
	}
	return plan.area[t.cell()]
}

// zoneAt is the zone a tile lies in, "" outside the building.
func zoneAt(t Tile) string {
	if area := areaAt(t); area != porch {
		return area
	}
	return ""
}

// isDoorTile is whether a tile belongs to a doorway (both sides) or the porch: nothing may stand there.
func isDoorTile(t Tile) bool { return inGrid(t) && plan.noStand[t.cell()] }

// NavGrid is the walkable tiles of a floor: the owned zones and the porch, minus every
// blocking piece. An unbuilt game takes no floor.
type NavGrid struct {
	walkable [gridW * gridH]bool
}

// NewNavGrid is the walk grid of a layout.
func NewNavGrid(l *Layout) *NavGrid {
	g := &NavGrid{}
	for cell := range g.walkable {
		area := plan.area[cell]
		g.walkable[cell] = area == porch || area != "" && l.owns(area)
	}
	for _, piece := range l.pieces {
		if !piece.blocks {
			continue
		}
		for _, t := range piece.rect.tiles() {
			if inGrid(t) {
				g.walkable[t.cell()] = false
			}
		}
	}
	return g
}

// IsWalkable is whether a figure can stand on this tile.
func (g *NavGrid) IsWalkable(x, y int) bool {
	t := Tile{x, y}
	return inGrid(t) && g.walkable[t.cell()]
}

// canStep is one orthogonal step: the tile is walkable and no wall is in between.
func (g *NavGrid) canStep(a, b Tile) bool {
	if !g.IsWalkable(b.X, b.Y) {
		return false
	}
	return areaAt(a) == areaAt(b) || plan.through[[2]int{a.cell(), b.cell()}]
}

// canMove is a step in 8 directions; a diagonal one needs both orthogonal routes open (no corner cutting).
func (g *NavGrid) canMove(a Tile, dx, dy int) bool {
	b := Tile{a.X + dx, a.Y + dy}
	if dx == 0 || dy == 0 {
		return g.canStep(a, b)
	}
	alongX, alongY := Tile{b.X, a.Y}, Tile{a.X, b.Y}
	return g.canStep(a, alongX) && g.canStep(alongX, b) && g.canStep(a, alongY) && g.canStep(alongY, b)
}

// reachable is every tile that can be walked to from the entrance.
func (g *NavGrid) reachable() *[gridW * gridH]bool {
	seen := &[gridW * gridH]bool{}
	start := catalog.Floor.Spawn.cell()
	seen[start] = true
	for queue := []int{start}; len(queue) > 0; queue = queue[1:] {
		at := tileOf(queue[0])
		for dx := -1; dx <= 1; dx++ {
			for dy := -1; dy <= 1; dy++ {
				next := Tile{at.X + dx, at.Y + dy}
				if dx == 0 && dy == 0 || !inGrid(next) || seen[next.cell()] || !g.canMove(at, dx, dy) {
					continue
				}
				seen[next.cell()] = true
				queue = append(queue, next.cell())
			}
		}
	}
	return seen
}

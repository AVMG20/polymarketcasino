package rules

import (
	"cmp"
	"slices"
	"strconv"
)

// Where things stand on the floor. Every game has a home spot and can be moved to any free
// spot in an owned room, or put away; decorations are placed and put away the same way.
// PlacementProblem is the one spot check, the same as the client's.

// piece is one thing on the floor.
type piece struct {
	// key: "game:<slug>", "decor:<id>", "cage", "desk".
	key  string
	rect Rect
	// blocks is false for a rug: guests walk over it.
	blocks bool
	// front are the tiles that must stay walkable and reachable (a game's front row, the cage's and desk's front).
	front []Tile
}

// Layout is everything on a casino's floor.
type Layout struct {
	zones  []string
	pieces []piece
	// cutOff is what can't be reached as it stands now, worked out when first asked for (blockedTiles).
	cutOff map[Tile]bool
}

func (l *Layout) owns(zone string) bool { return slices.Contains(l.zones, zone) }

// PlaceTarget is what is being placed: a game, or a decoration (ID 0: one being bought).
type PlaceTarget struct {
	Game      string
	DecorID   int64
	DecorType string
}

func (t PlaceTarget) size() (size Size, blocks, known bool) {
	if t.Game != "" {
		if game := FindTycoonGame(t.Game); game != nil {
			return game.Size, true, true
		}
	} else if def := FindDecor(t.DecorType); def != nil {
		return Size{def.W, def.H}, def.Blocks, true
	}
	return Size{1, 1}, true, false
}

// pieceAt is the piece a target makes with its origin (top-left tile) at `at`.
func (t PlaceTarget) pieceAt(at Tile) piece {
	size, blocks, _ := t.size()
	p := piece{key: "new", rect: Rect{at.X, at.Y, size.W, size.H}, blocks: blocks}
	switch {
	case t.Game != "":
		p.key, p.front = "game:"+t.Game, p.rect.frontRow()
	case t.DecorID != 0:
		p.key = "decor:" + strconv.FormatInt(t.DecorID, 10)
	}
	return p
}

// GameSpots is where every game on the floor stands: those built or under construction at
// their stored spot, else their home spot; the put-away ones are left out.
func GameSpots(v *View) map[string]Tile {
	spots := map[string]Tile{}
	for _, slug := range gamesOnFloor(v) {
		spots[slug] = spotOf(v, slug)
	}
	return spots
}

func spotOf(v *View, slug string) Tile {
	if at, ok := v.Placements[slug]; ok {
		return at
	}
	return FindTycoonGame(slug).Home
}

// gamesOnFloor are the games standing on the floor, in catalog order.
func gamesOnFloor(v *View) []string {
	var out []string
	for _, game := range TycoonGames {
		standing := v.Games[game.Slug] >= 1 || slices.ContainsFunc(v.Constructions, func(c Construction) bool {
			return c.Kind == KindGame && c.ID == game.Slug
		})
		if standing && !slices.Contains(v.StoredGames, game.Slug) {
			out = append(out, game.Slug)
		}
	}
	return out
}

// LayoutOf is what stands on a casino's floor.
func LayoutOf(v *View) *Layout {
	floor := &catalog.Floor
	l := &Layout{zones: v.Zones, pieces: []piece{
		{key: "cage", rect: floor.Cage.Rect, blocks: true, front: []Tile{floor.Cage.Front}},
		{key: "desk", rect: floor.Desk.Rect, blocks: true, front: []Tile{floor.Desk.Front}},
	}}
	for _, slug := range gamesOnFloor(v) {
		l.pieces = append(l.pieces, PlaceTarget{Game: slug}.pieceAt(spotOf(v, slug)))
	}
	for _, item := range v.Decor {
		if item.Placed() && FindDecor(item.Type) != nil {
			l.pieces = append(l.pieces, PlaceTarget{DecorID: item.ID, DecorType: item.Type}.pieceAt(item.At()))
		}
	}
	return l
}

// blockedTiles are the tiles that must be reachable from the entrance but aren't: every
// front, and every doorway tile of the owned rooms (the way in, and to the FOR SALE signs).
func (l *Layout) blockedTiles() map[Tile]bool {
	seen := NewNavGrid(l).reachable()
	out := map[Tile]bool{}
	need := func(t Tile) {
		if !inGrid(t) || !seen[t.cell()] {
			out[t] = true
		}
	}
	for _, p := range l.pieces {
		for _, t := range p.front {
			need(t)
		}
	}
	for _, t := range plan.doors {
		if zone := zoneAt(t); zone != "" && l.owns(zone) {
			need(t)
		}
	}
	return out
}

// PlacementProblem is why target can't stand with its origin at `at`, in a few plain
// words, or "" when it can. The item's own current spot is ignored.
func (l *Layout) PlacementProblem(target PlaceTarget, at Tile) string {
	if _, _, known := target.size(); !known {
		return "Unknown item"
	}
	p := target.pieceAt(at)
	tiles := p.rect.tiles()
	zone := ""
	for _, t := range tiles {
		here := zoneAt(t)
		if here == "" || !l.owns(here) {
			return "Not in a room you own"
		}
		if zone != "" && here != zone {
			return "Keep it inside one room"
		}
		zone = here
	}
	// A flat piece (a rug, the red carpet) is walked over: it may lie in a doorway or where
	// guests stand in front of a game. It still can't overlap anything.
	if p.blocks && slices.ContainsFunc(tiles, isDoorTile) {
		return "Keep the doorways clear"
	}
	others := make([]piece, 0, len(l.pieces)+1)
	for _, o := range l.pieces {
		if o.key != p.key {
			others = append(others, o)
		}
	}
	for _, o := range others {
		if o.rect.overlaps(p.rect) {
			return "Something is in the way"
		}
	}
	if p.blocks {
		for _, o := range others {
			if slices.ContainsFunc(o.front, p.rect.holds) {
				return "Blocks where guests stand"
			}
		}
	}
	for _, t := range p.front {
		blocked := slices.ContainsFunc(others, func(o piece) bool { return o.blocks && o.rect.holds(t) })
		if zoneAt(t) != zone || isDoorTile(t) || blocked {
			return "Needs open floor in front"
		}
	}
	// A move may cut nothing off that is reachable now: a floor that is already cut off
	// somewhere (an odd old layout) can still be fixed one move at a time.
	if p.blocks {
		after := (&Layout{zones: l.zones, pieces: append(others, p)}).blockedTiles()
		if len(after) > 0 && l.cutOff == nil {
			l.cutOff = l.blockedTiles()
		}
		for t := range after {
			if !l.cutOff[t] {
				return "Blocks the way through"
			}
		}
	}
	return ""
}

// DoorwayProblem is whether a target standing at `at` blocks a doorway (or the porch). Flat things may lie there.
func DoorwayProblem(target PlaceTarget, at Tile) bool {
	p := target.pieceAt(at)
	return p.blocks && slices.ContainsFunc(p.rect.tiles(), isDoorTile)
}

// FindSpot is the first free spot for target in the owned rooms, nearest to near first
// (ties: top row first, then left); nil when there is none.
func (l *Layout) FindSpot(target PlaceTarget, near Tile) *Tile {
	var spots []Tile
	for _, zone := range l.zones {
		spots = append(spots, plan.rects[zone].tiles()...)
	}
	distance := func(t Tile) int { return (t.X-near.X)*(t.X-near.X) + (t.Y-near.Y)*(t.Y-near.Y) }
	slices.SortFunc(spots, func(a, b Tile) int {
		return cmp.Or(distance(a)-distance(b), a.Y-b.Y, a.X-b.X)
	})
	for _, at := range spots {
		if l.PlacementProblem(target, at) == "" {
			return &at
		}
	}
	return nil
}

// BuildSpot is where a game not on the floor yet would stand when built: its home spot
// when that is free, else the free spot nearest to it; nil when no owned room has space.
func BuildSpot(l *Layout, slug string) *Tile {
	game := FindTycoonGame(slug)
	if game == nil {
		return nil
	}
	target, home := PlaceTarget{Game: slug}, game.Home
	if l.PlacementProblem(target, home) == "" {
		return &home
	}
	return l.FindSpot(target, home)
}

// FurnitureGrant is a piece of free furniture due to a casino: placed at At, or put away
// (nil) when its old spot is taken. Key is unique per casino: a grant is given once.
type FurnitureGrant struct {
	Key, Type string
	At        *Tile
}

// FurnitureGrants is the free furniture of the owned rooms a casino hasn't been given yet
// (given holds the keys it has). Each goes to its own spot when that is free now.
func FurnitureGrants(l *Layout, given map[string]bool) []FurnitureGrant {
	now := &Layout{zones: l.zones, pieces: slices.Clone(l.pieces)}
	var due []FurnitureGrant
	for _, f := range catalog.Floor.Furniture {
		if given[f.Key] || !l.owns(f.Zone) {
			continue
		}
		grant := FurnitureGrant{Key: f.Key, Type: f.Type}
		target := PlaceTarget{DecorType: f.Type}
		if now.PlacementProblem(target, f.At) == "" {
			at := f.At
			grant.At = &at
			p := target.pieceAt(f.At)
			p.key = "grant:" + f.Key
			now = &Layout{zones: l.zones, pieces: append(now.pieces, p)}
		}
		due = append(due, grant)
	}
	return due
}

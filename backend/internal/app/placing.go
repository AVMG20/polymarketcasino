package app

import (
	"context"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Decorations, and moving things around the floor. The spot is always checked against
// the rows read in the same write unit, so of two moves onto the same tile only the first
// lands. A game or a special going onto or off the floor changes the rate: the cage runs
// up to now first.

// wholeTile is the whole tile in x and y; false when either isn't one.
func wholeTile(input map[string]any) (rules.Tile, bool) {
	x, okX := input["x"].(float64)
	y, okY := input["y"].(float64)
	if !okX || !okY || !js.IsInteger(x) || !js.IsInteger(y) {
		return rules.Tile{}, false
	}
	// Far off the floor is off the floor, whatever an int makes of it.
	clamp := func(n float64) int { return int(max(-1_000, min(1_000, n))) }
	return rules.Tile{X: clamp(x), Y: clamp(y)}, true
}

func parseTile(input map[string]any) (*rules.Tile, error) {
	tile, ok := wholeTile(input)
	if !ok {
		return nil, apierr.New(400, "x and y are whole tiles")
	}
	return &tile, nil
}

func hasTile(input map[string]any) bool {
	_, x := input["x"]
	_, y := input["y"]
	return x || y
}

// BuyDecorBody is a decoration to buy; At places it at once (nil: into storage).
type BuyDecorBody struct {
	Type string
	At   *rules.Tile
}

// ParseBuyDecorBody reads POST /api/tycoon/decor: `{ type }`, or `{ type, x, y }`.
func ParseBuyDecorBody(body any) (BuyDecorBody, error) {
	input := js.Object(body)
	decorType, _ := input["type"].(string)
	if rules.FindDecor(decorType) == nil {
		return BuyDecorBody{}, apierr.New(400, "type names a decoration")
	}
	if !hasTile(input) {
		return BuyDecorBody{Type: decorType}, nil
	}
	at, err := parseTile(input)
	return BuyDecorBody{Type: decorType, At: at}, err
}

// PlaceBody is something to place, move or put away: a game, or a decoration the casino
// owns. At nil puts it away.
type PlaceBody struct {
	Game    string
	DecorID int64
	At      *rules.Tile
}

// ParsePlaceBody reads POST /api/tycoon/place: `{ item: "game" | "decor", id, x, y }` or
// `{ item, id, store: true }`.
func ParsePlaceBody(body any) (PlaceBody, error) {
	var place PlaceBody
	input := js.Object(body)
	switch input["item"] {
	case "game":
		if place.Game, _ = input["id"].(string); !buildID.MatchString(place.Game) {
			return PlaceBody{}, apierr.New(400, "id names a game")
		}
	case "decor":
		id, _ := input["id"].(float64)
		if !js.IsSafeInteger(id) || id < 1 {
			return PlaceBody{}, apierr.New(400, "id names a decoration")
		}
		place.DecorID = int64(id)
	default:
		return PlaceBody{}, apierr.New(400, "item is game or decor")
	}
	if away, given := input["store"]; given {
		if away != true || hasTile(input) {
			return PlaceBody{}, apierr.New(400, "store is true, without x and y")
		}
		return place, nil
	}
	at, err := parseTile(input)
	place.At = at
	return place, err
}

// BuyDecor buys a decoration for chips (`decor:<type>`): level-gated, a special once per
// casino (the unique (player, special) index is the guard). A bad spot buys nothing.
func (a *App) BuyDecor(ctx context.Context, playerID string, body BuyDecorBody, now int64) (*TycoonActionResponse, error) {
	def := rules.FindDecor(body.Type)
	if def == nil {
		return nil, apierr.New(400, "type names a decoration")
	}
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, _ *TycoonActionResponse) error {
		if def.Trophy != "" {
			return apierr.New(403, "A trophy is earned, not bought")
		}
		if rules.CasinoLevelOf(&c.View).Level < def.Level {
			return apierr.Newf(403, "Reach casino level %d", def.Level)
		}
		if def.Special != nil && slices.ContainsFunc(c.Decor, func(d rules.OwnedDecor) bool { return d.Type == def.Type }) {
			return apierr.Newf(409, "You already own the %s", def.Name)
		}
		if body.At != nil {
			if problem := rules.LayoutOf(&c.View).PlacementProblem(rules.PlaceTarget{DecorType: def.Type}, *body.At); problem != "" {
				return apierr.New(400, problem)
			}
		}
		if _, err := u.DebitChips(playerID, def.Chips, "decor:"+def.Type); err != nil {
			return err
		}
		item := rules.OwnedDecor{Type: def.Type}
		if body.At != nil {
			item.X, item.Y = &body.At.X, &body.At.Y
		}
		var special *string
		if def.Special != nil {
			special = &def.Type
		}
		if _, err := u.Q.Exec(`INSERT INTO casino_decor (player_id, type, x, y, special) VALUES (?, ?, ?, ?, ?)`, playerID, item.Type, item.X, item.Y, special); err != nil {
			return err
		}
		if body.At == nil {
			return nil
		}
		u.AfterCommit(func() { a.OnFloorChange(playerID) })
		if def.Special == nil {
			return nil
		}
		c.accrue(now)
		return c.save(u.Q)
	})
}

// PlaceItem places, moves or puts away a game or a decoration. Free.
func (a *App) PlaceItem(_ context.Context, playerID string, body PlaceBody, now int64) (*TycoonActionResponse, error) {
	res, err := a.arrange(playerID, now, func(q *store.Conn, c *Casino) error {
		if body.Game != "" {
			return c.placeGame(q, body.Game, body.At, now)
		}
		return c.placeDecor(q, body.DecorID, body.At, now)
	})
	if err == nil {
		a.OnFloorChange(playerID)
	}
	return res, err
}

func (c *Casino) placeDecor(q *store.Conn, id int64, at *rules.Tile, now int64) error {
	i := slices.IndexFunc(c.Decor, func(d rules.OwnedDecor) bool { return d.ID == id })
	if i < 0 {
		return apierr.New(404, "That decoration is not yours")
	}
	item := &c.Decor[i]
	if at == nil && !item.Placed() {
		return nil
	}
	if at != nil {
		if problem := rules.LayoutOf(&c.View).PlacementProblem(rules.PlaceTarget{DecorID: id, DecorType: item.Type}, *at); problem != "" {
			return apierr.New(400, problem)
		}
	}
	if rules.IsSpecial(item.Type) && item.Placed() != (at != nil) {
		c.accrue(now)
		if err := c.save(q); err != nil {
			return err
		}
	}
	return c.moveDecor(q, item, at)
}

// placeGame moves a game on the floor (free of consequence: where it stands never changes
// income), puts a built one away, or places one from storage. A game under construction
// can move (the builders follow it) but not be put away.
func (c *Casino) placeGame(q *store.Conn, slug string, at *rules.Tile, now int64) error {
	building := slices.ContainsFunc(c.Constructions, func(r rules.Construction) bool { return r.Kind == rules.KindGame && r.ID == slug })
	if !building && c.Games[slug] < 1 {
		return apierr.New(404, "You have not built that game")
	}
	stored := slices.Contains(c.StoredGames, slug)
	if at == nil {
		if building {
			return apierr.New(400, "A game under construction can't be put away")
		}
		if stored {
			return nil
		}
		c.accrue(now)
		delete(c.Placements, slug)
		c.StoredGames = append(c.StoredGames, slug)
		slices.Sort(c.StoredGames)
		return c.save(q)
	}
	if problem := rules.LayoutOf(&c.View).PlacementProblem(rules.PlaceTarget{Game: slug}, *at); problem != "" {
		return apierr.New(400, problem)
	}
	if stored {
		c.accrue(now)
	}
	c.Placements[slug] = *at
	if !stored {
		return c.savePlacements(q)
	}
	c.StoredGames = slices.DeleteFunc(c.StoredGames, func(s string) bool { return s == slug })
	return c.save(q)
}

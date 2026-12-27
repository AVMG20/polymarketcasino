package app

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Gem purchases in My Casino, the convert flow exactly:
//
//  1. in one write unit, check the purchase against the casino as it is now, price it and
//     insert a pending gem_purchases row (one pending row per player, item and target: a
//     double tap gets a 409);
//  2. spend at the hub with the row's idempotency key, no transaction open;
//  3. in a separate write unit, flip the row `pending → done` (the guard) and deliver.
//
// A purchase with nothing left to deliver goes `refund_due` until the hub confirms the
// refund. A refusal that proves nothing was spent marks the row failed; anything else
// leaves it pending, retried with the same key on the player's next purchase and by the sweep.

// The things gems buy. "chips" is a pack from before gems stopped buying chips: an old
// row that never settled is refunded.
const (
	gemSkip     = "skip"
	gemRush     = "rush"
	gemBuilder  = "builder"
	gemGolden   = "golden"
	gemCosmetic = "cosmetic"
	gemChips    = "chips"
)

// targetHints says what `target` is for the items that take one.
var targetHints = map[string]string{
	gemSkip:     "target is the construction, as kind:id",
	gemGolden:   "target is the game",
	gemCosmetic: "target is the cosmetic, like hat:crown",
}

// GemBody is a gem purchase: Target is a construction's "kind:id", a game or a cosmetic's key.
type GemBody struct{ Item, Target string }

// ParseGemBody reads POST /api/tycoon/gems: `{ item, target? }`.
func ParseGemBody(body any) (GemBody, error) {
	input := js.Object(body)
	item, _ := input["item"].(string)
	hint, targeted := targetHints[item]
	if !targeted && item != gemRush && item != gemBuilder {
		return GemBody{}, apierr.New(400, "item is skip, rush, builder, golden or cosmetic")
	}
	raw, given := input["target"]
	if !targeted {
		if given {
			return GemBody{}, apierr.Newf(400, "%s takes no target", item)
		}
		return GemBody{Item: item}, nil
	}
	target, _ := raw.(string)
	if target == "" || js.Len(target) > 60 {
		return GemBody{}, apierr.New(400, hint)
	}
	return GemBody{item, target}, nil
}

// purchase is a gem_purchases row.
type purchase struct {
	id, playerID   string
	item, target   string
	gems           int
	idempotencyKey string
}

// price is what a purchase costs now and what it is for; a 400 when it can't be bought.
func (c *Casino) price(q *store.Conn, body GemBody, now int64) (gems int, target string, err error) {
	switch body.Item {
	case gemSkip:
		i := slices.IndexFunc(c.Constructions, func(r rules.Construction) bool { return r.Kind+":"+r.ID == body.Target })
		if i < 0 {
			return 0, "", apierr.New(400, "Nothing is being built there")
		}
		// The construction's own id rides along: a skip that settles late must never finish a
		// later build of the same thing.
		return rules.SkipGems(c.Constructions[i].ReadyAt - now), body.Target + ":" + c.Constructions[i].RowID, nil
	case gemRush:
		return rules.RushGems(&c.View), "", nil
	case gemBuilder:
		// Its own source: the Construction Crew (chips) doesn't use it up.
		if c.GemBuilder {
			return 0, "", apierr.New(400, "You already hired the gem builder")
		}
		return rules.BuilderGems, "", nil
	case gemGolden:
		if rules.FindTycoonGame(body.Target) == nil || c.Games[body.Target] < 1 {
			return 0, "", apierr.New(400, "Build that game first")
		}
		if slices.Contains(c.Golden, body.Target) {
			return 0, "", apierr.New(400, "That game is golden already")
		}
		return rules.GoldenGems, body.Target, nil
	}
	def := rules.FindCosmetic(body.Target)
	if def == nil {
		return 0, "", apierr.New(400, "No such cosmetic")
	}
	if def.Gems == 0 {
		return 0, "", apierr.New(400, "That one is not sold for gems")
	}
	owns, err := ownsCosmetic(q, c.PlayerID, def)
	if err == nil && owns {
		err = apierr.New(400, "You own that already")
	}
	return def.Gems, def.Key, err
}

// deliver hands over a purchase whose gems were spent. A non-empty answer says why there
// is nothing to deliver (any more): the gems go back.
func (a *App) deliver(q *store.Conn, row purchase, now int64) (refund string, err error) {
	switch row.item {
	case gemChips:
		return "Chip packs are gone; refunded", nil
	case gemSkip:
		parts := strings.SplitN(row.target, ":", 3)
		done, err := a.finishConstruction(q, row.playerID, parts[len(parts)-1], now)
		if err != nil || done {
			return "", err
		}
		return "Finished before the skip landed; refunded", nil
	case gemCosmetic:
		added, err := grantCosmetic(q, row.playerID, row.target, "gems")
		if err != nil || added {
			return "", err
		}
		return "Owned already; refunded", nil
	}
	c, err := a.advanceCasino(q, row.playerID, now)
	if err != nil {
		return "", err
	}
	switch row.item {
	case gemRush:
		c.accrue(now)
		until := now
		if c.RushUntil != nil {
			until = max(until, *c.RushUntil)
		}
		until += rules.RushMs
		c.RushUntil = &until
	case gemBuilder:
		if c.GemBuilder {
			return "The gem builder was hired already; refunded", nil
		}
		c.GemBuilder = true
	case gemGolden:
		if slices.Contains(c.Golden, row.target) {
			return "Golden already; refunded", nil
		}
		c.Golden = append(c.Golden, row.target)
	}
	return "", c.save(q)
}

func (p purchase) reason() string {
	switch p.item {
	case gemSkip:
		return fmt.Sprintf("Finish a build in My Casino now (%d gems)", p.gems)
	case gemRush:
		return "Guest rush in My Casino"
	case gemBuilder:
		return "An extra builder in My Casino"
	case gemChips:
		return "A chip pack in My Casino (no longer sold)"
	case gemGolden:
		name := p.target
		if info, ok := games.Find(p.target); ok {
			name = info.Name
		}
		return "Golden " + name + " in My Casino"
	}
	name := p.target
	if def := rules.FindCosmetic(p.target); def != nil {
		name = def.Name
	}
	return name + " in My Casino (cosmetic)"
}

// settlePurchase spends the row's gems at the hub, then flips it done and delivers.
// Returns the gems left at the hub.
func (a *App) settlePurchase(ctx context.Context, row purchase) (float64, error) {
	spend, err := a.SpendForRow(ctx, GemSpend{
		Table:        SpendPurchases,
		ID:           row.id,
		Spend:        hub.SpendInput{PlayerID: row.playerID, Amount: float64(row.gems), Game: rules.CasinoGameSlug, Reason: row.reason(), IdempotencyKey: row.idempotencyKey},
		RetryMessage: "The hub did not answer; your purchase finishes on its own once it is back",
	})
	if err != nil {
		return 0, err
	}
	refund := ""
	err = a.Store.Write(func(q *store.Conn) error {
		now := a.Now()
		claimed, err := q.Exec(`UPDATE gem_purchases SET status = 'done', spend_id = ?, error = NULL, settled_at = ? WHERE id = ? AND status = 'pending'`, spend.SpendID, now, row.id)
		if err != nil {
			return err
		}
		if claimed == 0 {
			return apierr.New(409, "Purchase already settled")
		}
		if refund, err = a.deliver(q, row, now); err != nil || refund == "" {
			return err
		}
		_, err = q.Exec(`UPDATE gem_purchases SET status = 'refund_due', error = ? WHERE id = ?`, refund, row.id)
		return err
	})
	if err != nil {
		return 0, err
	}
	if refund != "" {
		if gems, refunded := a.refundPurchase(ctx, row.id, spend.SpendID); refunded {
			return gems, nil
		}
	}
	return spend.Gems, nil
}

// refundPurchase hands back the gems of a refund_due purchase, with no transaction open
// across the hub call. The hub refunds a spend only once, so a retry can't double it. A
// refusal (4xx: refunded already, or past its 24 hours) makes it refund_failed: retrying
// won't help, so it is logged for a person. Without an answer it stays due for the sweep.
// Returns the gem balance after a refund.
func (a *App) refundPurchase(ctx context.Context, id, spendID string) (gems float64, refunded bool) {
	gems, err := a.Hub.RefundGems(ctx, spendID)
	status, note := "refunded", (*string)(nil)
	if err != nil {
		a.Log.Error("refunding a gem purchase failed", "purchase", id, "error", err)
		refusal, ok := errors.AsType[*hub.Error](err)
		if !ok || !refusal.Rejected() {
			return 0, false
		}
		text := js.Slice("Refund refused: "+refusal.Message, 300)
		status, note = "refund_failed", &text
	}
	err = a.Store.Write(func(q *store.Conn) error {
		_, err := q.Exec(`UPDATE gem_purchases SET status = ?, error = coalesce(?, error), settled_at = CASE ?1 WHEN 'refunded' THEN ? ELSE settled_at END WHERE id = ? AND status = 'refund_due'`, status, note, a.Now(), id)
		return err
	})
	if err != nil {
		a.Log.Error("could not close a gem refund", "purchase", id, "error", err)
	}
	return gems, status == "refunded"
}

// RetryStalePurchases retries abandoned pending purchases, and refunds still due, for one
// player or ("" in the sweep) all. Failures stay as they are for the next try. Returns how
// many purchases settled.
func (a *App) RetryStalePurchases(ctx context.Context, playerID string) (int, error) {
	limit := 200
	if playerID != "" {
		limit = 5
	}
	// A fresh refund is still being made by its own request: a second call racing it would
	// get the hub's "refunded already" refusal.
	before := a.Now() - staleConversionMS
	type due struct{ id, spendID string }
	var stale []purchase
	var refunds []due
	err := a.Store.Read(func(q *store.Conn) (err error) {
		stale, err = store.All(q, func(row *sql.Rows) (p purchase, err error) {
			return p, row.Scan(&p.id, &p.playerID, &p.item, &p.target, &p.gems, &p.idempotencyKey)
		}, `SELECT id, player_id, item, target, gems, idempotency_key FROM gem_purchases
			WHERE status = 'pending' AND created_at < ?1 AND (?2 = '' OR player_id = ?2) LIMIT ?3`, before, playerID, limit)
		if err != nil {
			return err
		}
		refunds, err = store.All(q, func(row *sql.Rows) (d due, err error) {
			return d, row.Scan(&d.id, &d.spendID)
		}, `SELECT id, spend_id FROM gem_purchases
			WHERE status = 'refund_due' AND spend_id IS NOT NULL AND settled_at < ?1 AND (?2 = '' OR player_id = ?2) LIMIT ?3`, before, playerID, limit)
		return err
	})
	if err != nil {
		return 0, err
	}
	settled := 0
	for _, row := range stale {
		if _, err := a.settlePurchase(ctx, row); err == nil {
			settled++
			// Delivered outside a coin unit (a skip, a cosmetic): report a goal it reached.
			a.reportInBackground(row.playerID)
		} else if apierr.StatusOf(err) == 0 {
			// Not the hub being down, refusing, or a parallel retry that won.
			a.Log.Error("settling a gem purchase failed", "purchase", row.id, "error", err)
		}
	}
	for _, d := range refunds {
		a.refundPurchase(ctx, d.id, d.spendID)
	}
	return settled, nil
}

// BuyWithGems buys a My Casino item with gems.
func (a *App) BuyWithGems(ctx context.Context, playerID string, body GemBody, now int64) (*TycoonActionResponse, error) {
	p, err := a.Player(playerID)
	if err != nil {
		return nil, err
	}
	if p == nil || p.Origin != "hub" {
		return nil, apierr.New(403, "Gems need a hub account")
	}
	if _, err := a.RetryStalePurchases(ctx, playerID); err != nil {
		return nil, err
	}
	row := purchase{id: store.NewID(), playerID: playerID, item: body.Item, idempotencyKey: store.NewID()}
	err = a.Store.Write(func(q *store.Conn) error {
		c, err := a.advanceCasino(q, playerID, now)
		if err != nil {
			return err
		}
		if row.gems, row.target, err = c.price(q, body, now); err != nil {
			return err
		}
		added, err := q.Exec(`INSERT INTO gem_purchases (id, player_id, item, target, gems, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
			row.id, playerID, row.item, row.target, row.gems, row.idempotencyKey, now)
		if err == nil && added == 0 {
			err = apierr.New(409, "That purchase is already on its way")
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	gems, err := a.settlePurchase(ctx, row)
	if err != nil {
		return nil, err
	}
	// A skip can finish a build and a cosmetic complete the wardrobe: the read reports the star level.
	read, err := a.ReadTycoonState(ctx, playerID, max(now, a.Now()), false)
	if err != nil {
		return nil, err
	}
	return &TycoonActionResponse{State: &read.TycoonState, Gems: &gems, Stars: read.Stars}, nil
}

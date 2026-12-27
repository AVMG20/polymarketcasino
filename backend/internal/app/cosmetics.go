package app

import (
	"context"
	"regexp"
	"slices"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// Cosmetics: avatar items and zone skins. Nothing here touches odds, income or the casino
// value. Owning is a casino_cosmetics row per player and key (its primary key is the
// guard, so parallel buys pay once); free items are never stored. Chip prices are paid
// here, gem prices through the gem purchase flow (gems.go).

var cosmeticKey = regexp.MustCompile(`^[a-z]{1,12}:[a-z]{1,16}$`)

// CosmeticBody names a cosmetic, and with Zone the zone a skin goes on.
type CosmeticBody struct{ Key, Zone string }

// ParseCosmeticBody reads the `{ key, zone? }` of both cosmetics endpoints.
func ParseCosmeticBody(body any) (CosmeticBody, error) {
	input := js.Object(body)
	key, _ := input["key"].(string)
	def := rules.FindCosmetic(key)
	if def == nil || !cosmeticKey.MatchString(key) {
		return CosmeticBody{}, apierr.New(400, "key names a cosmetic, like hat:tophat or skin:royal")
	}
	raw, given := input["zone"]
	if !given {
		return CosmeticBody{Key: key}, nil
	}
	if def.Slot != rules.SkinSlot {
		return CosmeticBody{}, apierr.New(400, "Only a skin goes on a zone")
	}
	zone, _ := raw.(string)
	if rules.FindZone(zone) == nil {
		return CosmeticBody{}, apierr.New(400, "zone names one of your zones")
	}
	return CosmeticBody{key, zone}, nil
}

// wornBy is what a player's avatar wears and their zone skins.
func wornBy(q *store.Conn, playerID string) (rules.AvatarLook, map[string]string, error) {
	var avatar, skins store.JSON[any]
	_, err := q.Get(`SELECT avatar, skins FROM casino_profiles WHERE player_id = ?`, []any{playerID}, &avatar, &skins)
	return rules.NormalizeAvatar(avatar.V), rules.NormalizeSkins(skins.V), err
}

// cosmeticsOf is the player's cosmetics: what they wear, their zone skins and what they bought.
func cosmeticsOf(q *store.Conn, playerID string) (rules.CosmeticsState, error) {
	state := rules.CosmeticsState{Owned: []string{}}
	var err error
	if state.Avatar, state.Skins, err = wornBy(q, playerID); err != nil {
		return state, err
	}
	bought, err := store.Strings(q, `SELECT item FROM casino_cosmetics WHERE player_id = ?`, playerID)
	for _, key := range bought {
		if rules.FindCosmetic(key) != nil {
			state.Owned = append(state.Owned, key)
		}
	}
	return state, err
}

// Avatar is what a player's avatar wears, for other players. A read that fails shows the default look.
func (a *App) Avatar(playerID string) rules.AvatarLook {
	look := rules.DefaultAvatar
	err := a.Store.Read(func(q *store.Conn) (err error) {
		look, _, err = wornBy(q, playerID)
		return err
	})
	if err != nil {
		a.Log.Error("could not read an avatar", "player", playerID, "error", err)
	}
	return look
}

func ownsCosmetic(q *store.Conn, playerID string, def *rules.CosmeticDef) (bool, error) {
	if def.IsFree() {
		return true, nil
	}
	n := 0
	return q.Get(`SELECT 1 FROM casino_cosmetics WHERE player_id = ? AND item = ?`, []any{playerID, def.Key}, &n)
}

// grantCosmetic writes the ownership; false when it was owned already. paid is "chips" or "gems".
func grantCosmetic(q *store.Conn, playerID, key, paid string) (bool, error) {
	added, err := q.Exec(`INSERT INTO casino_cosmetics (player_id, item, paid) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, playerID, key, paid)
	return added > 0, err
}

// equip puts an owned skin on an owned zone, or wears an owned avatar item.
func (c *Casino) equip(q *store.Conn, def *rules.CosmeticDef, zone string) error {
	look, skins, err := wornBy(q, c.PlayerID)
	if err != nil {
		return err
	}
	if def.Slot != rules.SkinSlot {
		look.Wear(def)
		_, err := q.Exec(`UPDATE casino_profiles SET avatar = ? WHERE player_id = ?`, store.JSON[any]{V: look}, c.PlayerID)
		return err
	}
	if zone == "" {
		return apierr.New(400, "zone names the zone to skin")
	}
	if !slices.Contains(c.Zones, zone) {
		return apierr.Newf(400, "Open the %s first", rules.FindZone(zone).Name)
	}
	if skins[zone] = def.ID; def.ID == rules.DefaultSkin {
		delete(skins, zone)
	}
	_, err = q.Exec(`UPDATE casino_profiles SET skins = ? WHERE player_id = ?`, store.JSON[any]{V: skins}, c.PlayerID)
	return err
}

// EquipCosmetic wears an owned avatar item, or skins a zone. Free.
func (a *App) EquipCosmetic(_ context.Context, playerID string, body CosmeticBody, now int64) (*TycoonActionResponse, error) {
	def := rules.FindCosmetic(body.Key)
	return a.arrange(playerID, now, func(q *store.Conn, c *Casino) error {
		owns, err := ownsCosmetic(q, playerID, def)
		if err != nil {
			return err
		}
		if !owns {
			return apierr.Newf(403, "Buy the %s first", def.Name)
		}
		return c.equip(q, def, body.Zone)
	})
}

// BuyCosmeticWithChips buys an item priced in chips, and with a zone puts it on there. The
// ownership insert is the double-buy guard, the chip debit the affordability guard.
func (a *App) BuyCosmeticWithChips(ctx context.Context, playerID string, body CosmeticBody, now int64) (*TycoonActionResponse, error) {
	def := rules.FindCosmetic(body.Key)
	if def.IsFree() {
		return nil, apierr.New(400, "That one is free")
	}
	if def.Chips == 0 {
		return nil, apierr.New(400, "That one is sold for gems")
	}
	return a.act(ctx, playerID, now, func(u *Unit, c *Casino, _ *TycoonActionResponse) error {
		added, err := grantCosmetic(u.Q, playerID, def.Key, "chips")
		if err != nil {
			return err
		}
		if !added {
			return apierr.New(409, "You own that already")
		}
		if _, err := u.DebitChips(playerID, def.Chips, "cosmetic:"+def.Key); err != nil {
			return err
		}
		if body.Zone == "" {
			return nil
		}
		return c.equip(u.Q, def, body.Zone)
	})
}

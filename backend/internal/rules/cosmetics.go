package rules

// AvatarLook is what an avatar wears and looks like: an item id per slot. "auto" in a
// look slot (hair, haircolor, skintone) keeps what the player's name gives them.
type AvatarLook struct {
	Hat       string `json:"hat"`
	Outfit    string `json:"outfit"`
	Accessory string `json:"accessory"`
	Hair      string `json:"hair"`
	Haircolor string `json:"haircolor"`
	Skintone  string `json:"skintone"`
}

// slot is the look's field for an avatar slot, nil for any other slot.
func (l *AvatarLook) slot(name string) *string {
	switch name {
	case "hat":
		return &l.Hat
	case "outfit":
		return &l.Outfit
	case "accessory":
		return &l.Accessory
	case "hair":
		return &l.Hair
	case "haircolor":
		return &l.Haircolor
	case "skintone":
		return &l.Skintone
	}
	return nil
}

// Wear puts an avatar item on.
func (l *AvatarLook) Wear(def *CosmeticDef) {
	if field := l.slot(def.Slot); field != nil {
		*field = def.ID
	}
}

// DefaultAvatar is what everyone starts with.
var DefaultAvatar = catalog.DefaultAvatar

const (
	// SkinSlot is the cosmetic slot of the zone skins; every other slot is the avatar's.
	SkinSlot = "skin"
	// DefaultSkin is a zone's own colours.
	DefaultSkin = "classic"
)

// CosmeticsState is the player's cosmetics. Skins is the skin on each zone (missing =
// classic), Owned the keys bought (free items are always owned and not listed).
type CosmeticsState struct {
	Avatar AvatarLook        `json:"avatar"`
	Skins  map[string]string `json:"skins"`
	Owned  []string          `json:"owned"`
}

// IsFree is whether everyone owns it.
func (d *CosmeticDef) IsFree() bool { return d.Gems == 0 && d.Chips == 0 }

// NormalizeAvatar makes a stored look (decoded JSON) valid: unknown or missing slots fall back to the default.
func NormalizeAvatar(raw any) AvatarLook {
	input, _ := raw.(map[string]any)
	look := DefaultAvatar
	for _, name := range []string{"hat", "outfit", "accessory", "hair", "haircolor", "skintone"} {
		if id, ok := input[name].(string); ok && FindCosmetic(name+":"+id) != nil {
			*look.slot(name) = id
		}
	}
	return look
}

// NormalizeSkins makes stored zone skins (decoded JSON) valid: unknown skins and classic are left out.
func NormalizeSkins(raw any) map[string]string {
	input, _ := raw.(map[string]any)
	out := map[string]string{}
	for zone, skin := range input {
		if id, ok := skin.(string); ok && id != DefaultSkin && FindCosmetic(SkinSlot+":"+id) != nil {
			out[zone] = id
		}
	}
	return out
}

// ChipCosmetics are the cosmetics the Best dressed goal asks for: every one sold for
// chips (a star level is never sold for gems).
var ChipCosmetics = func() (keys []string) {
	for _, def := range Cosmetics {
		if def.Chips > 0 {
			keys = append(keys, def.Key)
		}
	}
	return keys
}()

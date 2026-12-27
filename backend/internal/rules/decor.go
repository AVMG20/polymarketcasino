package rules

import "slices"

// IsSpecial is whether a decoration is one of a kind and lifts the casino while placed.
func IsSpecial(decorType string) bool {
	def := FindDecor(decorType)
	return def != nil && def.Special != nil
}

// SpecialTypes are the special decorations, in catalog order.
var SpecialTypes = func() (types []string) {
	for _, def := range Decor {
		if def.Special != nil {
			types = append(types, def.Type)
		}
	}
	return types
}()

// SpecialBonus is what the placed specials add, as shares: × (1 + Spend) on what every
// guest spends, × (1 + Prestige) on prestige.
type SpecialBonus struct{ Spend, Prestige float64 }

// SpecialBonusOf adds up some specials: each type counts once, plain and unknown types
// add nothing.
func SpecialBonusOf(types []string) SpecialBonus {
	var bonus SpecialBonus
	for i, t := range types {
		if !IsSpecial(t) || slices.Contains(types[:i], t) {
			continue
		}
		if special := FindDecor(t).Special; special.Stat == "spend" {
			bonus.Spend += special.Bonus
		} else {
			bonus.Prestige += special.Bonus
		}
	}
	return bonus
}

// PlacedSpecials are the specials standing on the floor (put-away ones do nothing).
func PlacedSpecials(decor []OwnedDecor) []string {
	types := []string{}
	for _, item := range decor {
		if item.Placed() && IsSpecial(item.Type) {
			types = append(types, item.Type)
		}
	}
	return types
}

// OwnedSpecials are the specials a casino owns, placed or put away.
func OwnedSpecials(decor []OwnedDecor) []string {
	types := []string{}
	for _, item := range decor {
		if IsSpecial(item.Type) {
			types = append(types, item.Type)
		}
	}
	return types
}

// DecorRefund is the chips the removed Decor upgrade cost up to level: a casino that
// had built it gets them back once.
func DecorRefund(level int) float64 {
	chips := 0.0
	for i := 0; i < min(level, len(catalog.DecorRefund)); i++ {
		chips += catalog.DecorRefund[i]
	}
	return chips
}

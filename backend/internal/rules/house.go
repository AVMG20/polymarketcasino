package rules

import "slices"

const (
	// RuleDoor is the one house rule: who gets in.
	RuleDoor = "door"
	// DoorOpen is its default: everyone.
	DoorOpen = "open"
	// RulesCooldownMs: a house rule change is allowed again this long after the last one.
	RulesCooldownMs = 10 * 60_000
	// DoorZone unlocks the door rule.
	DoorZone = "lounge"
)

// HouseRuleOption is one rule option as the rules panel shows it. Delta is the expected
// coins an hour against the current rules if picked (negative: loses money now).
type HouseRuleOption struct {
	Rule        string  `json:"rule"`
	Value       string  `json:"value"`
	Label       string  `json:"label"`
	Description string  `json:"description"`
	Delta       float64 `json:"delta"`
	Active      bool    `json:"active"`
}

// HouseState is the rules panel: Unlocked is empty for a new casino, CooldownUntil says
// when a change is allowed again (nil: now).
type HouseState struct {
	Rules         HouseRules        `json:"rules"`
	Unlocked      []string          `json:"unlocked"`
	Options       []HouseRuleOption `json:"options"`
	CooldownUntil *int64            `json:"cooldownUntil"`
}

// UnlockedRules are the rules a casino owning these zones has unlocked.
func UnlockedRules(zones []string) []string {
	if slices.Contains(zones, DoorZone) {
		return []string{RuleDoor}
	}
	return []string{}
}

// IsDoor is whether value is a setting of the door.
func IsDoor(value string) bool {
	return slices.ContainsFunc(catalog.HouseRules, func(o houseRule) bool { return o.Value == value })
}

// RulesOf is the rules in force: locked ones read as their default.
func RulesOf(v *FloorView) HouseRules {
	if v.Rules.Door == "" || v.Rules.Door == DoorOpen || len(UnlockedRules(v.zones())) == 0 {
		return HouseRules{Door: DoorOpen}
	}
	return v.Rules
}

// HouseStateOf is the rules panel: the unlocked rules, their options with live expected
// deltas, the cooldown. rulesAt is the last change (nil: never).
func HouseStateOf(v *FloorView, now int64, rulesAt *int64) HouseState {
	state := HouseState{Rules: RulesOf(v), Unlocked: UnlockedRules(v.zones()), Options: []HouseRuleOption{}}
	if rulesAt != nil && *rulesAt+RulesCooldownMs > now {
		until := *rulesAt + RulesCooldownMs
		state.CooldownUntil = &until
	}
	if len(state.Unlocked) == 0 {
		return state
	}
	try := *v
	expected := func(door string) float64 {
		try.Rules.Door = door
		return ExpectedPerHour(&try, now)
	}
	base := expected(state.Rules.Door)
	for _, o := range catalog.HouseRules {
		state.Options = append(state.Options, HouseRuleOption{
			Rule: o.Rule, Value: o.Value, Label: o.Label, Description: o.Description,
			Delta:  cents(expected(o.Value) - base),
			Active: o.Value == state.Rules.Door,
		})
	}
	return state
}

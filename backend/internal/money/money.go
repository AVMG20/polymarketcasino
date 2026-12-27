// Package money ports shared/money.ts. Coins and chips carry up to four
// decimals; the database counts units of 1/10,000 coin as integers (so sums
// are exact) and everything above it thinks in coins. Convert only through
// these helpers. Payouts round down to 0.0001 coin, so rounding never creates
// coins. Gems stay whole.
package money

import (
	"math"
	"strconv"
	"strings"

	"polynuxcasino/internal/js"
)

const (
	// Units per coin: the database stores coins × Units as an integer.
	Units = 10_000
	// Max is the largest balance a JS number holds to the unit (about 900 billion coins).
	Max = js.MaxSafeInteger / Units
)

// Binary floats store decimals a hair off (0.7 × 3 = 2.0999999999999996).
// Rounding down to the unit adds this much first, so a value meant to sit on a
// unit is not shaved one unit short.
const unitEpsilon = 1e-6

// ToUnits converts coins to database units. Exact for at most four decimals.
func ToUnits(coins float64) int64 { return int64(js.Round(coins * Units)) }

// FromUnits converts database units to coins.
func FromUnits(units int64) float64 { return float64(units) / Units }

// RoundCoins rounds a coin amount down to four decimals (12.34567 → 12.3456).
func RoundCoins(value float64) float64 {
	if !finite(value) {
		return 0
	}
	return math.Floor(float64(value*Units)+unitEpsilon) / Units
}

// Normalize snaps a value that should already sit on four decimals (a sum, a difference) back onto them.
func Normalize(value float64) float64 {
	if !finite(value) {
		return 0
	}
	return js.Round(value*Units) / Units
}

// Sum adds coin amounts exactly: 0.1 + 0.2 is 0.3.
func Sum(values ...float64) float64 {
	units := 0.0
	for _, v := range values {
		units += js.Round(v * Units)
	}
	return units / Units
}

// Same is whether two amounts are equal to the unit.
func Same(a, b float64) bool { return js.Round(a*Units) == js.Round(b*Units) }

// IsAmount is a coin amount as the server accepts it: finite, not negative, at
// most four decimals (to within float noise) and no larger than Max.
func IsAmount(value float64) bool {
	if !finite(value) || value < 0 || value > Max {
		return false
	}
	units := value * Units
	return math.Abs(units-js.Round(units)) < math.Max(1e-6, units*1e-12)
}

// PayFor is what a win of multiple × bet pays: rounded down to four decimals, computed in units.
func PayFor(bet, multiple float64) float64 {
	if !(multiple > 0) {
		return 0
	}
	return math.Floor(float64(js.Round(bet*Units)*multiple)+unitEpsilon) / Units
}

// CostFor is what multiple × bet costs (a feature buy at 21.75×): rounded up to four decimals.
func CostFor(bet, multiple float64) float64 {
	return math.Ceil(float64(js.Round(bet*Units)*multiple)-unitEpsilon) / Units
}

// Format displays an amount in nl-NL like the client's formatCoins: whole coins
// with `.` between thousands, up to two decimals only under 10 coins, never
// rounded up. Refusals and hub messages use it.
func Format(value float64) string {
	if !finite(value) {
		return "0"
	}
	small := math.Abs(value) < 10 && !js.IsInteger(Normalize(value))
	if small {
		cut := truncate(value, 100)
		text := strconv.FormatFloat(cut, 'f', -1, 64)
		return strings.Replace(text, ".", ",", 1)
	}
	return group(truncate(value, 1))
}

func truncate(value, factor float64) float64 {
	sign := 0.0
	if value > 0 {
		sign = 1
	} else if value < 0 {
		sign = -1
	}
	cut := math.Trunc(float64(value*factor)+float64(sign*1e-6)) / factor
	if cut == 0 {
		return 0
	}
	return cut
}

func group(whole float64) string {
	digits := strconv.FormatFloat(math.Abs(whole), 'f', 0, 64)
	var b strings.Builder
	if whole < 0 {
		b.WriteByte('-')
	}
	for i, d := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(d)
	}
	return b.String()
}

func finite(x float64) bool { return !math.IsNaN(x) && !math.IsInf(x, 0) }

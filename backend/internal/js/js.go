// Package js holds the few JavaScript number and string semantics the ported
// rules depend on, so Go and the shared TypeScript rules agree to the bit.
//
// Go may fuse x*y + z into one rounding on arm64 (JavaScript never does).
// Wrap a product in float64(...) before adding to or subtracting from it.
package js

import (
	"math"
	"unicode/utf16"
)

// Round is Math.round: halves go up, towards +Infinity.
func Round(x float64) float64 {
	x = float64(x) // inlined into Round(a*b), x-f would otherwise fuse with the product
	f := math.Floor(x)
	if x-f >= 0.5 {
		return f + 1
	}
	return f
}

// IsInteger is Number.isInteger.
func IsInteger(x float64) bool {
	return !math.IsInf(x, 0) && !math.IsNaN(x) && math.Trunc(x) == x
}

// MaxSafeInteger is Number.MAX_SAFE_INTEGER.
const MaxSafeInteger = 1<<53 - 1

// IsSafeInteger is Number.isSafeInteger.
func IsSafeInteger(x float64) bool {
	return IsInteger(x) && math.Abs(x) <= MaxSafeInteger
}

// OrZero returns x, or 0 when x is NaN (the `Number(x) || 0` idiom).
func OrZero(x float64) float64 {
	if math.IsNaN(x) {
		return 0
	}
	return x
}

// Len is String.length: UTF-16 code units.
func Len(s string) int {
	n := 0
	for _, r := range s {
		n += max(1, utf16.RuneLen(r))
	}
	return n
}

// Slice is s.slice(0, n) in UTF-16 code units; a surrogate pair is never cut in half.
func Slice(s string, n int) string {
	used := 0
	for i, r := range s {
		used += max(1, utf16.RuneLen(r))
		if used > n {
			return s[:i]
		}
	}
	return s
}

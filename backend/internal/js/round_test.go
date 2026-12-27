package js

import (
	"math"
	"testing"
)

//go:noinline
func product(a, b float64) float64 { return a * b }

// 3.51525 × 10000 is 35152.5 once rounded, but a hair less before: Round must see the rounded product.
func TestRoundDoesNotFuse(t *testing.T) {
	for k := range 100_000 {
		a := (float64(k) + 0.5) / 10_000
		for _, x := range []float64{a, math.Nextafter(a, 0)} {
			if got, want := Round(x*10_000), Round(product(x, 10_000)); got != want {
				t.Fatalf("Round(%v*10000) = %v, want %v", x, got, want)
			}
		}
	}
}

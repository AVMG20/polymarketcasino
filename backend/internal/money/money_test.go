package money_test

import (
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rng"
)

func TestMatchesTypeScript(t *testing.T) {
	var want struct {
		Values []struct {
			V, Units, Round, Normal float64
			OK                      bool
			Format                  string
			Pay, Cost               []float64
		}
		Multiples []float64
		Sum       float64
		Rng       struct {
			Floats  []float64
			Ints    []int
			Picks   []string
			Samples [][]int
		}
	}
	golden.Load(t, "money.json", &want)
	var small []float64
	for _, w := range want.Values {
		if got := money.ToUnits(w.V); float64(got) != w.Units {
			t.Errorf("ToUnits(%v) = %v, want %v", w.V, got, w.Units)
		}
		if got := money.RoundCoins(w.V); got != w.Round {
			t.Errorf("RoundCoins(%v) = %v, want %v", w.V, got, w.Round)
		}
		if got := money.Normalize(w.V); got != w.Normal {
			t.Errorf("Normalize(%v) = %v, want %v", w.V, got, w.Normal)
		}
		if got := money.IsAmount(w.V); got != w.OK {
			t.Errorf("IsAmount(%v) = %v", w.V, got)
		}
		if got := money.Format(w.V); got != w.Format {
			t.Errorf("Format(%v) = %q, want %q", w.V, got, w.Format)
		}
		for i, m := range want.Multiples {
			if got := money.PayFor(w.V, m); got != w.Pay[i] {
				t.Errorf("PayFor(%v, %v) = %v, want %v", w.V, m, got, w.Pay[i])
			}
			if got := money.CostFor(w.V, m); got != w.Cost[i] {
				t.Errorf("CostFor(%v, %v) = %v, want %v", w.V, m, got, w.Cost[i])
			}
		}
		if w.V < 1e6 {
			small = append(small, w.V)
		}
	}
	if got := money.Sum(small...); got != want.Sum {
		t.Errorf("Sum = %v, want %v", got, want.Sum)
	}

	r := rng.NewSeeded(123456789)
	for i, w := range want.Rng.Floats {
		if got := r.Next(); got != w {
			t.Fatalf("float %d = %v, want %v", i, got, w)
		}
	}
	for i, w := range want.Rng.Ints {
		if got := rng.Int(r, -3, 9); got != w {
			t.Fatalf("int %d = %v, want %v", i, got, w)
		}
	}
	weights := []rng.Weight[string]{{Key: "a", Weight: 1.5}, {Key: "b"}, {Key: "c", Weight: 3}, {Key: "d", Weight: 0.25}}
	for i, w := range want.Rng.Picks {
		if got := rng.WeightedPick(r, weights); got != w {
			t.Fatalf("pick %d = %v, want %v", i, got, w)
		}
	}
	for i, w := range want.Rng.Samples {
		golden.Equal(t, "sample", rng.Sample(r, []int{1, 2, 3, 4, 5, 6, 7}, 4), w)
		_ = i
	}
}

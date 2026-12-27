// Package rng is the randomness of every game: uniform floats in [0, 1).
//
// Crypto (CSPRNG) decides every real outcome. Seeded replays identically (the
// same mulberry32 as shared/rng.ts) and is for tests only: anyone who knows the
// seed can predict it.
package rng

import (
	"crypto/rand"
	"encoding/binary"
	"math"
)

// Rng yields uniform floats in [0, 1).
type Rng interface {
	Next() float64
}

type cryptoRng struct{}

// Crypto is the server's generator: 53 random bits per draw. Safe for concurrent use.
var Crypto Rng = cryptoRng{}

func (cryptoRng) Next() float64 {
	var buf [8]byte
	rand.Read(buf[:]) // never fails: crypto/rand aborts the process instead
	return float64(binary.LittleEndian.Uint64(buf[:])>>11) / (1 << 53)
}

// Seeded is mulberry32; the whole state is one uint32. Not safe for concurrent use.
type Seeded struct{ State uint32 }

// NewSeeded returns a generator that replays shared/rng.ts seededRng(seed).
func NewSeeded(seed uint32) *Seeded { return &Seeded{State: seed} }

func (s *Seeded) Next() float64 {
	s.State += 0x6D2B79F5
	t := s.State
	t = (t ^ (t >> 15)) * (t | 1)
	t ^= t + (t^(t>>7))*(t|61)
	return float64(t^(t>>14)) / 4294967296
}

// Int is a uniform integer in [min, max], inclusive.
func Int(r Rng, min, max int) int {
	return min + int(math.Floor(r.Next()*float64(max-min+1)))
}

// Pick is a uniform element of a non-empty slice.
func Pick[T any](r Rng, items []T) T {
	return items[int(math.Floor(r.Next()*float64(len(items))))]
}

// Chance is true with probability p.
func Chance(r Rng, p float64) bool { return r.Next() < p }

// Weight is one entry of an ordered weight table. The order matters: it is the
// insertion order of the JavaScript object it was ported from.
type Weight[K any] struct {
	Key    K
	Weight float64
}

// WeightedPick draws a key in proportion to its weight. Zero weights never come up.
func WeightedPick[K any](r Rng, weights []Weight[K]) K {
	total := 0.0
	for _, w := range weights {
		total += w.Weight
	}
	roll := float64(r.Next() * total)
	for _, w := range weights {
		roll -= w.Weight
		if roll < 0 {
			return w.Key
		}
	}
	return weights[len(weights)-1].Key
}

// Sample is count distinct elements in random order (partial Fisher-Yates); items is not changed.
func Sample[T any](r Rng, items []T, count int) []T {
	pool := append([]T(nil), items...)
	n := min(count, len(pool))
	for i := 0; i < n; i++ {
		j := i + int(math.Floor(r.Next()*float64(len(pool)-i)))
		pool[i], pool[j] = pool[j], pool[i]
	}
	return pool[:n:n]
}

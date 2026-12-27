// Command rtp plays millions of rounds of a game with the server's own rules and
// prints what it returns: go run ./cmd/rtp [-n rounds] [-bet bet] <slug> ['{"buy":"bonus"}' ...].
// Every options object is measured on its own. Slots and their buys are high variance:
// look at the error margin before believing a digit.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"math/rand/v2"
	"os"
	"runtime"
	"sync"

	"polynuxcasino/internal/games"
	"polynuxcasino/internal/play"
)

type tally struct {
	rounds, hits     int
	stake, payout    float64
	squares, biggest float64
}

func (t *tally) add(stake, payout float64) {
	multiple := payout / stake
	t.rounds++
	t.stake += stake
	t.payout += payout
	t.squares += multiple * multiple
	t.biggest = max(t.biggest, multiple)
	if payout > 0 {
		t.hits++
	}
}

// uniform is a fast generator; the server itself draws from crypto/rand.
type uniform struct{ *rand.Rand }

func (u uniform) Next() float64 { return u.Float64() }

func main() {
	rounds := flag.Int("n", 10_000_000, "rounds per options object")
	bet := flag.Float64("bet", 100, "bet per round")
	flag.Parse()
	if flag.NArg() == 0 {
		fmt.Fprintln(os.Stderr, "usage: rtp [-n rounds] [-bet bet] <slug> [options json ...]")
		os.Exit(2)
	}
	variants := flag.Args()[1:]
	if len(variants) == 0 {
		variants = []string{"{}"}
	}
	for _, variant := range variants {
		total, err := measure(flag.Arg(0), variant, *bet, *rounds)
		if err != nil {
			fmt.Fprintf(os.Stderr, "%s: %v\n", variant, err)
			os.Exit(1)
		}
		n := float64(total.rounds)
		rtp := total.payout / total.stake
		margin := 1.96 * math.Sqrt((total.squares/n-rtp*rtp)/n)
		fmt.Printf("%-14s %-40s RTP %6.2f%% ± %.2f  hits %5.2f%%  best %.0f×  %d rounds\n", flag.Arg(0), variant, rtp*100, margin*100, float64(total.hits)/n*100, total.biggest, total.rounds)
	}
}

func measure(slug, variant string, bet float64, rounds int) (tally, error) {
	playRound, ok := games.For(slug)
	if !ok {
		return tally{}, fmt.Errorf("%s has no one-request rounds", slug)
	}
	var options map[string]any
	if err := json.Unmarshal([]byte(variant), &options); err != nil {
		return tally{}, err
	}
	workers := runtime.GOMAXPROCS(0)
	results, errs := make([]tally, workers), make([]error, workers)
	var wg sync.WaitGroup
	for w := range workers {
		wg.Go(func() {
			r := uniform{rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64()))}
			for range rounds / workers {
				out, err := playRound(play.Input{Bet: bet, Options: options, Rng: r})
				if err != nil {
					errs[w] = err
					return
				}
				results[w].add(out.Stake, out.Payout)
			}
		})
	}
	wg.Wait()
	var total tally
	for w, t := range results {
		if errs[w] != nil {
			return total, errs[w]
		}
		total.rounds += t.rounds
		total.hits += t.hits
		total.stake += t.stake
		total.payout += t.payout
		total.squares += t.squares
		total.biggest = max(total.biggest, t.biggest)
	}
	return total, nil
}

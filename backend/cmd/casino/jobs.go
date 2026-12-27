package main

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/live"
)

const (
	manifestRetry = time.Minute
	heartbeat     = 10 * time.Minute
	stepSweep     = 10 * time.Minute
	wagerSweep    = 5 * time.Minute
	// An open stake this old that no table holds is an orphan (a settle that failed twice).
	orphanAfter = 30 * time.Minute
)

// startJobs runs what the casino does on its own until ctx ends. Wait on the result
// before closing the database.
func startJobs(ctx context.Context, a *app.App, tables *live.Server) *sync.WaitGroup {
	// Table state lives in memory, so every stake still open at boot belongs to a hand
	// that can no longer finish. Before serving: no table can hold one yet.
	refundWagers(ctx, a, 0, nil)

	var jobs sync.WaitGroup
	jobs.Go(func() { keepHub(ctx, a) })
	jobs.Go(func() {
		every(ctx, wagerSweep, false, func() {
			refundWagers(ctx, a, a.Now()-orphanAfter.Milliseconds(), tables.HeldWagerIDs())
		})
	})
	jobs.Go(func() {
		// Multi-step rounds survive a restart; one nobody touched for a day is settled.
		every(ctx, stepSweep, true, func() {
			closed, err := a.SettleAbandonedRounds(ctx, a.Now()-app.AbandonedMS)
			report("abandoned rounds settled", closed, err)
		})
	})
	return &jobs
}

func refundWagers(ctx context.Context, a *app.App, olderThan int64, held []string) {
	n, err := a.RefundOrphanedWagers(ctx, olderThan, held)
	report("open table stakes refunded", n, err)
}

// keepHub keeps the hub in the loop without ever blocking the casino on it: at boot
// the manifest (retried until accepted), then a heartbeat and a sweep that settles
// abandoned conversions and gem purchases and reports star levels that are still due.
func keepHub(ctx context.Context, a *app.App) {
	for !pushManifest(ctx, a) {
		if !sleep(ctx, manifestRetry) {
			return
		}
	}
	sweepHub(ctx, a)
	every(ctx, heartbeat, false, func() {
		if err := a.Hub.Ping(ctx); err != nil {
			slog.Warn("hub ping failed", "error", err)
		}
		sweepHub(ctx, a)
	})
}

func pushManifest(ctx context.Context, a *app.App) bool {
	answer, err := a.Hub.PutManifest(ctx, a.Manifest())
	if err != nil {
		slog.Warn("hub manifest push failed, retrying", "error", err)
		return false
	}
	var games []string
	for _, game := range answer.Games {
		games = append(games, fmt.Sprintf("%s (%d stars)", game.Slug, game.Stars))
	}
	slog.Info("hub accepted the manifest", "games", strings.Join(games, ", "))
	return true
}

func sweepHub(ctx context.Context, a *app.App) {
	n, err := a.RetryStaleConversions(ctx, "")
	report("stale conversions settled", n, err)
	n, err = a.RetryStalePurchases(ctx, "")
	report("stale gem purchases settled", n, err)
	n, err = a.SyncAllStars(ctx)
	report("star levels reported", n, err)
}

func report(what string, n int, err error) {
	if err != nil {
		slog.Error("sweep failed", "sweep", what, "error", err)
	} else if n > 0 {
		slog.Info(what, "count", n)
	}
}

// every runs work each interval (and once at the start with now) until ctx ends.
func every(ctx context.Context, interval time.Duration, now bool, work func()) {
	if now {
		work()
	}
	for sleep(ctx, interval) {
		work()
	}
}

// sleep waits d; false when ctx ended first.
func sleep(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

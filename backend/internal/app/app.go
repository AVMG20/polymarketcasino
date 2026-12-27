// Package app is the casino's server side: the coin and chip ledgers, rounds,
// My Casino, stars, gem purchases and sessions. Rules and numbers live in
// rules, games and slots; the live tables in live; HTTP in httpapi.
package app

import (
	"log/slog"
	"sync"
	"time"

	"polynuxcasino/internal/config"
	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/store"
)

// App holds what every service needs. Its methods are safe for concurrent use.
type App struct {
	Config config.Config
	Store  *store.Store
	Hub    *hub.Client
	Log    *slog.Logger
	// Rng decides outcomes and Now is the clock (Unix ms); tests replace both.
	Rng rng.Rng
	Now func() int64

	// OnVisitorRakeback hears about a visitor's stake once its unit has committed (the
	// host's open floor shows it). Set before serving; display only.
	OnVisitorRakeback func(VisitorRakeback)
	// OnFloorChange hears a casino's id whenever what stands on its floor may have
	// changed. It can be called from inside a write transaction: it must only take
	// note, never read the store. Set before serving.
	OnFloorChange func(playerID string)

	stars starReports
	board leaderboard
	keys  hubKeys
	// background counts work that outlives its request (star reports), so Close can wait for it.
	background sync.WaitGroup
}

// New builds an app on an open, migrated store.
func New(cfg config.Config, st *store.Store, log *slog.Logger) *App {
	return &App{
		Config:            cfg,
		Store:             st,
		Hub:               hub.New(cfg.CoreURL, cfg.AppKey),
		Log:               log,
		Rng:               rng.Crypto,
		Now:               func() int64 { return time.Now().UnixMilli() },
		OnVisitorRakeback: func(VisitorRakeback) {},
		OnFloorChange:     func(string) {},
	}
}

// Wait returns once the background work started so far is done.
func (a *App) Wait() { a.background.Wait() }

func (a *App) goBackground(work func()) { a.background.Go(work) }

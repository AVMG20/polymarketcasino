// Command casino is the Polynux Casino server.
//
//	casino            apply pending migrations, then serve
//	casino migrate    apply pending migrations and stop
//	casino healthz    ask a running server for its health (the container's check)
package main

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/config"
	"polynuxcasino/internal/httpapi"
	"polynuxcasino/internal/live"
	"polynuxcasino/internal/store"
)

func main() {
	command := "serve"
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	var err error
	switch command {
	case "serve":
		err = serve()
	case "migrate":
		var st *store.Store
		if st, err = openMigrated(config.FromEnv()); err == nil {
			err = st.Close()
		}
	case "healthz":
		err = healthz()
	default:
		err = fmt.Errorf("unknown command %q (serve, migrate or healthz)", command)
	}
	if err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}
}

// openMigrated opens the database and applies pending migrations. A failed one
// stops the server instead of serving a broken schema.
func openMigrated(cfg config.Config) (*store.Store, error) {
	st, err := store.Open(cfg.DatabasePath)
	if err != nil {
		return nil, err
	}
	applied, err := st.Migrate()
	if err != nil {
		return nil, errors.Join(err, st.Close())
	}
	slog.Info("database is up to date", "path", cfg.DatabasePath, "applied", len(applied))
	return st, nil
}

func serve() error {
	cfg := config.FromEnv()
	st, err := openMigrated(cfg)
	if err != nil {
		return err
	}
	a := app.New(cfg, st, slog.Default())
	if err := a.CheckSessionPassword(); err != nil {
		slog.Warn("nobody can sign in", "error", err)
	}
	if cfg.AppKey == "" {
		slog.Warn("PNX_APP_KEY is not set: the hub will refuse every call (manifest, convert, stars)")
	}
	tables := live.New(a)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	jobs := startJobs(ctx, a, tables)

	server := &http.Server{
		Addr:              cfg.Addr,
		Handler:           httpapi.New(a, tables),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    64 << 10,
	}
	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	slog.Info("listening", "addr", cfg.Addr)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	// Open hands live in memory: hand their stakes back while the database is still there.
	tables.Close("The table is restarting, bets returned")
	shut, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	err = server.Shutdown(shut)
	jobs.Wait()
	a.Wait()
	return errors.Join(err, st.Close())
}

func healthz() error {
	client := http.Client{Timeout: 4 * time.Second}
	res, err := client.Get("http://127.0.0.1:" + cmp.Or(os.Getenv("PORT"), "3000") + "/healthz")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return errors.New(res.Status)
	}
	return nil
}

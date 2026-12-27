// Package config reads the casino's settings from the environment (.env.example names them).
package config

import (
	"os"
	"strings"
)

// Config is read once at start.
type Config struct {
	DatabasePath string
	// Addr is where the server listens (HOST and PORT).
	Addr string
	// CoreURL is the hub, without a trailing slash.
	CoreURL string
	AppID   string
	AppKey  string
	// PublicURL is this app's own origin.
	PublicURL string
	// SessionPassword seals the session cookie.
	SessionPassword string
	// SameSite is "lax" or "none".
	SameSite   string
	Production bool
	// DevLogin opens GET /api/dev/login (never in production; see httpapi).
	DevLogin bool
	// LuckSalt salts the floor's luck (rules.SeedOf). Server only: with it, the good
	// hours can't be worked out from a player id.
	LuckSalt string
	// PublicDir holds the built client.
	PublicDir string
	// DevProxy is the Nuxt dev server's origin: when set, everything but the API goes there.
	DevProxy string
}

// FromEnv reads the process environment.
func FromEnv() Config { return From(os.Getenv) }

// From reads settings through get (tests pass their own).
func From(get func(string) string) Config {
	or := func(key, fallback string) string {
		if v := get(key); v != "" {
			return v
		}
		return fallback
	}
	sameSite := "lax"
	if get("PNX_COOKIE_SAMESITE") == "none" {
		sameSite = "none"
	}
	production := get("NODE_ENV") == "production"
	return Config{
		DatabasePath:    or("DATABASE_PATH", "./data/casino.sqlite"),
		Addr:            get("HOST") + ":" + or("PORT", "3000"),
		CoreURL:         strings.TrimRight(or("CORE_URL", "http://localhost:3100"), "/"),
		AppID:           or("PNX_APP_ID", "casino"),
		AppKey:          get("PNX_APP_KEY"),
		PublicURL:       strings.TrimRight(or("PUBLIC_URL", "http://localhost:3200"), "/"),
		SessionPassword: get("NUXT_SESSION_PASSWORD"),
		SameSite:        sameSite,
		Production:      production,
		DevLogin:        !production && get("PNX_DEV_LOGIN") == "true",
		LuckSalt:        or("PNX_LUCK_SALT", or("NUXT_SESSION_PASSWORD", "dev-luck")),
		PublicDir:       or("PUBLIC_DIR", ".output/public"),
		DevProxy:        get("PNX_DEV_PROXY"),
	}
}

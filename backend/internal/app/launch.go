package app

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/store"
)

// Launch tokens: the hub signs a short-lived ES256 JWT for the player who opens
// the casino; the client exchanges it once for a session.

const (
	// Small clock drift between hub and app must not reject fresh tokens.
	clockTolerance = 30 // seconds
	keysTimeout    = 5 * time.Second
	// The hub's keys are fetched again after keysMaxAge, or for an unknown key id, but
	// for that at most once per keysCooldown (anyone can send a token with a made-up id).
	keysMaxAge   = 10 * 60_000
	keysCooldown = 30_000
	maxKeys      = 1 << 20
)

// LaunchClaims is what a valid launch token says.
type LaunchClaims struct {
	PlayerID string
	Name     string
	Image    *string
	Title    *string
	// JTI is the token's own id; Exp when it expires (Unix seconds).
	JTI string
	Exp float64
}

// hubKeys caches the hub's public keys. Ready to use when zero.
type hubKeys struct {
	// mu is never held across a fetch.
	mu        sync.Mutex
	keys      []hubKey
	fetchedAt int64
	pending   *keysFetch
}

type hubKey struct {
	kid *string
	key *ecdsa.PublicKey
}

type keysFetch struct {
	done chan struct{}
	// err is set before done closes.
	err error
}

// match finds the one key a token with this key id (nil: none) can be signed with, or nil.
func (h *hubKeys) match(kid any) *ecdsa.PublicKey {
	h.mu.Lock()
	defer h.mu.Unlock()
	var found *ecdsa.PublicKey
	for _, k := range h.keys {
		if kid == nil || (k.kid != nil && *k.kid == kid) {
			if found != nil {
				return nil // several: the token does not say which
			}
			found = k.key
		}
	}
	return found
}

// fresh is whether the keys were fetched less than ms ago.
func (h *hubKeys) fresh(now, ms int64) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.fetchedAt != 0 && now < h.fetchedAt+ms
}

// hubKey is the hub's public key with this id (nil: the token names none).
func (a *App) hubKey(ctx context.Context, kid any) (*ecdsa.PublicKey, error) {
	if !a.keys.fresh(a.Now(), keysMaxAge) {
		if err := a.fetchKeys(ctx); err != nil {
			return nil, err
		}
	}
	key := a.keys.match(kid)
	if key == nil && !a.keys.fresh(a.Now(), keysCooldown) {
		if err := a.fetchKeys(ctx); err != nil {
			return nil, err
		}
		key = a.keys.match(kid)
	}
	if key == nil {
		return nil, errToken
	}
	return key, nil
}

// fetchKeys asks the hub for its keys. Requests that come while one is on its way share it.
func (a *App) fetchKeys(ctx context.Context) error {
	h := &a.keys
	h.mu.Lock()
	fetch := h.pending
	if fetch == nil {
		fetch = &keysFetch{done: make(chan struct{})}
		h.pending = fetch
		go func() {
			keys, err := loadKeys(a.Config.CoreURL + "/.well-known/jwks.json")
			if err != nil {
				a.Log.Warn("could not read the hub's keys", "error", err)
			}
			h.mu.Lock()
			if err == nil {
				h.keys, h.fetchedAt = keys, a.Now()
			}
			h.pending = nil
			h.mu.Unlock()
			if err != nil {
				fetch.err = apierr.New(http.StatusServiceUnavailable, "The hub did not answer; try again in a moment")
			}
			close(fetch.done)
		}()
	}
	h.mu.Unlock()
	select {
	case <-fetch.done:
		return fetch.err
	case <-ctx.Done():
		return ctx.Err()
	}
}

var keysClient = &http.Client{
	Timeout: keysTimeout,
	// The keys come from the hub itself, never from where it might point us.
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// loadKeys reads the ES256 verification keys of a JSON Web Key Set.
func loadKeys(url string) ([]hubKey, error) {
	res, err := keysClient.Get(url)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s answered %s", url, res.Status)
	}
	var set struct {
		Keys []struct {
			Kty    string    `json:"kty"`
			Crv    string    `json:"crv"`
			Alg    *string   `json:"alg"`
			Use    *string   `json:"use"`
			KeyOps *[]string `json:"key_ops"`
			Kid    *string   `json:"kid"`
			X      string    `json:"x"`
			Y      string    `json:"y"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxKeys)).Decode(&set); err != nil {
		return nil, fmt.Errorf("%s: %w", url, err)
	}
	if set.Keys == nil {
		return nil, fmt.Errorf("%s: no key set", url)
	}
	keys := []hubKey{}
	for _, k := range set.Keys {
		if k.Kty != "EC" || k.Crv != "P-256" || (k.Alg != nil && *k.Alg != "ES256") || (k.Use != nil && *k.Use != "sig") ||
			(k.KeyOps != nil && !slices.Contains(*k.KeyOps, "verify")) {
			continue
		}
		x, errX := b64.DecodeString(k.X)
		y, errY := b64.DecodeString(k.Y)
		if errX != nil || errY != nil || len(x) != 32 || len(y) != 32 {
			continue
		}
		key, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), slices.Concat([]byte{4}, x, y))
		if err != nil {
			continue
		}
		keys = append(keys, hubKey{k.Kid, key})
	}
	return keys, nil
}

var errToken = apierr.New(http.StatusUnauthorized, "Invalid launch token")

func rejectedClaim(claim string) error {
	return apierr.Newf(http.StatusUnauthorized, "Launch token rejected (%s)", claim)
}

// VerifyLaunchToken checks a hub launch token's signature, issuer, audience and
// expiry: a 401 for anything that is not a valid token for this app, a 503 when the
// hub's keys can't be read. It does not use the token up; Launch does.
func (a *App) VerifyLaunchToken(ctx context.Context, token string) (*LaunchClaims, error) {
	payload, err := a.verifySignature(ctx, token)
	if err != nil {
		return nil, err
	}
	var claims map[string]any
	if err := json.Unmarshal(payload, &claims); err != nil || claims == nil {
		return nil, errToken
	}
	for _, name := range []string{"iss", "aud", "iat", "exp", "jti", "sub"} {
		if _, ok := claims[name]; !ok {
			return nil, rejectedClaim(name)
		}
	}
	if claims["iss"] != a.Config.CoreURL {
		return nil, rejectedClaim("iss")
	}
	if list, ok := claims["aud"].([]any); claims["aud"] != a.Config.AppID && !(ok && slices.Contains(list, any(a.Config.AppID))) {
		return nil, rejectedClaim("aud")
	}
	now := float64(a.Now() / 1000)
	if _, ok := claims["iat"].(float64); !ok {
		return nil, rejectedClaim("iat")
	}
	if value, given := claims["nbf"]; given {
		if nbf, ok := value.(float64); !ok || nbf > now+clockTolerance {
			return nil, rejectedClaim("nbf")
		}
	}
	exp, ok := claims["exp"].(float64)
	if !ok {
		return nil, rejectedClaim("exp")
	}
	if exp <= now-clockTolerance {
		return nil, apierr.New(http.StatusUnauthorized, "Launch token expired")
	}
	out := &LaunchClaims{Exp: exp, Name: "Player", Image: filled(claims["image"]), Title: filled(claims["title"])}
	out.PlayerID, _ = claims["sub"].(string)
	out.JTI, _ = claims["jti"].(string)
	if out.PlayerID == "" || out.JTI == "" {
		return nil, errToken
	}
	if name := profileName(claims["name"]); name != "" {
		out.Name = name
	}
	return out, nil
}

// verifySignature is the payload of a JWT the hub signed with ES256.
func (a *App) verifySignature(ctx context.Context, token string) ([]byte, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil, errToken
	}
	raw, err := b64.DecodeString(parts[0])
	if err != nil {
		return nil, errToken
	}
	var header map[string]any
	if err := json.Unmarshal(raw, &header); err != nil || header["alg"] != "ES256" {
		return nil, errToken
	}
	// `crit` names extensions we must understand; we know none.
	if _, critical := header["crit"]; critical {
		return nil, errToken
	}
	signature, err := b64.DecodeString(parts[2])
	if err != nil || len(signature) != 64 {
		return nil, errToken
	}
	payload, err := b64.DecodeString(parts[1])
	if err != nil {
		return nil, errToken
	}
	kid, named := header["kid"]
	if _, text := kid.(string); named && !text {
		return nil, errToken
	}
	key, err := a.hubKey(ctx, kid)
	if err != nil {
		return nil, err
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	r, s := new(big.Int).SetBytes(signature[:32]), new(big.Int).SetBytes(signature[32:])
	if !ecdsa.Verify(key, digest[:], r, s) {
		return nil, errToken
	}
	return payload, nil
}

// profileName is a player's name as the hub gave it, trimmed and at most 60 characters; "" when it is no name.
func profileName(value any) string {
	name, _ := value.(string)
	return js.Slice(strings.TrimSpace(name), 60)
}

// filled is value when it is a non-empty string, else nil.
func filled(value any) *string {
	if s, ok := value.(string); ok && s != "" {
		return &s
	}
	return nil
}

// Launch exchanges a launch token for its player: verified, used up, and the player
// created or refreshed (name, image, title), the last two in one transaction. A
// token is accepted exactly once: the insert is the guard, so of two tabs racing
// with the same one, one gets a 401.
func (a *App) Launch(ctx context.Context, token string) (p *Player, err error) {
	claims, err := a.VerifyLaunchToken(ctx, token)
	if err != nil {
		return nil, err
	}
	err = a.Store.Write(func(q *store.Conn) error {
		added, err := q.Exec(`INSERT INTO launch_tokens (jti, expires_at) VALUES (?, ?) ON CONFLICT DO NOTHING`, claims.JTI, int64(claims.Exp*1000))
		if err != nil {
			return err
		}
		if added == 0 {
			return apierr.New(http.StatusUnauthorized, "Launch token already used")
		}
		// A used token only matters until it would have expired anyway.
		if _, err := q.Exec(`DELETE FROM launch_tokens WHERE expires_at < ?`, a.Now()-60_000); err != nil {
			return err
		}
		p, err = upsertPlayer(q, Player{ID: claims.PlayerID, Name: claims.Name, Image: claims.Image, Title: claims.Title, Origin: "hub"}, a.Now())
		return err
	})
	if err != nil {
		return nil, err
	}
	return p, nil
}

// DevPlayer creates or refreshes a local player that doesn't exist at the hub.
func (a *App) DevPlayer(id, name string) (p *Player, err error) {
	title := "Newcomer"
	err = a.Store.Write(func(q *store.Conn) error {
		p, err = upsertPlayer(q, Player{ID: id, Name: name, Title: &title, Origin: "dev"}, a.Now())
		return err
	})
	if err != nil {
		return nil, err
	}
	return p, nil
}

// upsertPlayer creates the player, or refreshes their name, image and title (never their origin or money).
func upsertPlayer(q *store.Conn, p Player, now int64) (*Player, error) {
	_, err := q.Exec(`INSERT INTO players (id, name, image, title, origin, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
		ON CONFLICT (id) DO UPDATE SET name = excluded.name, image = excluded.image, title = excluded.title, updated_at = excluded.updated_at`,
		p.ID, p.Name, p.Image, p.Title, p.Origin, now)
	if err != nil {
		return nil, err
	}
	return getPlayer(q, p.ID)
}

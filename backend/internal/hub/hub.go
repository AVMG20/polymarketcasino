// Package hub is the typed client for the platform hub's app API
// (docs/platform-contract.md §2). Every call carries the app's key and gives up
// after a few seconds, so a slow or missing hub never holds a request hostage.
package hub

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"sync/atomic"
	"time"
)

const (
	timeout = 5 * time.Second
	// After the hub fails to answer at all, fail fast for this long instead of waiting out timeouts.
	downBackoff = 15 * time.Second
	maxAnswer   = 1 << 20
)

// Error is a failed hub call. Status is 0 when the hub could not be reached at all.
type Error struct {
	Message string
	Status  int
	// Backoff: the call was not even tried because the hub failed moments ago (nothing new to log).
	Backoff bool
}

func (e *Error) Error() string { return e.Message }

// Rejected: the hub answered and refused (4xx), so retrying the same call will not help.
func (e *Error) Rejected() bool { return e.Status >= 400 && e.Status < 500 }

type ManifestStar struct {
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

type ManifestGame struct {
	Slug        string         `json:"slug"`
	Visibility  string         `json:"visibility"`
	Name        string         `json:"name"`
	Tagline     string         `json:"tagline"`
	Description string         `json:"description"`
	PlayPath    string         `json:"playPath"`
	Icon        string         `json:"icon"`
	Cover       *string        `json:"cover"`
	Accent      string         `json:"accent"`
	Stars       []ManifestStar `json:"stars"`
}

type Manifest struct {
	Games []ManifestGame `json:"games"`
}

type ManifestAnswer struct {
	Games []struct {
		Slug  string `json:"slug"`
		Stars int    `json:"stars"`
	} `json:"games"`
}

// Player is a hub account. The hub is trusted, its field types are not: name, image and title may be anything.
type Player struct {
	Gems  float64 `json:"gems"`
	Name  any     `json:"name"`
	Image any     `json:"image"`
	Title any     `json:"title"`
}

type SpendInput struct {
	PlayerID       string  `json:"playerId"`
	Amount         float64 `json:"amount"`
	Game           string  `json:"game"`
	Reason         string  `json:"reason"`
	IdempotencyKey string  `json:"idempotencyKey"`
}

type Spend struct {
	SpendID string  `json:"spendId"`
	Gems    float64 `json:"gems"`
}

type StarsInput struct {
	PlayerID string `json:"playerId"`
	Game     string `json:"game"`
	Stars    int    `json:"stars"`
	Seq      int64  `json:"seq"`
}

// StarSet is the hub's answer to SetStars.
type StarSet struct {
	// Stars is the level the hub now holds for this player and game.
	Stars int `json:"stars"`
	// Bounty is the gems paid for reaching a new best, 0 otherwise.
	Bounty int `json:"bounty"`
}

// Client calls one hub. Safe for concurrent use.
type Client struct {
	// Now is the clock (Unix ms) the backoff runs on; tests replace it.
	Now func() int64

	base      string
	key       string
	http      *http.Client
	downUntil atomic.Int64
}

// New is a client for the hub at coreURL (no trailing slash).
func New(coreURL, appKey string) *Client {
	return &Client{Now: func() int64 { return time.Now().UnixMilli() }, base: coreURL + "/api/v1", key: appKey, http: &http.Client{Timeout: timeout}}
}

func (c *Client) PutManifest(ctx context.Context, m Manifest) (ManifestAnswer, error) {
	return call[ManifestAnswer](ctx, c, http.MethodPut, "/manifest", m)
}

func (c *Client) GetPlayer(ctx context.Context, id string) (Player, error) {
	return call[Player](ctx, c, http.MethodGet, "/players/"+url.PathEscape(id), nil)
}

func (c *Client) SpendGems(ctx context.Context, in SpendInput) (Spend, error) {
	return call[Spend](ctx, c, http.MethodPost, "/gems/spend", in)
}

// RefundGems hands a spend back; the hub refunds each spend once. Returns the gems after.
func (c *Client) RefundGems(ctx context.Context, spendID string) (float64, error) {
	out, err := call[struct {
		Gems float64 `json:"gems"`
	}](ctx, c, http.MethodPost, "/gems/refund", map[string]string{"spendId": spendID})
	return out.Gems, err
}

// SetStars sets the player's star level (0-10). Applied only when Seq beats the last one stored.
func (c *Client) SetStars(ctx context.Context, in StarsInput) (StarSet, error) {
	return call[StarSet](ctx, c, http.MethodPut, "/stars", in)
}

// Ping is the heartbeat: it tells the hub this app is alive.
func (c *Client) Ping(ctx context.Context) error {
	_, err := call[json.RawMessage](ctx, c, http.MethodGet, "/ping", nil)
	return err
}

func (c *Client) down() { c.downUntil.Store(c.Now() + downBackoff.Milliseconds()) }

func call[T any](ctx context.Context, c *Client, method, path string, body any) (T, error) {
	var out T
	if c.Now() < c.downUntil.Load() {
		return out, &Error{Message: "Hub unavailable", Backoff: true}
	}
	var payload io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return out, err
		}
		payload = bytes.NewReader(raw)
	}
	// A spend must not be cut short because the player closed the page: only the client's own timeout ends a call.
	req, err := http.NewRequestWithContext(context.WithoutCancel(ctx), method, c.base+path, payload)
	if err != nil {
		return out, &Error{Message: err.Error()}
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.down()
		return out, &Error{Message: err.Error()}
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxAnswer))
	if err != nil {
		c.down()
		return out, &Error{Message: err.Error()}
	}
	if res.StatusCode >= 400 {
		if res.StatusCode >= 500 {
			c.down()
		}
		var refusal struct{ StatusMessage, Message string }
		_ = json.Unmarshal(raw, &refusal)
		return out, &Error{Message: cmp.Or(refusal.StatusMessage, refusal.Message, res.Status), Status: res.StatusCode}
	}
	if len(raw) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		// An answer we can't read may still have been carried out: treat it like no answer.
		return out, &Error{Message: "Hub answered something unreadable: " + err.Error()}
	}
	return out, nil
}

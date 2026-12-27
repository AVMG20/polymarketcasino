package app

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/store"
)

// signer stands in for the hub's signing key.
type signer struct {
	kid string
	key *ecdsa.PrivateKey
}

func newSigner(t testing.TB, kid string) signer {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return signer{kid, key}
}

func (s signer) jwk(t testing.TB) map[string]any {
	t.Helper()
	point, err := s.key.PublicKey.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	return map[string]any{"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": s.kid, "x": b64.EncodeToString(point[1:33]), "y": b64.EncodeToString(point[33:])}
}

func (s signer) sign(t testing.TB, header, claims map[string]any) string {
	t.Helper()
	h, _ := json.Marshal(header)
	c, _ := json.Marshal(claims)
	signed := b64.EncodeToString(h) + "." + b64.EncodeToString(c)
	digest := sha256.Sum256([]byte(signed))
	r, sig, err := ecdsa.Sign(rand.Reader, s.key, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	raw := make([]byte, 64)
	r.FillBytes(raw[:32])
	sig.FillBytes(raw[32:])
	return signed + "." + b64.EncodeToString(raw)
}

// keyServer publishes keys as the hub's JWKS and counts how often it is asked.
type keyServer struct {
	asked atomic.Int64
	keys  atomic.Pointer[[]any]
	down  atomic.Bool
}

func (ta *testApp) serveKeys(t testing.TB, keys ...any) *keyServer {
	ks := &keyServer{}
	ks.keys.Store(&keys)
	ta.serveHub(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/.well-known/jwks.json" {
			http.NotFound(w, r)
			return
		}
		ks.asked.Add(1)
		if ks.down.Load() {
			http.Error(w, "down", http.StatusBadGateway)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": *ks.keys.Load()})
	})
	return ks
}

// claims are a good token's, with changes on top (a nil value removes the claim).
func (ta *testApp) claims(changes map[string]any) map[string]any {
	now := ta.Now() / 1000
	c := map[string]any{"iss": ta.Config.CoreURL, "aud": "casino", "sub": "user-1", "jti": store.NewID(), "iat": now, "exp": now + 300, "name": "Alice", "image": nil, "title": "Regular"}
	maps.Copy(c, changes)
	return c
}

func without(claims map[string]any, name string) map[string]any {
	delete(claims, name)
	return claims
}

func TestVerifyLaunchToken(t *testing.T) {
	ta := newTestApp(t)
	hub := newSigner(t, "test-key")
	ta.serveKeys(t, map[string]any{"kty": "RSA", "kid": "test-key"}, hub.jwk(t))
	header := map[string]any{"alg": "ES256", "kid": "test-key"}
	now := ta.Now() / 1000

	got, err := ta.VerifyLaunchToken(context.Background(), hub.sign(t, header, ta.claims(map[string]any{"sub": "user-42"})))
	if err != nil {
		t.Fatal(err)
	}
	if got.PlayerID != "user-42" || got.Name != "Alice" || got.Image != nil || *got.Title != "Regular" || got.JTI == "" || got.Exp != float64(now+300) {
		t.Errorf("claims %+v", got)
	}
	for _, c := range []struct {
		changes map[string]any
		name    string
	}{
		{map[string]any{"aud": []string{"other", "casino"}}, "Alice"},
		{map[string]any{"name": "  "}, "Player"},
		{map[string]any{"name": 5}, "Player"},
		// Clocks may differ by half a minute.
		{map[string]any{"exp": now - 29}, "Alice"},
		{map[string]any{"nbf": now + 30}, "Alice"},
	} {
		if got, err := ta.VerifyLaunchToken(context.Background(), hub.sign(t, header, ta.claims(c.changes))); err != nil || got.Name != c.name {
			t.Errorf("%v: %+v, %v", c.changes, got, err)
		}
	}
	// A token without a key id fits the only key.
	if _, err := ta.VerifyLaunchToken(context.Background(), hub.sign(t, map[string]any{"alg": "ES256"}, ta.claims(nil))); err != nil {
		t.Error(err)
	}

	good := hub.sign(t, header, ta.claims(nil))
	for _, c := range []struct{ token, message string }{
		{hub.sign(t, header, ta.claims(map[string]any{"aud": "other-app"})), "Launch token rejected (aud)"},
		{hub.sign(t, header, ta.claims(map[string]any{"iss": "http://evil.test"})), "Launch token rejected (iss)"},
		{hub.sign(t, header, ta.claims(map[string]any{"iss": "http://evil.test", "aud": "x", "exp": 1})), "Launch token rejected (iss)"},
		{hub.sign(t, header, ta.claims(map[string]any{"exp": now - 30})), "Launch token expired"},
		{hub.sign(t, header, ta.claims(map[string]any{"iat": now - 3900, "exp": now - 3600})), "Launch token expired"},
		{hub.sign(t, header, ta.claims(map[string]any{"exp": "soon"})), "Launch token rejected (exp)"},
		{hub.sign(t, header, ta.claims(map[string]any{"iat": "now"})), "Launch token rejected (iat)"},
		{hub.sign(t, header, ta.claims(map[string]any{"nbf": now + 31})), "Launch token rejected (nbf)"},
		{hub.sign(t, header, without(ta.claims(nil), "jti")), "Launch token rejected (jti)"},
		{hub.sign(t, header, without(ta.claims(nil), "sub")), "Launch token rejected (sub)"},
		{hub.sign(t, header, without(without(ta.claims(nil), "sub"), "iat")), "Launch token rejected (iat)"},
		{hub.sign(t, header, ta.claims(map[string]any{"sub": ""})), "Invalid launch token"},
		{hub.sign(t, header, ta.claims(map[string]any{"jti": 7})), "Invalid launch token"},
		{hub.sign(t, map[string]any{"alg": "none", "kid": "test-key"}, ta.claims(nil)), "Invalid launch token"},
		{hub.sign(t, map[string]any{"alg": "HS256", "kid": "test-key"}, ta.claims(nil)), "Invalid launch token"},
		{hub.sign(t, map[string]any{"alg": "ES256", "kid": "test-key", "crit": []string{"x"}}, ta.claims(nil)), "Invalid launch token"},
		{newSigner(t, "test-key").sign(t, header, ta.claims(nil)), "Invalid launch token"},
		{good + "x", "Invalid launch token"},
		{good + ".", "Invalid launch token"},
		{"", "Invalid launch token"},
	} {
		_, err := ta.VerifyLaunchToken(context.Background(), c.token)
		mustRefuse(t, err, 401)
		if err.Error() != c.message {
			t.Errorf("%q, want %q", err, c.message)
		}
	}
}

// A token exactly as the hub signs it (jose).
func TestVerifyGoldenLaunchToken(t *testing.T) {
	var want goldenSession
	golden.Load(t, "session.json", &want)
	ta := newTestApp(t)
	ks := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write(want.Launch.JWKS) }))
	defer ks.Close()
	keys, err := loadKeys(ks.URL)
	if err != nil {
		t.Fatal(err)
	}
	ta.now.Store(want.Launch.At * 1000)
	ta.Config.CoreURL = "http://hub.test"
	ta.keys.keys, ta.keys.fetchedAt = keys, ta.Now()
	got, err := ta.VerifyLaunchToken(context.Background(), want.Launch.Token)
	if err != nil {
		t.Fatal(err)
	}
	if got.PlayerID != "user-42" || got.Name != "Alicé 😀" || *got.Image != "https://hub.test/a.png" || got.JTI != "jti-1" {
		t.Errorf("claims %+v", got)
	}
}

func TestHubKeysAreCachedAndRefetched(t *testing.T) {
	ta := newTestApp(t)
	old, next := newSigner(t, "old"), newSigner(t, "next")
	ks := ta.serveKeys(t, old.jwk(t))
	verify := func(s signer) error {
		_, err := ta.VerifyLaunchToken(context.Background(), s.sign(t, map[string]any{"alg": "ES256", "kid": s.kid}, ta.claims(nil)))
		return err
	}
	asked := func(want int64) {
		t.Helper()
		if got := ks.asked.Load(); got != want {
			t.Errorf("the hub was asked %d times, want %d", got, want)
		}
	}

	// A burst at start shares one fetch, and the answer is kept.
	inParallel(t, 20, func(int) (bool, error) { return true, verify(old) })
	asked(1)
	// An unknown key id right after a fetch doesn't ask again: anyone can make one up.
	mustRefuse(t, verify(next), 401)
	asked(1)
	// Past the cooldown it does, and finds the hub's new key.
	ks.keys.Store(&[]any{old.jwk(t), next.jwk(t)})
	ta.now.Add(keysCooldown)
	if err := verify(next); err != nil {
		t.Error(err)
	}
	asked(2)
	// Old keys are fetched again after a while; a hub that is down then means no launch.
	ta.now.Add(keysMaxAge)
	ks.down.Store(true)
	mustRefuse(t, verify(old), 503)
	asked(3)
	ks.down.Store(false)
	if err := verify(old); err != nil {
		t.Error(err)
	}
	asked(4)
}

func TestLaunchUsesATokenOnce(t *testing.T) {
	ta := newTestApp(t)
	hub := newSigner(t, "k")
	ta.serveKeys(t, hub.jwk(t))
	header := map[string]any{"alg": "ES256", "kid": "k"}
	token := hub.sign(t, header, ta.claims(map[string]any{"sub": "bob", "name": "Bob", "title": "Newcomer"}))

	// Tabs racing with the same token: one gets in.
	players := inParallel(t, 10, func(int) (*Player, error) { return ta.Launch(context.Background(), token) }, 401)
	if len(players) != 1 || players[0].ID != "bob" || players[0].Name != "Bob" || players[0].Coins != 0 || players[0].Origin != "hub" {
		t.Fatalf("launched %+v", players)
	}
	_, err := ta.Launch(context.Background(), token)
	mustRefuse(t, err, 401)
	if err.Error() != "Launch token already used" {
		t.Error(err)
	}

	// The profile is refreshed on a later launch; the money stays. Tokens long expired are cleaned up.
	ta.write(t, func(q *store.Conn) error { return q.ExecOnce(`UPDATE players SET coins = 50000 WHERE id = 'bob'`) })
	ta.now.Add(600_000)
	image := "https://img.test/b.png"
	again, err := ta.Launch(context.Background(), hub.sign(t, header, ta.claims(map[string]any{"sub": "bob", "name": "Bobby", "image": image})))
	if err != nil {
		t.Fatal(err)
	}
	if again.Name != "Bobby" || *again.Image != image || *again.Title != "Regular" || again.Coins != 5 {
		t.Errorf("relaunched %+v", again)
	}
	if n := ta.count(t, `SELECT count(*) FROM launch_tokens`); n != 1 {
		t.Errorf("%d used tokens kept", n)
	}
}

func TestDevPlayer(t *testing.T) {
	ta := newTestApp(t)
	p, err := ta.DevPlayer("dev-alice", "Alice")
	if err != nil {
		t.Fatal(err)
	}
	if p.ID != "dev-alice" || p.Name != "Alice" || p.Origin != "dev" || *p.Title != "Newcomer" {
		t.Errorf("%+v", p)
	}
}

package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/config"
	"polynuxcasino/internal/live"
	"polynuxcasino/internal/store"
)

// What stands around the API: who may write, what a page may do, the built client.

type site struct {
	*testing.T
	http.Handler
	app *app.App
}

func newSite(t *testing.T, env map[string]string) site {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "casino.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.Migrate(); err != nil {
		t.Fatal(err)
	}
	a := app.New(config.From(func(key string) string {
		if v, ok := env[key]; ok {
			return v
		}
		return map[string]string{
			"CORE_URL": "http://127.0.0.1:1", "PUBLIC_URL": "http://casino.test", "PNX_DEV_LOGIN": "true",
			"NUXT_SESSION_PASSWORD": "test-session-password-that-is-long-enough",
		}[key]
	}), st, slog.New(slog.DiscardHandler))
	t.Cleanup(func() {
		a.Wait()
		st.Close()
	})
	return site{t, New(a, live.New(a)), a}
}

// ask sends a request with headers given as "Name: value".
func (s site) ask(method, target, body string, headers ...string) *httptest.ResponseRecorder {
	s.Helper()
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	for _, header := range headers {
		name, value, _ := strings.Cut(header, ": ")
		r.Header.Set(name, value)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

// login is a dev player's cookie, as a header.
func (s site) login(name string) string {
	s.Helper()
	w := s.ask("GET", "http://localhost/api/dev/login?name="+name, "")
	for _, c := range w.Result().Cookies() {
		if c.Name == "pnx_casino" {
			return "Cookie: " + c.Name + "=" + c.Value
		}
	}
	s.Fatalf("no session: %d %s", w.Code, w.Body)
	return ""
}

func TestCrossSiteWritesAreRefused(t *testing.T) {
	s := newSite(t, nil)
	cookie := s.login("Ann")
	const collect = "http://casino.test/api/tycoon/collect"
	for _, c := range []struct {
		name    string
		headers []string
		want    int
	}{
		{"own page", []string{"Sec-Fetch-Site: same-origin"}, 200},
		{"typed", []string{"Sec-Fetch-Site: none"}, 200},
		{"sister site", []string{"Sec-Fetch-Site: same-site"}, 403},
		{"other site", []string{"Sec-Fetch-Site: cross-site", "Origin: http://casino.test"}, 403},
		{"old browser, own page", []string{"Origin: http://casino.test"}, 200},
		{"old browser, other page", []string{"Origin: http://evil.test"}, 403},
		{"old browser, sandboxed page", []string{"Origin: null"}, 403},
		{"behind a proxy", []string{"Origin: https://casino.example", "X-Forwarded-Host: casino.example"}, 200},
		{"no browser", nil, 200},
	} {
		if w := s.ask("POST", collect, "", append(c.headers, cookie)...); w.Code != c.want {
			t.Errorf("%s: %d %s, want %d", c.name, w.Code, w.Body, c.want)
		}
	}
	if w := s.ask("GET", "http://casino.test/api/me", "", "Sec-Fetch-Site: cross-site", cookie); w.Code != 200 {
		t.Errorf("a cross-site read: %d", w.Code)
	}
}

func TestAPIRefusals(t *testing.T) {
	s := newSite(t, nil)
	cookie := s.login("Ann")
	for _, c := range []struct {
		method, path, body, cookie string
		status                     int
		message                    string
	}{
		{"GET", "/api/me", "", "", 401, "Unauthorized"},
		{"GET", "/api/me", "", "Cookie: pnx_casino=forged", 401, "Unauthorized"},
		{"GET", "/api/nothing", "", cookie, 404, "Not found"},
		{"DELETE", "/api/me", "", cookie, 404, "Not found"},
		{"POST", "/api/games/dice/play", `{"bet":`, cookie, 400, "Send JSON"},
		{"POST", "/api/games/dice/play", `{"bet":"100"}`, cookie, 400, ""},
		{"POST", "/api/games/dice/play", `[]`, cookie, 400, ""},
		{"POST", "/api/games/dice/play", "", cookie, 400, ""},
		{"POST", "/api/games/dice/play", `"` + strings.Repeat("x", maxBody) + `"`, cookie, 413, "Request too large"},
		{"POST", "/api/auth/launch", `{}`, "", 400, "Missing token"},
		{"POST", "/api/auth/launch", `{"token":"` + strings.Repeat("x", 5000) + `"}`, "", 400, "Missing token"},
		{"POST", "/api/auth/launch", `{"token":"a.b.c"}`, "", 401, ""},
	} {
		w := s.ask(c.method, "http://casino.test"+c.path, c.body, c.cookie)
		var answer struct {
			Error         bool
			URL           string
			StatusCode    int
			StatusMessage string
		}
		if err := json.Unmarshal(w.Body.Bytes(), &answer); err != nil {
			t.Fatalf("%s %s: %v: %s", c.method, c.path, err, w.Body)
		}
		if w.Code != c.status || !answer.Error || answer.StatusCode != c.status || answer.URL != c.path || answer.StatusMessage == "" || c.message != "" && answer.StatusMessage != c.message {
			t.Errorf("%s %s %.40s: %d %+v, want %d %q", c.method, c.path, c.body, w.Code, answer, c.status, c.message)
		}
	}
}

func TestSessionsOverHTTP(t *testing.T) {
	s := newSite(t, nil)
	cookie := s.login("Ann%20Lee")
	var me struct{ Player struct{ ID, Name string } }
	w := s.ask("GET", "http://casino.test/api/me", "", cookie)
	if err := json.Unmarshal(w.Body.Bytes(), &me); err != nil || me.Player.ID != "dev-ann-lee" || me.Player.Name != "Ann Lee" {
		t.Errorf("me is %s", w.Body)
	}
	w = s.ask("POST", "http://casino.test/api/auth/logout", "", cookie)
	if c := w.Result().Cookies(); w.Code != 200 || len(c) != 1 || c[0].MaxAge >= 0 {
		t.Errorf("logout: %d %+v", w.Code, c)
	}
}

func TestDevLogin(t *testing.T) {
	s := newSite(t, nil)
	for target, want := range map[string]string{
		"/games/dice": "/games/dice", "": "/", "//evil.test": "/", `/\evil.test`: "/", "https://evil.test": "/",
	} {
		w := s.ask("GET", "http://localhost/api/dev/login?return="+target, "", "Accept: text/html")
		if w.Code != http.StatusFound || w.Header().Get("Location") != want {
			t.Errorf("return=%s: %d to %q, want %q", target, w.Code, w.Header().Get("Location"), want)
		}
	}
	if w := s.ask("GET", "http://casino.test/api/dev/login", "", "X-Forwarded-Proto: https"); w.Code != 404 {
		t.Errorf("open on a public https host: %d", w.Code)
	}
	for _, env := range []map[string]string{{"PNX_DEV_LOGIN": ""}, {"NODE_ENV": "production"}} {
		s := newSite(t, env)
		if w := s.ask("GET", "http://localhost/api/dev/login", ""); w.Code != 404 {
			t.Errorf("%v: %d", env, w.Code)
		}
		if w := s.ask("GET", "http://localhost/api/config", ""); !strings.Contains(w.Body.String(), `"devLogin":false`) {
			t.Errorf("%v: config %s", env, w.Body)
		}
	}
}

func TestPages(t *testing.T) {
	dir := t.TempDir()
	for name, text := range map[string]string{
		"index.html": "<p>casino</p>", "_nuxt/a1b2.js": "code", "_nuxt/builds/latest.json": "{}", "images/x.webp": "RIFF", "_nuxt/a1b2.js.br": "br", "_nuxt/a1b2.js.gz": "gz",
	} {
		name = filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(name), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(filepath.Dir(dir), "secret.txt"), []byte("secret"), 0o644); err != nil {
		t.Fatal(err)
	}
	s := newSite(t, map[string]string{"PUBLIC_DIR": dir, "CORE_URL": "https://hub.test/"})
	for _, c := range []struct {
		method, path string
		status       int
		body, cache  string
	}{
		{"GET", "/", 200, "<p>casino</p>", "no-cache"},
		{"GET", "/games/dice", 200, "<p>casino</p>", "no-cache"},
		{"GET", "/images", 200, "<p>casino</p>", "no-cache"},
		{"GET", "/_nuxt/a1b2.js", 200, "code", "public, max-age=31536000, immutable"},
		{"GET", "/_nuxt/builds/latest.json", 200, "{}", ""},
		{"GET", "/_nuxt/old.js", 404, "", ""},
		{"GET", "/images/x.webp", 200, "RIFF", ""},
		{"GET", "/images/gone.webp", 404, "", ""},
		{"GET", "/%2e%2e/secret.txt", 404, "", ""},
		{"POST", "/games/dice", 405, "", ""},
	} {
		w := s.ask(c.method, "http://casino.test"+c.path, "")
		if w.Code != c.status || c.body != "" && w.Body.String() != c.body || w.Header().Get("Cache-Control") != c.cache {
			t.Errorf("%s %s: %d %q, cached %q", c.method, c.path, w.Code, w.Body, w.Header().Get("Cache-Control"))
		}
		if csp := w.Header().Get("Content-Security-Policy"); csp != "frame-ancestors 'self' https://hub.test" {
			t.Errorf("%s may be framed by %q", c.path, csp)
		}
	}
	for accept, want := range map[string]string{"gzip, deflate, br, zstd": "br", "gzip": "gz", "": "code"} {
		w := s.ask("GET", "http://casino.test/_nuxt/a1b2.js", "", "Accept-Encoding: "+accept)
		if w.Body.String() != want || w.Header().Get("Vary") != "Accept-Encoding" || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") {
			t.Errorf("accepting %q: %q, %v", accept, w.Body, w.Header())
		}
	}
	if w := newSite(t, map[string]string{"PUBLIC_DIR": t.TempDir()}).ask("GET", "http://casino.test/", ""); w.Code != 503 {
		t.Errorf("without a build: %d", w.Code)
	}
}

func TestHealth(t *testing.T) {
	s := newSite(t, nil)
	if w := s.ask("GET", "http://casino.test/healthz", ""); w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"ok":true}` {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	s.app.Store.Close()
	if w := s.ask("GET", "http://casino.test/healthz", ""); w.Code != 503 {
		t.Errorf("without a database: %d", w.Code)
	}
}

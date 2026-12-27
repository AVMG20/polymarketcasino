package app

import (
	"crypto/tls"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/golden"
)

const day = 24 * 60 * 60_000

// mustRefuse checks that err is a refusal with this HTTP status.
func mustRefuse(t testing.TB, err error, status int) {
	t.Helper()
	if got := apierr.StatusOf(err); err == nil || got != status {
		t.Fatalf("got error %v (status %d), want a %d", err, got, status)
	}
}

// inParallel runs fn n times at once and returns the results of those that worked.
// The others must be refusals with one of the allowed statuses.
func inParallel[T any](t testing.TB, n int, fn func(i int) (T, error), allowed ...int) []T {
	t.Helper()
	results, errs := make([]T, n), make([]error, n)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() {
			<-start
			results[i], errs[i] = fn(i)
		})
	}
	close(start)
	wg.Wait()
	var worked []T
	for i, err := range errs {
		if err == nil {
			worked = append(worked, results[i])
			continue
		}
		ok := false
		for _, status := range allowed {
			ok = ok || apierr.StatusOf(err) == status
		}
		if !ok {
			t.Errorf("unexpected error: %v", err)
		}
	}
	return worked
}

type goldenSession struct {
	Password string
	Cookies  []struct {
		None, Production, HTTPS bool
		Session                 session
		Set                     string
	}
	Launch struct {
		At    int64
		Token string
		JWKS  json.RawMessage
	}
}

func cookieValue(t testing.TB, setCookie string) string {
	t.Helper()
	pair, _, _ := strings.Cut(setCookie, ";")
	name, value, ok := strings.Cut(pair, "=")
	if !ok || name != SessionCookie {
		t.Fatalf("not a session cookie: %q", setCookie)
	}
	return value
}

func withCookie(value string) *http.Request {
	r := httptest.NewRequest("GET", "/api/me", nil)
	r.Header.Set("Cookie", "theme=dark; "+SessionCookie+"="+value+"; other=1")
	return r
}

// The TypeScript server's cookies open here, and re-sealing one with its own salts
// and IV gives the same bytes: so it opens ours too.
func TestSessionCookiesMatchH3(t *testing.T) {
	var want goldenSession
	golden.Load(t, "session.json", &want)
	for _, w := range want.Cookies {
		sealed := cookieValue(t, w.Set)
		got, err := unseal(sealed, want.Password, w.Session.CreatedAt)
		if err != nil {
			t.Fatal(err)
		}
		if *got != w.Session {
			t.Errorf("opened %+v, want %+v", *got, w.Session)
		}
		parts := strings.Split(sealed, "*")
		iv, err := b64.DecodeString(parts[3])
		if err != nil {
			t.Fatal(err)
		}
		expires, err := strconv.ParseInt(parts[5], 10, 64)
		if err != nil {
			t.Fatal(err)
		}
		again, err := sealWith(*got, want.Password, expires, parts[2], parts[6], iv)
		if err != nil || again != sealed {
			t.Errorf("sealed again as %q (%v), want %q", again, err, sealed)
		}

		// The cookie's attributes, in every configuration.
		ta := newTestApp(t)
		ta.now.Store(w.Session.CreatedAt)
		ta.Config.Production, ta.Config.SameSite = w.Production, "lax"
		if w.None {
			ta.Config.SameSite = "none"
		}
		r := httptest.NewRequest("POST", "/api/auth/launch", nil)
		if w.HTTPS {
			r.Header.Set("X-Forwarded-Proto", "https")
		}
		set, cleared := httptest.NewRecorder(), httptest.NewRecorder()
		if err := errors.Join(ta.SetSession(set, r, "someone"), ta.ClearSession(cleared, r)); err != nil {
			t.Fatal(err)
		}
		header := set.Header().Get("Set-Cookie")
		if got, want := strings.Replace(header, cookieValue(t, header), "", 1), strings.Replace(w.Set, sealed, "", 1); got != want {
			t.Errorf("set cookie %q, want %q", got, want)
		}
		// Signing out drops the same cookie (its attributes must match, or the browser keeps it).
		attributes := w.Set[strings.Index(w.Set, "; HttpOnly"):]
		if got, want := cleared.Header().Get("Set-Cookie"), SessionCookie+"=; Path=/; Max-Age=0"+attributes; got != want {
			t.Errorf("cleared cookie %q, want %q", got, want)
		}
	}
}

func TestSessionIsSecureOverTLS(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	if IsHTTPS(r) {
		t.Error("plain http counts as https")
	}
	r.TLS = &tls.ConnectionState{}
	if !IsHTTPS(r) {
		t.Error("TLS does not count as https")
	}
}

func TestSessionSlidesAndExpires(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{})
	signIn := func(playerID string) string {
		w := httptest.NewRecorder()
		if err := ta.SetSession(w, httptest.NewRequest("POST", "/", nil), playerID); err != nil {
			t.Fatal(err)
		}
		return cookieValue(t, w.Header().Get("Set-Cookie"))
	}
	cookie, nobody := signIn(id), signIn("nobody")
	// visit returns the cookie the answer sets, if any.
	visit := func(cookie string) (string, error) {
		w := httptest.NewRecorder()
		got, err := ta.RequirePlayer(w, withCookie(cookie))
		if err == nil && got != id {
			t.Errorf("signed in as %q", got)
		}
		if p, socketErr := ta.PlayerFromCookie(withCookie(cookie)); (p != nil && p.ID == id) != (err == nil) || socketErr != nil {
			t.Errorf("a socket sees %+v (%v), a request %v", p, socketErr, err)
		}
		return w.Header().Get("Set-Cookie"), err
	}

	// Fresh: left alone.
	ta.now.Add(60_000)
	if set, err := visit(cookie); err != nil || set != "" {
		t.Errorf("a fresh session: %q, %v", set, err)
	}
	// Two days old: re-issued with a fresh 30 days.
	ta.now.Add(2 * day)
	set, err := visit(cookie)
	if err != nil || set == "" {
		t.Fatalf("a day-old session is not re-issued: %v", err)
	}
	renewed, err := unseal(cookieValue(t, set), ta.Config.SessionPassword, ta.Now())
	if err != nil || renewed.CreatedAt != ta.Now() || renewed.Data.PlayerID != id {
		t.Errorf("re-issued %+v, %v", renewed, err)
	}
	// 30 days after the first sign-in the first cookie is over, the renewed one is not.
	ta.now.Store(testNow + 30*day + 30_000)
	if _, err := visit(cookie); err == nil {
		t.Error("an expired session still opens")
	} else {
		mustRefuse(t, err, 401)
	}
	if _, err := visit(cookieValue(t, set)); err != nil {
		t.Error(err)
	}

	ta.now.Store(testNow)
	for what, r := range map[string]*http.Request{
		"no cookie":        httptest.NewRequest("GET", "/", nil),
		"an empty cookie":  withCookie(""),
		"an unknown one":   withCookie(nobody),
		"garbage":          withCookie("Fe26.2*a*b"),
		"a tampered seal":  withCookie(strings.Replace(cookie, "Fe26.2**", "Fe26.2*x*", 1)),
		"a changed expiry": withCookie(strings.Replace(cookie, strconv.FormatInt(testNow+sessionMaxAge, 10), strconv.FormatInt(testNow+2*sessionMaxAge, 10), 1)),
	} {
		w := httptest.NewRecorder()
		if got, err := ta.RequirePlayer(w, r); apierr.StatusOf(err) != 401 {
			t.Errorf("%s: %q, %v", what, got, err)
		}
		if set := w.Header().Get("Set-Cookie"); set != "" {
			t.Errorf("%s: sets %q", what, set)
		}
		if p, err := ta.PlayerFromCookie(r); p != nil || err != nil {
			t.Errorf("%s: a socket sees %+v, %v", what, p, err)
		}
	}
}

func TestSessionNeedsARealPassword(t *testing.T) {
	ta := newTestApp(t)
	id := ta.seed(t, seedOptions{})
	for _, c := range []struct {
		password   string
		production bool
		ok         bool
	}{
		{"", false, false},
		{strings.Repeat("x", 31), false, false},
		{strings.Repeat("x", 32), true, true},
		{"change-me-" + strings.Repeat("x", 32), false, true},
		{"change-me-" + strings.Repeat("x", 32), true, false},
	} {
		ta.Config.SessionPassword, ta.Config.Production = c.password, c.production
		err := ta.SetSession(httptest.NewRecorder(), httptest.NewRequest("POST", "/", nil), id)
		if (err == nil) != c.ok {
			t.Errorf("%q in production %v: %v", c.password, c.production, err)
		}
		if err != nil {
			mustRefuse(t, err, 500)
			if p, err := ta.PlayerFromCookie(withCookie("x")); p != nil || err == nil {
				t.Errorf("a socket sees %+v, %v", p, err)
			}
		}
	}
}

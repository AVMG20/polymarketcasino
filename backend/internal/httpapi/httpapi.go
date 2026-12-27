// Package httpapi is the casino over HTTP: the JSON API under /api, the live
// sockets, the health check, and the built client for everything else.
package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/app"
	"polynuxcasino/internal/live"
)

// maxBody bounds a request body; the largest real one is a full roulette layout.
const maxBody = 256 << 10

type server struct {
	app  *app.App
	live *live.Server
	log  *slog.Logger
}

// request is one API call of a signed-in player.
type request struct {
	*http.Request
	playerID string
	// body is the decoded JSON body (nil without one).
	body any
}

func (r request) object() map[string]any {
	m, _ := r.body.(map[string]any)
	return m
}

// New is the whole site.
func New(a *app.App, tables *live.Server) http.Handler {
	s := &server{app: a, live: tables, log: a.Log}
	mux := http.NewServeMux()
	s.routes(mux)
	mux.Handle("/api/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.fail(w, r, apierr.New(404, "Not found"))
	}))
	mux.HandleFunc("GET /healthz", s.health)
	mux.Handle("/", s.pages())
	return s.guard(mux)
}

// guard refuses cross-site API writes (CSRF), lets only the hub (and ourselves)
// frame the pages, and turns a panic into a 500.
func (s *server) guard(next http.Handler) http.Handler {
	frame := "frame-ancestors 'self' " + s.app.Config.CoreURL
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if p := recover(); p != nil {
				if p == http.ErrAbortHandler {
					panic(p)
				}
				s.log.Error("request panicked", "method", r.Method, "path", r.URL.Path, "error", p)
				s.write(w, http.StatusInternalServerError, errorBody(r, 500, "Server Error"))
			}
		}()
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Content-Security-Policy", frame)
		} else if writes(r.Method) && foreign(r) {
			s.fail(w, r, apierr.New(403, "Cross-site request refused"))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writes(method string) bool {
	return method != http.MethodGet && method != http.MethodHead && method != http.MethodOptions
}

// foreign: the request comes from another site's page. The session cookie alone
// can't prove otherwise: SameSite=Lax still sends it from any page on the same
// registrable domain. A browser labels every request with Sec-Fetch-Site; older
// ones still send Origin. Neither: not a browser (curl), which carries no
// victim's cookie.
func foreign(r *http.Request) bool {
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" {
		return site != "same-origin" && site != "none"
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	u, err := url.Parse(origin)
	return err != nil || u.Host == "" || !strings.EqualFold(u.Host, requestHost(r))
}

// requestHost is the host the browser asked for (a proxy in front passes it on).
func requestHost(r *http.Request) string {
	if host := r.Header.Get("X-Forwarded-Host"); host != "" {
		return host
	}
	return r.Host
}

// player wraps an endpoint for signed-in players: 401 without a session.
func (s *server) player(fn func(r request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		playerID, err := s.app.RequirePlayer(w, r)
		if err != nil {
			s.fail(w, r, err)
			return
		}
		body, err := readBody(w, r)
		if err != nil {
			s.fail(w, r, err)
			return
		}
		answer, err := fn(request{Request: r, playerID: playerID, body: body})
		if err != nil {
			s.fail(w, r, err)
			return
		}
		s.write(w, http.StatusOK, answer)
	}
}

func readBody(w http.ResponseWriter, r *http.Request) (any, error) {
	if !writes(r.Method) {
		return nil, nil
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
			return nil, apierr.New(413, "Request too large")
		}
		return nil, apierr.New(400, "Unreadable request")
	}
	if len(raw) == 0 {
		return nil, nil
	}
	var body any
	if err := json.Unmarshal(raw, &body); err != nil {
		return nil, apierr.New(400, "Send JSON")
	}
	return body, nil
}

// write sends v as JSON.
func (s *server) write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		// A client that left is not an error; a value that doesn't marshal is a bug.
		if _, network := errors.AsType[*net.OpError](err); !network {
			s.log.Error("could not write a response", "error", err)
		}
	}
}

// fail sends err: its own status and message for a refusal, else a logged 500
// that says nothing about the inside.
func (s *server) fail(w http.ResponseWriter, r *http.Request, err error) {
	if e, ok := errors.AsType[*apierr.Error](err); ok {
		s.write(w, e.Status, errorBody(r, e.Status, e.Message))
		return
	}
	s.log.Error("request failed", "method", r.Method, "path", r.URL.Path, "error", err)
	s.write(w, http.StatusInternalServerError, errorBody(r, 500, "Server Error"))
}

func errorBody(r *http.Request, status int, message string) any {
	return struct {
		Error         bool   `json:"error"`
		URL           string `json:"url"`
		StatusCode    int    `json:"statusCode"`
		StatusMessage string `json:"statusMessage"`
		Message       string `json:"message"`
	}{true, r.URL.RequestURI(), status, message, message}
}

// health is the container's liveness: the process answers and SQLite reads.
func (s *server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.app.Ping(); err != nil {
		s.write(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	s.write(w, http.StatusOK, map[string]any{"ok": true})
}

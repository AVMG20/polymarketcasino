package live

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"polynuxcasino/internal/rng"
)

const casinoURL = "http://casino.test"

// siteFixture is the real server behind real sockets.
type siteFixture struct {
	*testing.T
	*Server
	house *fakeHouse
	url   string
}

func newSite(t *testing.T) *siteFixture {
	house := newFakeHouse()
	house.add("ann", 1_000, 0)
	house.add("bob", 1_000, 0)
	s := newServer(house, casinoURL, rng.Crypto, quiet())
	house.onVisitorRakeback = s.floors.rakeback
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/tables/{slug}/ws", s.ServeTable)
	mux.HandleFunc("GET /api/floor/{casinoId}/ws", s.ServeFloor)
	web := httptest.NewServer(mux)
	t.Cleanup(func() {
		s.Close("bye")
		web.Close()
	})
	return &siteFixture{t, s, house, web.URL}
}

func headers(origin, player string) http.Header {
	h := http.Header{}
	if origin != "" {
		h.Set("Origin", origin)
	}
	if player != "" {
		h.Set("Player", player)
	}
	return h
}

type client struct {
	*testing.T
	conn *websocket.Conn
}

func (s *siteFixture) dial(path, player string) client {
	s.Helper()
	ctx, cancel := context.WithTimeout(s.Context(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, s.url+path, &websocket.DialOptions{HTTPHeader: headers(casinoURL, player)})
	if err != nil {
		s.Fatal(err)
	}
	conn.SetReadLimit(1 << 20)
	s.Cleanup(func() { conn.CloseNow() })
	return client{s.T, conn}
}

func (c client) say(text string) {
	c.Helper()
	if err := c.conn.Write(c.Context(), websocket.MessageText, []byte(text)); err != nil {
		c.Fatal(err)
	}
}

func (c client) read() (map[string]any, error) {
	ctx, cancel := context.WithTimeout(c.Context(), 5*time.Second)
	defer cancel()
	_, raw, err := c.conn.Read(ctx)
	if err != nil {
		return nil, err
	}
	var m map[string]any
	return m, json.Unmarshal(raw, &m)
}

// until reads on to a message named t.
func (c client) until(t string) map[string]any {
	c.Helper()
	for {
		m, err := c.read()
		if err != nil {
			c.Fatalf("waiting for %q: %v", t, err)
		}
		if m["t"] == t {
			return m
		}
	}
}

func TestSocketsAreRefused(t *testing.T) {
	s := newSite(t)
	const table, floor = "/api/tables/blackjack/ws", "/api/floor/ann/ws"
	for _, c := range []struct {
		path, origin, player string
		want                 int
	}{
		{table, casinoURL, "ann", 101},
		{table, "", "ann", 403},
		{table, "https://evil.avmg.nl", "ann", 403},
		{table, casinoURL + ".evil.nl", "ann", 403},
		{table, "null", "ann", 403},
		{"/api/tables/poker/ws", casinoURL, "ann", 404},
		{table, casinoURL, "", 401},
		{table, casinoURL, "nobody", 401},
		{floor, casinoURL, "bob", 101},
		{floor, "", "bob", 403},
		{floor, "https://evil.avmg.nl", "bob", 403},
		{floor, casinoURL, "", 401},
		{"/api/floor/nobody/ws", casinoURL, "bob", 404},
		{"/api/floor/bad%20id/ws", casinoURL, "bob", 404},
	} {
		conn, res, err := websocket.Dial(t.Context(), s.url+c.path, &websocket.DialOptions{HTTPHeader: headers(c.origin, c.player)})
		if err == nil {
			conn.CloseNow()
		}
		if res == nil || res.StatusCode != c.want {
			t.Errorf("%s from %q as %q: %v (%v), want %d", c.path, c.origin, c.player, res, err, c.want)
		}
	}

	req, _ := http.NewRequest("GET", s.url+table, nil)
	req.Header = headers(casinoURL, "ann")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUpgradeRequired {
		t.Errorf("a plain request to a socket: %s, want 426", res.Status)
	}
}

// Two players and a floor that watches, over real sockets. The hands themselves are in the transcripts.
func TestATableOverSockets(t *testing.T) {
	s := newSite(t)
	floor := s.dial("/api/floor/ann/ws", "bob")
	if m := floor.until("snapshot"); len(m["tables"].([]any)) != 4 {
		t.Errorf("the floor hears of %v tables, want 4", m["tables"])
	}
	ann, bob := s.dial("/api/tables/baccarat/ws", "ann"), s.dial("/api/tables/baccarat/ws", "bob")
	if you := ann.until("you"); you["playerId"] != "ann" || you["balance"] != 1000.0 || you["seat"] != nil {
		t.Errorf("greeted with %v", you)
	}
	ann.say(`{"t":"sit","seat":1}`)
	seated := floor.until("tables")["tables"].([]any)
	if !strings.Contains(string(encode(seated)), `"name":"Player ann"`) {
		t.Errorf("the floor sees %v, want ann at the table", seated)
	}
	bob.say(`{"t":"sit","seat":1}`)
	if m := bob.until("error"); m["message"] == "" {
		t.Error("a taken seat gives no message")
	}
	for _, bad := range []string{"not json", `{"t":"rob"}`, `[]`} {
		bob.say(bad)
	}
	bob.say(`{"t":"chat","text":"hello"}`)
	for {
		if m := ann.until("event"); m["kind"] == "chat" {
			if m["text"] != "hello" || m["name"] != "Player bob" || m["seat"] != -1.0 {
				t.Errorf("chat arrives as %v", m)
			}
			break
		}
	}
	ann.say(`{"t":"leave"}`)
	if seated := floor.until("tables")["tables"].([]any); strings.Contains(string(encode(seated)), "Player ann") {
		t.Errorf("ann left and still sits: %v", seated)
	}
}

// A message over the limit is dropped, and the socket lives on.
func TestLongMessagesAreDropped(t *testing.T) {
	s := newSite(t)
	a, b := s.dial("/api/floor/ann/ws", "ann"), s.dial("/api/floor/ann/ws", "bob")
	b.until("snapshot")
	a.until("join")
	b.say(`{"t":"move","x":1,"y":1,"walk":true,"pad":"` + strings.Repeat("x", floorMessageMax) + `"}`)
	b.say(`{"t":"move","x":2,"y":2,"walk":true,"pad":"` + strings.Repeat("x", 100_000) + `"}`)
	b.say(moveTo(3, 3))
	if m := a.until("move"); m["x"] != 3.0 {
		t.Errorf("the first move heard is %v, want the short one", m)
	}
}

func TestClose(t *testing.T) {
	s := newSite(t)
	c := s.dial("/api/tables/blackjack/ws", "ann")
	c.until("state")
	s.Close("The table is restarting, bets returned")
	for {
		if _, err := c.read(); err != nil {
			if websocket.CloseStatus(err) != websocket.StatusGoingAway {
				t.Errorf("closed with %v, want 1001", err)
			}
			break
		}
	}
	if len(s.sockets) != 0 {
		t.Errorf("%d sockets left", len(s.sockets))
	}
	// A socket that arrives after the close is hung up on.
	conn, _, err := websocket.Dial(t.Context(), s.url+"/api/tables/blackjack/ws", &websocket.DialOptions{HTTPHeader: headers(casinoURL, "ann")})
	if err == nil {
		if _, _, err = conn.Read(t.Context()); err == nil {
			t.Error("a closed server still talks")
		}
	}
}

// Someone who can't keep up is dropped instead of filling memory.
func TestSlowSocketIsDropped(t *testing.T) {
	var server *socket
	ready := make(chan struct{})
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		server, _ = accept(w, r, quiet())
		close(ready)
	}))
	defer web.Close()
	conn, _, err := websocket.Dial(t.Context(), web.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	<-ready
	payload := slices.Repeat([]byte("x"), 64<<10)
	for range 10_000 {
		server.send(payload)
	}
	server.mu.Lock()
	defer server.mu.Unlock()
	if !server.dead || server.queue != nil {
		t.Errorf("dead %v with %d queued, want it dropped", server.dead, len(server.queue))
	}
}

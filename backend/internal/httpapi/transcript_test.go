package httpapi

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/config"
	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/live"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/store"
)

// The transcripts (testdata/golden/api-*.json.gz) are thousands of requests of four
// players over months of casino time, sent to the TypeScript server this backend
// replaced, with a fake clock, a seeded RNG and a fake hub. Replayed here, every
// answer and every database row at the end must be the same. That server is gone:
// when a rule changes on purpose, look at what differs (-full <dir> keeps the full
// answers of a run and compares with those of an earlier one), then keep the same
// requests with this server's answers: go test ./internal/httpapi -update.
var (
	update  = flag.Bool("update", false, "write this server's answers into the transcripts")
	fullDir = flag.String("full", "", "directory with the full answers per transcript: written when missing, compared with otherwise")
)

type transcript struct {
	Setup   []string `json:"setup"`
	Players []struct {
		ID   string   `json:"id"`
		Gems *float64 `json:"gems"`
	} `json:"players"`
	RngSeed  uint32               `json:"rngSeed"`
	RealFrom int64                `json:"realFrom"`
	Start    int64                `json:"start"`
	Steps    []transcriptStep     `json:"steps"`
	Dump     map[string]tableDump `json:"dump"`
}

type transcriptStep struct {
	Now     int64           `json:"now"`
	HubDown bool            `json:"hubDown,omitempty"`
	Player  string          `json:"player"`
	Method  string          `json:"method"`
	Path    string          `json:"path"`
	Body    json.RawMessage `json:"body,omitempty"`
	SQL     []string        `json:"sql,omitempty"`
	Status  int             `json:"status"`
	Hash    string          `json:"hash"`
}

type tableDump struct {
	Rows int    `json:"rows"`
	Hash string `json:"hash"`
}

// fullAnswers is a whole run in plain text, to see where two runs differ.
type fullAnswers struct {
	Full []string            `json:"full"`
	Dump map[string][]string `json:"dump"`
}

var uuid = regexp.MustCompile(`[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}`)

func shortHash(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])[:24]
}

func TestTranscripts(t *testing.T) {
	files, _ := filepath.Glob(filepath.Join(golden.Dir(), "api-*.json.gz"))
	if len(files) == 0 {
		t.Fatal("no transcripts")
	}
	for _, file := range files {
		name := filepath.Base(file)
		t.Run(strings.TrimSuffix(name, ".json.gz"), func(t *testing.T) {
			t.Parallel()
			replay(t, name)
		})
	}
}

func replay(t *testing.T, name string) {
	var script transcript
	golden.Load(t, name, &script)
	var full, run fullAnswers
	fullFile := filepath.Join(*fullDir, "full-"+strings.TrimSuffix(strings.TrimPrefix(name, "api-"), ".json.gz")+".json")
	if *fullDir != "" {
		if raw, err := os.ReadFile(fullFile); err == nil {
			if err := json.Unmarshal(raw, &full); err != nil {
				t.Fatal(err)
			}
		}
	}

	st, err := store.Open(filepath.Join(t.TempDir(), "casino.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if _, err := st.Migrate(); err != nil {
		t.Fatal(err)
	}
	fake := newFakeHub()
	for _, p := range script.Players {
		if p.Gems != nil {
			fake.gems[p.ID] = *p.Gems
		}
	}
	hubServer := httptest.NewServer(fake)
	defer hubServer.Close()
	a := app.New(config.From(func(key string) string {
		return map[string]string{
			"CORE_URL": hubServer.URL, "PNX_APP_KEY": "test-key", "PUBLIC_URL": "http://casino.test", "PNX_DEV_LOGIN": "true",
			"NUXT_SESSION_PASSWORD": "test-session-password-that-is-long-enough",
		}[key]
	}), st, slog.New(slog.DiscardHandler))
	var clock atomic.Int64
	clock.Store(script.Start)
	a.Now, a.Hub.Now = clock.Load, clock.Load
	a.Rng = rng.NewSeeded(script.RngSeed)
	site := New(a, live.New(a))

	exec := func(statements ...string) {
		t.Helper()
		err := st.Write(func(q *store.Conn) error {
			for _, statement := range statements {
				if err := q.ExecOnce(statement); err != nil {
					return fmt.Errorf("%w in %s", err, statement)
				}
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	exec(script.Setup...)
	cookies := map[string]string{}
	keepCookie := func(player string, res *httptest.ResponseRecorder) {
		for _, c := range res.Result().Cookies() {
			if c.Name == "pnx_casino" {
				cookies[player] = c.Name + "=" + c.Value
			}
		}
	}
	for _, p := range script.Players {
		res := httptest.NewRecorder()
		if err := a.SetSession(res, httptest.NewRequest("GET", "http://casino.test/", nil), p.ID); err != nil {
			t.Fatal(err)
		}
		keepCookie(p.ID, res)
	}

	for i, step := range script.Steps {
		clock.Store(step.Now)
		fake.down.Store(step.HubDown)
		exec(step.SQL...)
		req := httptest.NewRequest(step.Method, "http://casino.test"+step.Path, strings.NewReader(string(step.Body)))
		req.Header.Set("Cookie", cookies[step.Player])
		req.Header.Set("Sec-Fetch-Site", "same-origin")
		res := httptest.NewRecorder()
		site.ServeHTTP(res, req)
		a.Wait()
		keepCookie(step.Player, res)
		// The database stamps rows with the real clock: put them on the transcript's.
		for _, table := range stamped {
			exec(fmt.Sprintf(`UPDATE %s SET created_at = %d WHERE created_at > %d`, table, step.Now, script.RealFrom))
		}
		var answer any
		if err := json.Unmarshal(res.Body.Bytes(), &answer); err != nil {
			t.Fatalf("step %d %s %s: %v: %s", i, step.Method, step.Path, err, res.Body)
		}
		if res.Code >= 400 {
			answer = map[string]any{"statusMessage": answer.(map[string]any)["statusMessage"]}
		}
		got := strings.ReplaceAll(uuid.ReplaceAllString(golden.Canon(answer), "<uuid>"), hubServer.URL, "http://hub.test")
		run.Full = append(run.Full, got)
		if *update {
			script.Steps[i].Status, script.Steps[i].Hash = res.Code, shortHash(got)
			continue
		}
		if res.Code == step.Status && shortHash(got) == step.Hash {
			continue
		}
		detail := got
		if len(full.Full) > i {
			detail = diff(got, full.Full[i])
		}
		t.Fatalf("step %d (%s) %s %s %s: status %d, want %d\n%s", i, step.Player, step.Method, step.Path, step.Body, res.Code, step.Status, detail)
	}
	run.Dump = map[string][]string{}
	for table, want := range script.Dump {
		rows := dumpTable(t, st, table)
		run.Dump[table] = rows
		if *update {
			script.Dump[table] = tableDump{Rows: len(rows), Hash: shortHash(strings.Join(rows, "\n"))}
			continue
		}
		if len(rows) == want.Rows && shortHash(strings.Join(rows, "\n")) == want.Hash {
			continue
		}
		t.Errorf("%s: %d rows, want %d", table, len(rows), want.Rows)
		for i, row := range full.Dump[table] {
			if i >= len(rows) || rows[i] != row {
				t.Log(diff(append(rows, make([]string, i+1)...)[i], row))
				break
			}
		}
	}
	if *update {
		golden.Save(t, name, script)
	}
	if *fullDir != "" && full.Full == nil {
		raw, err := json.Marshal(run)
		if err == nil {
			err = os.WriteFile(fullFile, raw, 0o644)
		}
		if err != nil {
			t.Error(err)
		}
	}
}

func diff(got, want string) string {
	i := 0
	for i < len(got) && i < len(want) && got[i] == want[i] {
		i++
	}
	from := max(0, i-200)
	return fmt.Sprintf(" got: …%s\nwant: …%s", got[from:min(len(got), i+200)], want[from:min(len(want), i+200)])
}

var stamped = []string{
	"players", "coin_transactions", "gem_conversions", "game_rounds", "casino_profiles", "chip_transactions", "gem_purchases",
	"step_rounds", "casino_likes", "casino_cosmetics", "daily_missions", "casino_decor",
}

// dumpTable is every row as canonical JSON, sorted, with JSON columns decoded and ids blanked.
func dumpTable(t *testing.T, st *store.Store, table string) (rows []string) {
	t.Helper()
	err := st.Read(func(q *store.Conn) (err error) {
		rows, err = store.All(q, func(row *sql.Rows) (string, error) {
			columns, err := row.Columns()
			if err != nil {
				return "", err
			}
			values := make([]any, len(columns))
			dest := make([]any, len(columns))
			for i := range values {
				dest[i] = &values[i]
			}
			if err := row.Scan(dest...); err != nil {
				return "", err
			}
			out := map[string]any{}
			for i, value := range values {
				if text, ok := value.(string); ok && (strings.HasPrefix(text, "[") || strings.HasPrefix(text, "{")) {
					if err := json.Unmarshal([]byte(text), &value); err != nil {
						return "", err
					}
				}
				out[columns[i]] = value
			}
			return uuid.ReplaceAllString(golden.Canon(out), "<uuid>"), nil
		}, `SELECT * FROM `+table)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(rows)
	return rows
}

// fakeHub is the platform hub as far as the casino uses it.
type fakeHub struct {
	down atomic.Bool

	mu     sync.Mutex
	gems   map[string]float64
	stars  map[string]int
	seq    map[string]int64
	spends []hubSpend
}

type hubSpend struct {
	key, player string
	amount      float64
	refunded    bool
}

func newFakeHub() *fakeHub {
	return &fakeHub{gems: map[string]float64{}, stars: map[string]int{}, seq: map[string]int64{}}
}

func (h *fakeHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	defer h.mu.Unlock()
	status, answer := h.answer(r)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(answer)
}

func (h *fakeHub) answer(r *http.Request) (int, any) {
	type object = map[string]any
	if h.down.Load() {
		return 503, object{"statusMessage": "Down"}
	}
	var body struct {
		PlayerID, IdempotencyKey, SpendID string
		Amount                            float64
		Stars                             int
		Seq                               int64
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	path := strings.TrimPrefix(r.URL.EscapedPath(), "/api/v1")
	switch {
	case strings.HasPrefix(path, "/players/"):
		id, _ := url.PathUnescape(path[len("/players/"):])
		gems, ok := h.gems[id]
		if !ok {
			return 404, object{"statusMessage": "No such player"}
		}
		return 200, object{"id": id, "name": id + " at the hub", "image": nil, "gems": gems, "title": "Regular"}
	case path == "/gems/spend":
		i := slices.IndexFunc(h.spends, func(s hubSpend) bool { return s.key == body.IdempotencyKey })
		if i < 0 {
			if h.gems[body.PlayerID] < body.Amount {
				return 400, object{"statusMessage": "Not enough gems"}
			}
			h.gems[body.PlayerID] -= body.Amount
			i = len(h.spends)
			h.spends = append(h.spends, hubSpend{key: body.IdempotencyKey, player: body.PlayerID, amount: body.Amount})
		}
		return 200, object{"spendId": "s" + strconv.Itoa(i), "gems": h.gems[body.PlayerID]}
	case path == "/gems/refund":
		i, _ := strconv.Atoi(strings.TrimPrefix(body.SpendID, "s"))
		s := &h.spends[i]
		if s.refunded {
			return 409, object{"statusMessage": "Refunded already"}
		}
		s.refunded = true
		h.gems[s.player] += s.amount
		return 200, object{"gems": h.gems[s.player]}
	case path == "/stars":
		best := h.stars[body.PlayerID]
		if body.Seq <= h.seq[body.PlayerID] {
			return 200, object{"applied": false, "stars": best, "best": best, "bounty": 0}
		}
		bounty := max(0, body.Stars-best) * 5
		h.seq[body.PlayerID], h.stars[body.PlayerID] = body.Seq, body.Stars
		h.gems[body.PlayerID] += float64(bounty)
		return 200, object{"applied": true, "stars": body.Stars, "best": body.Stars, "bounty": bounty}
	}
	return 404, object{}
}

package live

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"polynuxcasino/internal/app"
	"polynuxcasino/internal/config"
	"polynuxcasino/internal/golden"
	"polynuxcasino/internal/rng"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// The transcripts (testdata/golden/table-*.json.gz): every table played by a seeded
// driver on the TypeScript server this backend replaced. The same sockets, messages and
// moments here must give every socket the same messages, and leave the same money
// behind. When a table changes on purpose, keep the same script with what it sends now:
// go test ./internal/live -run TestTranscripts$ -update.
var update = flag.Bool("update", false, "write what the tables send now into the transcripts")

type transcript struct {
	Slug    string `json:"slug"`
	Run     uint32 `json:"run"`
	Players []struct {
		ID    string  `json:"id"`
		Coins float64 `json:"coins"`
		Chips float64 `json:"chips"`
	} `json:"players"`
	Steps []struct {
		Step []any  `json:"step"`
		Hash string `json:"hash,omitempty"`
	} `json:"steps"`
	Rounds     string `json:"rounds"`
	RoundCount int    `json:"roundCount"`
	// Pots is per player: index, own rakeback pot, visitors pot, chips, coins.
	Pots [][5]float64 `json:"pots"`
}

// inbox is a socket that keeps what it is sent.
type inbox struct {
	mu     sync.Mutex
	sent   [][]byte
	closed []int
}

func (p *inbox) send(payload []byte) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.sent = append(p.sent, payload)
}

func (p *inbox) close(code int, _ string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closed = append(p.closed, code)
}

func (p *inbox) take() [][]byte {
	p.mu.Lock()
	defer p.mu.Unlock()
	sent := p.sent
	p.sent = nil
	return sent
}

// ledger is the money side of a replay: the fake house, or the real one.
type ledger interface {
	House
	seedPlayer(id string, coins, chips float64, built bool)
	give(id string, coins, chips float64)
	openWagers(id string) []string
	// rounds is every settled round in canonical JSON, player by index; pots as in the transcript.
	rounds(index map[string]int) []string
	pots(id string) [4]float64
}

type fakeLedger struct{ *fakeHouse }

func (l fakeLedger) seedPlayer(id string, coins, chips float64, built bool) {
	l.add(id, coins, chips)
	l.players[id].built = built
}

func (l fakeLedger) give(id string, coins, chips float64) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.players[id].coins, l.players[id].chips = coins, chips
}

func (l fakeLedger) openWagers(id string) []string { return l.open(id) }

func (l fakeLedger) rounds(index map[string]int) (out []string) {
	for _, s := range l.settled {
		out = append(out, golden.Canon(map[string]any{"player": index[s.PlayerID], "stake": s.Staked, "payout": s.Payout, "summary": s.Summary}))
	}
	return out
}

func (l fakeLedger) pots(id string) [4]float64 {
	p := l.players[id]
	return [4]float64{p.rakeback, p.fromVisitor, p.chips, p.coins}
}

// realLedger is the app on its own SQLite file.
type realLedger struct {
	*app.App
	t testing.TB
}

func newRealLedger(t testing.TB) realLedger {
	st, err := store.Open(filepath.Join(t.TempDir(), "casino.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.Migrate(); err != nil {
		t.Fatal(err)
	}
	return realLedger{app.New(config.From(func(string) string { return "" }), st, slog.New(slog.DiscardHandler)), t}
}

func (l realLedger) must(err error) {
	if err != nil {
		l.t.Fatal(err)
	}
}

func (l realLedger) write(query string, args ...any) {
	l.must(l.Store.Write(func(q *store.Conn) error { return q.ExecOnce(query, args...) }))
}

// seedPlayer adds a dev-login player, who never touches the hub.
func (l realLedger) seedPlayer(id string, coins, chips float64, built bool) {
	zones, games := []string{"backroom"}, map[string]int{}
	if built {
		zones = nil
		for _, zone := range rules.Zones {
			zones = append(zones, zone.ID)
		}
		for _, game := range rules.TycoonGames {
			games[game.Slug] = 1
		}
	}
	l.write(`INSERT INTO players (id, name, coins, peak_coins, origin) VALUES (?, 'Test player', ?, ?, 'dev')`, id, store.Coins(coins), store.Coins(coins))
	l.write(`INSERT INTO casino_profiles (player_id, chips, zones, games, upgrades, golden, builders, cage_stored, cage_at) VALUES (?, ?, ?, ?, '{}', '[]', 1, 0, ?)`,
		id, store.Coins(chips), store.JSON[any]{V: zones}, store.JSON[any]{V: games}, nowMs())
}

func (l realLedger) give(id string, coins, chips float64) {
	l.write(`UPDATE players SET coins = ? WHERE id = ?`, store.Coins(coins), id)
	l.write(`UPDATE casino_profiles SET chips = ? WHERE player_id = ?`, store.Coins(chips), id)
}

func (l realLedger) openWagers(id string) (ids []string) {
	l.must(l.Store.Read(func(q *store.Conn) (err error) {
		ids, err = store.Strings(q, `SELECT id FROM table_wagers WHERE player_id = ? AND status = 'open' ORDER BY rowid`, id)
		return err
	}))
	return ids
}

func (l realLedger) rounds(index map[string]int) (out []string) {
	var rows []string
	l.must(l.Store.Read(func(q *store.Conn) (err error) {
		rows, err = store.Strings(q, `SELECT json_object('id', player_id, 'stake', stake, 'payout', payout, 'summary', json(summary)) FROM game_rounds ORDER BY rowid`)
		return err
	}))
	for _, row := range rows {
		var r struct {
			ID            string
			Stake, Payout float64
			Summary       any
		}
		l.must(json.Unmarshal([]byte(row), &r))
		out = append(out, golden.Canon(map[string]any{"player": index[r.ID], "stake": r.Stake / 10_000, "payout": r.Payout / 10_000, "summary": r.Summary}))
	}
	return out
}

func (l realLedger) pots(id string) (p [4]float64) {
	l.must(l.Store.Read(func(q *store.Conn) error {
		_, err := q.Get(`SELECT cage_rakeback, cage_visitors, chips, coins FROM casino_profiles JOIN players ON id = player_id WHERE id = ?`,
			[]any{id}, (*store.Coins)(&p[0]), (*store.Coins)(&p[1]), (*store.Coins)(&p[2]), (*store.Coins)(&p[3]))
		return err
	}))
	return p
}

func newTable(slug string, env environment, r rng.Rng) liveTable {
	switch slug {
	case "blackjack":
		return newBlackjack(env, r)
	case "baccarat":
		return newBaccarat(env, r)
	case "casino-holdem":
		return newHoldem(env, r)
	}
	return newThreeCard(env, r)
}

func abortRound(t liveTable) {
	const message = "Round cancelled, bets returned"
	switch t := t.(type) {
	case *blackjack:
		t.run(func() error { t.abort(message); return nil })
	case *baccarat:
		t.run(func() error { t.abort(message); return nil })
	case *holdem:
		t.run(func() error { t.abort(message); return nil })
	case *threeCard:
		t.run(func() error { t.abort(message); return nil })
	}
}

func replay(t *testing.T, script *transcript, house ledger) {
	index := map[string]int{}
	for i, p := range script.Players {
		index[p.ID] = i
		house.seedPlayer(p.ID, p.Coins, p.Chips, i != 5)
	}
	who := func(i int) Player {
		p := Player{ID: script.Players[i].ID, Name: fmt.Sprintf("Player %d", i)}
		if i%2 == 1 {
			p.Image = new(fmt.Sprintf("https://img.test/%d.png?a=1&b=<2>", i))
		}
		return p
	}
	env := environment{house: house, log: slog.New(slog.DiscardHandler), seated: func() {}}
	table := newTable(script.Slug, env, rng.NewSeeded(script.Run+1))
	defer table.wait()
	type socket struct {
		*inbox
		Player
	}
	var sockets []socket
	num := func(v any) int { return int(v.(float64)) }

	for i, s := range script.Steps {
		switch args := s.Step[1:]; s.Step[0] {
		case "open":
			k := socket{&inbox{}, who(num(args[1]))}
			sockets = append(sockets, k)
			table.open(k.inbox, k.Player)
		case "close":
			table.closed(sockets[num(args[0])].inbox)
		case "send":
			k := sockets[num(args[0])]
			table.message(k.inbox, k.Player, []byte(args[1].(string)))
		case "wait":
			time.Sleep(time.Duration(num(args[0])) * time.Millisecond)
		case "abort":
			abortRound(table)
		case "solo":
			house.give(script.Players[num(args[0])].ID, args[1].(float64), args[2].(float64))
		case "sweep":
			id := script.Players[num(args[0])].ID
			open := house.openWagers(id)
			if _, err := house.RefundWagers(id, script.Slug, open[:min(len(open), num(args[1]))]); err != nil {
				t.Fatal(err)
			}
		default:
			t.Fatalf("unknown step %v", s.Step)
		}
		synctest.Wait()

		var said strings.Builder
		for at, k := range sockets {
			for _, payload := range k.take() {
				var message map[string]any
				if err := json.Unmarshal(payload, &message); err != nil {
					t.Fatal(err)
				}
				if state, ok := message["state"].(map[string]any); ok {
					delete(state, "version")
				}
				fmt.Fprintf(&said, "%d %s\n", at, golden.Canon(message))
			}
		}
		hash := ""
		if said.Len() > 0 {
			sum := sha256.Sum256([]byte(said.String()))
			hash = hex.EncodeToString(sum[:])[:10]
		}
		if *update {
			script.Steps[i].Hash = hash
		} else if hash != s.Hash {
			t.Fatalf("step %d, %v, sends something else:\n%s", i, s.Step, said.String())
		}
	}

	rounds := house.rounds(index)
	sum := sha256.New()
	for _, r := range rounds {
		fmt.Fprintln(sum, r)
	}
	if *update {
		script.RoundCount, script.Rounds = len(rounds), hex.EncodeToString(sum.Sum(nil))
		for i, pot := range script.Pots {
			now := house.pots(script.Players[int(pot[0])].ID)
			script.Pots[i] = [5]float64{pot[0], now[0], now[1], now[2], now[3]}
		}
		return
	}
	if len(rounds) != script.RoundCount || hex.EncodeToString(sum.Sum(nil)) != script.Rounds {
		t.Errorf("settled %d rounds, want %d with the same stakes, payouts and summaries", len(rounds), script.RoundCount)
	}
	for _, want := range script.Pots {
		if got := house.pots(script.Players[int(want[0])].ID); got != [4]float64(want[1:]) {
			t.Errorf("player %v ends with %v, want %v", want[0], got, want[1:])
		}
	}
}

func eachTranscript(t *testing.T, runs int, play func(t *testing.T, script *transcript)) {
	for _, slug := range []string{"blackjack", "baccarat", "casino-holdem", "three-card-poker"} {
		var scripts []transcript
		golden.Load(t, "table-"+slug+".json.gz", &scripts)
		for i := range scripts[:min(runs, len(scripts))] {
			script := &scripts[i]
			t.Run(fmt.Sprintf("%s/%d", slug, script.Run), func(t *testing.T) { play(t, script) })
		}
		if *update && runs >= len(scripts) {
			golden.Save(t, "table-"+slug+".json.gz", scripts)
		}
	}
}

func TestTranscripts(t *testing.T) {
	eachTranscript(t, 100, func(t *testing.T, script *transcript) {
		synctest.Test(t, func(t *testing.T) { replay(t, script, fakeLedger{newFakeHouse()}) })
	})
}

// The same on the real ledger and escrow.
func TestTranscriptsOnTheDatabase(t *testing.T) {
	eachTranscript(t, 3, func(t *testing.T, script *transcript) {
		synctest.Test(t, func(t *testing.T) {
			house := newRealLedger(t)
			defer house.Store.Close()
			defer house.Wait()
			replay(t, script, house)
		})
	})
}

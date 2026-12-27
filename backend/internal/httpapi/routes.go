package httpapi

import (
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/app"
	"polynuxcasino/internal/games"
	"polynuxcasino/internal/js"
)

func (s *server) routes(mux *http.ServeMux) {
	a := s.app

	// Sessions, and what the client needs before it has one.
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, r *http.Request) {
		s.write(w, 200, map[string]any{"coreUrl": a.Config.CoreURL, "appId": a.Config.AppID, "devLogin": s.devLoginAllowed(r)})
	})
	mux.HandleFunc("GET /api/games", func(w http.ResponseWriter, r *http.Request) {
		s.write(w, 200, map[string]any{"games": games.All()})
	})
	mux.HandleFunc("POST /api/auth/launch", s.launch)
	mux.HandleFunc("POST /api/auth/logout", func(w http.ResponseWriter, r *http.Request) {
		if err := a.ClearSession(w, r); err != nil {
			s.fail(w, r, err)
			return
		}
		s.write(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("GET /api/dev/login", s.devLogin)

	get := func(path string, fn func(r request) (any, error)) { mux.HandleFunc("GET /api"+path, s.player(fn)) }
	post := func(path string, fn func(r request) (any, error)) { mux.HandleFunc("POST /api"+path, s.player(fn)) }

	// The player and their wallet.
	get("/me", func(r request) (any, error) {
		p, err := a.Player(r.playerID)
		return map[string]any{"player": p}, err
	})
	get("/me/stats", func(r request) (any, error) {
		query, err := app.ParseStatsQuery(r.URL.Query())
		if err != nil {
			return nil, err
		}
		return a.PlayerStats(r.playerID, query)
	})
	get("/wallet", func(r request) (any, error) { return a.Wallet(r.Context(), r.playerID) })
	get("/wallet/history", func(r request) (any, error) {
		limit := 50.0
		if q := r.URL.Query(); q.Has("limit") {
			limit = js.OrZero(math.Floor(js.Number(q.Get("limit"))))
			if limit == 0 {
				limit = 50
			}
		}
		entries, err := a.CoinHistory(r.playerID, int(max(1, min(200, limit))))
		return map[string]any{"entries": entries}, err
	})
	post("/wallet/convert", func(r request) (any, error) {
		gems, err := app.ParseGemAmount(r.object())
		if err != nil {
			return nil, err
		}
		return a.ConvertGems(r.Context(), r.playerID, gems)
	})

	// Games.
	post("/games/{slug}/play", func(r request) (any, error) {
		return a.PlayRound(r.Context(), r.playerID, r.PathValue("slug"), r.object())
	})
	post("/games/{slug}/start", func(r request) (any, error) {
		return a.StartStepRound(r.Context(), r.playerID, r.PathValue("slug"), r.object())
	})
	post("/games/{slug}/act", func(r request) (any, error) {
		return a.ActStepRound(r.Context(), r.playerID, r.PathValue("slug"), r.object())
	})
	post("/games/{slug}/cashout", func(r request) (any, error) {
		return a.CashOutStepRound(r.Context(), r.playerID, r.PathValue("slug"), r.object())
	})
	get("/games/{slug}/round", func(r request) (any, error) {
		round, err := a.CurrentStepRound(r.playerID, r.PathValue("slug"))
		return map[string]any{"round": round}, err
	})

	// Live tables and floors.
	get("/tables", func(request) (any, error) { return s.live.TablesOccupancy(), nil })
	mux.HandleFunc("GET /api/tables/{slug}/ws", s.live.ServeTable)
	mux.HandleFunc("GET /api/floor/{casinoId}/ws", s.live.ServeFloor)

	// My Casino.
	get("/tycoon", func(r request) (any, error) {
		return a.ReadTycoonState(r.Context(), r.playerID, a.Now(), r.URL.Query().Get("welcome") == "1")
	})
	post("/tycoon/collect", func(r request) (any, error) { return a.CollectCage(r.Context(), r.playerID, a.Now()) })
	get("/tycoon/leaderboard", func(r request) (any, error) { return a.Leaderboard(r.playerID, a.Now()) })
	get("/tycoon/history", func(r request) (any, error) {
		var value any
		if q := r.URL.Query(); q.Has("range") {
			value = q.Get("range")
		}
		span, err := app.ParseHistoryRange(value)
		if err != nil {
			return nil, err
		}
		return a.History(r.playerID, span, a.Now())
	})
	post("/tycoon/build", action(app.ParseBuildBody, a.StartBuild, a.Now))
	post("/tycoon/campaign", action(app.ParseCampaignBody, a.StartCampaign, a.Now))
	post("/tycoon/rules", action(app.ParseRulesBody, a.SetHouseRules, a.Now))
	post("/tycoon/decor", action(app.ParseBuyDecorBody, a.BuyDecor, a.Now))
	post("/tycoon/place", action(app.ParsePlaceBody, a.PlaceItem, a.Now))
	post("/tycoon/mission", action(app.ParseMissionBody, a.ClaimMission, a.Now))
	post("/tycoon/gems", action(app.ParseGemBody, a.BuyWithGems, a.Now))
	post("/tycoon/legacy/reopen", action(app.ParseReopenBody, a.ReopenCasino, a.Now))
	post("/tycoon/legacy/perk", action(app.ParsePerkBody, a.BuyPerk, a.Now))
	post("/tycoon/cosmetics/buy", action(app.ParseCosmeticBody, a.BuyCosmeticWithChips, a.Now))
	post("/tycoon/cosmetics/equip", action(app.ParseCosmeticBody, a.EquipCosmetic, a.Now))
	get("/tycoon/visit/{playerId}", func(r request) (any, error) {
		owner, err := app.ParsePlayerParam(r.PathValue("playerId"))
		if err != nil {
			return nil, err
		}
		return a.CasinoVisit(r.playerID, owner, a.Now())
	})
	post("/tycoon/visit/{playerId}/like", func(r request) (any, error) {
		owner, err := app.ParsePlayerParam(r.PathValue("playerId"))
		if err != nil {
			return nil, err
		}
		return a.LikeCasino(r.playerID, owner, a.Now())
	})
}

// launch exchanges a hub launch token (`#pnx=…`) for a casino session.
func (s *server) launch(w http.ResponseWriter, r *http.Request) {
	body, err := readBody(w, r)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	token, ok := request{body: body}.object()["token"].(string)
	if !ok || len(token) > 4096 {
		s.fail(w, r, apierr.New(400, "Missing token"))
		return
	}
	p, err := s.app.Launch(r.Context(), token)
	if err == nil {
		err = s.app.SetSession(w, r, p.ID)
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	s.write(w, 200, map[string]any{"player": map[string]any{"id": p.ID, "name": p.Name, "image": p.Image, "title": p.Title, "coins": p.Coins}})
}

// devLoginAllowed: only outside production, with PNX_DEV_LOGIN=true, and for a
// request on plain http or a localhost host. A mis-set variable on a public https
// deployment still can't open it.
func (s *server) devLoginAllowed(r *http.Request) bool {
	if !s.app.Config.DevLogin {
		return false
	}
	host := strings.ToLower((&url.URL{Host: requestHost(r)}).Hostname())
	return host == "localhost" || host == "127.0.0.1" || host == "::1" || !app.IsHTTPS(r)
}

var (
	notSlug = regexp.MustCompile(`[^a-z0-9]+`)
	// localPath is a path on this site: `//host` and `/\host` would leave it.
	localPath = regexp.MustCompile(`^/($|[^/\\])`)
)

// devLogin signs in a local player without the hub. The id comes from the name, so
// ?name=Alice is the same Alice every time. Browsers are sent on to `return`.
func (s *server) devLogin(w http.ResponseWriter, r *http.Request) {
	if !s.devLoginAllowed(r) {
		s.fail(w, r, apierr.New(404, "Not found"))
		return
	}
	name := js.Slice(strings.TrimSpace(r.URL.Query().Get("name")), 40)
	if name == "" {
		name = "Dev"
	}
	slug := strings.Trim(notSlug.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if slug == "" {
		slug = "dev"
	}
	p, err := s.app.DevPlayer("dev-"+slug, name)
	if err == nil {
		err = s.app.SetSession(w, r, p.ID)
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if strings.Contains(r.Header.Get("Accept"), "text/html") {
		target := r.URL.Query().Get("return")
		if !localPath.MatchString(target) {
			target = "/"
		}
		http.Redirect(w, r, target, http.StatusFound)
		return
	}
	s.write(w, 200, map[string]any{"player": map[string]any{"id": p.ID, "name": p.Name, "coins": p.Coins}})
}

# Polynux Casino

The casino app of the Polynux platform. Players hold casino-local **coins** (up to four decimals) and play
slots, roulette, originals and multiplayer live tables (blackjack, baccarat, casino hold'em, three card poker). The hub (`polymarketcore`, `CORE_URL`) owns accounts, gems and stars;
`docs/platform-contract.md` is the binding contract and `docs/casino-economy.md` the binding economy.

## Stack

- **Client**: Nuxt 4 SPA (`ssr: false`), Vue 3, Tailwind v4, shadcn-vue (`app/components/ui`, generated: don't
  hand-edit beyond imports), `lucide-vue-next`, `vue-sonner`. Built with **bun only** (`bun.lock`; never npm, pnpm or
  yarn) into static files.
- Fonts are self-hosted `@fontsource/*` packages imported in `app/assets/css/main.css`. The build must not
  touch the network (the Dockerfile runs it with `--network=none`): no Google Fonts, no CDN.
- **Server**: Go 1.26 (`backend/`, module `polynuxcasino`): `net/http`, `modernc.org/sqlite` (pure Go, no cgo),
  `coder/websocket`, nothing else. One static binary that serves the API, the sockets and the built client. SQL is
  written by hand against `store.Conn`.
- `shared/` (TypeScript) is what the client reads of the rules, and the reference the Go rules are tested against (below).

## Two copies of the rules

A game's rules and numbers exist in `shared/` (client, simulations) **and** in Go (the server, which decides every
outcome). They must stay equal: same draws from the RNG in the same order, same floats. Change both, then run
`bun run golden` (writes `backend/testdata/golden/*`, `backend/internal/rules/catalog.json` and
`backend/internal/games/registry.json` from `shared/`) and `bun run test:server`, which replays them.

- The My Casino catalogs and the game registry are embedded JSON written from `shared/`: only change them there.
- Go may fuse `x*y + z` on arm64: write `float64(x*y) + z` where a product is added or subtracted. `Math.round` is
  `js.Round`, `Number(x)` is `js.Number`. Never range over a map where the order can reach a result, a draw or a message.
- `scripts/golden/variants/<slug>.ts` lists the modes, buys and refused options a game is compared on; when a block
  differs, `scripts/golden/round.ts` plays one seed.
- The transcripts (`api-*.json.gz`, `table-*.json.gz`) are whole sessions of requests and socket messages with every
  answer, first recorded on the TypeScript server this backend replaced. When behaviour changes on purpose, look at the
  difference (`go test ./internal/httpapi -full <dir>` before and after), then `go test ./internal/httpapi ./internal/live -update`.

## Layout

- `shared/`: rules and math used by both sides. `rng.ts` (CSPRNG + seeded), `money.ts`, `economy.ts`,
  `stars.ts`, `games/` (registry, dice, limbo, roulette), `slots/` (one rules module per slot),
  `tables/` (cards and shoe, chips and limits, the socket protocol, one rules file per live table), `games/play.ts` (a round of
  any game, for simulations and tests),
  `floor/` (the My Casino floor plan (`layout.ts`), what stands where and the spot check (`placement.ts`) and the
  walk grid (`nav.ts`): the client draws it, the server checks placements and floor-socket moves on it),
  `tycoon.ts` (My Casino: catalog, economy numbers, pure helpers and the API shapes), `visitors.ts` (guest tiers, the
  per-tick visitor model, house rules, history shapes), `casino-level.ts` (XP, levels, game unlock levels),
  `decor.ts` (decorations: catalog, specials' bonuses, API bodies), `cities.ts` + `legacy.ts` (the World Tour: cities,
  their game ladders and modifiers, crowns, perks, the sale).
- `backend/cmd/casino`: the server (`casino`, `casino migrate`, `casino healthz`); `jobs.go`: hub manifest, heartbeat and
  retry sweeps, escrow refunds, abandoned step rounds. `backend/cmd/rtp`: RTP simulation with the server's own rules.
- `backend/internal/`:
  - `httpapi/`: `routes.go` (every endpoint), the same-origin guard, errors, the built client (`pages.go`).
  - `app/`: one struct, `app.App`, with the services as methods: `ledger.go` (the only way coins move),
    `chips.go` (the only way chips move), `rounds.go`, `steps.go` (multi-step rounds), `escrow.go` + `tables.go` (what the
    live tables need), `wallet.go` (convert), `stars.go`, `rakeback.go`, `launch.go`, `session.go`, `casino.go` (load,
    advance, accrue and save a casino), `tycoon.go` (reads and actions), `placing.go`, `gems.go`, `legacy.go` (World Tour),
    `cosmetics.go`, `missions.go`, `social.go`, `history.go`, `welcome.go`, `stats.go`, `manifest.go`.
  - `live/`: everything over a socket: `live.go` (upgrade auth, lock order), `socket.go`, `table.go` (the generic table),
    one file per game, `floor.go` (who walks around a casino floor), `messages.go` (the wire format).
  - `games/` (registry, quick games, step games, dispatch), `slots/<slug>/` (one package per slot), `tablerules/` (pure
    table rules), `rules/` (My Casino's rules: pure), `play/` (a round's input and outcome).
  - `store/` (SQLite, migrations in `store/migrations/`), `hub/` (hub client), `config/` (env), `money/`, `rng/`, `js/`
    (JavaScript's number and string behaviour where it matters), `apierr/`, `golden/`.
- `app/`: `composables/` (`useCasinoSession`, `useWallet`, `useHubBridge`, `useGameRound`,
  `useSlotSound`, `useLiveTable`, `useTableSound`, `useFloorPresence`: the floor socket, feeding
  CasinoFloor's `remotes` and sending its `move`s), `components/casino/` (shell and lobby),
  `components/game/` (shared game UI), `components/live-table/` (the live tables: shell, scene, seats/plates, bet spots, dock with rack and buttons, result; `components/table/` keeps Avatar, Bankroll, Feed),
  `components/games/` (one component per game; ported slots sit on the old site's slot shell in
  `components/slots/` + `useSlotGame`, see `docs/slot-porting.md`; turbo hurries the reels, `utils/slots/turbo-pace.ts` keeps bonuses and big wins watchable), `utils/slots/` (slot art, synths,
  control-bar themes), `utils/game-components.ts`, `components/tycoon/` + `utils/floor/` (the My Casino
  floor; `utils/floor/types.ts` is its contract).
- `art/blender/`: the floor's 3D art as code (see its README): Blender models rendered to `public/floor/<set>/*.webp` with a
  manifest per set (`app/utils/floor/art/sprites/*.json`), drawn by `app/utils/floor/art/sprites.ts`. `/dev/art` shows every
  piece (`?set=figures`: the people, drawn in code by `utils/floor/art/characters.ts`), `/dev/floor` the floor. The city around the casino is
  `utils/floor/city.ts` + `art/city.ts` (one per World Tour city), what moves on decorations `utils/floor/decor-living.ts`, the skinned walls `art/walls.ts`. Change a model, run `art/blender/render.sh <set> [pieces]`, commit the sprite and the
  manifest. The build never needs Blender.
- `art/ink/`: the drawn art of both Trash Panda slots (Sticky Paws and Trash Panda Heist) as code: SVG in TypeScript, `bun art/ink/build.ts [filter]`
  writes the sheets and scenes in `public/slots/{stickypaws,trashpanda}/`, their covers and `app/utils/slots/ink-atlas.json` (needs Playwright's headless
  shell and `cwebp`; the build never does). Bump `VERSION` in `app/utils/slots/ink-art.ts` with the art. The two share `ink-art.ts`, `ink-raccoon.ts` and
  `components/games/ink/`, never a symbol on the board.
- `art/blender/slots/`: the slots whose art is rendered (one script per game, its docstring says how to run it), straight to
  `public/slots/<slug>/`. Aether Gates' `pack` job also writes `app/utils/slots/aethergates-atlas.json`; bump `VERSION` in
  `aethergates-art.ts` with the art. Xeno Slot's is split over `xenoslot{,_kit,_cast,_set,_pack}.py` and also writes its cover and
  `app/utils/slots/xenoslot-atlas.json`. Candy Madness' `candymadness.py` packs its atlas the same way
  (`<group> [names]`, then `pack [sheets]`); the JSON's version breaks the cache. Fire in the Hole's `fireinthehole.py`
  also makes its cover; bump `VERSION` in `fireinthehole-art.ts` with the art. Its eyes, fuses and fire are drawn by the client.
- `art/blender/cover.py`: the casino's banner on the hub (`public/images/casino-cover.webp`); bump its `?v=` in `app/manifest.go` with the picture.
- `scripts/`: `dev.ts` (the dev servers), `golden/` (above), `tycoon-sim.ts` (My Casino pace) and `<game>-rtp.ts` balance simulations
  (`bun scripts/<name>.ts`; they break a game down). To measure an RTP use the Go one, which is much faster:
  `cd backend && go run ./cmd/rtp -n 200000000 xenoslot '{}' '{"buy":true}'`. It prints its error margin: slots need hundreds of
  millions of rounds before the first decimal holds. **Every game and buy returns 95-98.5%** (blackjack and baccarat up to 99.6%).

## Adding a game

1. Rules in `shared/` (pure, take an `Rng`). A slot is its own module in `shared/slots/<game>/`. Its entry in
   `shared/games/play.ts` validates options (throw `RangeError`) and returns `{ stake, payout, result, summary }`.
2. The same in Go: `backend/internal/slots/<slug>` or `internal/games`, `func Play(in play.Input) (play.Outcome, error)` (bad
   options: `apierr.Range`), registered in `internal/games/dispatch.go`. `app/rounds.go` settles it.
3. `scripts/golden/variants/<slug>.ts` and a test with `playtest.Run`.
4. Client in `app/components/games/`, registered in `app/utils/game-components.ts`.
5. Tune with `cmd/rtp` until every mode and buy reads 95-98.5%.
6. Only then add it to `GAMES` in `shared/games/registry.ts`: the lobby lists only complete games. Give
   it a place in `TYCOON_GAMES` (`shared/tycoon.ts`), a home spot (`PLOT_ORIGINS`, `shared/floor/layout.ts`)
   and an unlock level (`GAME_LEVELS`, `shared/casino-level.ts`) too: a game nobody can build can't be played.

A live table instead implements `game[S]` in `backend/internal/live/`, is made in `newServer`, and
is listed with `live: true` (no play endpoint).

A multi-step game (Gem Dig, Card Climb: start, moves, cash out) instead implements `StepGame` (`shared/games/steps.ts` and
`backend/internal/games/steps.go`: a pure state machine; secrets stay in the state, the view hides them until the round ends),
is registered in `dispatch.go` and listed with `steps: true` (no play endpoint). The client uses `useStepRound(slug)`. Its
cash-out must return the RTP at every point (no strategy beats the edge) and a round with no progress can't be cashed out
(it would be a free refund).

## Live tables

Multiplayer tables over WebSockets, one in-memory instance per game (the app runs as one process). See
`backend/internal/live/table.go`.

- **Socket auth** happens before the upgrade (`Server.authorize`): `Origin` must equal
  `PUBLIC_URL` exactly (else 403), the URL must name a table (else 404), and the `pnx_casino` cookie must
  unseal to an existing player (`PlayerFromCookie`, else 401). Names and avatars come from the
  `players` row (the launch token's `name`/`image`).
- **Money**: chips on the layout are table state only; they are escrowed when betting closes, and
  doubles, splits, insurance, play and call bets when taken. A stake is a split debit (coins first, then
  chips: `Unit.Stake`) plus an `open` `table_wagers` row with its chip part (`amount_chips`) in one
  transaction; settling flips the round's rows `open → settled` and credits the payout **in chips** in one
  transaction (a partial claim refunds instead); refunds flip `open → refunded` and hand each part back in
  its own currency (coins as a refund, chips as `refund:<slug>`). The flip is the guard. Tables never call the ledger directly: they go
  through `table.stake` / `settle` / `refund`, which use `app/escrow.go`.
- **Locks**: a table has one mutex, held for the whole of every message, timer and socket event, so messages can't
  interleave. The lock order is at the top of `live.go`; keep to it. Escrow uses `App.Commit` (the star report runs in the
  background): nothing under a table's lock waits on the hub. A socket's `send` never blocks (one that can't keep up is dropped). Balances (`{ t: 'balance', balance: coins, chips }`) and star changes are
  pushed to the player's sockets.
- **Seats**: betting opens without a clock; the first bet starts it (15 s). A seat without a bet sits the round out
  (`sittingOut`) and nobody waits for it next time; it is freed after three minutes without doing anything. Standing up and
  coming back keeps the session's total and streak while someone else is at the table.
- A player who disconnects keeps their seat for 45 seconds, and while money is on the round; the clocks act for them
  (stand, fold) and the hand settles. Restart: the boot sweep refunds every `open` row; shutdown
  refunds open hands; a five-minute sweep refunds open rows older than 30 minutes no table holds.
- **The scene**: `LiveTableScene` lays a Blender plate (`public/tables/<slug>/<wide|tall>.webp`), a Pixi canvas (`TableStage`,
  `app/utils/live-table/stage.ts`: cards, chips, dealer, lights) and DOM labels over each other, all placed in felt units through
  `layout.json` + `camera.ts`. Your seat is always drawn in the middle (`seatSlot`). A game hands the stage `CardSpec`s and
  `PileSpec`s from the snapshot; the stage works out what to deal, turn or sweep. Labels wait for the picture (`scene.up(card)`),
  outcomes for the last card (`scene.onOutcome`): never print a total or a result straight from the snapshot. Your own chips show
  before the server answers (`useQuickBets`).
- Snapshots are per viewer (`game.seat`): hole cards of other seats and the dealer stay redacted until
  the showdown. Shuffles draw from `rng.Crypto`.

## My Casino

The home page is the player's own casino floor (`docs/casino-economy.md`, "My Casino"). It starts with
the backroom (Pegfall, Spiñata); everything else is built with **chips**, and a game must be built to play it
(403) or to sit at its live table (watching stays open).

- **The World Tour** (`shared/legacy.ts`, `app/legacy.go`, `casino_profiles.legacy`): a finished casino
  (`progressOf` 1) can be sold and reopened in another city, which deals the games other places on the ladder and changes
  seats, crowd, prices, pace and tiers (`modsOf`). **Anything that prices, unlocks, seats or sizes something takes the casino's
  `legacy`** (`nextCost`, `gameUnlockLevel`, `levelUnlocks`, `casinoValue`, `seatsOf`, `cageCapacity`, `FloorView.legacy`): never read
  `TYCOON_GAMES[].levels` for a price or `starter` for a start, use `ladderStep` / `starterGames(city)`. Modifiers never touch
  odds or payouts. `legacy` is written only by `app/legacy.go`. Star goals reached before a sale stay (`keptGoals`), and
  a confirmed star level stays when goals change or grow with new content (`starLevel`): an update must not take a star away.
- **Casino level** (`shared/casino-level.ts`, 1-35): XP = the chips the finished build steps cost ÷ 10,
  worked out from the build, never stored. Games unlock by level (`gameUnlockLevel`), not by room; rooms
  still need the previous room, upgrades their `requiresZone`. Decorations unlock by level too. The room
  look (carpet, walls, lights, 0-5) follows the level (`roomLook`).
- **Placement** (`shared/floor/placement.ts`): a game stands at its stored spot
  (`casino_profiles.placements`) or its home spot; a new game's spot is stored when its first build starts
  (`buildSpot`: home, else the nearest free spot in an owned room; none = the build is refused). Games (built
  or under construction) and decorations move to any owned room (`POST /api/tycoon/place`); decorations and
  built games not under construction can be put away (a game: `placements[slug] = null`, `storedGames`). A
  put-away game stays owned (level, value, goals; the owner still plays it) but is off the floor: no seats in
  the visitor model (`floorGames`), no visitors playing it (`hostHasGame`), no upgrade until placed; prices
  read every built game as if placed (`games`, never `floorGames`). `placementProblem` is the one spot
  check (server, floor ghost, walk grid). Validate inside the write transaction against the rows
  read in it. Where a game stands never changes income.
- **Decorations** (`shared/decor.ts`, `casino_decor`): plain ones (no stats, unlimited) and specials (one
  each: the unique (player, special) index; their bonus counts only while placed, through
  `FloorView.specials`): eight richer-guests ones (prestige: the rarity ladder that replaced the Decor
  upgrade) and four spend ones. A rush, campaign prices and mission rewards count every owned special as if placed
  (putting one away never makes them cheaper). After a build, placement or decoration change, `OnFloorChange`
  tells the floor socket to read its walk grid again. The old fixed furniture
  (`PROPS`) is granted as plain decorations in `advanceCasino` when a room is owned (unique (player,
  grant_key): once each).
- **The Decor upgrade is gone.** A casino that had it is refunded once (`refundDecor`: `refund:decor` chips,
  in the write unit that drops `upgrades.decor` and its construction rows) on the owner's first read (`readCasino` is a coin
  unit for that; that read carries `decorRefund`); other writes keep the old level on the row until then
  (`Casino.decorLevel`), and a gem skip can't finish a Decor level.

- Economy v2, "claim coins, win chips": coins come only from the cashier cage (guest income and the 1%
  rakeback pots, **coins**, collected at the cage) and gem converts; every payout is **chips** (solo and live).
  Chips build (zones, games, levels, upgrades, ad campaigns) and can be bet; they never turn back into coins
  (only the 1% rakeback on a stake they paid lands as coins). Gems never buy chips.
- Every stake is paid coins first, then chips for the rest (`splitStake` in `shared/tycoon.ts`;
  `Unit.Stake` on the server, two guarded debits). There is no currency choice: the play endpoint
  ignores a `funding` field. `game_rounds.stake_chips` / `table_wagers.amount_chips` hold the chip part.
- Rakeback (`shared/rakeback.ts`): every **settled** stake pays 1% (`rakebackOf`, rounded down) as **coins into a
  cage pot** via `Unit.PayRakeback` (`app/rakeback.go`) in the unit that settles it (solo round, step-round
  settle, table `SettleWagers`): the player's `casino_profiles.cage_rakeback`, or the host's `cage_visitors` when
  played in someone else's casino (round/seat `host`, `step_rounds.host`; a host without a casino falls back to the
  player). One guarded `+ ?` update, no coin or chip move, no ledger row (the host is not touched by the unit).
  Never on refunds. The pots sit on top of `cage_stored`, never capped by the capacity (the cage-full logic reads
  only `cage_stored`); `Casino.save` never writes them. Collect empties the cage and both pots in one unit. Responses carry the player's pot (`rakebackPot`; tables: on `balance`); a
  visitor's rakeback is pushed after commit (`Unit.AfterCommit` → `OnVisitorRakeback`) to the owner's floor
  socket as `{ t: 'rakeback', amount, pot, from, game }`: display only.
- Chips move only through `Unit.CreditChips` / `Unit.DebitChips` (`app/chips.go`): the unit watches chip moves to check
  stars. Each writes a `chip_transactions` row. Never write `casino_profiles.chips` elsewhere.
- The profile is created lazily (insert … on conflict do nothing). Every read and action starts with
  `advanceCasino`: it deletes finished constructions and applies them, accruing the cage at the old rate up to each one. The cage is `cage_stored` coins at `cage_at`
  plus guest income since; collect credits it as coins (`'cage'`).
- Guest income is the visitor model in `shared/visitors.ts`: every 15-minute tick guests arrive (crowd from
  the seats, prestige, Marketing, Hospitality, the guests ads, a random hour/day mood), roll a tier (Tourist,
  Regular, High Roller, Whale; richer with prestige: the richer-guests specials, Hospitality, rooms, top
  machine levels, wealth ads;
  Whales stay 1-3 hours) and take seats; the luck is a pure function of (state, player seed, tick), so
  `runFloor` is reproducible and additive. The seed is the player id salted with a server-only secret
  (`luckSeed`, `PNX_LUCK_SALT`): never send it to the client. Prices, rewards and previews (`campaignGain`) read
  `expectedPerHour` / the full floor, never a lucky tick. Anything that changes the rate (a build finishing, a
  rush, a campaign, a house rule, a special or a game placed or put away) must `accrueCage` up to that moment first; `runFloor` splits at rush and
  campaign ends itself. Persisted accruals write `casino_history` (hour by hour) when the casino is saved
  (`flushHistory`).
- An idle floor is never full; each guests ad adds its own share of the seats (several kinds run at once,
  `casino_profiles.campaigns`, one per kind), so only all of them fill it; wealth ads raise prestige and Whales. The house rule (door; `POST /api/tycoon/rules`) unlocks with the Lounge
  (locked: 403), changes once per ten minutes (guarded on `rules_at`: 429), and only the owner's reads carry
  `house`. Every rule and ad must lose in some realistic situation, and no build step may lower expected
  income under any rules and ads (tested).
- Gem purchases (`app/gems.go`: skip, rush, builder, golden, cosmetics) follow the convert flow:
  pending row (checked and priced in the same transaction; one pending per player, item and target) → hub
  spend → guarded settle that delivers. Retried by the hub sweep (`cmd/casino/jobs.go`).
- A rush adds at most `VISITOR_MODEL.rushExtra` coins an hour (what its dearest price is worth) and is priced from the best full floor (`rushGems`: every seat taken under the richest rules and every
  wealth ad the casino can run, every special it owns placed, for its four hours, × 1.25 at the convert rate), never from the occupancy,
  rules or ads at purchase: a rush must never be a cheaper way to coins than converting (tested).
- Tune numbers in `shared/tycoon.ts` (`CHIP_SCALE`, `GUEST_SCALE`, the catalog, campaign `costHours`),
  `shared/visitors.ts` (tier spends, `VISITOR_MODEL`), `shared/decor.ts` (specials), `shared/casino-level.ts` (levels) with
  `bun scripts/tycoon-sim.ts [days] [seed] [days after max]` (pace, stars, campaign net, rules by stage, luck)
  and update the tables in the economy doc.

## Coins and the ledger

- Coins carry up to four decimals. The database stores **units of 1/10,000 coin** as integers in every
  coin column; Go code holds coins as `float64`: bind `store.Coins(x)` (or `money.ToUnits(x)` inside arithmetic) and scan
  into `(*store.Coins)(&x)`.
- Money math goes through `#shared/money` and `internal/money` (same rules): `payFor(bet, multiple)` (rounded down to 0.0001),
  `costFor(bet, cost)` (feature prices, rounded up), `roundCoins` (a summed coin total, rounded down),
  `sumCoins` / `sameCoins` / `normalizeCoins` (add and compare without float noise: 0.1 + 0.2),
  `isCoinAmount` (validates input: at most four decimals). Never `Math.floor(bet * x)`.
- Bets are 10 to 1,000,000 with at most four decimals (live tables: their table-chip minimum), paid coins
  first, then chips; payouts are chips.
- **Every coin change goes through `App.Transact` in `app/ledger.go`**: one write transaction (`Unit`), then a star-level
  check (and report when it changed) for every player the unit touched (`App.Commit` is the same unit without waiting for the
  report; the live tables use it). Chips move in the same unit. Never write `players.coins` anywhere else.
  Inside a unit use only its own `u.Q`: `Store.Read` would not see the unit's changes, a nested `Store.Write` deadlocks.
- Coins never become gems. Only the hub creates gems; the casino only spends them (convert) at
  1 gem = 1,000 coins.
- Ledger category = the game's plain lowercase name (`'dice'`, `'spinata'`, `'convert'`, `'cage'` (old rows: `'allowance'`),
  `'rakeback'` (both cage pots, credited on collect next to the `'cage'` row)); the live tables use their slug
  (`'blackjack'`, `'baccarat'`, `'casino-holdem'`, `'three-card-poker'`). Returned money is marked `Refund`. Chip reasons: `bet:<slug>`,
  `win:<slug>`, `refund:<slug>`, `build:<kind>:<id>`, `campaign:<id>`, `decor:<type>` (old rows also
  `rakeback:<slug>` / `host:<slug>`, from when the rakeback was chips).

## Concurrency (SQLite, one writer)

Assume every value-changing endpoint gets a burst of parallel requests.

- The mutation is the guard: `UPDATE … WHERE coins >= ? RETURNING`, `INSERT … ON CONFLICT DO NOTHING
  RETURNING` (launch jti, likes), conditional status flips (`pending → done`). No read-then-write.
- Value-changing work runs in `Store.Write` / `App.Transact` (`BEGIN IMMEDIATE`, one at a time in the process). An error or a
  panic rolls all of it back.
- Requests run in parallel: anything in memory needs its own lock, and nothing is called out to (database, listeners, other
  locks) while holding one, unless the lock order is written down.
- **Never hold a transaction across a hub call.** Convert is: pending row → hub spend → settle in a
  separate guarded transaction; a stale pending row retries with the same idempotency key. A row is
  marked `failed` only when the hub's refusal proves nothing was spent (`spendNeverLanded`: a 400, or any
  4xx on the first attempt); a refused retry stays pending, because the first attempt may have landed.
- API writes (non-GET `/api/**`) must come from the casino's own pages: `guard` in `httpapi/httpapi.go`
  checks `Sec-Fetch-Site` (falling back to `Origin`). SameSite=Lax alone would let any `*.avmg.nl` page
  post with the player's cookie.
- Request input is typed, not coerced: a bet is a JSON number (`'100'` is a 400), roulette amounts and
  numbers too.
- `busy_timeout` covers a second process; tests cover parallel claims, converts and bets.

## Stars

A level 0-10: the number of **casino goals** reached, in any order (`shared/stars.ts` `STAR_GOALS`: casino
level 10/20/30, every game built, played, at max level, every special and every cosmetic sold for chips owned (never gem-only ones),
one and three cities finished on the World Tour; coins and chips never count). It never goes down: the level is the goals done, but
never under `players.stars_reported` (`starLevel`), so stars earned with older goals stay. The hub sees a level track (`STAR_LEVELS`, keys `goals-<n>`:
the goals' own names, lit in order; `STAR_TITLES` are the casino's level titles). `app/stars.go` works it out from the database (`starView`: the build with ready
constructions, specials, distinct `game_rounds` games by index skip scan, `casino_cosmetics`) and sets it with
`PUT /api/v1/stars`, `seq = max(now in ms, stars_seq + 1)` (a retry of the same level resends its seq:
`stars_pending_level/seq`); reports of one player run one at a time and the `stars_reported/stars_seq` update is
guarded on `stars_seq < seq`. After every coin unit, each touched player
(coin/chip move, stake, `Unit.CheckStars`: the owner's casino read, which finishes builds) whose level
differs from `stars_reported` is reported before the response (so the client celebrates the goal); a level
still due from a failed report retries in the background on later units, wallet reads and the ten-minute
sweep. Pass the request's player as `own` (`Transact(ctx, playerID, work)`): other touched players (a visit's
host) are reported in the background, never holding up the response. A path that can reach a goal outside a
coin unit must check too (gem purchases read the casino after delivery). Dev-login players never touch the hub.

**Celebrations: the seen level.** A report never hands its change to anyone; `players.stars_seen` is the level
the player was shown. A response gives its player `ownStarChange(playerID, stars)`: it claims every rise above
`stars_seen` (guarded update, with the gems in `stars_unseen_bounty`), so exactly one response carries each rise,
and a rise reported in the background (sweep, visitor's round, retry, a build that became ready) reaches the
owner's next casino or wallet read. Never send a raw report change to a client; a retry path that discards its
result must not call `ownStarChange` (it would swallow the celebration). Live tables hand it over only while
the player has a socket there. A drop is never celebrated: the seen level follows it down.

## Randomness

Outcomes use `rng.Crypto` on the server. The seeded RNGs are for tests and scripts only.
`Math.random()` only for cosmetics (idle reels, blur while spinning).

## Client

- `useCasinoSession()`: `player`, `coins`, `setCoins`. `useWallet()`: wallet, convert,
  star level and celebrations. `useGameRound(slug)`: `play()` then `settle()` **after** the animation and
  win reveal (it applies the balance and stars; leaving mid-round settles too). Don't refetch the
  session per round.
- Numbers are Dutch (nl-NL). `formatCoins(value)` for every coin or gem amount in the casino's own UI:
  whole coins with `.` thousands (`2.137`), up to two decimals only under 10 coins (`2,5`), never
  rounded up; put `formatCoinsExact(value)` (`2.137,5`) in a `title`. `formatCoins(value, true)` is the
  compact form for chips (`25K`). Ported games keep the old site's `formatNumber` (`2,14K`).
- `parseAmount` (via `GameBetInput` / `useAmountInput`) for amount fields, Dutch first: `2.137` is
  2137, `2,5` is 2.5, `2,137.5` is 2137.5, plus `10k` / `2,5m`. The rules are on `parseAmount`.
- Toasts are for errors and failures only. No success toasts.
- Layouts must work at phone width inside the hub iframe: no horizontal scroll (use `grid-cols-1` /
  `minmax(0,1fr)` so wide children can't widen a track), thumb-sized controls (44 px+).
- In the hub iframe (`useHubBridge().embedded`) post `wallet`, `star` (`{ game: 'casino', stars }`),
  `title` and, when the session expires, `relaunch` to `CORE_URL`.

## Code style

- Go: gofmt and `go vet` clean, small exported surface, doc comments that say what is not obvious.
- `shared/`, `scripts/`, `test/`: 4-space indent. Vue files: 2-space templates, 4-space script.
- TypeScript: no semicolons, single quotes, no trailing commas, 1tbs braces.

## Workflow

- `bun run dev`: the Go server on :3200 with the Nuxt dev server behind it (hot reload); a change under `backend/` rebuilds it.
- `bun run typecheck` and `bun run test` (vitest over `shared/`, then `go test ./...`) must pass before any commit. After
  touching a lock or the live tables also run `go test -race ./internal/live`.
- Schema change: add the next `backend/internal/store/migrations/NNNN_name.sql` and its entry in `journal.json` there (a later
  `when`). Pending ones run when the server starts. Never edit one that shipped.
- Balance checks and simulations go in `scripts/` or `cmd/rtp`, never in tests.
- Commits only when asked; short imperative subject.
- Changing `docs/platform-contract.md` means changing the copy in `polymarketcore` too.

# Casino economy

The casino is one app (`appId = casino`) that registers one game in the hub manifest:
slug `casino`, name "Polynux Casino", playPath `/`, visibility `public`. All slots and tables live inside it.

## Economy v2 in one paragraph: claim coins, win chips

**Coins are claimed, never won**: the cashier cage of the player's own casino (guest
income, plus the 1% rakeback pots), daily mission rewards and gems converted at the hub. Coins can only be bet. **Every win pays chips**: a stake is paid from
coins first, then chips for whatever coins don't cover, and the whole payout (stake included) comes back as
chips; a loss is gone. Chips build the casino (My Casino, below) and can be bet again; they never turn back
into coins, except the 1% rakeback on a stake they paid, which lands in the cage as coins (below). The star level
counts the casino goals reached (below). Chips come only from round payouts, so chips made ≈ coins claimed × RTP
in expectation; coins come only from the cage (capped guest income plus the uncapped rakeback pots), the capped
daily missions and gem converts. Nothing else mints either currency.

## Coins

- Coins are casino-local. They never leave the casino and never turn back into gems.
- Coins carry **up to four decimals**. The database counts them in units of 1/10,000 coin (SQLite
  `INTEGER` columns, so sums stay exact); the API and the client carry decimal coins (`2137.5`).
  Payouts are `bet × multiple` rounded down to 0.0001 coin (`payFor`), so rounding never creates coins
  and costs no visible RTP at small bets; feature prices round up to 0.0001 (`costFor`). Bets may have
  decimals too. Slots, originals and roulette take 10 to 1,000,000 per bet. Gems stay whole.
- Every change goes through `App.Transact` in `backend/internal/app/ledger.go` (or `App.Commit`, the same
  transaction with the star report left in the background, used by the live tables) and writes a
  `coin_transactions` row (category = the game's plain lowercase name: `'spinata'`, `'dice'`,
  `'roulette'`, `'blackjack'`, `'convert'`, `'allowance'`, `'cage'`, `'mission'`). Nothing else writes `players.coins`.
- **Stakes**: every stake (solo rounds and live tables) is split by `splitStake` (shared/tycoon.ts): coins
  first, then chips for the rest (100 with 60 coins = 60 coins + 40 chips). Both debits run in the round's
  immediate transaction, each guarded (`coins >= part`, `chips >= part`); coins and chips together short of
  the stake is a 400 `Not enough coins or chips`. `game_rounds.stake_chips` and `table_wagers.amount_chips`
  record the chip part (the rest was coins). The payout is credited as chips (`win:<slug>`).
- **Live tables** (blackjack, baccarat, casino hold'em, three card poker): table chips from 100, at most
  1,000,000 per betting spot. Stakes (split coins first, then chips) are held in escrow (`table_wagers`)
  from the moment betting closes (or a double, split, call or play is taken) until the hand settles, which
  pays once, in chips. Open escrow is refunded when the casino restarts, each part in its own currency
  (coins as a refund, chips as `refund:<slug>`). Sitting down needs 100 coins and chips together, and makes the player's casino profile if they never opened it (a visitor seated at a host's table; every payout is chips). RTP: blackjack 99.6% with basic strategy (Perfect
  Pairs 93.9%, 21+3 95.4%, insurance 92.6%), baccarat banker 98.9% / player 98.8% / tie 85.6% / pairs 89.6%,
  casino hold'em 97.8% of the ante with optimal play (AA bonus 93.7%), three card poker 97.5% of the ante
  with Q-6-4 play (pair plus 97.7%). `scripts/<table>-rtp.ts` simulates each.
- **Multi-step rounds** (Gem Dig `mines`, Card Climb `hilo`; `backend/internal/app/steps.go`, table `step_rounds`):
  `POST /api/games/<slug>/start` stakes the bet (split coins first, then chips) in the transaction that
  inserts the `open` row; one open round per player and game (a partial unique index, so a second start is
  a 409 and rolls its debit back). The whole outcome lives on the server: Gem Dig places its bombs at the
  start (CSPRNG) and never sends them before the round ends; Card Climb draws each card when the move is
  made. `POST …/act { step, action }` makes one move in an immediate transaction, guarded by
  `status = 'open' AND step = <the step the client saw>` (a stale or repeated tap is a 409); a bust settles
  with nothing. `POST …/cashout` flips `open → settled` and pays bet × multiplier (rounded down) in chips with
  its `game_rounds` row, in one transaction: parallel cash-outs and moves serialise on the write lock and the
  flip, so a round pays once. Clearing the board or reaching the 1,000,000× cap cashes out on the player's
  behalf. A cash-out (like any solo payout) pays at most `MAX_COINS` (~900 billion: the cap on the top bet
  would pass it, and the chip ledger refuses more). **Abandoned rounds** stay open: `GET …/round` hands the open round back, so the player plays on or
  cashes out later. A round nobody moved for 24 hours is settled by the sweep (`backend/cmd/casino/jobs.go`,
  every ten minutes): with progress (a gem, a right call) it is cashed out at its current multiplier, exactly
  what the player could have taken; without any it is refunded, each part of the stake in its own currency.
  Each round settles in its own transaction; one that fails is logged and left open for the next sweep.
- **Originals RTP**: Pegfall (plinko) 97.0-97.8% for every risk and row count (`scripts/plinko-rtp.ts`
  works each table out exactly); Gem Dig and Card Climb 97.5% for every strategy, because the house share
  is taken once per round (Gem Dig pays 0.975 × the inverse chance of the gems dug; Card Climb's multiplier
  starts at 0.975 and every right call multiplies by the fair 13 ÷ winning ranks). Payouts round down, so
  real returns sit a hair under (`scripts/mines-rtp.ts`, `scripts/hilo-rtp.ts`).
- **Convert**: 1 gem = 1,000 coins (`COINS_PER_GEM`). One-way. 1 to 100 gems per conversion (the hub caps a
  player's pile at 100). Flow: insert a `gem_conversions` row (`status = 'pending'`, `idempotency_key = uuid`)
  → call hub `POST /api/v1/gems/spend` (no transaction is open during the call) → on success credit coins
  and mark `done` in one immediate transaction guarded by `status = 'pending'`. Mark it `failed` only on a
  refusal that proves no gems moved: a 400 (decided after the hub's idempotency lookup), or any 4xx on the
  very first attempt. Everything else stays pending: a timeout, a 5xx, and a 401/403/404/409/429 on a retry,
  since the first attempt may have spent the gems before its answer got lost. A pending row older than a
  minute is retried with the same idempotency key (the hub replays, it never double-charges) on the
  player's next wallet read or convert and in the ten-minute sweep.
- **No daily allowance** (removed): the cashier cage pays coins all day, so the casino is playable with
  zero gems. `allowance_claims` and old `'allowance'` ledger rows stay for history.
- Players earn 10 gems a day at the hub, so gem-funded play is about 10,000 coins a day next to the cage.

## Stars (a level the casino sets at the hub)

The casino's stars are a **level from 0 to 10: the number of casino goals reached**, in any order. Every
goal is something built, bought, played or sold. Coins and chips never count.

| goal | key | reached when |
|---|---|---|
| Open for business | `level-10` | casino level 10 |
| Big league | `level-20` | casino level 20 |
| Grand casino | `level-30` | casino level 30 |
| Full floor | `build-all` | every game built, the Rooftop's included |
| Tried them all | `play-all` | a settled round of every game (`game_rounds`: solo, multi-step and live tables, at home or visiting) |
| Best dressed | `all-cosmetics` | every cosmetic sold for chips owned (`CHIP_COSMETICS`: 11 items; free and gem-only ones never count, since a star level is never sold for gems) |
| Collector | `all-specials` | every special decoration owned (placed or put away) |
| Top of the line | `max-all` | every game at level 5 |
| On the road | `tour-1` | a finished casino sold and one opened in another city |
| World famous | `tour-3` | finished casinos sold in three different cities |

**A level never goes down.** A casino sold on the World Tour keeps the goals it reached (`keptGoals`,
`casino_profiles.legacy.goals`), and a sale proves the level and build goals by itself (`SOLD_GOALS`: only a finished
casino can be sold). A level the hub has confirmed stays when an update brings other or bigger goals (`starLevel`:
the goals done, never under `players.stars_reported`): the next star then comes once the goals done pass it, and the
Stars sheet says so. These goals replaced an older set (casino levels 5, 15 and 25, and everything below the Rooftop only).

The hub sees a level track (`STAR_LEVELS`, keys `goals-1` … `goals-10`, which retired the old `hold-*` chip
keys): the ten goals with their names and descriptions, in the order above. The hub lights the first n entries
at level n, whichever goals were reached. The casino's own titles per level (`STAR_TITLES`: Opening night, Rising
star, Local favourite, Talk of the town, High stakes, Big shot, Headliner, High society, Casino mogul, Casino
legend) name the celebrations and the Stars sheet. The Stars sheet in My Casino (the ★ button) shows every goal with its progress.

- The level is worked out from the database (`backend/internal/app/stars.go`): the build (a construction that is
  ready counts before a read applies it), `casino_decor` specials, the distinct games in `game_rounds` (an
  index skip scan) and `casino_cosmetics`. About 0.1 ms; a solo round takes ~0.5 ms.
- After every coin unit (`Transact` / `Commit`), every player it touched (a coin or chip move, a stake,
  or `checkStars`: the owner's casino read, which applies finished builds) has the level worked out; when it
  differs from `players.stars_reported` it is reported before the response (rounds, builds, decorations,
  cosmetics, collects and mission claims return `stars`, so the client celebrates the goal just earned); other
  players the unit touched (a visit's host) are reported in the background. A level whose report failed is
  retried in the background on later units, on wallet reads and by the ten-minute sweep. A gem purchase
  reads the casino after delivery (a skip can finish a build, a cosmetic complete the set).
- `PUT /api/v1/stars { playerId, game: 'casino', stars, seq }` with `seq = max(now in ms, stars_seq + 1)`
  (a retry of the same level resends the seq it was first sent with, `stars_pending_level/seq`):
  always above the stored one (old seqs were 1e9 + a chip ledger id or a coin ledger id, far below a ms
  timestamp), so the hub drops a stale set that arrives late. A player's reports run one at a time, and the
  update of `stars_reported` / `stars_seq` is guarded on `stars_seq < seq`.
- Celebrations: `players.stars_seen` is the level the player was shown. Every response that carries a star
  change claims it with a guarded update (`ownStarChange`: every rise above `stars_seen`, with the gems the hub
  paid for it in `stars_unseen_bounty`), so each rise is celebrated exactly once. A rise reported without the
  player's own request (the sweep, a build that became ready, a visitor's round in their casino, a background
  retry) is delivered by their next casino read (`GET /api/tycoon`) or wallet read. A visitor's round reports the
  host's level in the background: it never waits on the host's hub call. A drop is never celebrated (the seen
  level follows it down). Migration 0014 set `stars_seen = stars_reported` for everyone.
- Dev-login players never exist at the hub: no star reports, no gems, no convert (their goals still show).
- `players.peak_coins` is kept as a stat ("best ever") only.

Goals and titles live in `shared/stars.ts`; `bun scripts/tycoon-sim.ts` prints the day each goal and level
comes.

## My Casino

Every player owns a casino floor (`/`, "My Casino"). It starts with the backroom holding Pegfall and
Spiñata, and the rest is built with **chips**: zones, games (levels 1-5) and four casino upgrades, each with
one purpose: Cashier Cage (storage, 5 levels), Marketing (more guests, 5), Hospitality (more and richer guests,
8 levels gated by the rooms) and the one-level Construction Crew (builders). Richer guests come mostly from
the richer-guests specials (decorations, below). The House Cut upgrade left with v2 and its levels are ignored;
the Decor upgrade left too and was refunded (below). Rules and numbers
live in `shared/tycoon.ts` (chip prices and cage sizes are written small and scaled by `CHIP_SCALE` 5
and `GUEST_SCALE` 30, which size the economy against the fixed convert rate) and the guests in `shared/visitors.ts`; `bun scripts/tycoon-sim.ts [days] [seed] [days after max]`
plays it day by day for three kinds of player (pace, stars, what each campaign netted, the house rules by stage,
the floor's luck) and is how the numbers were tuned.

- **Chips** are stored like coins (units of 1/10,000) in `casino_profiles.chips`; every change writes a
  `chip_transactions` row (reason `bet:<slug>`, `win:<slug>`, `refund:<slug>`, `build:<kind>:<id>`,
  `campaign:<id>`, `decor:<type>`) through `backend/internal/app/chips.go`, inside a coin unit (which checks the star level after). A debit is
  guarded (`chips >= amount`).
- **A game must be built to play it.** A round of an unbuilt game is a 403 (`Build <name> in your casino
  first`). Live tables stay shared: anyone can watch, sitting down needs the game built.

### Casino level (`shared/casino-level.ts`)

Every finished build step earns XP: the chips it cost at catalog prices ÷ 10 (so XP is the casino value,
`shared/social.ts`, ÷ 10, and a bigger step gives more). The level (1-35) is worked out from what is built,
never stored. A level comes every couple of builds in the first session (levels 1-5 on day 0), then about
one a day mid-game and one every one to three days at the end; level 30 comes with the last builds
below the Rooftop (`LEVEL_XP`, 144,000 XP of 150,542). The Rooftop and its games carry a quicker last chapter,
levels 31-35 at 155,000 / 165,000 / 173,000 / 181,000 / 189,000 XP (everything built: 195,592).

**Room look.** The floor's carpet, walls and lights (look 0-5) follow the casino level, about one
look per room: `roomLook(level)` is 1 from level 5, 2 from 10, 3 from 15, 4 from 21 (warm pools of ceiling light) and 5 from 26
(`ROOM_LOOK_LEVELS`). Visits carry `level` and `look` so a visitor sees the same floor.

| level | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XP | 60 | 140 | 250 | 400 | 600 | 850 | 1,150 | 1,500 | 1,900 | 2,400 | 3,000 | 3,800 | 4,800 | 6,000 | 7,500 |

| level | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XP | 9,500 | 12,000 | 15,000 | 19,000 | 24,000 | 30,000 | 37,000 | 45,000 | 54,000 | 64,000 | 76,000 | 92,000 | 115,000 | 145,000 |

**Games unlock by level, not by room.** Rooms still need the room before them and chips (they bring floor
space, guest tiers, house rules and the upgrades' levels); a game the level unlocks can be built in any room
the player owns. Each game unlocks at about the level a casino has when it opens the room the game used to
need, so the pace stayed where it was:

| room it belonged to | games (level) |
|---|---|
| Backroom | Pegfall, Spiñata (built), Limbo 1, Wheel 2 |
| Main Floor | Roulette 6, Trash Panda 6, Fire in the Hole 7, Candy Madness 7, Dice 8 |
| Table Pit | Blackjack 11, Poly Masters 12, Three Card Poker 12 |
| Slot Lounge | Book of Shadows 15, Xenoslot 16, Magic Hands 16, Ember Portals 17, Sticky Paws 18 |
| High Limit Room | Baccarat 25, Casino Hold'em 26, Aether Gates 26 |
| Penthouse | Gem Dig 29, Card Climb 29 |
| Rooftop | Piggy Riot 31, Supernova 7s 31, Kraken Ways 32 |

`buildBlocker` says `Reach casino level N` below it, and `No room for it: open a room or move things` when
no owned room has a free spot. Where a game stands never changes income.

### Placement (`shared/floor/placement.ts`)

Every game has a home spot (its old fixed plot, `shared/floor/layout.ts`; Sticky Paws came when the Lounge was full
and has its home just through the Lounge's door, in the Table Pit). When a game is first built the
server stores its spot: home when that lies in an owned room and is free, else the free spot nearest to home
in an owned room (deterministic; `buildSpot`, also the floor's "build here" hint). A built game with no stored
spot stands at home. Built games, games under construction (the construction keeps running) and decorations
move to any owned room (`POST /api/tycoon/place`, free). Decorations and built games not under construction
can be put away and placed again (free). A put-away game stays owned (its level, the casino value and level,
the goals; the owner can still play it) but leaves the floor: its seats, crowd and top-level prestige leave
the visitor model (the cage accrues up to that moment first), visitors can't play it there, and it can't be
upgraded until placed (`Place it on the floor first`). Campaign, rush and mission prices count it as placed,
so putting games away never makes them cheaper. Nothing rotates,
machines face +gy, the cage and the builder's desk stay put. One pure check, `placementProblem`, serves the server, the floor's ghost
and the floor socket's walk grid. A spot is fine when:

- the whole footprint lies in one owned room (`Not in a room you own`, `Keep it inside one room`);
- it covers no doorway tile, either side of any doorway, also into rooms not owned (where the FOR SALE signs
  stand), and not the entrance (`Keep the doorways clear`);
- it overlaps nothing, rugs included (`Something is in the way`) and covers no front (where guests stand at
  a game, the cage's and the desk's front: `Blocks where guests stand`);
- a game's own front row is open floor in the same room (`Needs open floor in front`);
- it cuts nothing off: every front and every doorway tile of the owned rooms that can be walked to from the
  entrance now (8 directions, no corner cutting) still can afterwards (`Blocks the way through`). The check is
  relative, so a floor that is cut off somewhere can be fixed one move at a time and never made worse. Rugs
  block nothing. Every default layout (rooms in order, games at home, all furniture of its rooms) starts
  fully reachable (tested).

Unbuilt and put-away games take no floor. `casino_profiles.placements` holds the stored spots (null: put
away); the check runs inside the
`BEGIN IMMEDIATE` transaction against the rows read there, so of two parallel moves onto one tile only the
first lands.

### Decorations (`shared/decor.ts`)

Bought with chips (`POST /api/tycoon/decor`, reason `decor:<type>`), unlocked by the casino level, placed at
once or put in storage, moved and put away for free, never sold. Stored in `casino_decor` (x and y null when
put away).

- **Plain** (no stats, as many as you like): Potted Plant 150 chips (level 1), Flower Vase 250 (2), Velvet
  Rope 300 (3), Floor Lamp 400 (4), Carpet Rug 500 (5, 2×2, guests walk over it), Palm Tree 700 (6), Neon Sign
  900 (8), Lounge Sofa 1,200 (10), Marble Statue 1,800 (13), Bar Counter 2,500 (15), Fountain 3,000 (18), Piano
  3,500 (22).
- **Specials** (one per casino: the unique (player, special) index is the guard; the bonus counts only while
  it stands on the floor, anywhere). The **richer guests** ones are the rarity ladder that took over the old
  Decor upgrade: one every two to four casino levels, together multiplying prestige by (1 + the sum of the
  placed ones' bonuses), so each moves guests a tier up at the level it unlocks (`specialOdds(state, type)`
  gives the tier odds without and with one). The **spend** ones make every guest spend a little more.

| special | stat | level | chips | bonus | where it unlocks: Tourists/Regulars/High Rollers, before → after | at max |
|---|---|---|---|---|---|---|
| Red Carpet (2×1, flat) | prestige | 7 | 750 | 0.12 | 82.1/17.9/0 → 80.4/19.6/0 % | +1.0% |
| VIP Booth (2×1) | prestige | 9 | 1,500 | 0.15 | 80.4/19.6/0 → 78.3/21.7/0 % | +1.2% |
| Diamond Display (1×1) | prestige | 12 | 3,000 | 0.18 | 75.4/23.5/1.1 → 72.7/25.9/1.4 % | +1.5% |
| Golden Slot Machine (1×1) | prestige | 15 | 5,000 | 0.2 | 72.7/25.9/1.4 → 70.0/28.3/1.7 % | +1.6% |
| Showcase Car (2×2) | prestige | 19 | 8,000 | 0.25 | 67.8/30.2/2.0 → 64.4/33.0/2.5 % | +2.0% |
| Aquarium (2×1) | prestige | 22 | 12,000 | 0.25 | 64.4/33.0/2.5 → 61.3/35.6/3.1 % | +2.0% |
| Ice Sculpture (1×1) | prestige | 24 | 18,000 | 0.3 | 61.3/35.6/3.1 → 57.9/38.3/3.8 % | +2.4% |
| Grand Fountain (2×2) | prestige | 27 | 25,000 | 0.35 | 54.7/40.7/4.6 → 51.0/43.4/5.5 % | +2.8% |
| Golden Statue (1×1) | spend | 9 | 3,000 | 0.015 | | +1.5% |
| Jackpot Sign (2×1) | spend | 12 | 8,000 | 0.02 | | +2.0% |
| Grand Piano (2×2) | spend | 20 | 18,000 | 0.025 | | +2.5% |
| Champagne Bar (3×1) | spend | 28 | 60,000 | 0.03 | | +3.0% |

The shifts are measured where each unlocks (the rooms open by then, games at level 3, the earlier ladder
specials placed). With all eight placed a maxed casino draws prestige 6.9, the old Decor-12 casino's 6.8: 38%
Tourists, 52% Regulars, 11% High Rollers, 0.12% Whales (65/32/2.4/0.01 without them). Against the maxed casino
before this change (Decor 12, no specials; best rules), the eight richer-guests specials stand in for Decor:
132,300 coins a day idle against 134,200 (114,400 without them); with every ad running (best rules) 298,300
(184,600 without them). The four spend specials then add +7.5% idle (144,200) and +9.0% with every ad (325,100). Spend
multiplies what every guest spends; prestige multiplies the prestige the tiers are
drawn with (richer guests, not more: specials add no crowd, so only all guests ads fill the floor). Prices and
rewards read from the full floor (campaigns, mission rewards, the rush) count every special the casino owns as
if placed, so putting one away never makes them cheaper. A maxed rush with all twelve owned costs 71 gems (45
without), 791 coins a gem: under the 100-gem cap, so the 1.25 premium holds (tested). At max they pay back in
16-420 hours; the sim buys one once it pays back within ten days. Placing or putting away a special accrues the
cage up to that moment first. The visitor model gets them through `FloorView.specials` (`floorView` reads the
placed ones).

**Free furniture.** The furniture that used to stand fixed (`PROPS`) is granted as plain decorations: once a
casino owns a room, `advanceCasino` gives all of that room's pieces, each at its old spot when that is fine,
else into storage. Each grant has a key (unique per casino), so a piece moved or put away never comes back
twice.

**The Decor upgrade is gone.** A casino that had built it gets the chips back once: what its levels cost at
the last catalog prices (750 to 18,500 a level, 101,350 for all twelve; `DECOR_REFUND_CHIPS`, `decorRefund`),
plus any Decor level still under construction, as one `refund:decor` chip credit. It happens on the owner's
first read (`GET /api/tycoon`, and every action's response, a coin unit): that read carries
`decorRefund` (the chips) so the page can say why income dipped until specials are placed, and GET carries a
star change the read reported (`stars`). A gem skip can't finish a Decor level (the skip is handed back). The guards, in
the same BEGIN IMMEDIATE transaction: a conditional update that drops `decor` from `casino_profiles.upgrades`
only while it still holds the level read, and the delete of the Decor construction rows (… RETURNING). Until
then other writes keep the old level on the row.

Errors: `POST /api/tycoon/decor` 400 for a bad body or spot (the message is the problem) and `Not enough
chips`, 403 `Reach casino level N`, 409 `You already own the <name>`. `POST /api/tycoon/place` 400 for a bad
body or spot (`A game under construction can't be put away`), 404 `You have not built that game` / `That
decoration is not yours`. Owner reads (`GET /api/tycoon`) carry `placements` (every game on the floor, home spots resolved),
`storedGames` (put away) and `decor` (all owned); visits carry `games` and `placements` (on the floor only), `decorations` (placed only) and `building` (games under their
first construction, which already take their tiles). The floor socket walks the same layout and reads it
again as soon as something is built, placed or bought (`OnFloorChange`).

### Coins in: the cashier cage (visitor tiers)

The cage fills with **coins** from the guests on the floor. The model is `shared/visitors.ts` (the client and
the simulation) and `backend/internal/rules/visitors.go` (the server, tested to give the same floor).

**Seats.** Every built game has seats (2-5 by kind, +1 per level). Guests spread over the seats; a guest at a
game spends ×1 / 1.02 / 1.04 / 1.06 / 1.08 by its level. A game earns by its seats: Pegfall (3 seats) brings
half again what Spiñata (2 seats) does at the same level.

**Tiers.**

| tier | spends an hour | comes from | colour |
|---|---|---|---|
| Tourist | 38 | the start | `#38bdf8` |
| Regular | 50 | the Main Floor | `#34d399` |
| High Roller | 66 | the Table Pit | `#c084fc` |
| Whale | 500 | the High Limit Room | `#fbbf24` |

The odds of tier k are weight_k × P^k over the unlocked tiers, normalised (weights 1, 0.2, 0.006, 0.00001).
The casino's **prestige** P multiplies up: × 1.03 per Hospitality level, × 1.05 per zone past the Backroom,
× (1 + 0.002 / 0.004 / 0.008 / 0.02) per game at level 2 / 3 / 4 / 5 (the top machine levels draw richer
guests; `richerLevel` marks 4 and 5), × 1.15 with Tourists limited at the door and × 1.35 with them kept out,
× the wealth ads, and × (1 + Σ bonus) of the richer-guests specials standing on the floor (they lift the tier
odds only, not the crowd). P reaches 2.45 at max without specials and 6.9 with all eight: 38% Tourists, 52%
Regulars, 11% High Rollers, 0.12% Whales. **Whales stay** one to three hours (4-12 ticks, rolled from their arrival tick): the floor at a
tick holds the Whales who arrived in the last three hours and haven't left, worked out from (state, seed,
arrival tick) only, so a tick stays a pure function of (state, seed, tick); after a change the stayers are those
the new casino would have drawn, and a Whale already in keeps its seat first. About 0.1 visits a day when the
High Limit Room opens, 1.4 a day at max, ~2 hours and ~1,000 coins each; with both wealth ads at max Whales are
2.9% of arrivals.

**The crowd** follows prestige: seats × 0.41 × P^0.08 × a small-floor bonus (× 1 + 0.3 × 20 ÷ (20 + seats)) ×
(1 + 0.045 × Marketing) × (1 + 0.035 × Hospitality), plus each guests ad's share of the seats, times a mood (a
random good or quiet hour ±30%, day ±10%, tick ±15%; no time-of-day curve). Idle, a floor runs 47-54% full
early and 65-73% late: never full. Each guests ad adds its own share (Flyers 12% of the seats, Billboard 18%,
TV Ad 25%), so only all of them together fill a late floor (98-99%). Each guest rolls a tier, the door filters
them, and they take a free seat; no seat, turned away. The tick's rate = Σ seated spend × level factor,
doubled in a gem rush. The luck is a pure function of (casino state, seed, tick); the seed is
FNV-1a of the player id salted with a server-only secret (`PNX_LUCK_SALT`, else the session secret), so the good
hours can't be worked out from a player id. Income between two moments is reproducible and **additive** (a tick
earns whole 1/10,000 coins, part of a tick floor(units × elapsed / tick); tested). Accrual splits where a rush
or any campaign ends; builds finishing and rule changes accrue up to that moment first. `TycoonState.floor`
carries the tick's seated guests, its rate, what each tier brings (`income`, bonuses and a rush in):
Σ income = perHour, to the cent. Visitors of a casino get only who is on the floor
(visitors, seats, turned away), never the owner's income.

**Expected income** (`expectedPerHour`, `floor.expectedPerHour`) is the same model with fractional tier counts
and the moods averaged out: campaign previews (`campaignGain`), the rush price, mission rewards and the rules
panel read it (or the full floor), never a lucky tick. `cage.perHour` = `floor.perHour`, the current tick's
rate. Building or levelling anything never lowers expected income, under any rules and any mix of ads (a test
walks every build step of 54 stages × the rules × 7 ad mixes).

| stage (every game at the level) | expected/h | seated T/R/H/W |
|---|---|---|
| new casino (Backroom L1) | 187 | 100/0/0/0% |
| Main Floor L1 / L5 | 462 / 1,236 | 80/20/0/0% |
| Table Pit L1 / L5 | 774 / 1,959 | 75/24/1/0% |
| Slot Lounge L1 / L5 | 1,133 / 3,194 | 65/32/2/0% |
| High Limit L1 / L5 | 1,612 / 4,486 | 59/37/3/0.1% |
| Penthouse L1 / L5 | 2,010 / 5,583 | 37/52/11/0.1% at L5 |
| Rooftop L1 / max | 2,246 / 6,513 | 31/55/15/0.3% at max |

A maxed casino with its eight richer-guests specials earns about 162,000 coins a day idle (136,000 without any
special, 182,000 with all twelve) and 189,000 with every seat full at the default rules (no specials); with every
special and every ad running about 281,000 (best rules). A day stays within 0.89-1.15 of the mean (±6-7% sd); an hour's 10th and 90th percentile are about
±25% from the median. The cage holds 9,000 coins at Cashier Cage 0 (a new casino's 7,500 starter coins leave
room, so it never reads "full" in the first minute), then 12,000 / 18,000 / 25,500 / 33,000 / 42,000; income
over the capacity is lost (and recorded as lost). Collect: `POST /api/tycoon/collect` (whole coins, a `'cage'`
row; parallel collects pay once).

**Upgrades for guests.** Marketing: +4.5% guests a level, stronger wealth ads (+10% a level). Hospitality:
+3.5% guests and prestige × 1.03 a level (`HOSPITALITY_LEVELS` names them):

| level | what | room | chips | build |
|---|---|---|---|---|
| 1 | Free drinks | Main Floor | 2,000 | 30 min |
| 2 | Snacks | Table Pit | 6,000 | 2 h |
| 3 | Buffet | Table Pit | 12,000 | 4 h |
| 4 | Live music | Slot Lounge | 18,000 | 5 h |
| 5 | Fine dining | High Limit Room | 25,000 | 6 h |
| 6 | Cocktail bar | High Limit Room | 32,500 | 7 h |
| 7 | Champagne | Penthouse | 40,000 | 8 h |
| 8 | Private chef | Penthouse | 48,000 | 9 h |

Richer guests mostly come from the richer-guests specials (decorations, above). The build cards list every open tier's share
now → next (▲ green, ▼ red) and the next tier still to open with the share it will have.

**House rules** (`POST /api/tycoon/rules`, `RulesBody`: `door`; typed strictly, anything else a
400). The door rule unlocks with the Slot Lounge; a new casino sees none (`house.unlocked` empty), and only the owner's reads
carry `house`.

| rule | unlocks with | what it does | costs |
|---|---|---|---|
| `door: 'limit'` | Slot Lounge | Tourists take at most a third of the seats; prestige × 1.15 | Tourists turned away on a quiet floor |
| `door: 'closed'` | Slot Lounge | no Tourists; prestige × 1.35 | a floor that is far from full |

Expected change against the default rules (idle / with the Flyers / with every ad): the limit -2% to -22% at the
Lounge, about even idle and +6-7% with every ad from High Limit up; no Tourists -17% to -52% idle, +4% to +24%
with every ad from High Limit up. So the Lounge runs the open door, High Limit the limit, and a casino running
every ad from High Limit up closes the door. A locked rule is a 403; a change is allowed ten minutes after the last
(`RULES_COOLDOWN_MS`, a 429 before; guarded on `rules_at`); the same rules again change nothing.

**History** (`GET /api/tycoon/history?range=24h|3d`, `HistoryResponse`). Every persisted accrual adds its hour
pieces to `casino_history` (player, hour: guest-hours per tier, ms covered, income before the cage cap, lost;
insert … on conflict add); a read adds the stretch since (replayed from the later of the last accrual and the
range's start, the cage before it filled in one quick pass); empty hours are zeros. Rows older than four days
are pruned on write.

**Ad campaigns** (`POST /api/tycoon/campaign`, chips). Different kinds run side by side
(`casino_profiles.campaigns`, one entry per kind, a JSON list read leniently; the old `campaign` columns keep
the first one ending), the same kind again extends its queue (×1.5 per run still queued, a week at most). Price:
hours of the floor's full income at the default rules (at least 100 chips).

| campaign | goal | runs | needs | effect | price (h) | at max |
|---|---|---|---|---|---|---|
| Flyers | guests | 2 h | – | +12% of the seats in guests | 0.17 | 1,300 |
| Billboard | guests | 8 h | Marketing 2 | +18% | 0.75 | 5,600 |
| TV Ad | guests | 24 h | Marketing 4 | +25% | 2.8 | 20,900 |
| VIP Invitations | wealth | 8 h | High Limit, Marketing 1 | prestige × 1.45 (+10% a Marketing level): High Rollers, and with Marketing Whales | 0.5 | 3,700 |
| Private Jet | wealth | 12 h | High Limit, Marketing 3 | Whale odds × 4, prestige × 1.15 (+10% a Marketing level) | 1.0 | 7,500 |

Coins back × RTP 0.97 ÷ chips, run on its own, collected every two hours at the rules that suit it (sim "Ad
return"): Flyers ×1.3-1.4 (×0.9 on a brand-new five-seat floor), Billboard ×1.4-1.9, TV Ad ×1.5-1.8, VIP
Invitations ×1.2-1.4 at High Limit and ×1.6 at the Penthouse, Private Jet ×0.4-0.8 at High Limit and ×0.9-1.3
at the Penthouse. Guests ads are the pick until the Penthouse, wealth ads at the top; on a floor the guests ads
keep full a wealth ad beats one more guests ad, and one more guests ad on a floor the others fill doesn't pay
(tested). On a casual three-sessions-a-day schedule the long ones lose to a full cage. The previews
(`campaignGain`) show each run's extra guests (or High Rollers and Whales), the tier counts without → with it,
the coins over the run and what collecting every four hours keeps with the player's cage (with how soon the
cage fills). A rush is priced from the full floor under every rule and wealth ad the casino can run, so a rush
with every ad and rule pays at most 0.67× converting at max (tested over every stage, ad mix and rule).
Campaigns stay chips: paid in coins they would be a coin-in, coin-out loop with no RTP in between at
×1.2-1.9, and the campaign sink (the regular spends ~730,000 chips on ads in the sim, the whale ~1.3 million,
against a 1.46 million catalog) would leave the chip economy.

### Chips in and out

- In: round payouts (solo and live, every win, stake included). The rakeback is coins now (below).
- Out: building (about 1,956,000 chips for everything, the Rooftop 450,000 of it), selling up (`legacy:sale`, the chips that don't fit in the suitcase), ad campaigns, decorations (the
  twelve specials 162,000 together), and losing bets.
  Builds cost chips only (`Cost.coins` is always 0) and take time: seconds for the first ones (Limbo 10 s,
  Wheel 45 s, the starters' level 2 two minutes), 25 minutes for the Main Floor, level-ups from minutes early
  to hours late (level 4 at least an hour, level 5 at least three; at most 9 hours per construction). A
  construction applies when its timer runs out, on the next read or action.

### Rakeback (`shared/rakeback.ts`, `backend/internal/app/rakeback.go`)

Every **settled** stake pays `RAKEBACK` = 1% of itself as **coins into a cage** (`rakebackOf`:
`payFor(stake, 0.01)`, rounded down to 0.0001; a stake that rounds to 0 pays nothing). It goes into one of two
pots on `casino_profiles`, next to the guest income and **never capped** by the cage capacity (rakeback is never
lost to a full cage; the cage-full state and "Full in" read only the guest income):

- In your own casino (no `host`, or the host is you): your `cage_rakeback` pot ("Rakeback" in the jar).
- In someone else's casino (a solo round or step round with a `host` that has the game built, a seat taken as
  a visitor): **the host's** `cage_visitors` pot ("From visitors"); you get none. Any casino counts, there is no
  friends list. A host whose casino is gone by settle time falls back to you (never an error at settle).

It is paid in the transaction that settles the stake (`payRakeback`, one guarded `+ ?` update on the pot, no coin
or chip move and no ledger row yet): a solo round with its stake and payout, a step round (Gem Dig, Card Climb)
when it settles (cash-out, bust or the abandoned sweep's cash-out, never at start; the host is stored on
`step_rounds.host` when the round starts), a live-table hand in `settleWagers` on the settled wagers (the seat's
host). Refunds pay none: a refunded step round, an aborted or swept table stake, and a partial claim that turns
into a refund. Responses carry the player's pot after (`rakeback` and `rakebackPot` on solo and step responses,
`rakebackPot` on the table's `balance` message), so the jar updates as the round is shown.

Collect (`collectCage`) takes the guest income (whole coins, ledger category `'cage'`) and both pots in full
(category `'rakeback'`) in one transaction; one update zeroes the pots guarded on the values it read (and on
`cage_at`), so parallel collects pay once, and a collect works with an empty cage when a pot isn't. The jar
shows cage + pots, and the cage details one line per non-empty pot; they go away on collect.

Live: once a visitor's unit commits (`coins.afterCommit`), the host's floor socket gets
`{ t: 'rakeback', amount, pot, from, game }` on the owner's own tabs (display only: no money moves through the
socket; the next read is the truth). The floor shows "+N" over the machine and the jar's "From visitors" line
grows. The welcome-back card shows what visitors' bets added while away (`welcome.visitorCoins`: the visitors
pot now minus the pot in the last-seen snapshot, floored at 0).

Effective return: every game's RTP in chips, plus 1% of every stake in coins at home (none when playing in
someone else's casino, whose owner gets it). The RTP badges and the `<game>-rtp.ts` scripts show the game's own
RTP; the rules dialog adds "plus 1% of every bet back in your cage as coins". Because a stake paid with chips
earns coin rakeback too, betting chips turns them into coins at 1% of the turnover: a chip lost to the edge
buys 1 / (100 × edge) coins (blackjack's 0.4% edge: 2.5 coins per chip lost; 3%: about 0.33). Coins only bet,
so this feeds back into chips, but on games whose RTP is 99% or more the coin-and-chip loop pays more than it
costs in expectation. If that matters, pay the rakeback only on a stake's coin part.

### The Rooftop

The seventh room (`rooftop`, after the Penthouse: 150,000 chips, nine hours), an open-air terrace behind the Table
Pit with its door in the Penthouse wall. It has three slots (Piggy Riot, Supernova 7s, Kraken Ways), pool-side
decorations (levels 31-33) and two specials: the DJ Booth (spend +3.5%, 90,000 chips, level 32) and the Ferris
Wheel (prestige +0.4, 120,000 chips, level 34). A casino that had furnished the tiles of the new door gets them
cleared on its next read (`clearDoorways`: a game to the nearest free spot, a decoration into storage).

Its slots pay more than the older ones (97% to 98.5%):

- **Piggy Riot** (98.0%, high): 243 ways. Every coin has a 1 in 96 chance to burst its pig into a hold & spin (Boom,
  Grow, Greed or any mix). Jackpots 10/25/100/1,000× bet, capped at 10,000×. Buys: 72×, 74×, 72×, all three 420×.
- **Supernova 7s** (98.0%, medium): a three-reel, one-line stepper; every stop and wedge is equally likely. ×2-×10 wild
  Novas multiply each other and nudge in (20%, always in Nova Spins). Aftershock holds two reels and respins the third.
  BONUS on reel 3 (1 in 126) spins a three-ring wheel up to 1,000×; five Novas in the seven Nova Spins add a Meltdown pull.
  Buys: wheel 35× (97.6%), Nova Spins 81× (98.0%), cap 10,000×.
- **Kraken Ways** (98.0%, high): six reels of 2-7 symbols under a sliding top reel (64 to 117,649 ways), tumbles with a
  rising multiplier, and Slam, Ink and Grab at random. 4+ scatters start The Deep: the multiplier never resets and each
  tumble sinks past depth marks with lasting perks, to a last all-ways spin at the Trench. Buys: 162× and 356×, cap 20,000×.

### Fire in the Hole

Rebuilt (rules and art): it returned 97% on paper, but only a fifth of that on normal spins. Now about 98% on spins and
both buys, two thirds of it from normal spins (gems 35%, gold in the rock 30%, bonus 33%); medium volatility. A 6-column
shaft with 3 of 6 rows open: 5+ touching gems pay, dynamite blasts and opens rows, every row hides coins, every drop raises
the multiplier. A spin pays 30% of the time and gives the bet back 1 in 7. A full six-row dig comes 1 in 440 and averages
53× the bet; the bonus (3+ lanterns, the Glitterdeep) comes 1 in 157 and averages 53×. Buys: Full dig 57×, the Glitterdeep
36×. Cap 5,000×. `bun scripts/fireinthehole-rtp.ts` prints all of it.

### The World Tour (`shared/legacy.ts`, `backend/internal/app/legacy.go`)

Prestige. When **everything** is built (`progressOf` = 1, nothing under construction) the owner can sell the
casino and open one in another city. The building starts over from the Backroom; every city deals other rules.

| city | opens after | house style | starters |
|---|---|---|---|
| Polynux City | – | as at home | Pegfall, Spiñata |
| Neon Harbour | 1 finished | slots +2 seats, every other game -1 (at least 1) | Supernova 7s, Kraken Ways |
| Las Dunas | 1 | crowd × 0.66, spend × 1.2, every tier from day one, Whale odds × 4, Tourist odds × 0.4 | Blackjack, Roulette |
| Isla Fortuna | 1 | crowd × 1.32, prestige × 0.6, Hospitality counts double | Poly Masters, Gem Dig |
| Frostpeak | 1 | build time × 0.5, prices × 1.1, spend × 1.3, cage × 0.7 | Card Climb, Wheel |
| Orbit One | 4 | spend × 1.6, Whale odds × 2, prices × 1.4, build time × 1.2 | Xeno Slot, Aethergates |

- **The ladder.** A city deals the games other places (`cityGames`, `ladderStep`): the game at place n costs, takes
  and unlocks what the home town's n-th game does. So every city has the same catalog value, XP and levels, in
  another order. Everything that prices or unlocks a game takes the casino's `legacy` (`nextCost`,
  `gameUnlockLevel`, `levelUnlocks`, `casinoValue`, `seatsOf`, `cageCapacity`); without it, it is the home town.
- **Modifiers** (`modsOf`): city × perks × reputation (+12% spend and -8% build time per distinct city finished).
  The visitor model reads them through `FloorView.legacy`. They never touch a game's odds or payouts.
- **The sale** (`POST /api/tycoon/legacy/reopen { city }`, one coin unit): the cage and the pots are paid out as
  coins; chips over the suitcase (100,000) are debited (`legacy:sale`); zones, games, upgrades, campaigns, rules
  and placements start over; free furniture is granted again room by room. Kept: coins, stars (the goals reached),
  cosmetics, golden skins, the gem builder, a running rush, and every bought or special decoration (in storage),
  plus the city's trophy (once per city, `grant_key = trophy:<city>`). A burst of sales sells once: the next one
  finds an unfinished casino.
- **Crowns**: 4 for a finished casino, +2 the first time in a city, +1 for owning every special, +1 per 500,000
  chips left behind (at most 3).
- **Perks** (`POST /api/tycoon/legacy/perk { perk }`, crowns, for good): Famous Name (+8% guests a rank), Black Book
  (+15% prestige), Old Foreman (-12% build time), Haggler (-6% prices), Deep Vault (cage +35% / +70% / ×2), Bigger
  Suitcase (250K / 500K / 1M chips), Loyal Regulars (guest tiers one room early), Crew on Speed Dial (the crew is
  there from the start), Old Blueprints (a new game opens at level 2 for the price of level 1). 44 crowns for all.
- **The leaderboard** counts casinos sold (`legacy.value`) on top of the one standing.
- **The rush cap.** The modifiers lift a full floor past what 200 gems (`RUSH_MAX_GEMS`) are worth, so a rush adds
  at most 40,000 coins an hour (`VISITOR_MODEL.rushExtra`): never a cheaper way to coins than converting (tested for
  every city with every perk).

Pace (sim, seed 7, `bun scripts/tycoon-sim.ts 80 7 0 <city> <perks> <cities done>`): the first casino takes 31 / 22 /
15 days (casual / regular / whale), the next about two thirds of that with the first crowns spent.

### Builders

One construction runs per builder. A casino starts with one and can add two more, each bought once and in
any order, so at most three (`MAX_BUILDERS`, `builderCount`):

- **Construction Crew** (an upgrade, chips): one level, 40,000 chips and 4 hours, opens with the Slot
  Lounge. It is the mid-game goal: more than the Lounge (35,000), less than the High Limit Room (70,000). It
  takes a builder while it is built, and adds one the moment it is done (`upgrades.crew = 1`).
- **Gem builder** (`builder`, 60 gems): bought any time, also before the Crew.

`casino_profiles.builders` stores 1, or 2 with the gem builder hired; the Crew's builder is added on read
(`TycoonState.builders` is the total, `TycoonState.gemBuilder` says whether the gem one is hired). The gem
purchase checks the gem builder itself, never the total, so the Crew can't use it up and it can't be bought
twice; a second purchase that settles anyway (left pending from before) is refunded.

### Daily missions (`shared/missions.ts`, `backend/internal/app/missions.go`)

Three missions a player per Amsterdam day, drawn on the day's first read or event: one to play (20 rounds,
3 slot wins, a 5× win, 5 live-table hands), one for the casino (collect the cage twice, start a build, run a
campaign), and one more of anything left, a visit included (3 rounds at someone else's casino). A mission
the casino can't do isn't drawn (no live table built, nothing left to build, a week of ads queued, no other
casino). A 5× win is one bet paying 5× (or more) itself: one Pegfall ball, one Magic Hands hand, one roulette
spot, one blackjack hand or side bet, a baccarat spot, the pair plus or AA bonus; a single-bet game, the round.
Now and then the play mission is a hard one: win 25×, 50×, 75× or 100× your bet (1.5 / 2 / 2.5 / 3 hours of
income), counted the same way against what that bet cost (a bought bonus against its buy price, so a 100× bonus
on a 100× buy is 1×). They are drawn by weight (0.15 / 0.12 / 0.1 / 0.08 against 1 for the others), at most one a
day: about one day in six has one. Rewards are
**coins**, fixed when the day's missions are drawn: 0.5-1 hour of the casino's full guest income each (the hard ones 1.5-3)
(`missionReward`: hours of `fullIncomePerHour`, every seat taken at the default rules, at least 3,500 coins an
hour, so a new casino gets 1,750-3,500 a mission and about 9,000 for the first day), plus 0.75 hours for
clearing all three (the bonus). The floor was 1,500 before the visitor tiers: a young floor is half empty now,
so the missions carry the first days. Coins, so they are bet before they become chips.

- Progress counts the real events, in the same transaction as the event: a settled round (solo, step and
  live table rounds, each counted once when it settles; a visit counts when a solo round settles or a step
  round starts at the host, and when a hand settles at a live table the player sat down at as a visitor), a
  collect that paid, a build started, a campaign run. It is capped at the target and stops once claimed.
  Rounds count whatever paid the stake (coins or chips): missions reward play, so a chip-only player
  can still earn a few hundred coins a day this way. That and ad campaigns (chips for more guests, bounded
  by the floor's seats and the cage) are the only paths from chips to coins; missions are bounded by three
  and a bonus a day.
- `daily_missions` holds one row per player, day and mission (`bonus` included, primary key = the draw
  guard). `POST /api/tycoon/mission { id }` flips `claimed_at` from null, guarded by `progress >= target`,
  and credits the coins (category `'mission'`) in the same coin transaction, so a burst of claims pays once.
  The stats page lists them as a coin flow next to the cage and converts (`FLOW_CATEGORIES`).
  A mission claim moves the bonus one step. Missions of a past day can't be claimed.

### While you were away

Every read of the owner's casino stores when it happened and a snapshot (zones, build, running constructions,
campaign, rush, house rules, coins in the cage) in `casino_profiles.last_seen_at` / `last_seen`. The first read
after the app opens or the tab comes back (`GET /api/tycoon?welcome=1`) that is ten minutes or more after the
last one replays the floor from the snapshot tick by tick (the same seeded luck the cage ran on, split where each
construction finished) and returns `welcome`: coins the cage gained, guest income a full cage turned away,
constructions that finished, the campaign that ended, the visitors now, the hours while away (`hours`, the
history's whole hours, at most the last three days) and the whales that came by (`notable`: the eight biggest
spenders, oldest first). The page reads every four minutes while visible, so a player
watching the floor is never "away". A plain read under a minute after the stored one skips the write only
while the snapshot still replays to now: same zones, build, constructions, campaign, rush and rules, and no
fewer coins in the cage. A collect, a rush or a campaign always stores a fresh one, so collected coins never show up
as "turned away".

### Gem items (`POST /api/tycoon/gems`)

Gems are scarce (10 a day at the hub), so they buy speed, priced on the dear side of the platform guide.
Gems never buy chips: chips are only won (the bound above), and the platform contract forbids selling star
levels for gems (the old chip pack is gone; a pack still pending from before v2 is refunded).

| item | gems | what |
|---|---|---|
| `skip` | 1-200, `ceil(0.71 × minutes^0.69)` (10 min: 4, 1 h: 12, 4 h: 32, 8 h: 51) | finish one construction now |
| `rush` | 5-200, `ceil(best full-floor income × 4 h / 1,000 × 1.25)` (every rule and wealth ad the casino can run, every special it owns as if placed) (a new casino: 5; maxed: 54, with every special owned 99) | high rollers: every guest spends double for 4 hours; priced from the floor with every seat taken at the richest mix any rules the casino has unlocked let in (not from the occupancy at purchase, which a campaign started next would raise, nor from the rules now, which can change after), so a rush with or without a campaign, under any rules, is never a cheaper way to coins than converting (at most 800 coins a gem) |
| `builder` | 60 | a permanent extra builder (one more construction at once; once, next to the Crew) |
| `golden` | 30 | a golden skin for one built game (cosmetic) |
| `cosmetic` | 5-200 (target: the item key, `hat:crown`) | an avatar item or a premium zone skin (`shared/cosmetics.ts`; cosmetic only) |

Purchases follow the convert flow exactly: a `gem_purchases` row (`pending`, its own idempotency key) is
inserted in the same immediate transaction that checks the purchase against the casino, the hub spends,
and a separate guarded transaction flips it `pending → done` and delivers the item. One pending purchase
per player, item and target (a partial unique index), so a double tap gets a 409. The failure rules are
the convert's (`spendNeverLanded`); a stale pending row is retried with its key on the player's next
purchase and by the ten-minute sweep. A purchase with nothing left to deliver (a skip that finished on its
own, a builder or cosmetic owned already) goes `done → refund_due`; the hub refund flips it `refunded`, and
the sweep retries a refund that didn't get an answer. A refund the hub refuses (refunded already, past its
24 h window) becomes `refund_failed` and is logged for a person. Dev-login players can't buy anything (403). Without gems the
casino is fully playable; gems only make it faster.

Gems against progress (converted at 1,000 coins a gem, then won at RTP ≈ 0.97): a new account's 50
starting gems ≈ 48,500 chips = 2.5% of the catalog (a nice early boost, not a skip); a day's 10 gems ≈ 9,700
chips ≈ 10% of a regular player's mid-game day (about 95,000 chips won a day on days 5-11).

### Cosmetics (`shared/cosmetics.ts`)

Avatar items (hats, outfits, accessories) and zone skins never change odds, income, seats or the casino
value. The avatar's own look is free: hair style, hair colour and skin tone (each slot defaults to `auto`,
what the player's name gives). A few hats, outfits and accessories are free (the defaults among them). The
others cost gems (5-50; premium Crown 90, Gold Suit 100, Diamond Suit 200) or, the mid and late game
pieces, chips: Fedora 40,000, Velvet Blazer 120,000, Ice Chain 250,000, Royal Robe 600,000 and Golden
Laurel 750,000 (a maxed casino wins 100-200k chips a day, so the dearest are days of winnings: an end-game sink). Zone skins: every room's own colours are free on any room
(`BASIC_SKINS`: Oak Floor, Ruby, Emerald, Violet and Sapphire Carpet, Ivory Marble); Art Deco, Tropical and Wild West cost chips (2,400 /
4,800 / 7,200), Ice Palace 35,000 (mid game), Vegas Gold 150,000 and Cosmic 500,000 (late and end game);
Royal, Midnight and Jade Temple gems (40 / 60 / 150). A chip buy is a chip sink. Owning every cosmetic sold
for chips is a star goal (`all-cosmetics`; gem-only ones never count). Bought once, owned for good; equipping is free (a skin goes on any owned zone). Chip buys are one
coin unit: the `casino_cosmetics` insert (primary key = the double-buy guard) and the chip debit;
gem buys use the gem flow
(item `cosmetic`). Visitors see the owner's look and zone skins; nobody sees what anyone owns.

### Pace (simulation, seed 7)

Casual: the cage only, no gems, three short sessions a day. Regular: converts its 50 starting gems at once,
saves its daily 10 for the gem builder, then converts them; four sessions. Whale: buys ~100 gems a day on top
of the daily 10, buys the gem builder, skips anything with more than 30 minutes left, rushes, converts the
rest; seven sessions. All save for the Construction Crew once the Lounge is open, bet their coins at RTP 0.97
with dice-like variance, re-bet a share of spare chips and, at each session start, buy every campaign not yet
running that returns a fifth over its price on top of the others (against their own collect times, each side
at the rules that suit it), then run the rules that earn the most until their next session (the casual player
once a day). The sim credits each ad with what the cage would have lacked without that one ad. Daily
missions: casual two a day, regular and whale all three and the bonus. Day each milestone was reached
(`bun scripts/tycoon-sim.ts`):

| profile | 8 builds | main | pit | lounge | crew | high limit | penthouse | 50% | 90% | max |
|---|---|---|---|---|---|---|---|---|---|---|
| casual | 0 | 0.5 | 3.5 | 6.5 | 9.5 | 17.3 | 22.3 | 13.5 | 27.5 | 30.9 |
| regular | 0 | 0.5 | 0.8 | 0.9 | 6.5 | 11.9 | 16.3 | 9.5 | 20.3 | 22.3 |
| whale | 0 | 0.4 | 1.3 | 2.3 | 3.6 | 6.9 | 10.3 | 4.5 | 13.3 | 14.7 |

Means over seeds 1-24, measured before the Rooftop: before this work (HEAD) → with the casino level, floor space and the first specials →
now, without the Decor upgrade:

| | casual | regular | whale |
|---|---|---|---|
| days to max | 26.3 → 26.9 → 26.8 | 18.6 → 18.6 → 19.0 | 12.7 → 12.9 → 13.0 |

The casino level reaches 5 in the first session, 10-12 around the Table Pit, 16-18 around the Lounge, 25-26
around the High Limit Room and 30 at max. Games of a later room may unlock a little before their room opens and
get built in an earlier one. Specials bought on seed 7 (casual / regular / whale): the Red Carpet on day 2.3 /
1.3 / 0.8, the VIP Booth 4.3 / 2.3 / 1.4, the Diamond Display 8.9 / 4.9 / 2.8, the Golden Slot Machine 13.3 /
8.3 / 4.3, the Showcase Car 15.9 / 10.3 / 5.9, the Aquarium 17.3 / 13.8 / 7.4, the Ice Sculpture 18.9 / 14.3 /
9.4, the Grand Fountain 22.9 / 15.5 / 11.4, and of the spend ones the Golden Statue, the Jackpot Sign and the
Grand Piano (18.5 / 12.5 / 9.5); nobody buys the Champagne Bar before max (it pays back in 420 h).

Day each star goal came (seed 7; the sim counts a built game as played and buys no cosmetics, and nobody
buys the Champagne Bar). The level goals spread over the climb, building and maxing every game come at its end, and the
World Tour's two after it (the first sale at max, three cities at roughly two to three times that):

| profile | level 10 | 20 | 30 | every game built / played | every game maxed |
|---|---|---|---|---|---|
| casual | 1.9 | 9.3 | 26.9 | 28.5 | 30.9 |
| regular | 0.8 | 5.8 | 19.8 | 20.5 | 22.3 |
| whale | 0.6 | 3.3 | 12.3 | 13.4 | 14.7 |

Payback of single steps (chips ÷ expected coins an hour gained, at the stage they are bought; sim "Payback"):
Limbo 11 h, Roulette 17 h; Hospitality 81-279 h; Marketing 176-340 h; game levels 3→4 and 4→5 320-672 h
(before the rework a level 4→5 took ~1,000 h); the specials 179-652 h where they unlock; zones are gateways (the
Lounge and the Penthouse ~2,300-2,700 h on their own).

The first session lands 7-12 builds (a casual player's 15 minutes: 7-9, the Main Floor among them), all under
half an hour: the starter coins (7,500), the first day's missions (~9,000) and cheap first steps. Then it slows:
the median build takes 20-70 minutes in week one, two to seven hours in week two, four to eight in week three.

**The first hour and day.** A new player who plays the first hour through (Main Floor first, then the
quickest step it can pay) has 10 builds by minute 36: the Main Floor (25 minutes, 3,600 chips), Limbo,
Wheel, both starters to level 2-3, Cage and Marketing 1. After that the cage brings 500-800 coins an hour
and the next steps cost 580-2,400 chips, so the rest of that hour is play and saving (the next goal, Hospitality 1
or a Main Floor game, is an evening's cage). From the second session on every session pays for 1-4 builds
(Main Floor games at 1,500-2,000 chips, 5-14 minutes). The polish pass made three changes for that: the
missions' floor went from 800 to 1,500 coins an hour (the first day's three missions and bonus pay ~3,750
instead of ~2,000, so a casual player opens the Main Floor on day 0 instead of day 1); visitors now come
by a game's seats (0.32 per level-1 seat instead of 0.9 per game) and Limbo and the Wheel earn a third more
(the Penthouse's two games a sixth less, so a full floor stayed at ~179,000 a day), because before it a new
Wheel, Roulette or card table drew too few visitors for its seats and *lowered* the cage's income (Wheel
-15 an hour, Roulette -5, Blackjack -1). With the visitor tiers the crowd comes for the seats themselves, so
every seat a build adds draws its share, and no build step lowers expected income (tested).

A casual player is held back by build steps late and by chips in the middle: with three short sessions a
day every long step costs them about half a day whatever its timer (anything from 5 to 10 hours finishes
overnight or by the evening session), while the Lounge-to-High-Limit stretch is spent saving. The Crew's
second builder (day ~9) doubles what they get done per session; it is priced so saving for it is a real
goal (about two days of a casual mid-game). The regular is closer to chip-bound, so the late prices and its
converted gems show more there.

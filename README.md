# Polynux Casino

The casino app of the Polynux platform: slots, roulette, originals and multiplayer live tables
(blackjack, baccarat, casino hold'em, three card poker) on a play-money coin balance.
It plugs into the hub (`polymarketcore`) through `docs/platform-contract.md`: players arrive with a
launch token, gems are spent at the hub to buy coins, and the star level is reported back.

Stack: a Nuxt 4 single-page app (Tailwind v4, shadcn-vue, Pixi) built with Bun, and one Go binary that serves it,
the API and the live tables' WebSockets, with SQLite.

## Setup

Needs Bun 1.4 and Go 1.26.

```sh
bun install
cp .env.example .env          # then set NUXT_SESSION_PASSWORD to 32+ random characters
bun run dev                   # http://localhost:3200 (creates and migrates ./data/casino.sqlite)
```

| | |
|---|---|
| Casino | `http://localhost:3200` |
| Hub | `http://localhost:3100` (`CORE_URL`) |
| Database | `./data/casino.sqlite` (`DATABASE_PATH`), WAL mode |
| Health | `GET /healthz` |

## Playing without the hub

With `PNX_DEV_LOGIN=true` (never in production) a signed-out visitor gets a sign-in screen with a dev
login, or go straight to `http://localhost:3200/api/dev/login?name=Alice`. Dev players are local only: no
gems, no convert, no star reports. Their coins come from the cage of their own casino.

## Connecting to the hub

1. Run the hub on port 3100 and seed it (`bun run db:seed` there). The seed registers app `casino` with
   key `pnx_dev_casino_key_change_me`, the default `PNX_APP_KEY` here.
2. Start the casino. On boot it pushes its manifest (`PUT /api/v1/manifest`); the log says
   `hub accepted the manifest`. If the hub is down it retries every minute and the casino keeps working.
3. Open `http://localhost:3100/play/casino` (signed in at the hub): the hub frames the casino with a
   launch token. Visiting `http://localhost:3200` directly without a session redirects through
   `{CORE_URL}/connect`.

## Commands

| | |
|---|---|
| `bun run dev` | The Go server on port 3200 with the Nuxt dev server (hot reload) behind it on 3201 |
| `bun run build` | The client (`.output/public`) and the server (`.output/casino`) |
| `bun run start` | Serve the build on port 3000 |
| `bun run typecheck` | vue-tsc over app, shared, tests and scripts, and `go vet` |
| `bun run test` | vitest over the rules in `shared/`, then the server's Go tests |
| `bun run golden` | Regenerate what the Go rules are tested against, after a change in `shared/` |
| `cd backend && go run ./cmd/rtp -n 100000000 xenoslot '{}' '{"buy":true}'` | Return to player, hit rate and best win |
| `bun scripts/<game>-rtp.ts [rounds] [bet] [seed]` | The same with a breakdown per feature (slower) |

## Production

`docker build -t pnx-casino .` gives an image with one static binary and the built client. It listens on
`HOST=0.0.0.0`, `PORT=3000`, keeps the database at `/data/casino.sqlite` (mount a volume on `/data`) and applies pending
migrations on every start. It runs as uid 1000. Only the install steps reach the network; both builds run with
`--network=none` (fonts are self-hosted).
With `NODE_ENV=production` (set by the image) the dev login is off whatever `PNX_DEV_LOGIN` says, the
session cookie is always `Secure`, and the `.env.example` session password is refused. Set
`CORE_URL=https://core.avmg.nl`, `PNX_APP_ID`, `PNX_APP_KEY` (the key of the casino entry in the hub's `BOOTSTRAP_APPS`), `NUXT_SESSION_PASSWORD`,
`PNX_COOKIE_SAMESITE=lax`, `PNX_DEV_LOGIN=false` and `PUBLIC_URL`. See `.env.example`.

The live tables use WebSockets at `/api/tables/<slug>/ws` on the same port. The reverse proxy must pass
`Upgrade`/`Connection` headers through (and not time out idle sockets too eagerly; clients reconnect).
`PUBLIC_URL` must be the exact origin players load the casino from (`https://casino.avmg.nl`): a socket
whose `Origin` header differs is refused.

## Docs

- `docs/platform-contract.md`: the contract with the hub (shared with `polymarketcore`).
- `docs/casino-economy.md`: coins, convert, allowance, star levels.
- `docs/design.md`: theme and UI stack.
- `docs/frontend-handoff.md`: composables, API shapes and what the front-end pass builds.
- `CLAUDE.md`: architecture and conventions.

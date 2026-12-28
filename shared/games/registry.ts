import { TABLE_MAX_BET, TABLE_MIN_BET } from '../tables/chips'

/**
 * Every game the lobby lists. A game appears here only when it is complete:
 * rules in shared/ and in backend/internal/games (a live table: backend/internal/live)
 * and a client in app/components/games/. The server reads a copy of this list
 * (backend/internal/games/registry.json): run `bun run golden` after a change.
 */

export type GameKind = 'slot' | 'table' | 'original'

export interface GameInfo {
    slug: string
    name: string
    kind: GameKind
    tagline: string
    /** Cover art under public/. */
    cover: string
    /** Return to player, as a fraction (0.96 = 96%). */
    rtp: number
    volatility: 'low' | 'medium' | 'high'
    minBet: number
    maxBet: number
    /**
     * A multiplayer live table: played over /api/tables/<slug>/ws (seats,
     * shared rounds, escrow) instead of POST /api/games/<slug>/play. `minBet`
     * and `maxBet` are per betting spot.
     */
    live?: true
    /**
     * A multi-step round (Gem Dig, Card Climb): started with POST
     * /api/games/<slug>/start, advanced with /act and ended by a bust or
     * /cashout (backend/internal/games/steps.go) instead of one /play. `minBet` and
     * `maxBet` are the stake.
     */
    steps?: true
}

/**
 * Bets and payouts carry up to four decimals (payouts round down to 0.0001
 * coin), so a small bet loses nothing to rounding: dice 1.96× on 10 pays
 * 19.6. Bets start at 10 coins. The live tables keep their chip minimum.
 */
export const MIN_BET = 10
export const MAX_BET = 1_000_000

export const GAMES: readonly GameInfo[] = [
    {
        slug: 'spinata',
        name: 'Spiñata',
        kind: 'slot',
        tagline: '53 lines, piñata prizes and a wild multiplier that climbs to ×20 in free spins',
        cover: '/images/games/spinata.webp',
        rtp: 0.979,
        volatility: 'medium',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'trashpanda',
        name: 'Trash Panda Heist',
        kind: 'slot',
        tagline: '1,024 ways, sticky multiplier wilds and a Dumpster Dive pick game',
        cover: '/images/games/trashpanda.webp',
        rtp: 0.976,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'stickypaws',
        name: 'Sticky Paws',
        kind: 'slot',
        tagline: '6×5 cluster pays, paw prints that turn to gold and a flashlight that shows what they hide',
        cover: '/images/games/stickypaws.webp',
        rtp: 0.981,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'aethergates',
        name: 'Aethergates',
        kind: 'slot',
        tagline: '8 of a kind anywhere, tumbles and a multiplier meter that never resets in free spins',
        cover: '/images/games/aethergates.jpg',
        rtp: 0.978,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'emberportals',
        name: 'Ember Portals',
        kind: 'slot',
        tagline: 'Clusters on a 7×7 grid open portal wilds that grow, jump and merge',
        cover: '/images/games/emberportals.jpg',
        rtp: 0.978,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'xenoslot',
        name: 'Xeno Slot',
        kind: 'slot',
        tagline: '5 lines and a Hold & Win where UFOs collect every coin on the board',
        cover: '/images/games/xenoslot.jpg',
        rtp: 0.978,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'bookofshadows',
        name: 'Book of Shadows',
        kind: 'slot',
        tagline: 'Zigzag connections on a 5×6 grid and sticky wild columns in free spins',
        cover: '/images/games/bookofshadows.jpg',
        rtp: 0.977,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'fireinthehole',
        name: 'Fire in the Hole',
        kind: 'slot',
        tagline: 'Clusters of gems, dynamite that always goes off, and gold under every row you blast open',
        cover: '/images/games/fireinthehole.webp',
        rtp: 0.98,
        volatility: 'medium',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'candymadness',
        name: 'Candy Madness',
        kind: 'slot',
        tagline: 'Pops leave multipliers on a 7×7 board: win on them again and they count, then double',
        cover: '/images/games/candymadness.webp',
        rtp: 0.97,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'piggyriot',
        name: 'Piggy Riot',
        kind: 'slot',
        tagline: 'Feed three porcelain pigs until they burst: seven hold & spins, four jackpots and tantrums in between',
        cover: '/images/games/piggyriot.webp',
        rtp: 0.98,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'nova7s',
        name: 'Supernova 7s',
        kind: 'slot',
        tagline: 'Pull the lever: Novas that multiply each other, a three-ring wheel and a core that melts down',
        cover: '/images/games/nova7s.webp',
        rtp: 0.98,
        volatility: 'medium',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'krakenways',
        name: 'Kraken Ways',
        kind: 'slot',
        tagline: '117.649 ways in a diving bell, and the Kraken outside tears the reels open',
        cover: '/images/games/krakenways.webp',
        rtp: 0.98,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'roulette',
        name: 'Roulette',
        kind: 'table',
        tagline: 'Single-zero European wheel',
        cover: '/images/games/roulette.jpg',
        rtp: 0.973,
        volatility: 'low',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'blackjack',
        name: 'Blackjack',
        kind: 'table',
        tagline: 'Live table for five: 3:2 blackjack, insurance, splits and two side bets',
        cover: '/images/games/blackjack.svg',
        rtp: 0.996,
        volatility: 'low',
        minBet: TABLE_MIN_BET,
        maxBet: TABLE_MAX_BET,
        live: true
    },
    {
        slug: 'baccarat',
        name: 'Baccarat',
        kind: 'table',
        tagline: 'Live punto banco: back the Player, the Banker or a Tie, with the roads on the wall',
        cover: '/images/games/baccarat.svg',
        rtp: 0.989,
        volatility: 'low',
        minBet: TABLE_MIN_BET,
        maxBet: TABLE_MAX_BET,
        live: true
    },
    {
        slug: 'casino-holdem',
        name: "Casino Hold'em",
        kind: 'table',
        tagline: 'Live table: two cards and the flop, then call or fold against the dealer',
        cover: '/images/games/casino-holdem.svg',
        rtp: 0.978,
        volatility: 'medium',
        minBet: TABLE_MIN_BET,
        maxBet: TABLE_MAX_BET,
        live: true
    },
    {
        slug: 'three-card-poker',
        name: 'Three Card Poker',
        kind: 'table',
        tagline: 'Live table: three cards each, play or fold, Pair Plus pays up to 40 to 1',
        cover: '/images/games/three-card-poker.svg',
        rtp: 0.975,
        volatility: 'medium',
        minBet: TABLE_MIN_BET,
        maxBet: TABLE_MAX_BET,
        live: true
    },
    {
        slug: 'dice',
        name: 'Dice',
        kind: 'original',
        tagline: 'Pick your odds, roll over or under',
        cover: '/images/games/dice.jpg',
        rtp: 0.98,
        volatility: 'low',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'limbo',
        name: 'Limbo',
        kind: 'original',
        tagline: 'Name a multiplier and hope the result clears it',
        cover: '/images/games/limbo.jpg',
        rtp: 0.98,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'polymasters',
        name: 'Poly Masters',
        kind: 'original',
        tagline: 'Fly through multipliers and rockets, then land on the island',
        cover: '/images/games/polymasters.jpg',
        rtp: 0.978,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'wheel',
        name: 'Wheel',
        kind: 'original',
        tagline: 'Pick a risk and spin for up to 5×',
        cover: '/images/games/wheel.jpg',
        rtp: 0.98,
        volatility: 'medium',
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'plinko',
        name: 'Pegfall',
        kind: 'original',
        tagline: 'Drop balls through the pegs and land on up to 1.000×',
        cover: '/images/games/plinko.svg',
        rtp: 0.975,
        volatility: 'medium',
        // Per ball.
        minBet: MIN_BET,
        maxBet: MAX_BET
    },
    {
        slug: 'mines',
        name: 'Gem Dig',
        kind: 'original',
        tagline: 'Dig for gems, dodge the bombs and cash out whenever you like',
        cover: '/images/games/mines.svg',
        rtp: 0.975,
        volatility: 'high',
        minBet: MIN_BET,
        maxBet: MAX_BET,
        steps: true
    },
    {
        slug: 'hilo',
        name: 'Card Climb',
        kind: 'original',
        tagline: 'Higher or lower? Every right call multiplies, cash out any time',
        cover: '/images/games/hilo.svg',
        rtp: 0.975,
        volatility: 'medium',
        minBet: MIN_BET,
        maxBet: MAX_BET,
        steps: true
    },
    {
        slug: 'magichands',
        name: 'Magic Hands',
        kind: 'original',
        tagline: 'Place hands on the grid and chase stacking multipliers',
        cover: '/images/games/magichands.jpg',
        rtp: 0.978,
        volatility: 'high',
        // Per hand.
        minBet: MIN_BET,
        maxBet: MAX_BET
    }
]

export const GAME_KINDS: readonly { kind: GameKind, label: string }[] = [
    { kind: 'slot', label: 'Slots' },
    { kind: 'table', label: 'Tables' },
    { kind: 'original', label: 'Originals' }
]

export function findGame(slug: string): GameInfo | undefined {
    return GAMES.find(game => game.slug === slug)
}

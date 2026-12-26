import type { Rng } from '../../rng'
import { costFor } from '../../money'

/**
 * Piggy Riot: 5×3 reels, 243 ways, three porcelain piggy banks on top of the frame.
 *
 * - Base game: 3+ matching symbols on touching reels from the left pay in every way they connect.
 *   Red, blue and gold coins fly into the pig of their colour. Every coin has a fixed chance
 *   (`PIG_BURST_CHANCE`) to burst that pig, whatever the pig looks like: how fat and cracked it is
 *   is decoration. When a pig bursts, each pig still whole panics and bursts too with
 *   `PIG_PANIC_CHANCE`.
 * - A burst starts one hold & spin with the powers of every pig that burst. Coins lock in place, three
 *   respins, every coin that lands resets them.
 *   Red, Boom: bombs multiply the coins around them, mega bombs the whole board.
 *   Blue, Grow: the board opens a fourth row, then a fifth and sixth as coins fill it; every new row drops a gift.
 *   Gold, Greed: piglets add up every coin on the board and stay (never each other), and gilding lifts coins a step up the ladder.
 *   Red and gold together put a fuse on the piglets: they blast their neighbours first, then collect.
 * - When the respins run out, every pig still whole can jump off the shelf (`PIG_ENCORE_CHANCE`): it bursts,
 *   spills coins, brings its power and three fresh respins.
 * - A spin with no win and no coin can annoy a pig (`PIG_TANTRUM_CHANCE`) into a tantrum that always ends in
 *   a win. Red cannonballs the first three, four or five reels into one giant symbol, blue blows every
 *   letter off the reels and premium symbols drop in, gold sends piglets down a row that leave wilds behind.
 * - Coins carry × bet values or the MINI, MINOR and MAJOR jackpots. Filling the whole board pays the GRAND.
 *
 * Every amount is a multiple of the bet; the server pays bet × win rounded down to 0.0001 coin. The whole
 * round is resolved in one call. Tuned with scripts/piggyriot-rtp.ts.
 */

export const PIG_COLS = 5
export const PIG_ROWS = 3
export const PIG_MAX_ROWS = 6
export const PIG_WAYS = 243
/** Hard cap on a round's total win, × bet. */
export const PIG_MAX_WIN = 10_000
export const PIG_RESPINS = 3

export type PigColor = 'red' | 'blue' | 'gold'
export const PIG_COLORS: readonly PigColor[] = ['red', 'blue', 'gold']

export type PigPaySymbol = 'mallet' | 'vault' | 'sack' | 'apple' | 'ace' | 'king' | 'queen' | 'jack'
export type PigSymbol = PigPaySymbol | 'wild' | PigColor

export const PIG_PAY_SYMBOLS: readonly PigPaySymbol[] = ['mallet', 'vault', 'sack', 'apple', 'ace', 'king', 'queen', 'jack']

/** What one way pays for 3, 4 and 5 reels, × bet. */
export const PIG_PAYS: Record<PigPaySymbol, readonly [number, number, number]> = {
    mallet: [0.8, 2.5, 10],
    vault: [0.5, 1.5, 5],
    sack: [0.4, 1, 3],
    apple: [0.3, 0.8, 2],
    ace: [0.15, 0.4, 1],
    king: [0.1, 0.3, 0.8],
    queen: [0.1, 0.2, 0.6],
    jack: [0.05, 0.15, 0.5]
}

const LETTERS: Record<string, PigSymbol> = {
    W: 'wild', M: 'mallet', V: 'vault', S: 'sack', C: 'apple', A: 'ace', K: 'king', Q: 'queen', J: 'jack', r: 'red', b: 'blue', g: 'gold'
}

/** The reels, top to bottom, looping. Wilds sit on the middle three; each colour has a coin on three reels. */
export const PIG_REELS: readonly (readonly PigSymbol[])[] = [
    'JSSKMVVAJCCAQAJQJQKASgKJCVASJQrQKQAKMMC',
    'CSVVCJQKQJrAJWMAKQVJCJQKbQSSAKSCCAQKAMM',
    'JQCASKQKJVAKQAKCCVVJWWKgQCJSASSAJQMMMKJb',
    'AQKJrJQMMQKVVQbQACCASSKJWSQWKAJKMJVVCCAJ',
    'MMMJKCCAVKJAKAKQSSSAQSJQKVVJQACCQKAJKgJ'
].map(strip => [...strip].map(letter => LETTERS[letter]!))

/** Chance that a coin bursts its pig when it drops in. The same for every coin, always. */
export const PIG_BURST_CHANCE: Record<PigColor, number> = { red: 1 / 96, blue: 1 / 96, gold: 1 / 96 }
/** Once a pig bursts: the chance that each pig still whole bursts from the shock. */
export const PIG_PANIC_CHANCE = 0.1

/** When the respins run out: the chance that each pig still whole jumps in and starts them again. */
export const PIG_ENCORE_CHANCE = 0.07
/** Coins an encore spills, its pig's own coin among them. */
export const PIG_ENCORE_COINS = 2

/** Chance of a tantrum on a paid spin that has no win and no coin. */
export const PIG_TANTRUM_CHANCE = 1 / 27
/** Red's cannonball: how many reels it squashes, and the giant symbol. */
const CANNON_REELS: readonly (readonly [3 | 4 | 5, number])[] = [[3, 945], [4, 53], [5, 2]]
const CANNON_SYMBOLS: readonly (readonly [PigPaySymbol, number])[] = [['jack', 22], ['queen', 21], ['king', 19], ['ace', 16], ['apple', 10], ['sack', 7], ['vault', 4], ['mallet', 1]]
/** What drops in after blue's huff and puff. */
const PUFF_SYMBOLS: readonly (readonly [PigPaySymbol, number])[] = [['apple', 38], ['sack', 30], ['vault', 20], ['mallet', 12]]
/** How many rows the piglets run down, on reels 2 to 4. */
const STAMPEDE_ROWS: readonly (readonly [1 | 2, number])[] = [[1, 94], [2, 6]]

export type PigJackpot = 'mini' | 'minor' | 'major' | 'grand'
/** Jackpots, × bet. */
export const PIG_JACKPOTS: Record<PigJackpot, number> = { mini: 10, minor: 25, major: 100, grand: 1000 }

export type PigBuy = PigColor | 'riot'
/** Feature prices, × bet. */
export const PIG_BUY_COST: Record<PigBuy, number> = { red: 72, blue: 74, gold: 72, riot: 420 }

/** The seven features, by the pigs in them. */
export type PigFeature = 'red' | 'blue' | 'gold' | 'red-blue' | 'red-gold' | 'blue-gold' | 'riot'

export type PigCoinKind = 'money' | 'mini' | 'minor' | 'major' | 'bomb' | 'mega' | 'piglet'

/** A coin on the hold & spin board. `row` 0 is the bottom row, so rows open upwards. */
export interface PigCoin {
    col: number
    row: number
    /** A bomb turns into a money coin once it has gone off. */
    kind: PigCoinKind
    /** × bet before `mult`. */
    value: number
    /** What bombs made of it. The coin pays value × mult. */
    mult: number
    /** Bombs and piglets with a fuse: what they multiply by. */
    blast?: number
}

export type PigHoldEvent =
    /** Row `row` opened and `gift` fell into it. */
    | { type: 'row', row: number, gift: PigCoin }
    /** The bomb at `at` went off: `hits` are the coins after it. */
    | { type: 'blast', at: PigCell, mult: number, mega: boolean, hits: PigCoin[] }
    /** The piglet at `at` added up every coin that is not a piglet: `piglet` is the piglet after it. */
    | { type: 'collect', at: PigCell, gain: number, piglet: PigCoin }
    /** Coins went a step up the ladder: `hits` are the coins after it. */
    | { type: 'gild', hits: PigCoin[] }
    /** The respins had run out and `pig` jumped in: `coins` spilled out of it (what they set off follows). */
    | { type: 'encore', pig: PigColor, coins: PigCoin[] }

export interface PigCell {
    col: number
    row: number
}

export interface PigHoldStep {
    /** The coins that landed, as they landed. */
    drops: PigCoin[]
    /** What they set off, in order. */
    events: PigHoldEvent[]
    /** Respins left after this one. */
    left: number
    /** Open rows after this respin. */
    rows: number
    /** The board's worth after this respin, × bet. */
    total: number
}

export interface PigHoldResult {
    feature: PigFeature
    pigs: PigColor[]
    /** Pigs that jumped in later, in order. */
    encores: PigColor[]
    /** The triggering coins, locked where they landed, then what spilled out of the pigs. */
    start: PigCoin[]
    /** Step 0 is what the start sets off (no respin); the rest are the respins. */
    steps: PigHoldStep[]
    /** The board at the end. */
    board: PigCoin[]
    /** The whole board was filled. */
    grand: boolean
    /** Board plus GRAND, × bet (before the round cap). */
    total: number
}

export interface PigWayWin {
    symbol: PigPaySymbol
    /** Reels connected, from the left. */
    count: number
    ways: number
    /** × bet, all ways together. */
    pay: number
    cells: PigCell[]
}

export interface PigFlyingCoin extends PigCell {
    color: PigColor
    /** This coin burst its pig. */
    burst: boolean
}

export interface PigTantrum {
    pig: PigColor
    /** The reels as they stopped; the result's `grid` is what the tantrum made of them. */
    before: PigSymbol[][]
    /** Red: the giant symbol and how many reels it covers, from the left. */
    giant?: { symbol: PigPaySymbol, reels: number }
    /** Blue and gold: the cells that changed. */
    cells?: PigCell[]
}

export interface PiggyRiotResult {
    buy: PigBuy | null
    /** grid[col][row], row 0 on top. */
    grid: PigSymbol[][]
    wins: PigWayWin[]
    /** The ways' total, × bet. */
    baseWin: number
    /** A hungry pig's tantrum; `grid` and `wins` are what it left. */
    tantrum: PigTantrum | null
    /** The coins that landed, reel by reel, top to bottom. */
    coins: PigFlyingCoin[]
    /** Pigs that burst from the shock of another. */
    panic: PigColor[]
    feature: PigFeature | null
    bonus: PigHoldResult | null
    /** Total win × bet, capped at PIG_MAX_WIN. */
    win: number
    capped: boolean
}

export interface PiggyRiotOptions {
    buy?: PigBuy
}

// --- hold & spin numbers ---------------------------------------------------------

/** Money coins, × bet, and their weights. The order is the gilding ladder; MINI, MINOR and MAJOR follow. */
export const PIG_COIN_VALUES: readonly (readonly [number, number])[] = [
    [1, 36], [2, 29], [3, 17], [4, 9], [5, 6], [8, 3]
]
/** Jackpot coins on the same weights. */
const JACKPOT_WEIGHTS = { mini: 2, minor: 0.5, major: 0.06 } as const
/** A new blue row's gift: jackpots come up more. */
const GIFT_JACKPOT_WEIGHTS = { mini: 22, minor: 5, major: 0.5 } as const
/** Coins on the board when the respins start, by pigs burst. */
export const PIG_START_COINS: Record<1 | 2 | 3, number> = { 1: 6, 2: 7, 3: 8 }
/** Chance per empty cell per respin that a coin lands. */
const LAND_CHANCE = 0.048
const LAND_CHANCE_BLUE = 0.052
/** Share of landing coins that are a power's own, while that pig is in the feature. */
const BOMB_SHARE = 0.2
const MEGA_SHARE = 0.03
const PIGLET_SHARE = 0.05
export const PIG_BOMB_MULTS: readonly (readonly [number, number])[] = [[2, 80], [3, 16], [5, 4]]
export const PIG_MEGA_MULT = 2
/** A piglet's fuse (red and gold together). */
export const PIG_FUSE_MULT = 2
/** Coins on the board that open rows five and six. Row four is open from the start. */
export const PIG_ROW_COINS: Record<5 | 6, number> = { 5: 11, 6: 17 }
/** After a respin that landed a coin: the chance of gilding, and how many coins it touches at most. */
export const PIG_GILD_CHANCE = 0.38
export const PIG_GILD_MAX = 3

type Weighted<T> = readonly (readonly [T, number])[]

function weighted<T>(rng: Rng, table: Weighted<T>): T {
    let total = 0
    for (const [, weight] of table) total += weight
    let roll = rng.next() * total
    for (const [value, weight] of table) {
        roll -= weight
        if (roll < 0) return value
    }
    return table[table.length - 1]![0]
}

type Face = readonly [PigCoinKind, number]
const faces = (jackpots: Record<'mini' | 'minor' | 'major', number>): Weighted<Face> => [
    ...PIG_COIN_VALUES.map(([value, weight]) => [['money', value] as const, weight] as const),
    ...(['mini', 'minor', 'major'] as const).map(kind => [[kind, PIG_JACKPOTS[kind]] as const, jackpots[kind]] as const)
]
const COIN_FACES = faces(JACKPOT_WEIGHTS)
const GIFT_FACES = faces(GIFT_JACKPOT_WEIGHTS)
/** Gilding goes up this ladder; MAJOR is the top. */
const LADDER: readonly Face[] = COIN_FACES.map(([face]) => face)

/** Strip float noise: every amount is kept to a millionth of the bet. */
const round6 = (value: number) => Math.round(value * 1e6) / 1e6

export function pigCoinWorth(coin: Pick<PigCoin, 'value' | 'mult'>): number {
    return round6(coin.value * coin.mult)
}

export function pigFeatureOf(pigs: readonly PigColor[]): PigFeature {
    return pigs.length === 3 ? 'riot' : PIG_COLORS.filter(color => pigs.includes(color)).join('-') as PigFeature
}

// --- options -----------------------------------------------------------------------

export function parsePiggyRiotOptions(options: Record<string, unknown>): PiggyRiotOptions {
    for (const key of Object.keys(options)) if (key !== 'buy') throw new RangeError(`Unknown option ${key}`)
    const buy = options.buy
    if (buy === undefined) return {}
    if (buy !== 'red' && buy !== 'blue' && buy !== 'gold' && buy !== 'riot') throw new RangeError('buy is red, blue, gold or riot')
    return { buy }
}

export function piggyriotStake(bet: number, options: PiggyRiotOptions): number {
    return options.buy ? costFor(bet, PIG_BUY_COST[options.buy]) : bet
}

// --- base game ----------------------------------------------------------------------

export function spinGrid(rng: Rng): PigSymbol[][] {
    return PIG_REELS.map((strip) => {
        const stop = Math.floor(rng.next() * strip.length)
        return Array.from({ length: PIG_ROWS }, (_, row) => strip[(stop + row) % strip.length]!)
    })
}

/** Ways wins: 3+ reels from the left holding the symbol or a wild; every combination pays. */
export function evaluateWays(grid: readonly (readonly PigSymbol[])[]): PigWayWin[] {
    const wins: PigWayWin[] = []
    for (const symbol of PIG_PAY_SYMBOLS) {
        let ways = 1
        let count = 0
        for (let col = 0; col < PIG_COLS; col++) {
            let hits = 0
            for (const cell of grid[col]!) if (cell === symbol || cell === 'wild') hits++
            if (!hits) break
            ways *= hits
            count++
        }
        if (count < 3) continue
        const cells: PigCell[] = []
        for (let col = 0; col < count; col++) {
            grid[col]!.forEach((cell, row) => {
                if (cell === symbol || cell === 'wild') cells.push({ col, row })
            })
        }
        wins.push({ symbol, count, ways, pay: round6(PIG_PAYS[symbol][count - 3]! * ways), cells })
    }
    return wins
}

function coinsOn(grid: readonly (readonly PigSymbol[])[]): PigFlyingCoin[] {
    const coins: PigFlyingCoin[] = []
    grid.forEach((cells, col) => cells.forEach((cell, row) => {
        if (cell === 'red' || cell === 'blue' || cell === 'gold') coins.push({ col, row, color: cell, burst: false })
    }))
    return coins
}

// --- hold & spin ---------------------------------------------------------------------

/** One hold & spin. `trigger` are the coins that landed with the burst, as bottom-up board cells. */
export function playHold(rng: Rng, pigs: readonly PigColor[], trigger: readonly PigCell[] = []): PigHoldResult {
    let red = pigs.includes('red')
    let blue = pigs.includes('blue')
    let gold = pigs.includes('gold')
    const inside = [...pigs]
    const encores: PigColor[] = []
    const board: (PigCoin | undefined)[] = new Array(PIG_COLS * PIG_MAX_ROWS)
    let rows = PIG_ROWS
    let count = 0

    const at = (cell: PigCell) => cell.row * PIG_COLS + cell.col
    const copy = (coin: PigCoin): PigCoin => ({ ...coin })
    const place = (coin: PigCoin) => {
        board[at(coin)] = coin
        count++
        return coin
    }
    const face = (cell: PigCell, table: Weighted<Face>): PigCoin => {
        const [kind, value] = weighted(rng, table)
        return { col: cell.col, row: cell.row, kind, value, mult: 1 }
    }
    const bomb = (cell: PigCell): PigCoin => ({ col: cell.col, row: cell.row, kind: 'bomb', value: weighted(rng, PIG_COIN_VALUES), mult: 1, blast: weighted(rng, PIG_BOMB_MULTS) })
    const mega = (cell: PigCell): PigCoin => ({ col: cell.col, row: cell.row, kind: 'mega', value: weighted(rng, PIG_COIN_VALUES), mult: 1, blast: PIG_MEGA_MULT })
    const piglet = (cell: PigCell): PigCoin => ({ col: cell.col, row: cell.row, kind: 'piglet', value: 0, mult: 1, ...(red ? { blast: PIG_FUSE_MULT } : {}) })

    const total = () => {
        let sum = 0
        for (const coin of board) if (coin) sum += coin.value * coin.mult
        return round6(sum)
    }

    /** What a drop does once everything has landed: bombs, then piglets, then rows, whose gifts go off in turn. */
    const resolve = (drops: PigCoin[]): PigHoldEvent[] => {
        const events: PigHoldEvent[] = []
        const blast = (coin: PigCoin, isMega: boolean) => {
            const hits: PigCoin[] = []
            for (const other of board) {
                if (!other || other === coin || other.value === 0) continue
                if (!isMega && (Math.abs(other.col - coin.col) > 1 || Math.abs(other.row - coin.row) > 1)) continue
                other.mult *= coin.blast!
                hits.push(copy(other))
            }
            events.push({ type: 'blast', at: { col: coin.col, row: coin.row }, mult: coin.blast!, mega: isMega, hits })
        }
        const setOff = (coins: PigCoin[]) => {
            for (const coin of coins) {
                if (coin.kind !== 'bomb' && coin.kind !== 'mega') continue
                blast(coin, coin.kind === 'mega')
                coin.kind = 'money'
                delete coin.blast
            }
            for (const coin of coins) {
                if (coin.kind !== 'piglet') continue
                if (coin.blast) blast(coin, false)
                let gain = 0
                for (const other of board) if (other && other.kind !== 'piglet') gain += other.value * other.mult
                gain = round6(gain)
                coin.value = gain
                events.push({ type: 'collect', at: { col: coin.col, row: coin.row }, gain, piglet: copy(coin) })
            }
        }
        setOff(drops)
        while (blue && rows < PIG_MAX_ROWS && count >= (rows === PIG_ROWS ? 0 : PIG_ROW_COINS[(rows + 1) as 5 | 6])) {
            const cell = { col: Math.floor(rng.next() * PIG_COLS), row: rows }
            rows++
            // The gift is the other pigs' power if they are here, else a coin with a shot at a jackpot.
            const gift = place(red && (!gold || rng.next() < 0.5) ? bomb(cell) : gold ? piglet(cell) : face(cell, GIFT_FACES))
            events.push({ type: 'row', row: cell.row, gift: copy(gift) })
            setOff([gift])
        }
        return events
    }

    // The coins that burst the pig stay; the pig spills the rest: each pig one coin of its own power.
    const start: PigCoin[] = []
    for (const cell of trigger) start.push(place(face(cell, COIN_FACES)))
    const empty: PigCell[] = []
    for (let row = 0; row < PIG_ROWS; row++) for (let col = 0; col < PIG_COLS; col++) if (!board[at({ col, row })]) empty.push({ col, row })
    const spill = () => empty.splice(Math.floor(rng.next() * empty.length), 1)[0]!
    if (red) start.push(place(bomb(spill())))
    if (gold) start.push(place(piglet(spill())))
    while (count < PIG_START_COINS[pigs.length as 1 | 2 | 3]) start.push(place(face(spill(), COIN_FACES)))
    const landed = start.map(copy)

    const steps: PigHoldStep[] = []
    const opening = resolve(start)
    steps.push({ drops: [], events: opening, left: PIG_RESPINS, rows, total: total() })

    let left = PIG_RESPINS
    while (left > 0 && count < rows * PIG_COLS && steps[steps.length - 1]!.total < PIG_MAX_WIN) {
        left--
        const chance = blue ? LAND_CHANCE_BLUE : LAND_CHANCE
        const drops: PigCoin[] = []
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < PIG_COLS; col++) {
                const cell = { col, row }
                if (board[at(cell)] || rng.next() >= chance) continue
                let roll = rng.next()
                let coin: PigCoin | null = null
                if (red) {
                    if (roll < MEGA_SHARE) coin = mega(cell)
                    else if (roll < MEGA_SHARE + BOMB_SHARE) coin = bomb(cell)
                    roll -= MEGA_SHARE + BOMB_SHARE
                }
                if (!coin && gold && roll < PIGLET_SHARE) coin = piglet(cell)
                drops.push(coin ?? face(cell, COIN_FACES))
            }
        }
        const shown = drops.map(copy)
        for (const coin of drops) place(coin)
        const events = drops.length ? resolve(drops) : []
        if (drops.length) {
            left = PIG_RESPINS
            if (gold && rng.next() < PIG_GILD_CHANCE) {
                const pool = board.filter((coin): coin is PigCoin => !!coin && coin.kind !== 'piglet' && coin.kind !== 'major')
                const hits: PigCoin[] = []
                const touches = 1 + Math.floor(rng.next() * PIG_GILD_MAX)
                while (pool.length && hits.length < touches) {
                    const [coin] = pool.splice(Math.floor(rng.next() * pool.length), 1)
                    const step = LADDER.findIndex(([kind, value]) => kind === coin!.kind && value === coin!.value)
                    const [kind, value] = LADDER[step + 1]!
                    coin!.kind = kind
                    coin!.value = value
                    hits.push(copy(coin!))
                }
                if (hits.length) events.push({ type: 'gild', hits })
            }
        }
        // Over? A pig that is still whole can jump in and start the respins again.
        if (left === 0) {
            const saviour = PIG_COLORS.find(color => !inside.includes(color) && rng.next() < PIG_ENCORE_CHANCE)
            if (saviour) {
                inside.push(saviour)
                encores.push(saviour)
                red ||= saviour === 'red'
                blue ||= saviour === 'blue'
                gold ||= saviour === 'gold'
                left = PIG_RESPINS
                const free: PigCell[] = []
                for (let row = 0; row < rows; row++) for (let col = 0; col < PIG_COLS; col++) if (!board[at({ col, row })]) free.push({ col, row })
                const spilled: PigCoin[] = []
                while (free.length && spilled.length < PIG_ENCORE_COINS) {
                    const cell = free.splice(Math.floor(rng.next() * free.length), 1)[0]!
                    const own = spilled.length === 0 && saviour !== 'blue'
                    spilled.push(place(own ? (saviour === 'red' ? bomb(cell) : piglet(cell)) : face(cell, COIN_FACES)))
                }
                events.push({ type: 'encore', pig: saviour, coins: spilled.map(copy) }, ...resolve(spilled))
            }
        }
        steps.push({ drops: shown, events, left, rows, total: total() })
    }

    const grand = count === rows * PIG_COLS
    return {
        feature: pigFeatureOf(pigs),
        pigs: PIG_COLORS.filter(color => pigs.includes(color)),
        encores,
        start: landed,
        steps,
        board: board.filter((coin): coin is PigCoin => !!coin),
        grand,
        total: round6(total() + (grand ? PIG_JACKPOTS.grand : 0))
    }
}

/** A hungry pig's tantrum on a dead spin. Always ends in a win. */
export function throwTantrum(rng: Rng, before: PigSymbol[][]): { grid: PigSymbol[][], tantrum: PigTantrum } {
    const pig = PIG_COLORS[Math.floor(rng.next() * PIG_COLORS.length)]!
    const grid = before.map(cells => [...cells])
    if (pig === 'red') {
        const giant = { reels: weighted(rng, CANNON_REELS), symbol: weighted(rng, CANNON_SYMBOLS) }
        for (let col = 0; col < giant.reels; col++) grid[col]!.fill(giant.symbol)
        return { grid, tantrum: { pig, before, giant } }
    }
    const cells: PigCell[] = []
    if (pig === 'blue') {
        before.forEach((symbols, col) => symbols.forEach((symbol, row) => {
            if (symbol === 'ace' || symbol === 'king' || symbol === 'queen' || symbol === 'jack') cells.push({ col, row })
        }))
        // Blow again until something connects; a grid that never does gets the piglets instead.
        for (let tries = 0; tries < 60; tries++) {
            for (const { col, row } of cells) grid[col]![row] = weighted(rng, PUFF_SYMBOLS)
            if (evaluateWays(grid).length) return { grid, tantrum: { pig, before, cells } }
        }
    }
    const rows = [0, 1, 2]
    const lanes = weighted(rng, STAMPEDE_ROWS)
    cells.length = 0
    before.forEach((symbols, col) => symbols.forEach((symbol, row) => {
        grid[col]![row] = symbol
    }))
    for (let lane = 0; lane < lanes; lane++) {
        const [row] = rows.splice(Math.floor(rng.next() * rows.length), 1)
        for (let col = 1; col <= 3; col++) {
            grid[col]![row!] = 'wild'
            cells.push({ col, row: row! })
        }
    }
    return { grid, tantrum: { pig: 'gold', before, cells } }
}

/** A round's total win × bet, held to the max win. */
export function capPiggyWin(raw: number): { win: number, capped: boolean } {
    return raw >= PIG_MAX_WIN ? { win: PIG_MAX_WIN, capped: true } : { win: raw, capped: false }
}

/** One round: spin, pay the ways, feed the pigs, and when one bursts its hold & spin. A buy bursts the bought pigs for sure. */
export function playPiggyRiot(rng: Rng, options: PiggyRiotOptions = {}): PiggyRiotResult {
    const buy = options.buy ?? null
    const bought: readonly PigColor[] = buy === 'riot' ? PIG_COLORS : buy ? [buy] : []
    let grid = spinGrid(rng)
    // A bought pig needs a coin to burst it: missing ones replace a symbol that is not a coin.
    for (const color of bought) {
        if (grid.some(cells => cells.includes(color))) continue
        const free: PigCell[] = []
        grid.forEach((cells, col) => cells.forEach((cell, row) => {
            if (cell !== 'red' && cell !== 'blue' && cell !== 'gold') free.push({ col, row })
        }))
        const cell = free[Math.floor(rng.next() * free.length)]!
        grid[cell.col]![cell.row] = color
    }

    const coins = coinsOn(grid)
    let wins = evaluateWays(grid)
    let tantrum: PigTantrum | null = null
    if (!buy && !coins.length && !wins.length && rng.next() < PIG_TANTRUM_CHANCE) {
        ({ grid, tantrum } = throwTantrum(rng, grid))
        wins = evaluateWays(grid)
    }
    let baseWin = 0
    for (const win of wins) baseWin += win.pay
    baseWin = round6(baseWin)

    const burst = new Set<PigColor>()
    for (const coin of coins) {
        if (burst.has(coin.color)) continue
        if (bought.includes(coin.color) || rng.next() < PIG_BURST_CHANCE[coin.color]) {
            coin.burst = true
            burst.add(coin.color)
        }
    }
    const panic: PigColor[] = []
    if (burst.size) {
        for (const color of PIG_COLORS) if (!burst.has(color) && rng.next() < PIG_PANIC_CHANCE) panic.push(color)
        for (const color of panic) burst.add(color)
    }

    const bonus = burst.size ? playHold(rng, [...burst], coins.map(({ col, row }) => ({ col, row: PIG_ROWS - 1 - row }))) : null
    return {
        buy,
        grid,
        wins,
        baseWin,
        tantrum,
        coins,
        panic,
        feature: bonus?.feature ?? null,
        bonus,
        ...capPiggyWin(round6(baseWin + (bonus?.total ?? 0)))
    }
}

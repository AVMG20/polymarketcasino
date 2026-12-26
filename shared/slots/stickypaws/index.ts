import type { Rng } from '../../rng'

/**
 * Sticky Paws: the second Trash Panda slot, a board of 6 columns and 5 rows that pays in clusters.
 *
 * - Clusters: 5 or more touching symbols of a kind (up, down, left, right) pay by size. Wilds join every cluster they touch.
 *   The winners are taken, everything above drops and it starts again until the board is quiet.
 * - Paw prints: every cell a winner is taken from gets a sticky print. Win there again and it grows: bronze, silver, gold.
 * - Flashlight: with one on a quiet board every print lights up and shows its loot: a coin (better metal under better prints),
 *   honey (multiplies the loot in the 8 cells around it), royal honey (multiplies all loot on the board) or a sack. A sack
 *   takes every coin on the board, and then the prints those coins lay on open once more.
 * - 3 sirens start the Night Shift (prints stay on the board until a flashlight finds them), 4 or more the Big Score (prints
 *   stay all night, also after the light has been on them). The last spin of either always brings a flashlight.
 *
 * Cells are numbered `col * SP_ROWS + row`, row 0 at the top. Every amount is a multiple of the bet; the server pays bet × win
 * rounded down to 0.0001 coin. The whole round, feature included, is resolved in one call.
 */

export const SP_COLS = 6
export const SP_ROWS = 5
export const SP_CELLS = SP_COLS * SP_ROWS
export const SP_MIN_CLUSTER = 5
export const SP_SIRENS = 3
/** Hard cap on a round's total win, × bet. */
export const SP_MAX_WIN = 10_000
/** Neither has ever been near; they only make the loops provably end. */
const MAX_TUMBLES = 60
const MAX_SACKS = 25

export const SP_PAY_SYMBOLS = ['milk', 'sneaker', 'sock', 'cheese', 'popsicle', 'burger', 'watch', 'pearls'] as const
export type PawPaySymbol = typeof SP_PAY_SYMBOLS[number]
export type PawSymbol = PawPaySymbol | 'wild' | 'torch' | 'siren'
/** Every cell of the board, by number. */
export type PawGrid = PawSymbol[]
/** 0 is no print, then bronze, silver, gold. */
export type PawTier = 0 | 1 | 2 | 3

export interface PawCluster {
    symbol: PawPaySymbol
    cells: number[]
    /** × bet. */
    pay: number
}

export interface PawTumble {
    kind: 'win'
    clusters: PawCluster[]
    /** Every print this win made or improved, with what it is now. */
    prints: { cell: number, tier: PawTier }[]
    /** After everything has dropped. */
    grid: PawGrid
    pay: number
}

export type PawLootKind = 'coin' | 'honey' | 'royal' | 'sack'

export interface PawLoot {
    cell: number
    kind: PawLootKind
    /** Coin: × bet. Honey, royal or not: its multiplier. Sack: 0, it is empty when it is found. */
    value: number
}

/** What happens after the light goes on, in order. */
export type PawBeat
    = { type: 'open', loot: PawLoot[] }
        | { type: 'honey', cell: number, times: number, hits: { cell: number, value: number }[] }
        | { type: 'sack', cell: number, from: number[], value: number }

export interface PawLight {
    kind: 'light'
    torches: number[]
    beats: PawBeat[]
    /** Cells emptied afterwards: the loot and the flashlights. */
    cleared: number[]
    /** The prints left on the board. */
    prints: PawTier[]
    grid: PawGrid
    pay: number
}

export type PawStep = PawTumble | PawLight

export interface PawSpin {
    grid: PawGrid
    steps: PawStep[]
    /** Sirens on the quiet board. */
    sirens: number[]
    /** Prints on the board when the spin is over. */
    prints: PawTier[]
    pay: number
}

export type PawFeatureKind = 'night' | 'score'

export interface PawFeature {
    kind: PawFeatureKind
    startSpins: number
    /** `added`: extra spins this one's sirens gave; `left`: what is left after it. */
    spins: (PawSpin & { added: number, left: number })[]
    pay: number
}

export type PawBuy = 'light' | 'night' | 'score'

export interface StickyPawsOutcome {
    buy: PawBuy | null
    /** Total win × bet, capped at SP_MAX_WIN. */
    win: number
    capped: boolean
    /** The first spin's part, × bet (capped). */
    baseWin: number
    spin: PawSpin
    feature: PawFeature | null
}

// --- the numbers (tuned with scripts/stickypaws-rtp.ts) ------------------------------------------------

export const SP_BUY_COST: Record<PawBuy, number> = { light: 8, night: 76, score: 305 }

/** Smallest cluster of each pay column. */
export const SP_SIZES = [5, 6, 7, 8, 9, 11, 13] as const
/** Pay × bet by cluster size. */
export const SP_PAYS: Record<PawPaySymbol, readonly number[]> = {
    milk: [0.1, 0.2, 0.3, 0.5, 0.8, 2, 5],
    sneaker: [0.1, 0.2, 0.3, 0.5, 0.8, 2, 5],
    sock: [0.1, 0.2, 0.4, 0.6, 1, 2.5, 8],
    cheese: [0.2, 0.3, 0.5, 0.8, 1.5, 4, 12],
    popsicle: [0.4, 0.6, 1, 1.5, 3, 8, 20],
    burger: [0.5, 0.8, 1.5, 2.5, 5, 12, 35],
    watch: [0.8, 1.5, 2.5, 4, 8, 20, 60],
    pearls: [1.5, 2.5, 4, 6, 12, 30, 100]
}

type Table = readonly (readonly [number, number])[]

const PAY_WEIGHTS = [17, 17, 16, 15, 12, 10, 8, 6]
const WILD_WEIGHT = 1.2
const TORCH_WEIGHT = 0.28
const SIREN_WEIGHT = 1.45
/** How often a cell simply takes the symbol under it: loot comes in piles. */
const PILE = 0.2

export const SP_SPINS: Record<PawFeatureKind, number> = { night: 8, score: 10 }
/** Extra spins in a feature for two, and for three or more sirens on the quiet board. */
export const SP_EXTRA: readonly [number, number] = [2, 4]
/** In a feature the flashlight comes by more often. */
const TORCH_FEATURE: Record<PawFeatureKind, number> = { night: 0.68, score: 0.3 }

/** Loot by print: how often honey and a sack, and what the coins are worth. */
const LOOT: Record<1 | 2 | 3, { honey: number, royal: number, sack: number, coins: Table }> = {
    1: { honey: 0.03, royal: 0.001, sack: 0.018, coins: [[0.2, 62], [0.5, 27], [1, 11], [2, 3.2], [5, 0.7], [10, 0.1]] },
    2: { honey: 0.04, royal: 0.002, sack: 0.022, coins: [[0.5, 52], [1, 29], [2, 12], [5, 5], [10, 1.6], [25, 0.4]] },
    3: { honey: 0.05, royal: 0.004, sack: 0.026, coins: [[1, 46], [2, 30], [5, 16], [10, 5.5], [25, 1.9], [50, 0.5], [100, 0.1]] }
}
const HONEY: Table = [[2, 60], [3, 24], [4, 9], [5, 5], [10, 2]]
const ROYAL: Table = [[2, 66], [3, 22], [5, 10], [10, 2]]

// --- drawing ------------------------------------------------------------------------------------------------

/** Strip float noise: every amount is kept to a millionth of the bet. */
const tidy = (value: number) => Math.round(value * 1e6) / 1e6

function draw(rng: Rng, table: Table): number {
    let total = 0
    for (const [, weight] of table) total += weight
    let roll = rng.next() * total
    for (const [value, weight] of table) {
        roll -= weight
        if (roll < 0) return value
    }
    return table[0]![0]
}

const PAY_TOTAL = PAY_WEIGHTS.reduce((sum, w) => sum + w, 0)

/** One symbol; `under` is what lies below it, `siren` whether its column can still take one. */
function drawSymbol(rng: Rng, torch: number, siren: boolean, under?: PawSymbol): PawSymbol {
    if (under && under !== 'wild' && under !== 'torch' && under !== 'siren' && rng.next() < PILE) return under
    let roll = rng.next() * (PAY_TOTAL + WILD_WEIGHT + torch + (siren ? SIREN_WEIGHT : 0))
    for (let i = 0; i < PAY_WEIGHTS.length; i++) {
        roll -= PAY_WEIGHTS[i]!
        if (roll < 0) return SP_PAY_SYMBOLS[i]!
    }
    roll -= WILD_WEIGHT
    if (roll < 0) return 'wild'
    return roll < torch ? 'torch' : 'siren'
}

/** Fill a column from the bottom: what is `kept` (bottom first), then new symbols. */
function fillColumn(rng: Rng, grid: PawGrid, col: number, kept: readonly PawSymbol[], torch: number) {
    let siren = !kept.includes('siren')
    for (let i = 0; i < SP_ROWS; i++) {
        const at = col * SP_ROWS + SP_ROWS - 1 - i
        const symbol = kept[i] ?? drawSymbol(rng, torch, siren, i ? grid[at + 1] : undefined)
        if (symbol === 'siren') siren = false
        grid[at] = symbol
    }
}

function drawGrid(rng: Rng, torch: number): PawGrid {
    const grid: PawGrid = Array(SP_CELLS).fill('sock')
    for (let col = 0; col < SP_COLS; col++) fillColumn(rng, grid, col, [], torch)
    return grid
}

/** Take cells away and let the rest drop. */
function drop(rng: Rng, grid: PawGrid, gone: ReadonlySet<number>, torch: number): PawGrid {
    const next = [...grid]
    for (let col = 0; col < SP_COLS; col++) {
        const kept: PawSymbol[] = []
        for (let row = SP_ROWS - 1; row >= 0; row--) if (!gone.has(col * SP_ROWS + row)) kept.push(grid[col * SP_ROWS + row]!)
        if (kept.length < SP_ROWS) fillColumn(rng, next, col, kept, torch)
    }
    return next
}

/** `count` different entries of `from`. */
function pickSome(rng: Rng, from: readonly number[], count: number): number[] {
    const left = [...from]
    return Array.from({ length: Math.min(count, left.length) }, () => left.splice(Math.floor(rng.next() * left.length), 1)[0]!)
}

// --- clusters ---------------------------------------------------------------------------------------------------

const NEXT: number[][] = Array.from({ length: SP_CELLS }, (_, cell) => {
    const col = Math.floor(cell / SP_ROWS)
    const row = cell % SP_ROWS
    return [col > 0 ? cell - SP_ROWS : -1, col < SP_COLS - 1 ? cell + SP_ROWS : -1, row > 0 ? cell - 1 : -1, row < SP_ROWS - 1 ? cell + 1 : -1].filter(c => c >= 0)
})

/** The up to 8 cells around a cell. */
export const SP_AROUND: readonly (readonly number[])[] = Array.from({ length: SP_CELLS }, (_, cell) => {
    const col = Math.floor(cell / SP_ROWS)
    const row = cell % SP_ROWS
    return Array.from({ length: SP_CELLS }, (_, i) => i).filter((i) => {
        const dc = Math.abs(Math.floor(i / SP_ROWS) - col)
        const dr = Math.abs(i % SP_ROWS - row)
        return i !== cell && dc <= 1 && dr <= 1
    })
})

export function clusterPay(symbol: PawPaySymbol, size: number): number {
    let pay = 0
    for (let i = 0; i < SP_SIZES.length; i++) if (size >= SP_SIZES[i]!) pay = SP_PAYS[symbol][i]!
    return pay
}

/** Clusters of 5+ touching symbols of a kind. A wild belongs to every cluster it touches; wilds alone are none. */
export function findClusters(grid: PawGrid): PawCluster[] {
    const clusters: PawCluster[] = []
    const seen = Array<string>(SP_CELLS).fill('')
    for (let start = 0; start < SP_CELLS; start++) {
        const symbol = grid[start]!
        if (symbol === 'wild' || symbol === 'torch' || symbol === 'siren' || seen[start] === symbol) continue
        const cells = [start]
        seen[start] = symbol
        for (let i = 0; i < cells.length; i++) {
            for (const next of NEXT[cells[i]!]!) {
                if (seen[next] === symbol || (grid[next] !== symbol && grid[next] !== 'wild')) continue
                seen[next] = symbol
                cells.push(next)
            }
        }
        if (cells.length >= SP_MIN_CLUSTER) clusters.push({ symbol, cells, pay: clusterPay(symbol, cells.length) })
    }
    return clusters
}

// --- the flashlight ------------------------------------------------------------------------------------------------

/** Every print shows its loot. Honey works first, then royal honey, then the sacks one by one. */
export function lightUp(rng: Rng, prints: readonly PawTier[]): { beats: PawBeat[], pay: number } {
    const beats: PawBeat[] = []
    const coins = new Map<number, number>()
    const sacks = new Map<number, number>()
    const waiting: number[] = []
    const open = (cells: readonly number[]) => {
        const loot = cells.map((cell): PawLoot => {
            const table = LOOT[prints[cell] as 1 | 2 | 3]
            const roll = rng.next()
            if (roll < table.honey) return { cell, kind: 'honey', value: draw(rng, HONEY) }
            if (roll < table.honey + table.royal) return { cell, kind: 'royal', value: draw(rng, ROYAL) }
            if (roll < table.honey + table.royal + table.sack) return { cell, kind: 'sack', value: 0 }
            return { cell, kind: 'coin', value: draw(rng, table.coins) }
        })
        beats.push({ type: 'open', loot })
        for (const { cell, kind, value } of loot) {
            if (kind === 'coin') coins.set(cell, value)
            else if (kind === 'sack') {
                sacks.set(cell, 0)
                waiting.push(cell)
            }
        }
        const jars = loot.filter(l => l.kind === 'honey').concat(loot.filter(l => l.kind === 'royal'))
        for (const { cell, kind, value } of jars) {
            const hits: { cell: number, value: number }[] = []
            for (const near of kind === 'honey' ? SP_AROUND[cell]! : [...coins.keys(), ...sacks.keys()]) {
                for (const held of [coins, sacks]) {
                    const was = held.get(near)
                    if (!was) continue
                    held.set(near, tidy(was * value))
                    hits.push({ cell: near, value: tidy(was * value) })
                }
            }
            beats.push({ type: 'honey', cell, times: value, hits })
        }
    }
    open(prints.flatMap((tier, cell) => (tier ? [cell] : [])))
    for (let n = 0; waiting.length && coins.size && n < MAX_SACKS; n++) {
        const cell = waiting.shift()!
        const from = [...coins.keys()]
        let value = sacks.get(cell)!
        for (const coin of coins.values()) value += coin
        sacks.set(cell, tidy(value))
        beats.push({ type: 'sack', cell, from, value: tidy(value) })
        coins.clear()
        open(from)
    }
    let pay = 0
    for (const value of coins.values()) pay += value
    for (const value of sacks.values()) pay += value
    return { beats, pay: tidy(pay) }
}

// --- a spin ------------------------------------------------------------------------------------------------------------

function playSpin(rng: Rng, grid: PawGrid, start: readonly PawTier[], torch: number, keep: boolean): PawSpin {
    const first = grid
    const prints = [...start]
    const steps: PawStep[] = []
    let total = 0
    while (steps.length < MAX_TUMBLES) {
        const clusters = findClusters(grid)
        if (clusters.length) {
            const gone = new Set(clusters.flatMap(c => c.cells))
            for (const cell of gone) prints[cell] = Math.min(3, prints[cell]! + 1) as PawTier
            const pay = tidy(clusters.reduce((sum, c) => sum + c.pay, 0))
            grid = drop(rng, grid, gone, torch)
            steps.push({ kind: 'win', clusters, prints: [...gone].map(cell => ({ cell, tier: prints[cell]! })), grid, pay })
            total += pay
            continue
        }
        const torches = grid.flatMap((symbol, cell) => (symbol === 'torch' ? [cell] : []))
        if (!torches.length || !prints.some(Boolean)) break
        const { beats, pay } = lightUp(rng, prints)
        // A siren on a print is still there when the loot is gone.
        const cleared = grid.flatMap((symbol, cell) => (symbol === 'torch' || (prints[cell] && symbol !== 'siren') ? [cell] : []))
        if (!keep) prints.fill(0)
        grid = drop(rng, grid, new Set(cleared), torch)
        steps.push({ kind: 'light', torches, beats, cleared, prints: [...prints], grid, pay })
        total += pay
    }
    return { grid: first, steps, sirens: grid.flatMap((symbol, cell) => (symbol === 'siren' ? [cell] : [])), prints, pay: tidy(total) }
}

const CLEAN: readonly PawTier[] = Array(SP_CELLS).fill(0)

export function playFeature(rng: Rng, kind: PawFeatureKind): PawFeature {
    const startSpins = SP_SPINS[kind]
    const spins: PawFeature['spins'] = []
    let left = startSpins
    let prints: readonly PawTier[] = CLEAN
    let pay = 0
    // Past the cap nothing more can be won.
    while (left > 0 && pay < SP_MAX_WIN) {
        left--
        const grid = drawGrid(rng, TORCH_FEATURE[kind])
        // Nobody leaves the prints behind: the last spin always brings a flashlight.
        if (!left && !grid.includes('torch')) grid[pickSome(rng, grid.flatMap((symbol, cell) => (symbol === 'siren' ? [] : [cell])), 1)[0]!] = 'torch'
        const spin = playSpin(rng, grid, prints, TORCH_FEATURE[kind], kind === 'score')
        const added = spin.sirens.length >= 3 ? SP_EXTRA[1] : spin.sirens.length === 2 ? SP_EXTRA[0] : 0
        left += added
        prints = spin.prints
        pay = tidy(pay + spin.pay)
        spins.push({ ...spin, added, left })
    }
    return { kind, startSpins, spins, pay }
}

/** What a buy starts from: a quiet board with its sirens (features), or a winning one with a flashlight on it. */
function boughtGrid(rng: Rng, buy: PawBuy): PawGrid {
    for (;;) {
        const grid = drawGrid(rng, 0)
        const special = grid.some(symbol => symbol === 'siren')
        const clusters = findClusters(grid)
        if (special) continue
        if (buy === 'light') {
            const free = grid.flatMap((_, cell) => (clusters.some(c => c.cells.includes(cell)) ? [] : [cell]))
            if (!clusters.length || !free.length) continue
            grid[pickSome(rng, free, 1)[0]!] = 'torch'
            return grid
        }
        if (clusters.length) continue
        for (const col of pickSome(rng, Array.from({ length: SP_COLS }, (_, i) => i), buy === 'night' ? 3 : 4)) grid[col * SP_ROWS + Math.floor(rng.next() * SP_ROWS)] = 'siren'
        return grid
    }
}

/** One paid round. `light` buys a spin that wins with a flashlight on the board, `night` and `score` go straight to a feature. */
export function playStickyPaws(rng: Rng, opts: { buy?: PawBuy } = {}): StickyPawsOutcome {
    const buy = opts.buy ?? null
    const spin = playSpin(rng, buy ? boughtGrid(rng, buy) : drawGrid(rng, TORCH_WEIGHT), CLEAN, TORCH_WEIGHT, false)
    const feature = spin.sirens.length >= SP_SIRENS ? playFeature(rng, spin.sirens.length > SP_SIRENS ? 'score' : 'night') : null
    const raw = tidy(spin.pay + (feature?.pay ?? 0))
    return { buy, win: Math.min(SP_MAX_WIN, raw), capped: raw >= SP_MAX_WIN, baseWin: Math.min(SP_MAX_WIN, spin.pay), spin, feature }
}

/** The play options as sent: nothing, or `{ buy: 'light' | 'night' | 'score' }`. */
export function parseStickyPawsOptions(options: Record<string, unknown>): { buy?: PawBuy } {
    const { buy } = options
    if (buy === undefined || buy === null) return {}
    if (buy !== 'light' && buy !== 'night' && buy !== 'score') throw new RangeError('buy must be light, night or score')
    return { buy }
}

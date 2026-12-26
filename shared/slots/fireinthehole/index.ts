import type { Rng } from '../../rng'

/**
 * Fire in the Hole: a mine shaft of 6 columns, 3 rows open and 3 rows of solid rock below them.
 *
 * - Clusters: 5 or more touching gems of a kind (up, down, left, right) pay by size, times the multiplier.
 * - Dynamite is wild, and it always goes off once the clusters have paid: it clears the 8 cells around it
 *   (lanterns survive) and sets off other dynamite. Each stick on the lowest open row blows open the row under it.
 * - Gold: every row that opens has coins in it. They pay what they say, at once. Row six is nothing but gold.
 * - Then everything drops, the multiplier goes up by one, and it starts again until the shaft is quiet.
 * - "Fire in the hole!": now and then, on a spin that found nothing, dynamite is thrown in: two sticks
 *   on the lowest row, so two rows open, and sometimes a third.
 * - Bonus: 3+ lanterns in a quiet shaft lead to the Glitterdeep. Every lantern leaves a coin. For 8 spins coins land
 *   and stay; pickaxes add to all of them, a blasting cap doubles them, dynamite digs a row (one more spin), and a
 *   cart takes what all of them are worth to the vault while the coins stay put. The last cart comes after the last spin.
 *
 * Every amount here is a multiple of the bet; the server pays bet × win rounded down to 0.0001 coin.
 * The whole round, bonus included, is resolved in one call.
 */

export const FITH_COLS = 6
export const FITH_ROWS = 6
export const FITH_START_ROWS = 3
export const FITH_MIN_CLUSTER = 5
export const FITH_LANTERNS = 3
/** Hard cap on a round's total win, × bet. */
export const FITH_MAX_WIN = 5_000
/** No round has ever come near this; it only makes the loop provably end. */
const MAX_STEPS = 40

export const FITH_GEMS = ['quartz', 'amethyst', 'sapphire', 'emerald', 'ruby'] as const
export type FireGem = typeof FITH_GEMS[number]
export type FireSymbol = FireGem | 'dynamite' | 'lantern' | 'coin' | 'rock'
/** grid[col][row], row 0 at the top. */
export type FireGrid = FireSymbol[][]

export interface FireCell {
    col: number
    row: number
}

export interface FireCoin extends FireCell {
    value: number
}

export interface FireCluster {
    gem: FireGem
    cells: FireCell[]
    /** × bet, the multiplier included. */
    pay: number
}

export interface FireOpenedRow {
    row: number
    /** What was in the rock, left to right: gems, and coins where `coins` says so. */
    symbols: FireSymbol[]
    coins: FireCoin[]
}

export interface FireStep {
    multiplier: number
    clusters: FireCluster[]
    /** Sticks in the order they go off; `chained` ones were set off by a blast before them. */
    blasts: (FireCell & { chained: boolean })[]
    /** Every cell in the open rows this step empties (clusters and blasts; not the coins in opened rows). */
    cleared: FireCell[]
    opened: FireOpenedRow[]
    rows: number
    pay: number
    /** Everything after it has dropped. */
    grid: FireGrid
}

export type FireFind = 'coin' | 'pickaxe' | 'double' | 'dynamite' | 'cart'

export interface FireDrop extends FireCell {
    kind: FireFind
    /** Coin: what it is worth. Pickaxe: what it adds to every coin. */
    value: number
}

export interface FireBonusSpin {
    drops: FireDrop[]
    opened: FireOpenedRow[]
    rows: number
    /** Every coin once this spin's finds have done their work. */
    coins: FireCoin[]
    /** What the carts of this spin brought to the vault. */
    carted: number
    vault: number
    /** Spins left after this one. */
    left: number
}

export interface FireBonus {
    startRows: number
    startSpins: number
    /** The coins the lanterns left. */
    start: FireCoin[]
    spins: FireBonusSpin[]
    /** The last cart: every coin still in the rock. */
    last: number
    /** Vault and last cart, × bet, before the round cap. */
    win: number
}

export type FireBuy = 'dig' | 'bonus'

export interface FireInTheHoleOutcome {
    buy: FireBuy | null
    /** Total win × bet, capped at FITH_MAX_WIN. */
    win: number
    capped: boolean
    /** The bonus ran this round. */
    feature: boolean
    /** What the shaft paid before the bonus, × bet (capped). */
    baseWin: number
    grid: FireGrid
    /** Where the sticks were thrown, when somebody shouted. The throw comes after `grid` lands. */
    thrown: FireCell[] | null
    steps: FireStep[]
    rows: number
    lanterns: FireCell[]
    bonus: FireBonus | null
}

// --- the numbers (tuned with scripts/fireinthehole-rtp.ts) ------------------------------------------

export const FITH_BUY_COST: Record<FireBuy, number> = { dig: 57, bonus: 36 }

/** Smallest cluster of each pay column. */
export const FITH_SIZES = [5, 6, 7, 8, 10, 12, 15] as const
/** Pay × bet by cluster size, before the multiplier. */
export const FITH_PAYS: Record<FireGem, readonly number[]> = {
    quartz: [0.3, 0.4, 0.5, 0.7, 1.2, 2.5, 6],
    amethyst: [0.4, 0.5, 0.6, 0.8, 1.5, 3, 10],
    sapphire: [0.5, 0.6, 0.8, 1, 2, 5, 15],
    emerald: [0.6, 0.8, 1, 1.5, 3, 8, 25],
    ruby: [1, 1.2, 1.5, 2.5, 5, 15, 50]
}

type Table = readonly (readonly [number, number])[]

const GEM_WEIGHTS = [25, 23, 20, 17, 15]
/** Dynamite in the first landing, and in what drops in later: a dig that is going tends to keep going. */
const DYNAMITE_WEIGHT = 1.2
const DYNAMITE_FALLING = 4.6
const LANTERN_WEIGHT = 1.6
/** One dead spin in this many gets dynamite thrown in. */
const THROW_ONE_IN = 40

/** Coins in the rock by row: how many, and what they are worth. */
const GOLD: Record<number, { count: Table, value: Table }> = {
    3: { count: [[1, 80], [2, 20]], value: [[0.5, 44], [1, 40], [1.5, 8], [2, 6], [5, 2]] },
    4: { count: [[2, 75], [3, 25]], value: [[1, 56], [2, 30], [3, 9], [5, 4], [10, 1]] },
    5: { count: [[6, 1]], value: [[3, 25], [5, 28], [8, 24], [12, 16], [20, 7]] }
}

export const FITH_BONUS_SPINS = 8
/** Extra spins for every lantern above three. */
export const FITH_LANTERN_SPINS = 2
const FIND_CHANCE: Record<FireFind, number> = { coin: 0.081, pickaxe: 0.002, double: 0.001, dynamite: 0.003, cart: 0.009 }
const COIN_VALUES: Table = [[1, 60], [2, 28], [3, 8], [5, 3], [10, 0.8], [25, 0.2]]
const PICKAXE_VALUES: Table = [[0.5, 50], [1, 40], [2, 10]]

// --- drawing ------------------------------------------------------------------------------------------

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
    return table[table.length - 1]![0]
}

const GEM_TOTAL = GEM_WEIGHTS.reduce((sum, w) => sum + w, 0)

/** One symbol. Rock that opens has no dynamite in it: only what drops in from above does. */
function drawSymbol(rng: Rng, dynamite = DYNAMITE_WEIGHT): FireSymbol {
    let roll = rng.next() * (GEM_TOTAL + LANTERN_WEIGHT + dynamite)
    for (let i = 0; i < GEM_WEIGHTS.length; i++) {
        roll -= GEM_WEIGHTS[i]!
        if (roll < 0) return FITH_GEMS[i]!
    }
    return roll < LANTERN_WEIGHT ? 'lantern' : 'dynamite'
}

function drawGrid(rng: Rng): FireGrid {
    return Array.from({ length: FITH_COLS }, () =>
        Array.from({ length: FITH_ROWS }, (_, row): FireSymbol => (row < FITH_START_ROWS ? drawSymbol(rng) : 'rock')))
}

/** `count` different entries of 0…n-1. */
function pickSome(rng: Rng, n: number, count: number): number[] {
    const from = Array.from({ length: n }, (_, i) => i)
    return Array.from({ length: Math.min(count, n) }, () => from.splice(Math.floor(rng.next() * from.length), 1)[0]!)
}

const copy = (grid: FireGrid): FireGrid => grid.map(col => [...col])

// --- the shaft -----------------------------------------------------------------------------------------

/** What a cluster pays before the multiplier. */
export function clusterPay(gem: FireGem, size: number): number {
    let pay = 0
    for (let i = 0; i < FITH_SIZES.length; i++) if (size >= FITH_SIZES[i]!) pay = FITH_PAYS[gem][i]!
    return pay
}

/**
 * Clusters of 5+ touching gems of a kind. Dynamite belongs to every cluster it touches, but never
 * connects two pieces of dynamite into a cluster without a gem.
 */
export function findClusters(grid: FireGrid, rows: number): Omit<FireCluster, 'pay'>[] {
    const clusters: Omit<FireCluster, 'pay'>[] = []
    const seen = new Int8Array(FITH_COLS * FITH_ROWS).fill(-1)
    const stack: number[] = []
    for (let g = 0; g < FITH_GEMS.length; g++) {
        const gem = FITH_GEMS[g]!
        for (let col = 0; col < FITH_COLS; col++) {
            for (let row = 0; row < rows; row++) {
                // Starts at a gem, so dynamite alone is never a cluster.
                if (grid[col]![row] !== gem || seen[col * FITH_ROWS + row] === g) continue
                const cells: FireCell[] = []
                stack.push(col * FITH_ROWS + row)
                seen[col * FITH_ROWS + row] = g
                while (stack.length) {
                    const id = stack.pop()!
                    const c = Math.floor(id / FITH_ROWS)
                    const r = id % FITH_ROWS
                    cells.push({ col: c, row: r })
                    for (const [nc, nr] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]] as const) {
                        if (nc < 0 || nc >= FITH_COLS || nr < 0 || nr >= rows) continue
                        const next = nc * FITH_ROWS + nr
                        const symbol = grid[nc]![nr]
                        if (seen[next] === g || (symbol !== gem && symbol !== 'dynamite')) continue
                        seen[next] = g
                        stack.push(next)
                    }
                }
                if (cells.length >= FITH_MIN_CLUSTER) clusters.push({ gem, cells })
            }
        }
    }
    return clusters
}

/** All dynamite in the open rows, in the order it goes off, and every cell it clears. */
export function detonate(grid: FireGrid, rows: number): { blasts: FireStep['blasts'], cleared: FireCell[] } {
    const blasts: FireStep['blasts'] = []
    const cleared: FireCell[] = []
    const gone = new Set<number>()
    const lit = new Set<number>()
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < FITH_COLS; col++) {
            if (grid[col]![row] !== 'dynamite' || lit.has(col * FITH_ROWS + row)) continue
            lit.add(col * FITH_ROWS + row)
            const queue: FireStep['blasts'] = [{ col, row, chained: false }]
            for (const stick of queue) {
                blasts.push(stick)
                for (let c = Math.max(0, stick.col - 1); c <= Math.min(FITH_COLS - 1, stick.col + 1); c++) {
                    for (let r = Math.max(0, stick.row - 1); r <= Math.min(rows - 1, stick.row + 1); r++) {
                        const symbol = grid[c]![r]
                        const id = c * FITH_ROWS + r
                        if (symbol === 'lantern') continue
                        if (!gone.has(id)) {
                            gone.add(id)
                            cleared.push({ col: c, row: r })
                        }
                        if (symbol === 'dynamite' && !lit.has(id)) {
                            lit.add(id)
                            queue.push({ col: c, row: r, chained: true })
                        }
                    }
                }
            }
        }
    }
    return { blasts, cleared }
}

/** The rock gives way: what was in `row`. */
function openRow(rng: Rng, row: number): FireOpenedRow {
    const gold = GOLD[row]!
    const coins = pickSome(rng, FITH_COLS, draw(rng, gold.count)).sort((a, b) => a - b).map(col => ({ col, row, value: draw(rng, gold.value) }))
    const symbols = Array.from({ length: FITH_COLS }, (_, col): FireSymbol => (coins.some(c => c.col === col) ? 'coin' : drawSymbol(rng, 0)))
    return { row, symbols, coins }
}

/** One step: clusters pay, dynamite goes off, rock opens, gold pays, everything drops. Null when nothing happens. */
function step(rng: Rng, grid: FireGrid, rows: number, multiplier: number): FireStep | null {
    const clusters = findClusters(grid, rows).map(c => ({ ...c, pay: tidy(clusterPay(c.gem, c.cells.length) * multiplier) }))
    const { blasts, cleared } = detonate(grid, rows)
    if (!clusters.length && !blasts.length) return null

    const gone = new Set(cleared.map(c => c.col * FITH_ROWS + c.row))
    for (const { cells } of clusters) {
        for (const cell of cells) {
            const id = cell.col * FITH_ROWS + cell.row
            if (gone.has(id)) continue
            gone.add(id)
            cleared.push(cell)
        }
    }

    const next = copy(grid)
    const opened: FireOpenedRow[] = []
    let to = rows
    for (const stick of blasts) {
        if (stick.row !== rows - 1 || to >= FITH_ROWS) continue
        const row = openRow(rng, to)
        opened.push(row)
        row.symbols.forEach((symbol, col) => (next[col]![to] = symbol))
        to++
    }
    let pay = 0
    for (const cluster of clusters) pay += cluster.pay
    for (const { coins } of opened) for (const coin of coins) pay += coin.value

    for (let col = 0; col < FITH_COLS; col++) {
        const kept: FireSymbol[] = []
        for (let row = to - 1; row >= 0; row--) {
            if (!gone.has(col * FITH_ROWS + row) && next[col]![row] !== 'coin') kept.push(next[col]![row]!)
        }
        for (let row = to - 1, i = 0; row >= 0; row--, i++) next[col]![row] = kept[i] ?? drawSymbol(rng, DYNAMITE_FALLING)
    }
    return { multiplier, clusters, blasts, cleared, opened, rows: to, pay: tidy(pay), grid: next }
}

export function findLanterns(grid: FireGrid, rows: number): FireCell[] {
    const cells: FireCell[] = []
    for (let col = 0; col < FITH_COLS; col++) for (let row = 0; row < rows; row++) if (grid[col]![row] === 'lantern') cells.push({ col, row })
    return cells
}

/** Sticks thrown into a quiet shaft: `low` of them against the rock on the lowest row, `more` anywhere. Never on a lantern. */
function throwDynamite(rng: Rng, grid: FireGrid, rows: number, low: number, more: number): FireCell[] {
    const free: FireCell[] = []
    for (let col = 0; col < FITH_COLS; col++) for (let row = 0; row < rows; row++) if (grid[col]![row] !== 'lantern') free.push({ col, row })
    const floor = free.filter(c => c.row === rows - 1)
    const sticks = pickSome(rng, floor.length, low).map(i => floor[i]!)
    const rest = free.filter(c => !sticks.includes(c))
    return [...sticks, ...pickSome(rng, rest.length, more).map(i => rest[i]!)]
}

// --- the Glitterdeep --------------------------------------------------------------------------------------

/** The bonus, resolved in full. `lanterns` start as coins. */
export function playBonus(rng: Rng, lanterns: readonly FireCell[], startRows: number): FireBonus {
    let rows = startRows
    let left = FITH_BONUS_SPINS + Math.max(0, lanterns.length - FITH_LANTERNS) * FITH_LANTERN_SPINS
    const startSpins = left
    const coins: FireCoin[] = lanterns.map(({ col, row }) => ({ col, row, value: draw(rng, COIN_VALUES) }))
    const start = coins.map(c => ({ ...c }))
    const spins: FireBonusSpin[] = []
    const worth = () => tidy(coins.reduce((sum, c) => sum + c.value, 0))
    let vault = 0

    while (left > 0) {
        left--
        const taken = new Set(coins.map(c => c.col * FITH_ROWS + c.row))
        const drops: FireDrop[] = []
        for (let col = 0; col < FITH_COLS; col++) {
            for (let row = 0; row < rows; row++) {
                if (taken.has(col * FITH_ROWS + row)) continue
                let roll = rng.next()
                for (const kind of ['coin', 'pickaxe', 'double', 'dynamite', 'cart'] as const) {
                    if (kind === 'dynamite' && rows >= FITH_ROWS) continue
                    roll -= FIND_CHANCE[kind]
                    if (roll >= 0) continue
                    drops.push({ col, row, kind, value: kind === 'coin' ? draw(rng, COIN_VALUES) : kind === 'pickaxe' ? draw(rng, PICKAXE_VALUES) : 0 })
                    break
                }
            }
        }
        // Always in this order, the best one for the player: coins, digging, adding, doubling, carts.
        for (const drop of drops) if (drop.kind === 'coin') coins.push({ col: drop.col, row: drop.row, value: drop.value })
        const opened: FireOpenedRow[] = []
        for (const drop of drops) {
            if (drop.kind !== 'dynamite' || rows >= FITH_ROWS) continue
            const row = openBonusRow(rng, rows)
            opened.push(row)
            coins.push(...row.coins.map(c => ({ ...c })))
            rows++
            left++
        }
        for (const drop of drops) if (drop.kind === 'pickaxe') for (const coin of coins) coin.value = tidy(coin.value + drop.value)
        for (const drop of drops) if (drop.kind === 'double') for (const coin of coins) coin.value = tidy(coin.value * 2)
        let carted = 0
        for (const drop of drops) if (drop.kind === 'cart') carted = tidy(carted + worth())
        vault = tidy(vault + carted)
        spins.push({ drops, opened, rows, coins: coins.map(c => ({ ...c })), carted, vault, left })
    }
    const last = worth()
    return { startRows, startSpins, start, spins, last, win: tidy(vault + last) }
}

/** Two coins in rows four and five, and row six is as golden down here as in the shaft. */
function openBonusRow(rng: Rng, row: number): FireOpenedRow {
    const values = row === FITH_ROWS - 1 ? GOLD[row]!.value : COIN_VALUES
    const coins = pickSome(rng, FITH_COLS, [2, 2, 6][row - FITH_START_ROWS]!).sort((a, b) => a - b).map(col => ({ col, row, value: draw(rng, values) }))
    return { row, symbols: [], coins }
}

// --- a round -------------------------------------------------------------------------------------------------

/** A round's total win × bet, held to the max win. */
export function capWin(raw: number): { win: number, capped: boolean } {
    return raw >= FITH_MAX_WIN ? { win: FITH_MAX_WIN, capped: true } : { win: raw, capped: false }
}

/** Quiet on purpose: what a buy starts from. */
function quietGrid(rng: Rng): FireGrid {
    for (;;) {
        const grid = drawGrid(rng)
        for (const col of grid) for (let row = 0; row < FITH_START_ROWS; row++) while (col[row] === 'dynamite' || col[row] === 'lantern') col[row] = drawSymbol(rng, 0)
        if (!findClusters(grid, FITH_START_ROWS).length) return grid
    }
}

/** One paid round. `dig` buys a spin with a stick for every closed row thrown in, `bonus` goes straight to the Glitterdeep. */
export function playFireInTheHole(rng: Rng, opts: { buy?: FireBuy } = {}): FireInTheHoleOutcome {
    const buy = opts.buy ?? null
    let rows = FITH_START_ROWS
    let grid = buy ? quietGrid(rng) : drawGrid(rng)
    if (buy === 'bonus') for (const i of pickSome(rng, FITH_COLS * rows, FITH_LANTERNS)) grid[Math.floor(i / rows)]![i % rows] = 'lantern'
    const first = copy(grid)
    const steps: FireStep[] = []
    let thrown: FireCell[] | null = null
    let base = 0

    while (buy !== 'bonus' && steps.length < MAX_STEPS) {
        const next = step(rng, grid, rows, steps.length + 1)
        if (next) {
            steps.push(next)
            grid = next.grid
            rows = next.rows
            base += next.pay
            continue
        }
        if (steps.length || thrown || (!buy && rng.next() * THROW_ONE_IN >= 1)) break
        if (!buy && findLanterns(grid, rows).length >= FITH_LANTERNS) break
        thrown = buy ? throwDynamite(rng, grid, rows, FITH_ROWS - rows, 0) : throwDynamite(rng, grid, rows, 2, rng.next() < 0.5 ? 1 : 0)
        grid = copy(grid)
        for (const cell of thrown) grid[cell.col]![cell.row] = 'dynamite'
    }

    const lanterns = findLanterns(grid, rows)
    const bonus = lanterns.length >= FITH_LANTERNS ? playBonus(rng, lanterns, rows) : null
    return {
        buy,
        ...capWin(tidy(base + (bonus?.win ?? 0))),
        feature: bonus !== null,
        baseWin: Math.min(FITH_MAX_WIN, tidy(base)),
        grid: first,
        thrown,
        steps,
        rows,
        lanterns,
        bonus
    }
}

/** The play options as sent: nothing, or `{ buy: 'dig' | 'bonus' }`. */
export function parseFireInTheHoleOptions(options: Record<string, unknown>): { buy?: FireBuy } {
    const { buy } = options
    if (buy === undefined || buy === null) return {}
    if (buy !== 'dig' && buy !== 'bonus') throw new RangeError('buy must be dig or bonus')
    return { buy }
}

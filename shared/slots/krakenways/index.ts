import { costFor } from '../../money'
import type { Rng } from '../../rng'

/**
 * Kraken Ways: six reels whose symbols change height every spin, under a top
 * reel that lies across reels 2 to 5.
 *
 * - Reels 1 and 6 show 2-7 symbols, reels 2-5 show 1-6 plus their symbol on
 *   the top reel, so a spin plays 64 to 117.649 ways. Matching symbols on
 *   neighbouring reels from the left pay `pay × ways × multiplier`.
 * - Winners burst and tumble away: new symbols fall in from above, the top
 *   reel slides in from the right, and the multiplier goes up by one.
 * - The Kraken can strike when a spin lands, alone or in combination: Slam
 *   (tears reels open to seven high), Ink (mystery symbols that all turn into
 *   the same symbol) and Grab (wilds held in place for the next tumbles).
 * - The Deep: 4+ bathyspheres (scatters) start free spins on which the
 *   multiplier never resets. Every tumble is also a step down, and every
 *   depth mark adds something for the rest of the dive. Reaching the Trench
 *   earns one last spin face to face with the Kraken: all 117.649 ways with
 *   Slam, Ink and Grab at once.
 *
 * Every amount here is a multiple of the bet; the server pays bet × win
 * rounded down to 0.0001 coin. The whole round is resolved in one call and
 * the client only replays it.
 */

export const KW_REELS = 6
/** The top reel's four cells lie over reels 1..4 (0-based). */
export const KW_TOP_CELLS = 4
export const KW_MAX_HEIGHT = 7
export const KW_MAX_WAYS = 117_649
/** Hard cap on a round's total win, × bet. */
export const KW_MAX_WIN = 20_000

/** Symbols are numbers in the result: their index here. */
export const KW_SYMBOLS = ['ten', 'jack', 'queen', 'king', 'ace', 'pearl', 'doubloon', 'compass', 'angler', 'helmet', 'wild', 'scatter'] as const
export type KrakenSymbolName = typeof KW_SYMBOLS[number]
export const KW_PAY_SYMBOLS = 10
export const KW_WILD = 10
export const KW_SCATTER = 11

/** Pay per way for 2, 3, 4, 5 and 6 reels in a row, × bet. Only the helmet pays from two. */
export const KW_PAYS: readonly (readonly number[])[] = [
    [0, 0.05, 0.08, 0.12, 0.15],
    [0, 0.05, 0.08, 0.12, 0.15],
    [0, 0.06, 0.1, 0.15, 0.2],
    [0, 0.07, 0.12, 0.18, 0.25],
    [0, 0.08, 0.15, 0.2, 0.3],
    [0, 0.12, 0.2, 0.3, 0.5],
    [0, 0.15, 0.25, 0.4, 0.6],
    [0, 0.2, 0.3, 0.5, 0.8],
    [0, 0.25, 0.5, 0.8, 1.5],
    [0.15, 0.5, 1, 2, 4]
]

const PAY_WEIGHTS = [17, 17, 16, 15, 14, 11.5, 10, 8.5, 7, 5]
const WILD_WEIGHT = 3
const SCATTER_WEIGHT = 2.33

/** How many symbols a reel shows (main window only): outer reels 2-7, inner reels 1-6 plus the top reel. */
const OUTER_HEIGHTS: readonly (readonly [number, number])[] = [[2, 16], [3, 24], [4, 23], [5, 17], [6, 12], [7, 8]]
const INNER_HEIGHTS: readonly (readonly [number, number])[] = [[1, 16], [2, 24], [3, 23], [4, 17], [5, 12], [6, 8]]
/** Pressure: in The Deep the reels land lower, until a depth mark or the Kraken opens them. */
const DEEP_OUTER_HEIGHTS: readonly (readonly [number, number])[] = [[2, 28], [3, 29], [4, 20], [5, 12], [6, 7], [7, 4]]
const DEEP_INNER_HEIGHTS: readonly (readonly [number, number])[] = [[1, 28], [2, 29], [3, 20], [4, 12], [5, 7], [6, 4]]

/** Chance of each Kraken move when a base spin lands. They roll apart, so they combine. */
export const KW_MOVE_CHANCE = { slam: 0.025, ink: 0.02, grab: 0.025 } as const
/** The same on every spin of The Deep, before the depth marks add theirs. */
const DEEP_MOVE_CHANCE = { slam: 0.05, ink: 0.04, grab: 0.05 } as const
const SLAM_REELS: readonly (readonly [number, number])[] = [[1, 62], [2, 28], [3, 10]]
const GRAB_WILDS: readonly (readonly [number, number])[] = [[1, 60], [2, 30], [3, 10]]
/** Share of the board the ink covers: base game, The Deep, the last spin at the Trench. */
const INK_SHARE = { base: [0.18, 0.42], deep: [0.12, 0.26], finale: [0.1, 0.18] } as const
const INK_WEIGHTS = [20, 20, 18, 14, 12, 7, 5, 3, 1.6, 0.6]
/** Tumbles a grabbed wild stays in the Kraken's grip. */
export const KW_GRAB_TUMBLES = 3

/** Free spins for 4, 5 and 6+ scatters. */
export const KW_SCATTERS_FOR_DEEP = 4
export const KW_DEEP_SPINS: readonly number[] = [10, 12, 15]

export type KrakenMark = 'twilight' | 'midnight' | 'abyss' | 'trench'
export interface KrakenDepthMark {
    id: KrakenMark
    /** Tumbles made in this dive when the mark is passed. The multiplier is always one more. */
    tumbles: number
    metres: number
    /** Extra free spins on passing it. */
    spins: number
}
/** The real ocean zones; each mark's perk lasts for the rest of the dive. */
export const KW_MARKS: readonly KrakenDepthMark[] = [
    { id: 'twilight', tumbles: 4, metres: 200, spins: 2 },
    { id: 'midnight', tumbles: 10, metres: 1000, spins: 2 },
    { id: 'abyss', tumbles: 18, metres: 4000, spins: 2 },
    { id: 'trench', tumbles: 26, metres: 6000, spins: 0 }
]
/** Metres sunk per tumble once past the Trench mark. */
const TRENCH_STEP = 250

/** Depth in metres after `tumbles` tumbles of a dive. */
export function krakenDepth(tumbles: number): number {
    let fromTumbles = 0
    let fromMetres = 0
    for (const mark of KW_MARKS) {
        if (tumbles < mark.tumbles) return fromMetres + Math.round((mark.metres - fromMetres) * (tumbles - fromTumbles) / (mark.tumbles - fromTumbles))
        fromTumbles = mark.tumbles
        fromMetres = mark.metres
    }
    return Math.min(10_935, fromMetres + (tumbles - fromTumbles) * TRENCH_STEP)
}

export type KrakenBuy = 'deep' | 'midnight'
/** The Midnight buy starts deep, on fewer spins. */
export const KW_MIDNIGHT_SPINS = 6
/** Buy prices, × bet: 97,9% and 97,8% back, against 98,0% for paid spins (150M spins, 9M buys each, scripts/krakenways-rtp.ts). */
export const KW_BUY_COSTS: Readonly<Record<KrakenBuy, number>> = { deep: 162, midnight: 356 }

export interface KrakenWaysOptions {
    buy?: KrakenBuy
}

/** A board: every reel's main window top to bottom, and the top reel left to right. */
export interface KrakenBoard {
    reels: number[][]
    top: number[]
}

/**
 * A cell as one number: `reel * 8 + row`, where row 0 is the top reel's cell
 * over that reel and row 1 the first symbol of the main window.
 */
export type KrakenCell = number
export const krakenCell = (reel: number, row: number): KrakenCell => reel * 8 + row
export const krakenCellReel = (cell: KrakenCell) => cell >> 3
export const krakenCellRow = (cell: KrakenCell) => cell & 7

export type KrakenMove =
    /** Reels torn open: `add` holds the symbols that appear below, top to bottom. */
    | { kind: 'slam', reels: { reel: number, add: number[] }[] }
    /** These cells all turn into `symbol`. */
    | { kind: 'ink', cells: KrakenCell[], symbol: number }
    /** Wilds held in these cells for `tumbles` tumbles. */
    | { kind: 'grab', cells: KrakenCell[], tumbles: number }

export interface KrakenWin {
    symbol: number
    /** Reels in a row from the left, 2-6. */
    count: number
    ways: number
    /** pay × ways, × bet, before the multiplier. */
    pay: number
}

export interface KrakenStep {
    wins: KrakenWin[]
    multiplier: number
    /** This tumble's win with the multiplier, × bet. */
    pay: number
    /** What falls in per reel (top to bottom) and slides in on the top reel (left to right). */
    drops: KrakenBoard
}

export interface KrakenSpin {
    /** The board as it lands, before the Kraken moves. */
    board: KrakenBoard
    moves: KrakenMove[]
    steps: KrakenStep[]
    /** The multiplier this spin starts on. */
    multiplier: number
    /** × bet. */
    win: number
    /** The Deep: marks passed on this spin (indexes in KW_MARKS) and reels locked at seven high from the next spin. */
    marks?: number[]
    locks?: number[]
    /** The last spin at the Trench. */
    finale?: boolean
}

export interface KrakenDeep {
    /** Free spins awarded at the start. */
    awarded: number
    /** Tumbles already counted at the start (a buy can start deeper). */
    startTumbles: number
    startLocks: number[]
    spins: KrakenSpin[]
    /** Tumbles counted at the end. */
    tumbles: number
    /** × bet, before the round's cap. */
    win: number
}

export interface KrakenWaysResult {
    buy: KrakenBuy | null
    /** Total win × bet, capped at KW_MAX_WIN. */
    win: number
    capped: boolean
    base: KrakenSpin
    /** Scatters on the board when the base spin came to rest. */
    scatters: number
    deep: KrakenDeep | null
}

/** Strip float noise: every amount is kept to a millionth of the bet. */
const round6 = (value: number) => Math.round(value * 1e6) / 1e6

export function parseKrakenWaysOptions(options: Record<string, unknown>): KrakenWaysOptions {
    for (const key of Object.keys(options)) if (key !== 'buy') throw new RangeError(`Unknown option ${key}`)
    if (options.buy === undefined) return {}
    if (options.buy !== 'deep' && options.buy !== 'midnight') throw new RangeError('Unknown buy')
    return { buy: options.buy }
}

export function krakenwaysStake(bet: number, options: KrakenWaysOptions): number {
    return options.buy ? costFor(bet, KW_BUY_COSTS[options.buy]) : bet
}

/** Cumulative weights, so a draw is one roll and a short scan. */
function cumulative(weights: readonly number[]): Float64Array {
    const out = new Float64Array(weights.length)
    let sum = 0
    weights.forEach((w, i) => {
        sum += w
        out[i] = sum
    })
    return out
}

function draw(rng: Rng, table: Float64Array): number {
    const roll = rng.next() * table[table.length - 1]!
    let i = 0
    while (i < table.length - 1 && roll >= table[i]!) i++
    return i
}

const valueTable = (rows: readonly (readonly [number, number])[]) => ({ values: rows.map(r => r[0]), table: cumulative(rows.map(r => r[1])) })
const OUTER = valueTable(OUTER_HEIGHTS)
const INNER = valueTable(INNER_HEIGHTS)
const DEEP_OUTER = valueTable(DEEP_OUTER_HEIGHTS)
const DEEP_INNER = valueTable(DEEP_INNER_HEIGHTS)
const SLAMS = valueTable(SLAM_REELS)
const GRABS = valueTable(GRAB_WILDS)
const INK_TABLE = cumulative(INK_WEIGHTS)
// Reels draw pay symbols and scatters; the top reel wilds too. The Deep has no scatters.
const REEL_BASE = cumulative([...PAY_WEIGHTS, 0, SCATTER_WEIGHT])
const REEL_DEEP = cumulative([...PAY_WEIGHTS])
const TOP_BASE = cumulative([...PAY_WEIGHTS, WILD_WEIGHT, SCATTER_WEIGHT])
const TOP_DEEP = cumulative([...PAY_WEIGHTS, WILD_WEIGHT])

/** Most symbols the main window of a reel can show. */
export const krakenMaxRows = (reel: number) => (reel === 0 || reel === KW_REELS - 1 ? KW_MAX_HEIGHT : KW_MAX_HEIGHT - 1)
const hasTop = (reel: number) => reel > 0 && reel < KW_REELS - 1

/** Ways in play: the product of every reel's height, its top reel cell included. */
export function krakenWaysOf(board: KrakenBoard): number {
    let ways = 1
    for (let reel = 0; reel < KW_REELS; reel++) ways *= board.reels[reel]!.length + (hasTop(reel) ? 1 : 0)
    return ways
}

const counts = new Int32Array(KW_REELS * KW_SYMBOLS.length)

/** Every winning symbol on the board. Wilds stand in for all pay symbols; reel 1 never holds one. */
export function krakenWins(board: KrakenBoard): KrakenWin[] {
    const width = KW_SYMBOLS.length
    counts.fill(0)
    for (let reel = 0; reel < KW_REELS; reel++) {
        for (const symbol of board.reels[reel]!) counts[reel * width + symbol]!++
        if (hasTop(reel)) counts[reel * width + board.top[reel - 1]!]!++
    }
    const wins: KrakenWin[] = []
    for (let symbol = 0; symbol < KW_PAY_SYMBOLS; symbol++) {
        let ways = 1
        let count = 0
        for (let reel = 0; reel < KW_REELS; reel++) {
            const n = counts[reel * width + symbol]! + counts[reel * width + KW_WILD]!
            if (n === 0) break
            ways *= n
            count++
        }
        if (count < 2) continue
        const each = KW_PAYS[symbol]![count - 2]!
        if (each > 0) wins.push({ symbol, count, ways, pay: round6(each * ways) })
    }
    return wins
}

export function krakenSymbolAt(board: KrakenBoard, cell: KrakenCell): number {
    const reel = krakenCellReel(cell)
    const row = krakenCellRow(cell)
    return row === 0 ? board.top[reel - 1]! : board.reels[reel]![row - 1]!
}

/** The cells that make up these wins, top reel included. */
export function krakenWinCells(board: KrakenBoard, wins: readonly KrakenWin[]): KrakenCell[] {
    const reach = new Array<number>(KW_SYMBOLS.length).fill(0)
    let longest = 0
    for (const win of wins) {
        reach[win.symbol] = win.count
        longest = Math.max(longest, win.count)
    }
    reach[KW_WILD] = longest
    const cells: KrakenCell[] = []
    for (let reel = 0; reel < longest; reel++) {
        if (hasTop(reel) && reel < reach[board.top[reel - 1]!]!) cells.push(krakenCell(reel, 0))
        const column = board.reels[reel]!
        for (let row = 0; row < column.length; row++) if (reel < reach[column[row]!]!) cells.push(krakenCell(reel, row + 1))
    }
    return cells
}

/**
 * Clear `removed`, let the rest settle and fill the gaps. Held cells don't
 * move: symbols fall (and slide) past them. `next(reel)` supplies what comes
 * in; reel -1 is the top reel. Returns what came in.
 */
function settle(board: KrakenBoard, removed: ReadonlySet<KrakenCell>, held: ReadonlySet<KrakenCell>, next: (reel: number) => number): KrakenBoard {
    const drops: KrakenBoard = { reels: [], top: [] }
    for (let reel = 0; reel < KW_REELS; reel++) {
        const column = board.reels[reel]!
        const came: number[] = []
        let write = column.length - 1
        const isHeld = (row: number) => held.has(krakenCell(reel, row + 1))
        while (write >= 0 && isHeld(write)) write--
        for (let row = column.length - 1; row >= 0; row--) {
            if (isHeld(row) || removed.has(krakenCell(reel, row + 1))) continue
            column[write] = column[row]!
            write--
            while (write >= 0 && isHeld(write)) write--
        }
        while (write >= 0) {
            const symbol = next(reel)
            column[write] = symbol
            came.unshift(symbol)
            write--
            while (write >= 0 && isHeld(write)) write--
        }
        drops.reels.push(came)
    }
    const top = board.top
    const isHeld = (i: number) => held.has(krakenCell(i + 1, 0))
    let write = 0
    while (write < KW_TOP_CELLS && isHeld(write)) write++
    for (let i = 0; i < KW_TOP_CELLS; i++) {
        if (isHeld(i) || removed.has(krakenCell(i + 1, 0))) continue
        top[write] = top[i]!
        write++
        while (write < KW_TOP_CELLS && isHeld(write)) write++
    }
    while (write < KW_TOP_CELLS) {
        const symbol = next(-1)
        top[write] = symbol
        drops.top.push(symbol)
        write++
        while (write < KW_TOP_CELLS && isHeld(write)) write++
    }
    return drops
}

/** The client's replay of one tumble: the same settling, fed with the drops the server drew. */
export function applyKrakenTumble(board: KrakenBoard, removed: ReadonlySet<KrakenCell>, held: ReadonlySet<KrakenCell>, drops: KrakenBoard): KrakenBoard {
    const next = cloneKrakenBoard(board)
    // Reels fill from the bottom up, so the lowest drop is drawn first.
    const left = drops.reels.map(column => column.length)
    let slid = 0
    settle(next, removed, held, reel => (reel < 0 ? drops.top[slid++]! : drops.reels[reel]![--left[reel]!]!))
    return next
}

export function cloneKrakenBoard(board: KrakenBoard): KrakenBoard {
    return { reels: board.reels.map(column => column.slice()), top: board.top.slice() }
}

/** The board after a Kraken move. */
export function applyKrakenMove(board: KrakenBoard, move: KrakenMove): KrakenBoard {
    const next = cloneKrakenBoard(board)
    if (move.kind === 'slam') {
        for (const { reel, add } of move.reels) next.reels[reel]!.push(...add)
        return next
    }
    const symbol = move.kind === 'ink' ? move.symbol : KW_WILD
    for (const cell of move.cells) {
        const reel = krakenCellReel(cell)
        const row = krakenCellRow(cell)
        if (row === 0) next.top[reel - 1] = symbol
        else next.reels[reel]![row - 1] = symbol
    }
    return next
}

export function countKrakenScatters(board: KrakenBoard): number {
    let n = 0
    for (const column of board.reels) for (const symbol of column) if (symbol === KW_SCATTER) n++
    for (const symbol of board.top) if (symbol === KW_SCATTER) n++
    return n
}

function shuffled<T>(rng: Rng, items: T[], count: number): T[] {
    const n = Math.min(count, items.length)
    for (let i = 0; i < n; i++) {
        const j = i + Math.floor(rng.next() * (items.length - i))
        const swap = items[i]!
        items[i] = items[j]!
        items[j] = swap
    }
    return items.slice(0, n)
}

interface SpinSetup {
    deep: boolean
    chance: Readonly<Record<'slam' | 'ink' | 'grab', number>>
    /** At least one move strikes. */
    guaranteed: boolean
    grabTumbles: number
    /** Reels that land fully open. */
    locks: readonly number[]
    finale: boolean
    /** Scatters forced onto the board (a buy). */
    scatters: number
    multiplier: number
    /** What the round can still pay, × bet. */
    room: number
}

const BASE_SETUP: SpinSetup = {
    deep: false, chance: KW_MOVE_CHANCE, guaranteed: false, grabTumbles: KW_GRAB_TUMBLES,
    locks: [], finale: false, scatters: 0, multiplier: 1, room: KW_MAX_WIN
}

function landBoard(rng: Rng, setup: SpinSetup): KrakenBoard {
    const reelTable = setup.deep ? REEL_DEEP : REEL_BASE
    const topTable = setup.deep ? TOP_DEEP : TOP_BASE
    const reels: number[][] = []
    for (let reel = 0; reel < KW_REELS; reel++) {
        const heights = hasTop(reel) ? (setup.deep ? DEEP_INNER : INNER) : (setup.deep ? DEEP_OUTER : OUTER)
        let height = heights.values[draw(rng, heights.table)]!
        if (setup.locks.includes(reel)) height = krakenMaxRows(reel)
        const column: number[] = []
        for (let row = 0; row < height; row++) column.push(draw(rng, reelTable))
        reels.push(column)
    }
    const top: number[] = []
    for (let i = 0; i < KW_TOP_CELLS; i++) top.push(draw(rng, topTable))
    const board = { reels, top }
    if (setup.scatters > 0) {
        // A buy: that many reels get a scatter; whatever the draw brought stays.
        const missing = setup.scatters - countKrakenScatters(board)
        const free = [0, 1, 2, 3, 4, 5].filter(reel => !reels[reel]!.includes(KW_SCATTER))
        for (const reel of shuffled(rng, free, Math.max(0, missing))) {
            const column = reels[reel]!
            column[Math.floor(rng.next() * column.length)] = KW_SCATTER
        }
    }
    return board
}

function slamMove(rng: Rng, board: KrakenBoard, setup: SpinSetup): KrakenMove | null {
    const open = [0, 1, 2, 3, 4, 5].filter(reel => board.reels[reel]!.length < krakenMaxRows(reel))
    if (open.length === 0) return null
    const count = setup.finale ? open.length : SLAMS.values[draw(rng, SLAMS.table)]!
    const table = setup.deep ? REEL_DEEP : REEL_BASE
    const reels = (setup.finale ? open : shuffled(rng, open, count).sort((a, b) => a - b)).map((reel) => {
        const add: number[] = []
        for (let row = board.reels[reel]!.length; row < krakenMaxRows(reel); row++) add.push(draw(rng, table))
        return { reel, add }
    })
    return { kind: 'slam', reels }
}

function inkMove(rng: Rng, board: KrakenBoard, setup: SpinSetup): KrakenMove | null {
    const cells: KrakenCell[] = []
    for (let reel = 0; reel < KW_REELS; reel++) {
        if (hasTop(reel) && board.top[reel - 1]! < KW_PAY_SYMBOLS) cells.push(krakenCell(reel, 0))
        const column = board.reels[reel]!
        for (let row = 0; row < column.length; row++) if (column[row]! < KW_PAY_SYMBOLS) cells.push(krakenCell(reel, row + 1))
    }
    if (cells.length === 0) return null
    const [low, high] = INK_SHARE[setup.finale ? 'finale' : setup.deep ? 'deep' : 'base']
    const share = low + rng.next() * (high - low)
    const count = Math.max(4, Math.round(cells.length * share))
    return { kind: 'ink', cells: shuffled(rng, cells, count).sort((a, b) => a - b), symbol: draw(rng, INK_TABLE) }
}

function grabMove(rng: Rng, board: KrakenBoard, setup: SpinSetup): KrakenMove | null {
    const count = setup.finale ? 2 : GRABS.values[draw(rng, GRABS.table)]!
    const cells: KrakenCell[] = []
    for (const reel of shuffled(rng, [1, 2, 3, 4], count)) {
        const free: KrakenCell[] = []
        if (board.top[reel - 1]! < KW_PAY_SYMBOLS) free.push(krakenCell(reel, 0))
        const column = board.reels[reel]!
        for (let row = 0; row < column.length; row++) if (column[row]! < KW_PAY_SYMBOLS) free.push(krakenCell(reel, row + 1))
        if (free.length > 0) cells.push(free[Math.floor(rng.next() * free.length)]!)
    }
    return cells.length > 0 ? { kind: 'grab', cells: cells.sort((a, b) => a - b), tumbles: setup.grabTumbles } : null
}

/** Safety net only: a spin that still wins after this many tumbles stops. */
const MAX_TUMBLES = 200

function playSpin(rng: Rng, setup: SpinSetup): { spin: KrakenSpin, rest: KrakenBoard, capped: boolean } {
    let board = landBoard(rng, setup)
    const spin: KrakenSpin = { board, moves: [], steps: [], multiplier: setup.multiplier, win: 0 }

    let slam = rng.next() < setup.chance.slam
    let ink = rng.next() < setup.chance.ink
    let grab = rng.next() < setup.chance.grab
    if (setup.guaranteed && !slam && !ink && !grab) {
        const roll = rng.next()
        slam = roll < 0.38
        ink = !slam && roll < 0.66
        grab = !slam && !ink
    }
    if (setup.finale) slam = ink = grab = true
    const strike = (move: KrakenMove | null) => {
        if (!move) return
        spin.moves.push(move)
        board = applyKrakenMove(board, move)
    }
    if (slam) strike(slamMove(rng, board, setup))
    if (ink) strike(inkMove(rng, board, setup))
    if (grab) strike(grabMove(rng, board, setup))
    // The replay keeps the landed board; tumbles work on a copy.
    if (spin.moves.length === 0) board = cloneKrakenBoard(board)

    const grip = spin.moves.find(move => move.kind === 'grab')
    let held: ReadonlySet<KrakenCell> = new Set(grip?.kind === 'grab' ? grip.cells : [])
    let holdLeft = grip?.kind === 'grab' ? grip.tumbles : 0
    const reelTable = setup.deep ? REEL_DEEP : REEL_BASE
    const topTable = setup.deep ? TOP_DEEP : TOP_BASE
    const next = (reel: number) => draw(rng, reel < 0 ? topTable : reelTable)

    let multiplier = setup.multiplier
    for (let i = 0; i < MAX_TUMBLES; i++) {
        const wins = krakenWins(board)
        if (wins.length === 0) break
        const pay = round6(wins.reduce((sum, win) => sum + win.pay, 0) * multiplier)
        const removed = new Set(krakenWinCells(board, wins).filter(cell => !held.has(cell)))
        const drops = settle(board, removed, held, next)
        spin.steps.push({ wins, multiplier, pay, drops })
        spin.win = round6(spin.win + pay)
        multiplier++
        if (--holdLeft <= 0) held = new Set()
        if (spin.win >= setup.room) return { spin, rest: board, capped: true }
    }
    return { spin, rest: board, capped: false }
}

/** The free spins, resolved in full. */
export function playKrakenDeep(rng: Rng, awarded: number, startTumbles = 0, room = KW_MAX_WIN): { deep: KrakenDeep, capped: boolean } {
    const deep: KrakenDeep = { awarded, startTumbles, startLocks: [], spins: [], tumbles: startTumbles, win: 0 }
    const locks: number[] = []
    const lockReel = () => {
        const free = [1, 2, 3, 4].filter(reel => !locks.includes(reel))
        const reel = free[Math.floor(rng.next() * free.length)]!
        locks.push(reel)
        return reel
    }
    const reached = (id: KrakenMark) => deep.tumbles >= KW_MARKS.find(mark => mark.id === id)!.tumbles
    if (reached('midnight')) deep.startLocks.push(lockReel())
    if (reached('abyss')) deep.startLocks.push(lockReel())

    const run = (finale: boolean) => {
        const { spin, capped } = playSpin(rng, {
            deep: true,
            chance: DEEP_MOVE_CHANCE,
            guaranteed: reached('twilight'),
            grabTumbles: KW_GRAB_TUMBLES,
            locks,
            finale,
            scatters: 0,
            multiplier: deep.tumbles + 1,
            room: room - deep.win
        })
        const before = deep.tumbles
        deep.tumbles += spin.steps.length
        deep.win = round6(deep.win + spin.win)
        if (finale) spin.finale = true
        deep.spins.push(spin)
        if (capped) return true
        const marks = KW_MARKS.flatMap((mark, i) => (before < mark.tumbles && deep.tumbles >= mark.tumbles ? [i] : []))
        if (marks.length > 0 && !finale) {
            spin.marks = marks
            spin.locks = []
            for (const i of marks) {
                left += KW_MARKS[i]!.spins
                if (KW_MARKS[i]!.id === 'midnight' || KW_MARKS[i]!.id === 'abyss') spin.locks.push(lockReel())
            }
        }
        return false
    }

    let left = awarded
    while (left > 0) {
        left--
        if (run(false)) return { deep, capped: true }
    }
    return { deep, capped: reached('trench') && run(true) }
}

/** Free spins for this many scatters; 0 below the trigger. */
export function krakenDeepSpins(scatters: number): number {
    if (scatters < KW_SCATTERS_FOR_DEEP) return 0
    return KW_DEEP_SPINS[Math.min(scatters - KW_SCATTERS_FOR_DEEP, KW_DEEP_SPINS.length - 1)]!
}

export function playKrakenWays(rng: Rng, options: KrakenWaysOptions = {}): KrakenWaysResult {
    const buy = options.buy ?? null
    const setup = buy ? { ...BASE_SETUP, scatters: KW_SCATTERS_FOR_DEEP, chance: { slam: 0, ink: 0, grab: 0 } } : BASE_SETUP
    const { spin: base, rest, capped } = playSpin(rng, setup)
    const scatters = countKrakenScatters(rest)
    if (capped) return { buy, win: KW_MAX_WIN, capped, base, scatters, deep: null }
    const spins = krakenDeepSpins(scatters)
    if (spins === 0) return { buy, win: base.win, capped: false, base, scatters, deep: null }
    const dive = buy === 'midnight'
        ? playKrakenDeep(rng, KW_MIDNIGHT_SPINS, KW_MARKS[1]!.tumbles, KW_MAX_WIN - base.win)
        : playKrakenDeep(rng, spins, 0, KW_MAX_WIN - base.win)
    return {
        buy,
        win: dive.capped ? KW_MAX_WIN : round6(base.win + dive.deep.win),
        capped: dive.capped,
        base,
        scatters,
        deep: dive.deep
    }
}

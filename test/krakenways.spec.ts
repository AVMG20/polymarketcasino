import { describe, expect, it } from 'vitest'
import { isCoinAmount, normalizeCoins, payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import {
    applyKrakenMove,
    applyKrakenTumble,
    countKrakenScatters,
    krakenCell,
    krakenCellReel,
    krakenCellRow,
    krakenDeepSpins,
    krakenDepth,
    krakenMaxRows,
    krakenSymbolAt,
    krakenWaysOf,
    krakenWinCells,
    krakenWins,
    KW_BUY_COSTS,
    KW_GRAB_TUMBLES,
    KW_MARKS,
    KW_MAX_WAYS,
    KW_MAX_WIN,
    KW_MIDNIGHT_SPINS,
    KW_PAY_SYMBOLS,
    KW_PAYS,
    KW_SCATTER,
    KW_WILD,
    playKrakenDeep,
    playKrakenWays,
    type KrakenBoard,
    type KrakenCell,
    type KrakenSpin,
    type KrakenWaysResult
} from '../shared/slots/krakenways'
import { serverGame } from '../server/utils/games'
import { playRound } from '../server/utils/rounds'
import { coinsOf, ledgerSum, seedPlayer } from './setup/players'

const TEN = 0
const JACK = 1
const PEARL = 5
const HELMET = 9

/** Replays a spin with the shared helpers, checking every step; returns the board at rest. */
function replay(spin: KrakenSpin): KrakenBoard {
    let board = spin.board
    let held: ReadonlySet<KrakenCell> = new Set()
    let grip = 0
    for (const move of spin.moves) {
        if (move.kind === 'slam') {
            for (const { reel, add } of move.reels) {
                expect(add.length).toBeGreaterThan(0)
                expect(board.reels[reel]!.length + add.length).toBe(krakenMaxRows(reel))
            }
        } else {
            for (const cell of move.cells) expect(krakenSymbolAt(board, cell)).toBeLessThan(KW_PAY_SYMBOLS)
        }
        board = applyKrakenMove(board, move)
        if (move.kind === 'ink') for (const cell of move.cells) expect(krakenSymbolAt(board, cell)).toBe(move.symbol)
        if (move.kind === 'grab') {
            held = new Set(move.cells)
            grip = move.tumbles
        }
    }
    let win = 0
    for (const [i, step] of spin.steps.entries()) {
        expect(step.multiplier).toBe(spin.multiplier + i)
        expect(step.wins).toEqual(krakenWins(board))
        expect(step.wins.length).toBeGreaterThan(0)
        expect(step.pay).toBeCloseTo(step.wins.reduce((sum, w) => sum + w.pay, 0) * step.multiplier, 5)
        const removed = new Set(krakenWinCells(board, step.wins).filter(cell => !held.has(cell)))
        const heights = board.reels.map(column => column.length)
        board = applyKrakenTumble(board, removed, held, step.drops)
        expect(board.reels.map(column => column.length)).toEqual(heights)
        for (const cell of held) expect(krakenSymbolAt(board, cell)).toBe(KW_WILD)
        if (--grip <= 0) held = new Set()
        win += step.pay
    }
    expect(spin.win).toBeCloseTo(win, 4)
    return board
}

describe('kraken ways pays', () => {
    const board = (reels: number[][], top: number[]): KrakenBoard => ({ reels, top })

    it('counts ways as the product of the reel heights, the top reel included', () => {
        expect(krakenWaysOf(board([[0, 0], [0], [0], [0], [0], [0, 0]], [0, 0, 0, 0]))).toBe(64)
        const full = board([0, 1, 2, 3, 4, 5].map(reel => Array<number>(krakenMaxRows(reel)).fill(TEN)), [0, 0, 0, 0])
        expect(krakenWaysOf(full)).toBe(KW_MAX_WAYS)
    })

    it('multiplies matching symbols on neighbouring reels from the left', () => {
        // Tens: 2 on reel 1, 1 + the top reel on reel 2, 1 on reel 3, none on reel 4.
        const wins = krakenWins(board([[TEN, TEN, JACK], [TEN, PEARL], [TEN], [PEARL], [PEARL], [JACK, JACK]], [TEN, PEARL, PEARL, PEARL]))
        expect(wins).toEqual([{ symbol: TEN, count: 3, ways: 4, pay: KW_PAYS[TEN]![1]! * 4 }])
    })

    it('lets a wild stand in, and pays only the helmet from two reels', () => {
        const wins = krakenWins(board([[HELMET, JACK], [HELMET], [PEARL], [PEARL], [PEARL], [TEN, TEN]], [PEARL, PEARL, PEARL, PEARL]))
        expect(wins).toEqual([{ symbol: HELMET, count: 2, ways: 1, pay: KW_PAYS[HELMET]![0]! }])
        const wild = krakenWins(board([[JACK, TEN], [PEARL], [JACK], [PEARL], [PEARL], [TEN, TEN]], [KW_WILD, PEARL, PEARL, PEARL]))
        expect(wild).toEqual([{ symbol: JACK, count: 3, ways: 1, pay: KW_PAYS[JACK]![1]! }])
        expect(krakenWinCells(board([[JACK, TEN], [PEARL], [JACK], [PEARL], [PEARL], [TEN, TEN]], [KW_WILD, PEARL, PEARL, PEARL]), wild)).toEqual([
            krakenCell(0, 1), krakenCell(1, 0), krakenCell(2, 1)
        ])
    })

    it('never pays less for a longer run or a better symbol', () => {
        for (const [i, pays] of KW_PAYS.entries()) {
            for (let n = 1; n < pays.length; n++) expect(pays[n]!).toBeGreaterThan(pays[n - 1]!)
            if (i > 0) for (let n = 0; n < pays.length; n++) expect(pays[n]!).toBeGreaterThanOrEqual(KW_PAYS[i - 1]![n]!)
        }
    })
})

describe('kraken ways tumbles', () => {
    it('drops the main reels, slides the top reel left and leaves held wilds alone', () => {
        const board: KrakenBoard = { reels: [[1, 2, 3], [4, KW_WILD, 5], [0], [0], [0], [6, 7]], top: [1, KW_WILD, 2, 3] }
        const removed = new Set([krakenCell(0, 3), krakenCell(1, 3), krakenCell(1, 0)])
        const held = new Set([krakenCell(1, 2), krakenCell(2, 0)])
        const next = applyKrakenTumble(board, removed, held, { reels: [[8], [9], [], [], [], []], top: [5] })
        expect(next.reels[0]).toEqual([8, 1, 2])
        // The 4 falls past the held wild.
        expect(next.reels[1]).toEqual([9, KW_WILD, 4])
        // The 2 and 3 slide left around the held one; the new symbol enters on the right.
        expect(next.top).toEqual([2, KW_WILD, 3, 5])
        // The board it came from is untouched.
        expect(board.reels[0]).toEqual([1, 2, 3])
    })
})

describe('kraken ways rounds', () => {
    it('replays exactly: moves, wins, tumbles and scatters', () => {
        const rng = seededRng(42)
        const seen = new Set<string>()
        let dives = 0
        for (let i = 0; i < 6000; i++) {
            const result = playKrakenWays(rng)
            const rest = replay(result.base)
            for (const move of result.base.moves) seen.add(move.kind)
            // Reel 1 never holds a wild, so no win is made of wilds alone.
            expect(rest.reels[0]).not.toContain(KW_WILD)
            expect(result.scatters).toBe(countKrakenScatters(rest))
            expect(result.deep !== null).toBe(krakenDeepSpins(result.scatters) > 0 && !result.capped)
            expect(result.win).toBeCloseTo(Math.min(KW_MAX_WIN, result.base.win + (result.deep?.win ?? 0)), 4)
            if (result.deep) dives++
        }
        expect([...seen].sort()).toEqual(['grab', 'ink', 'slam'])
        expect(dives).toBeGreaterThan(0)
    })

    it('holds a grabbed wild for its tumbles, on reels 2 to 5 only', () => {
        const rng = seededRng(5)
        let grabs = 0
        while (grabs < 60) {
            const { base } = playKrakenWays(rng)
            const move = base.moves.find(m => m.kind === 'grab')
            if (move?.kind !== 'grab') continue
            grabs++
            expect(move.tumbles).toBe(KW_GRAB_TUMBLES)
            expect(new Set(move.cells.map(krakenCellReel)).size).toBe(move.cells.length)
            for (const cell of move.cells) {
                expect(krakenCellReel(cell)).toBeGreaterThan(0)
                expect(krakenCellReel(cell)).toBeLessThan(5)
                expect(krakenCellRow(cell)).toBeLessThanOrEqual(base.board.reels[krakenCellReel(cell)]!.length + 6)
            }
        }
    })
})

describe('the deep', () => {
    it('gives 10, 13 or 16 spins for 4, 5 or 6 scatters', () => {
        expect(krakenDeepSpins(3)).toBe(0)
        expect(krakenDeepSpins(4)).toBeGreaterThan(0)
        expect(krakenDeepSpins(5)).toBeGreaterThan(krakenDeepSpins(4))
        expect(krakenDeepSpins(6)).toBeGreaterThan(krakenDeepSpins(5))
        expect(krakenDeepSpins(9)).toBe(krakenDeepSpins(6))
    })

    it('sinks one step per tumble and never comes back up', () => {
        expect(krakenDepth(0)).toBe(0)
        for (const mark of KW_MARKS) expect(krakenDepth(mark.tumbles)).toBe(mark.metres)
        for (let i = 1; i < 60; i++) expect(krakenDepth(i)).toBeGreaterThanOrEqual(krakenDepth(i - 1))
    })

    it('never resets the multiplier and hands out every mark once, with its perks', () => {
        const rng = seededRng(9)
        let finales = 0
        for (let run = 0; run < 500; run++) {
            const { deep, capped } = playKrakenDeep(rng, 10)
            let tumbles = 0
            let owed = 10
            const passed: number[] = []
            const locks: number[] = []
            for (const spin of deep.spins) {
                expect(spin.multiplier).toBe(tumbles + 1)
                for (const reel of locks) expect(spin.board.reels[reel]).toHaveLength(krakenMaxRows(reel))
                if (tumbles >= KW_MARKS[0]!.tumbles) expect(spin.moves.length).toBeGreaterThan(0)
                if (spin.finale) {
                    finales++
                    const kinds = spin.moves.map(m => m.kind)
                    expect(kinds).toContain('ink')
                    expect(kinds).toContain('grab')
                    let board = spin.board
                    for (const move of spin.moves) board = applyKrakenMove(board, move)
                    expect(krakenWaysOf(board)).toBe(KW_MAX_WAYS)
                    expect(tumbles).toBeGreaterThanOrEqual(KW_MARKS.at(-1)!.tumbles)
                } else {
                    owed--
                }
                const rest = replay(spin)
                expect(countKrakenScatters(rest)).toBe(0)
                tumbles += spin.steps.length
                for (const mark of spin.marks ?? []) {
                    expect(tumbles).toBeGreaterThanOrEqual(KW_MARKS[mark]!.tumbles)
                    passed.push(mark)
                    owed += KW_MARKS[mark]!.spins
                }
                locks.push(...spin.locks ?? [])
            }
            expect(deep.tumbles).toBe(tumbles)
            expect(passed).toEqual([...passed.keys()])
            expect(new Set(locks).size).toBe(locks.length)
            if (!capped) {
                expect(owed).toBe(0)
                expect(!!deep.spins.at(-1)!.finale).toBe(tumbles >= KW_MARKS.at(-1)!.tumbles && passed.length === KW_MARKS.length)
            }
        }
        expect(finales).toBeGreaterThan(0)
    })

    it('stops at the cap', () => {
        const rng = seededRng(3)
        for (let i = 0; i < 40; i++) {
            const { deep, capped } = playKrakenDeep(rng, 10, 0, 5)
            const total = deep.spins.reduce((sum, spin) => sum + spin.win, 0)
            expect(capped).toBe(total >= 5)
            // Nothing is played after the cap is reached.
            if (capped) expect(total - deep.spins.at(-1)!.win).toBeLessThan(5)
        }
    })
})

describe('kraken ways on the server', () => {
    const game = serverGame('krakenways')!

    it('stakes the bet or the buy price and pays rounded down to 0.0001 coin', () => {
        for (const [options, cost] of [[{}, 1], [{ buy: 'deep' }, KW_BUY_COSTS.deep], [{ buy: 'midnight' }, KW_BUY_COSTS.midnight]] as const) {
            expect(Number.isInteger(cost)).toBe(true)
            const outcome = game.play({ bet: 12.5, options, rng: seededRng(4) })
            const result = outcome.result as KrakenWaysResult
            expect(outcome.stake).toBe(12.5 * cost)
            expect(outcome.payout).toBe(payFor(12.5, result.win))
            expect(isCoinAmount(outcome.payout)).toBe(true)
        }
    })

    it('a buy always dives; Midnight starts at its mark with a reel locked open', () => {
        const rng = seededRng(8)
        for (let i = 0; i < 150; i++) {
            const deep = playKrakenWays(rng, { buy: 'deep' })
            expect(deep.scatters).toBeGreaterThanOrEqual(4)
            expect(deep.base.moves).toEqual([])
            expect(deep.deep).toMatchObject({ startTumbles: 0, startLocks: [], awarded: krakenDeepSpins(deep.scatters) })
            const midnight = playKrakenWays(rng, { buy: 'midnight' }).deep!
            expect(midnight.awarded).toBe(KW_MIDNIGHT_SPINS)
            expect(midnight.startTumbles).toBe(KW_MARKS[1]!.tumbles)
            expect(midnight.startLocks).toHaveLength(1)
            expect(midnight.spins[0]!.multiplier).toBe(KW_MARKS[1]!.tumbles + 1)
        }
    })

    it('refuses options it does not know', () => {
        for (const options of [{ buy: true }, { buy: 'trench' }, { buy: null }, { bet: 5 }, { buy: 'deep', extra: 1 }]) {
            expect(() => game.play({ bet: 100, options, rng: seededRng(1) })).toThrow(RangeError)
        }
    })

    it('settles spins and buys through playRound', async () => {
        const id = seedPlayer(10_000_000)
        expect((await playRound(id, 'krakenways', { bet: 100 })).stake).toBe(100)
        const buy = await playRound(id, 'krakenways', { bet: 100, options: { buy: 'midnight' } })
        expect(buy.stake).toBe(100 * KW_BUY_COSTS.midnight)
        expect(buy.payout).toBe(payFor(100, (buy.result as KrakenWaysResult).win))
        await expect(playRound(id, 'krakenways', { bet: 100, options: { buy: 'free' } })).rejects.toMatchObject({ statusCode: 400 })
        await expect(playRound(id, 'krakenways', { bet: '100' })).rejects.toMatchObject({ statusCode: 400 })
        expect(ledgerSum(id)).toBe(normalizeCoins(coinsOf(id).coins - 10_000_000))
    })

    it('keeps results small enough to send', () => {
        const rng = seededRng(77)
        let largest = 0
        for (let i = 0; i < 400; i++) largest = Math.max(largest, JSON.stringify(playKrakenWays(rng, { buy: 'midnight' })).length)
        expect(largest).toBeLessThan(120_000)
    })
})

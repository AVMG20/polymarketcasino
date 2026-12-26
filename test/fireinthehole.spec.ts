import { describe, expect, it } from 'vitest'
import { costFor, isCoinAmount, payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import {
    capWin, clusterPay, detonate, findClusters, findLanterns, FITH_BONUS_SPINS, FITH_BUY_COST, FITH_COLS, FITH_GEMS, FITH_LANTERN_SPINS, FITH_LANTERNS,
    FITH_MAX_WIN, FITH_PAYS, FITH_ROWS, FITH_SIZES, FITH_START_ROWS, parseFireInTheHoleOptions, playBonus, playFireInTheHole,
    type FireCell, type FireGrid, type FireInTheHoleOutcome, type FireSymbol
} from '../shared/slots/fireinthehole'
import { serverGame } from '../server/utils/games'

const NAMES: Record<string, FireSymbol> = { q: 'quartz', a: 'amethyst', s: 'sapphire', e: 'emerald', r: 'ruby', d: 'dynamite', l: 'lantern' }

/** A grid from rows as written on screen (top row first). Missing rows are rock; `.` is filler that never touches its own kind. */
function fromRows(...rows: string[]): FireGrid {
    return Array.from({ length: FITH_COLS }, (_, col) => Array.from({ length: FITH_ROWS }, (_, row): FireSymbol => {
        const ch = rows[row]?.[col]
        if (ch === undefined) return 'rock'
        return ch === '.' ? (['sapphire', 'emerald', 'ruby'] as const)[(col + 2 * row) % 3]! : NAMES[ch]!
    }))
}

const keys = (cells: readonly FireCell[]) => cells.map(c => `${c.col}:${c.row}`).sort()

describe('fire in the hole clusters', () => {
    it('needs 5 touching gems of a kind, not 4 and not diagonally', () => {
        const five = findClusters(fromRows('qqqqq.', '......', '......'), 3)
        expect(five).toHaveLength(1)
        expect(five[0]!.gem).toBe('quartz')
        expect(keys(five[0]!.cells)).toEqual(['0:0', '1:0', '2:0', '3:0', '4:0'])
        expect(findClusters(fromRows('qqqq..', '.....q', '......'), 3)).toEqual([])
        expect(findClusters(fromRows('q.....', '.q....', '..qqq.'), 3)).toEqual([])
    })

    it('lets dynamite join every cluster it touches, but never makes one of dynamite', () => {
        expect(findClusters(fromRows('qqdqq.', '......', '......'), 3)[0]!.cells).toHaveLength(5)
        const both = findClusters(fromRows('qqqqda', '....aa', '....a.'), 3)
        expect(both.map(c => c.gem)).toEqual(['quartz', 'amethyst'])
        expect(both.every(c => c.cells.some(cell => cell.col === 4 && cell.row === 0))).toBe(true)
        expect(findClusters(fromRows('dddddl', 'llllll', 'llllll'), 3)).toEqual([])
    })

    it('pays by size, more for every step and every better gem', () => {
        for (const gem of FITH_GEMS) {
            expect(clusterPay(gem, 4)).toBe(0)
            FITH_SIZES.forEach((size, i) => expect(clusterPay(gem, size)).toBe(FITH_PAYS[gem][i]))
            expect(clusterPay(gem, 9)).toBe(clusterPay(gem, 8))
            expect(clusterPay(gem, 36)).toBe(FITH_PAYS[gem].at(-1))
            expect([...FITH_PAYS[gem]].sort((a, b) => a - b)).toEqual([...FITH_PAYS[gem]])
        }
        for (let i = 1; i < FITH_GEMS.length; i++) expect(clusterPay(FITH_GEMS[i]!, 5)).toBeGreaterThan(clusterPay(FITH_GEMS[i - 1]!, 5))
    })
})

describe('fire in the hole dynamite', () => {
    it('clears its 8 neighbours, spares lanterns and sets off other dynamite', () => {
        const { blasts, cleared } = detonate(fromRows('......', '.dd...', 'l.....'), 3)
        expect(blasts).toEqual([{ col: 1, row: 1, chained: false }, { col: 2, row: 1, chained: true }])
        expect(keys(cleared)).toEqual(['0:0', '0:1', '1:0', '1:1', '1:2', '2:0', '2:1', '2:2', '3:0', '3:1', '3:2'])
    })

    it('goes off everywhere, not only where a cluster is', () => {
        const { blasts } = detonate(fromRows('d.....', '......', '.....d'), 3)
        expect(blasts.map(b => b.chained)).toEqual([false, false])
    })
})

/** Everything a round claims has to follow from what it shows. */
function checkRound(o: FireInTheHoleOutcome) {
    let grid = o.grid.map(col => [...col])
    let rows = FITH_START_ROWS
    let total = 0
    if (o.thrown) {
        expect(findClusters(grid, rows)).toEqual([])
        expect(o.thrown.filter(c => c.row === rows - 1).length).toBeGreaterThanOrEqual(2)
        for (const { col, row } of o.thrown) {
            expect(grid[col]![row]).not.toBe('lantern')
            grid[col]![row] = 'dynamite'
        }
    }
    o.steps.forEach((step, i) => {
        expect(step.multiplier).toBe(i + 1)
        const found = findClusters(grid, rows)
        expect(step.clusters.map(c => c.cells)).toEqual(found.map(c => c.cells))
        for (const c of step.clusters) expect(c.pay).toBeCloseTo(clusterPay(c.gem, c.cells.length) * step.multiplier, 6)
        const { blasts } = detonate(grid, rows)
        expect(step.blasts).toEqual(blasts)
        const low = blasts.filter(b => b.row === rows - 1).length
        expect(step.opened.map(r => r.row)).toEqual(Array.from({ length: Math.min(low, FITH_ROWS - rows) }, (_, k) => rows + k))
        for (const { row, symbols, coins } of step.opened) {
            expect(coins.length).toBeGreaterThan(0)
            expect(coins.map(c => c.col)).toEqual(symbols.flatMap((s, col) => (s === 'coin' ? [col] : [])))
            if (row === FITH_ROWS - 1) expect(coins).toHaveLength(FITH_COLS)
        }
        const pay = step.clusters.reduce((sum, c) => sum + c.pay, 0) + step.opened.flatMap(r => r.coins).reduce((sum, c) => sum + c.value, 0)
        expect(step.pay).toBeCloseTo(pay, 6)
        // What was not cleared drops to the bottom in its own order.
        const gone = new Set(keys(step.cleared))
        for (let col = 0; col < FITH_COLS; col++) {
            const kept = [...grid[col]!.slice(0, rows).filter((_, row) => !gone.has(`${col}:${row}`)), ...step.opened.map(r => r.symbols[col]!).filter(s => s !== 'coin')]
            expect(step.grid[col]!.slice(step.rows - kept.length, step.rows)).toEqual(kept)
            expect(step.grid[col]!.slice(step.rows).every(s => s === 'rock')).toBe(true)
            expect(step.grid[col]!.slice(0, step.rows).some(s => s === 'rock' || s === 'coin')).toBe(false)
        }
        total += step.pay
        rows = step.rows
        grid = step.grid
    })
    expect(o.rows).toBe(rows)
    expect(o.baseWin).toBeCloseTo(total, 6)
    expect(findClusters(grid, rows)).toEqual([])
    expect(grid.flat()).not.toContain('dynamite')
    expect(o.lanterns).toEqual(findLanterns(grid, rows))
    expect(o.feature).toBe(o.lanterns.length >= FITH_LANTERNS)
    expect(o.feature).toBe(o.bonus !== null)
    expect(o.win).toBeCloseTo(Math.min(FITH_MAX_WIN, total + (o.bonus?.win ?? 0)), 6)
}

describe('fire in the hole rounds', () => {
    it('can be replayed step by step, and ends in a quiet shaft', () => {
        const rng = seededRng(42)
        let features = 0
        let throws = 0
        let deepest = 0
        for (let i = 0; i < 2500; i++) {
            const outcome = playFireInTheHole(rng)
            checkRound(outcome)
            expect(outcome.buy).toBeNull()
            if (outcome.bonus) features++
            if (outcome.thrown) throws++
            deepest = Math.max(deepest, outcome.rows)
        }
        expect(features).toBeGreaterThan(0)
        expect(throws).toBeGreaterThan(0)
        expect(deepest).toBe(FITH_ROWS)
    })

    it('digs all the way down on a bought dig', () => {
        const rng = seededRng(7)
        for (let i = 0; i < 150; i++) {
            const outcome = playFireInTheHole(rng, { buy: 'dig' })
            checkRound(outcome)
            expect(outcome.buy).toBe('dig')
            expect(outcome.thrown).toHaveLength(FITH_ROWS - FITH_START_ROWS)
            expect(outcome.steps[0]!.rows).toBe(FITH_ROWS)
        }
    })

    it('goes straight to the bonus on a bought bonus', () => {
        const rng = seededRng(7)
        for (let i = 0; i < 150; i++) {
            const outcome = playFireInTheHole(rng, { buy: 'bonus' })
            checkRound(outcome)
            expect(outcome).toMatchObject({ buy: 'bonus', feature: true, baseWin: 0, steps: [], thrown: null, rows: FITH_START_ROWS })
            expect(outcome.lanterns).toHaveLength(FITH_LANTERNS)
            expect(outcome.win).toBeCloseTo(outcome.bonus!.win, 6)
        }
    })

    it('caps the round at the max win', () => {
        expect(capWin(FITH_MAX_WIN * 3)).toEqual({ win: FITH_MAX_WIN, capped: true })
        expect(capWin(FITH_MAX_WIN)).toEqual({ win: FITH_MAX_WIN, capped: true })
        expect(capWin(12.5)).toEqual({ win: 12.5, capped: false })
    })

    it('stays small enough to send', () => {
        const rng = seededRng(3)
        let largest = 0
        for (let i = 0; i < 2000; i++) largest = Math.max(largest, JSON.stringify(playFireInTheHole(rng, i % 4 ? {} : { buy: i % 8 ? 'dig' : 'bonus' })).length)
        expect(largest).toBeLessThan(40_000)
    })
})

describe('the Glitterdeep', () => {
    it('keeps every coin, moves values by the rules and pays the vault and the last cart', () => {
        const rng = seededRng(3)
        const seen = new Set<string>()
        for (let run = 0; run < 400; run++) {
            const startRows = FITH_START_ROWS + (run % 4)
            const lanterns = Array.from({ length: 3 + (run % 3) }, (_, i) => ({ col: i, row: i % 3 }))
            const bonus = playBonus(rng, lanterns, startRows)
            expect(bonus.startSpins).toBe(FITH_BONUS_SPINS + (lanterns.length - FITH_LANTERNS) * FITH_LANTERN_SPINS)
            expect(keys(bonus.start)).toEqual(keys(lanterns))
            const board = new Map(bonus.start.map(c => [`${c.col}:${c.row}`, c.value]))
            let rows = startRows
            let left = bonus.startSpins
            let vault = 0
            for (const spin of bonus.spins) {
                left--
                for (const drop of spin.drops) {
                    seen.add(drop.kind)
                    expect(drop.row).toBeLessThan(rows)
                    expect(board.has(`${drop.col}:${drop.row}`)).toBe(false)
                }
                const of = (kind: string) => spin.drops.filter(d => d.kind === kind)
                for (const c of [...of('coin'), ...spin.opened.flatMap(r => r.coins)]) board.set(`${c.col}:${c.row}`, c.value)
                expect(spin.opened).toHaveLength(Math.min(of('dynamite').length, FITH_ROWS - rows))
                rows += spin.opened.length
                left += spin.opened.length
                for (const pick of of('pickaxe')) for (const [k, v] of board) board.set(k, v + pick.value)
                for (let i = 0; i < of('double').length; i++) for (const [k, v] of board) board.set(k, v * 2)
                const worth = [...board.values()].reduce((a, b) => a + b, 0)
                expect(spin.carted).toBeCloseTo(worth * of('cart').length, 5)
                vault += spin.carted
                expect(spin.vault).toBeCloseTo(vault, 5)
                expect(spin.rows).toBe(rows)
                expect(spin.left).toBe(left)
                expect(spin.coins).toHaveLength(board.size)
                for (const c of spin.coins) expect(c.value).toBeCloseTo(board.get(`${c.col}:${c.row}`)!, 5)
            }
            expect(left).toBe(0)
            expect(bonus.last).toBeCloseTo([...board.values()].reduce((a, b) => a + b, 0), 5)
            expect(bonus.win).toBeCloseTo(vault + bonus.last, 5)
        }
        expect([...seen].sort()).toEqual(['cart', 'coin', 'double', 'dynamite', 'pickaxe'])
    })
})

describe('fire in the hole on the server', () => {
    const game = serverGame('fireinthehole')!

    it('stakes the bet, or bet × the price of the buy, and pays rounded down to 0.0001 coin', () => {
        for (const buy of [undefined, 'dig', 'bonus'] as const) {
            const outcome = game.play({ bet: 12.5, options: buy ? { buy } : {}, rng: seededRng(1) })
            const { win } = outcome.result as FireInTheHoleOutcome
            expect(outcome.stake).toBe(buy ? costFor(12.5, FITH_BUY_COST[buy]) : 12.5)
            expect(outcome.payout).toBe(payFor(12.5, win))
            expect(isCoinAmount(outcome.payout)).toBe(true)
            expect(outcome.summary).toMatchObject({ bet: 12.5, buy: buy ?? null, win, feature: buy === 'bonus' })
        }
        for (const cost of Object.values(FITH_BUY_COST)) expect(Number.isInteger(cost)).toBe(true)
    })

    it('refuses anything but its own buys', () => {
        expect(parseFireInTheHoleOptions({})).toEqual({})
        expect(parseFireInTheHoleOptions({ buy: 'dig' })).toEqual({ buy: 'dig' })
        for (const buy of [true, 1, 'yes', '', {}, ['dig']]) {
            expect(() => parseFireInTheHoleOptions({ buy })).toThrow(RangeError)
            expect(() => game.play({ bet: 100, options: { buy }, rng: seededRng(1) })).toThrow(RangeError)
        }
    })
})

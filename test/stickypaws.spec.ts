import { describe, expect, it } from 'vitest'
import { costFor, isCoinAmount, payFor } from '../shared/money'
import { seededRng, type Rng } from '../shared/rng'
import {
    clusterPay, findClusters, lightUp, parseStickyPawsOptions, playFeature, playStickyPaws, SP_AROUND, SP_BUY_COST, SP_CELLS, SP_COLS, SP_EXTRA, SP_MAX_WIN,
    SP_PAY_SYMBOLS, SP_PAYS, SP_ROWS, SP_SIRENS, SP_SIZES, SP_SPINS,
    type PawGrid, type PawLight, type PawSpin, type PawSymbol, type PawTier, type StickyPawsOutcome
} from '../shared/slots/stickypaws'
import { serverGame } from '../server/utils/games'

const NAMES: Record<string, PawSymbol> = { m: 'milk', s: 'sneaker', b: 'burger', w: 'wild', t: 'torch', a: 'siren' }

/** A board from its rows as on screen; `.` is filler that never touches its own kind. */
function fromRows(...rows: string[]): PawGrid {
    return Array.from({ length: SP_CELLS }, (_, cell) => {
        const [col, row] = [Math.floor(cell / SP_ROWS), cell % SP_ROWS]
        const ch = rows[row]?.[col] ?? '.'
        return ch === '.' ? (['watch', 'pearls', 'cheese'] as const)[(col + 2 * row) % 3]! : NAMES[ch]!
    })
}
const at = (col: number, row: number) => col * SP_ROWS + row
const sorted = (cells: readonly number[]) => [...cells].sort((a, b) => a - b)
const clean = (): PawTier[] => Array(SP_CELLS).fill(0)

describe('sticky paws clusters', () => {
    it('needs 5 touching symbols of a kind, not 4 and not diagonally', () => {
        const [five, ...rest] = findClusters(fromRows('mmmmm.'))
        expect(rest).toEqual([])
        expect(five).toMatchObject({ symbol: 'milk', pay: SP_PAYS.milk[0] })
        expect(sorted(five!.cells)).toEqual([0, 1, 2, 3, 4].map(col => at(col, 0)))
        expect(findClusters(fromRows('mmmm..'))).toEqual([])
        expect(findClusters(fromRows('m.....', '.m....', '..mmm.'))).toEqual([])
    })

    it('counts a wild in every cluster it touches, but never makes one of wilds', () => {
        expect(findClusters(fromRows('mmwmm.'))[0]!.cells).toHaveLength(5)
        const both = findClusters(fromRows('mmmmwb', '....bb', '....b.'))
        expect(both.map(c => c.symbol).sort()).toEqual(['burger', 'milk'])
        expect(both.every(c => c.cells.includes(at(4, 0)))).toBe(true)
        expect(findClusters(fromRows('wwwwww', 'tttttt', 'aaaaaa'))).toEqual([])
    })

    it('pays by size, never less for more or for better loot', () => {
        for (const [i, symbol] of SP_PAY_SYMBOLS.entries()) {
            expect(clusterPay(symbol, 4)).toBe(0)
            SP_SIZES.forEach((size, k) => {
                expect(clusterPay(symbol, size)).toBe(SP_PAYS[symbol][k])
                if (k) expect(SP_PAYS[symbol][k]).toBeGreaterThan(SP_PAYS[symbol][k - 1]!)
                if (i) expect(SP_PAYS[symbol][k]).toBeGreaterThanOrEqual(SP_PAYS[SP_PAY_SYMBOLS[i - 1]!][k]!)
            })
            expect(clusterPay(symbol, SP_CELLS)).toBe(SP_PAYS[symbol].at(-1))
        }
    })
})

/** Replay what a flashlight finds. Honey, royal honey and sacks have to do exactly what the rules say. */
function checkLight(prints: readonly PawTier[], beats: PawLight['beats'], pay: number, seen?: Set<string>) {
    const held = new Map<number, { kind: string, value: number }>()
    let opens = sorted(prints.flatMap((tier, cell) => (tier ? [cell] : [])))
    const jars: { cell: number, kind: string, value: number }[] = []
    for (const beat of beats) {
        if (beat.type === 'open') {
            expect(sorted(beat.loot.map(l => l.cell))).toEqual(opens)
            for (const loot of beat.loot) {
                seen?.add(loot.kind)
                held.set(loot.cell, { kind: loot.kind, value: loot.value })
                if (loot.kind === 'honey' || loot.kind === 'royal') jars.push(loot)
            }
            continue
        }
        if (beat.type === 'honey') {
            const jar = jars.find(j => j.cell === beat.cell)!
            jars.splice(jars.indexOf(jar), 1)
            // Royal honey waits for the plain jars.
            if (jar.kind === 'royal') expect(jars.some(j => j.kind === 'honey')).toBe(false)
            expect(beat.times).toBe(jar.value)
            const near = [...held].filter(([cell, { kind, value }]) => (kind === 'coin' || kind === 'sack') && value > 0 && (jar.kind === 'royal' || SP_AROUND[beat.cell]!.includes(cell)))
            expect(sorted(beat.hits.map(h => h.cell))).toEqual(sorted(near.map(([cell]) => cell)))
            for (const hit of beat.hits) {
                expect(hit.value).toBeCloseTo(held.get(hit.cell)!.value * beat.times, 5)
                held.get(hit.cell)!.value = hit.value
            }
            continue
        }
        expect(jars).toEqual([])
        const coins = [...held].filter(([, l]) => l.kind === 'coin')
        const sack = held.get(beat.cell)!
        expect(sack.kind).toBe('sack')
        expect(sorted(beat.from)).toEqual(sorted(coins.map(([cell]) => cell)))
        expect(beat.value).toBeCloseTo(sack.value + coins.reduce((sum, [, l]) => sum + l.value, 0), 4)
        sack.value = beat.value
        for (const [cell] of coins) held.delete(cell)
        opens = sorted(beat.from)
    }
    expect(jars).toEqual([])
    const total = [...held.values()].filter(l => l.kind === 'coin' || l.kind === 'sack').reduce((sum, l) => sum + l.value, 0)
    expect(pay).toBeCloseTo(total, 4)
}

describe('the flashlight', () => {
    it('opens every print, and honey, royal honey and sacks do what they say', () => {
        const rng = seededRng(5)
        const seen = new Set<string>()
        for (let i = 0; i < 3000; i++) {
            const prints = clean().map(() => Math.floor(rng.next() * 4) as PawTier)
            const { beats, pay } = lightUp(rng, prints)
            checkLight(prints, beats, pay, seen)
        }
        expect([...seen].sort()).toEqual(['coin', 'honey', 'royal', 'sack'])
    })

    it('finds better coins under better prints', () => {
        const worth = (tier: PawTier) => {
            const rng = seededRng(8)
            let sum = 0
            for (let i = 0; i < 4000; i++) {
                const prints = clean()
                prints[7] = tier
                sum += lightUp(rng, prints).pay
            }
            return sum
        }
        expect(worth(2)).toBeGreaterThan(worth(1) * 1.5)
        expect(worth(3)).toBeGreaterThan(worth(2) * 1.5)
    })

    it('ends, even if everything were a sack', () => {
        // Always a sack first, then always a coin or a sack: the loop has to stop on its own.
        let n = 0
        const rng = { next: () => (n++ % 2 ? 0.045 : 0.9) } as Rng
        expect(lightUp(rng, clean().fill(1)).beats.length).toBeLessThan(200)
    })
})

/** Everything a spin claims has to follow from what it shows. Returns the prints it leaves. */
function checkSpin(spin: PawSpin, start: readonly PawTier[], keep: boolean): PawTier[] {
    let grid = spin.grid
    let prints = [...start]
    let total = 0
    for (const step of spin.steps) {
        const clusters = findClusters(grid)
        let gone: Set<number>
        if (step.kind === 'win') {
            expect(step.clusters).toEqual(clusters)
            expect(clusters.length).toBeGreaterThan(0)
            gone = new Set(clusters.flatMap(c => c.cells))
            for (const cell of gone) prints[cell] = Math.min(3, prints[cell]! + 1) as PawTier
            expect(sorted(step.prints.map(p => p.cell))).toEqual(sorted([...gone]))
            for (const { cell, tier } of step.prints) expect(tier).toBe(prints[cell])
            expect(step.pay).toBeCloseTo(clusters.reduce((sum, c) => sum + c.pay, 0), 6)
        } else {
            expect(clusters).toEqual([])
            expect(step.torches).toEqual(grid.flatMap((s, cell) => (s === 'torch' ? [cell] : [])))
            expect(step.torches.length).toBeGreaterThan(0)
            checkLight(prints, step.beats, step.pay)
            gone = new Set(step.cleared)
            for (const cell of gone) expect(grid[cell]).not.toBe('siren')
            for (const cell of step.torches) expect(gone.has(cell)).toBe(true)
            if (!keep) prints = clean()
            expect(step.prints).toEqual(prints)
        }
        // What was not taken drops to the bottom in its own order.
        for (let col = 0; col < SP_COLS; col++) {
            const column = (from: PawGrid) => from.slice(col * SP_ROWS, (col + 1) * SP_ROWS)
            const kept = column(grid).filter((_, row) => !gone.has(at(col, row)))
            expect(column(step.grid).slice(SP_ROWS - kept.length)).toEqual(kept)
        }
        grid = step.grid
        total += step.pay
    }
    expect(findClusters(grid)).toEqual([])
    expect(grid.includes('torch') && prints.some(Boolean)).toBe(false)
    expect(spin.sirens).toEqual(grid.flatMap((s, cell) => (s === 'siren' ? [cell] : [])))
    expect(spin.prints).toEqual(prints)
    expect(spin.pay).toBeCloseTo(total, 5)
    return prints
}

function checkRound(o: StickyPawsOutcome) {
    checkSpin(o.spin, clean(), false)
    expect(o.feature?.kind ?? null).toBe(o.spin.sirens.length > SP_SIRENS ? 'score' : o.spin.sirens.length === SP_SIRENS ? 'night' : null)
    let total = o.spin.pay
    if (o.feature) {
        const { kind, startSpins, spins, pay } = o.feature
        expect(startSpins).toBe(SP_SPINS[kind])
        let left = startSpins
        let prints = clean()
        let sum = 0
        for (const spin of spins) {
            left--
            // Nobody leaves the prints behind.
            if (!left) expect(spin.grid).toContain('torch')
            prints = checkSpin(spin, prints, kind === 'score')
            expect(spin.added).toBe(spin.sirens.length >= 3 ? SP_EXTRA[1] : spin.sirens.length === 2 ? SP_EXTRA[0] : 0)
            left += spin.added
            expect(spin.left).toBe(left)
            sum += spin.pay
        }
        if (pay < SP_MAX_WIN) expect(left).toBe(0)
        expect(pay).toBeCloseTo(sum, 4)
        total += sum
    }
    expect(o.win).toBeCloseTo(Math.min(SP_MAX_WIN, total), 4)
    expect(o.capped).toBe(total >= SP_MAX_WIN)
}

describe('sticky paws rounds', () => {
    it('can be replayed step by step', () => {
        const rng = seededRng(42)
        let features = 0
        let lights = 0
        for (let i = 0; i < 3000; i++) {
            const outcome = playStickyPaws(rng)
            checkRound(outcome)
            if (outcome.feature) features++
            if (outcome.spin.steps.some(s => s.kind === 'light')) lights++
        }
        expect(features).toBeGreaterThan(0)
        expect(lights).toBeGreaterThan(0)
    })

    it('delivers what was bought', () => {
        const rng = seededRng(7)
        for (let i = 0; i < 120; i++) {
            const light = playStickyPaws(rng, { buy: 'light' })
            checkRound(light)
            expect(light.win).toBeGreaterThan(0)
            expect(light.spin.steps[0]!.kind).toBe('win')
            expect(light.spin.steps.some(s => s.kind === 'light')).toBe(true)
            for (const buy of ['night', 'score'] as const) {
                const outcome = playStickyPaws(rng, { buy })
                checkRound(outcome)
                expect(outcome).toMatchObject({ buy, baseWin: 0, feature: { kind: buy } })
            }
        }
    })

    it('stops at the max win', () => {
        const rng = seededRng(1)
        for (let i = 0; i < 300; i++) {
            const { pay, spins } = playFeature(rng, 'score')
            const before = spins.slice(0, -1).reduce((sum, s) => sum + s.pay, 0)
            expect(before).toBeLessThan(SP_MAX_WIN)
            if (pay < SP_MAX_WIN) expect(spins.at(-1)!.left).toBe(0)
        }
    })

    it('stays small enough to send', () => {
        const rng = seededRng(3)
        let largest = 0
        for (let i = 0; i < 1500; i++) largest = Math.max(largest, JSON.stringify(playStickyPaws(rng, i % 2 ? { buy: 'score' } : { buy: 'night' })).length)
        expect(largest).toBeLessThan(250_000)
    })
})

describe('sticky paws on the server', () => {
    const game = serverGame('stickypaws')!

    it('stakes the bet, or bet × the price of the buy, and pays rounded down to 0.0001 coin', () => {
        for (const buy of [undefined, 'light', 'night', 'score'] as const) {
            const outcome = game.play({ bet: 12.5, options: buy ? { buy } : {}, rng: seededRng(1) })
            const { win } = outcome.result as StickyPawsOutcome
            expect(outcome.stake).toBe(buy ? costFor(12.5, SP_BUY_COST[buy]) : 12.5)
            expect(outcome.payout).toBe(payFor(12.5, win))
            expect(isCoinAmount(outcome.payout)).toBe(true)
        }
        for (const cost of Object.values(SP_BUY_COST)) expect(Number.isInteger(cost)).toBe(true)
    })

    it('refuses anything but its own buys', () => {
        expect(parseStickyPawsOptions({})).toEqual({})
        expect(parseStickyPawsOptions({ buy: 'night' })).toEqual({ buy: 'night' })
        for (const buy of [true, 1, 'yes', '', {}, ['night']]) {
            expect(() => parseStickyPawsOptions({ buy })).toThrow(RangeError)
            expect(() => game.play({ bet: 100, options: { buy }, rng: seededRng(1) })).toThrow(RangeError)
        }
    })
})

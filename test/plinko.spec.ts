import { describe, expect, it } from 'vitest'
import { normalizeCoins } from '../shared/money'
import { parsePlinkoOptions, playPlinko, PLINKO_MAX_ROWS, PLINKO_MIN_ROWS, PLINKO_RISKS, PLINKO_TABLES, plinkoOdds, plinkoRtp } from '../shared/games/plinko'
import { seededRng, type Rng } from '../shared/rng'

const fixed = (value: number): Rng => ({ next: () => value })

describe('pegfall rules', () => {
    it('has a symmetric table per risk and row count', () => {
        for (const risk of PLINKO_RISKS) {
            for (let rows = PLINKO_MIN_ROWS; rows <= PLINKO_MAX_ROWS; rows++) {
                const table = PLINKO_TABLES[risk][rows]!
                expect(table).toHaveLength(rows + 1)
                expect([...table].reverse()).toEqual([...table])
                // At most one decimal, so a summed round stays exact in tenths.
                for (const m of table) expect(Math.round(m * 10) / 10).toBe(m)
                // Below 1, so chips stay bounded by coins (the exact figures are scripts/plinko-rtp.ts's job).
                expect(plinkoRtp(rows, risk)).toBeLessThan(1)
            }
        }
        expect(plinkoOdds(8).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
    })

    it('lands where the path goes: the slot is the number of rights', () => {
        expect(playPlinko(fixed(0.1), { rows: 8, risk: 'high', balls: 1 }).balls[0]).toMatchObject({ slot: 0, multiplier: 29, path: [0, 0, 0, 0, 0, 0, 0, 0] })
        expect(playPlinko(fixed(0.9), { rows: 16, risk: 'high', balls: 1 }).balls[0]).toMatchObject({ slot: 16, multiplier: 1000 })
        const round = playPlinko(seededRng(3), { rows: 12, risk: 'medium', balls: 10 })
        expect(round.balls).toHaveLength(10)
        for (const ball of round.balls) {
            expect(ball.path).toHaveLength(12)
            expect(ball.slot).toBe(ball.path.filter(step => step === 1).length)
            expect(ball.multiplier).toBe(PLINKO_TABLES.medium[12]![ball.slot])
        }
        expect(round.multiplier).toBe(normalizeCoins(round.balls.reduce((sum, ball) => sum + ball.multiplier, 0)))
    })

    it('validates the options', () => {
        expect(parsePlinkoOptions({})).toEqual({ rows: 12, risk: 'medium', balls: 1 })
        for (const bad of [{ rows: 7 }, { rows: 17 }, { rows: 12.5 }, { rows: '12' }, { risk: 'wild' }, { balls: 0 }, { balls: 11 }, { balls: 1.5 }]) {
            expect(() => parsePlinkoOptions(bad)).toThrow(RangeError)
        }
    })
})

import { describe, expect, it } from 'vitest'
import { mines, MINES_RTP, MINES_TILES, minesMultiplier, minesSafeChance, type MinesState } from '../shared/games/mines'
import { seededRng } from '../shared/rng'

function safeTiles(state: MinesState): number[] {
    return Array.from({ length: MINES_TILES }, (_, i) => i).filter(tile => !state.bombs.includes(tile))
}

describe('gem dig rules', () => {
    it('pays RTP over the chance of k gems in a row, whatever the bombs', () => {
        for (let m = 1; m <= 24; m++) {
            let chance = 1
            for (let k = 1; k <= MINES_TILES - m; k++) {
                chance *= minesSafeChance(m, k - 1)
                const multiplier = minesMultiplier(m, k)
                if (multiplier >= 1_000_000) break
                // Cashing out after k gems returns RTP (rounded down to 0.0001).
                expect(multiplier * chance).toBeLessThanOrEqual(MINES_RTP + 1e-9)
                expect(multiplier * chance).toBeGreaterThan(MINES_RTP - 0.0001)
            }
        }
        expect(minesMultiplier(1, 1)).toBe(1.0156)
        expect(minesMultiplier(24, 1)).toBe(24.375)
        expect(minesMultiplier(3, 0)).toBe(1)
    })

    it('places the bombs at the start and ends on a bomb, a full board or a cash-out', () => {
        const state = mines.start(seededRng(5), { mines: 5 })
        expect(new Set(state.bombs).size).toBe(5)
        const safe = safeTiles(state)
        let s = mines.act(state, { type: 'reveal', tile: safe[0] }, seededRng(1))
        expect(s.status).toBe('open')
        expect(() => mines.act(s, { type: 'reveal', tile: safe[0] }, seededRng(1))).toThrow(RangeError)
        expect(mines.view(s).bombs).toBeNull()
        const bust = mines.act(s, { type: 'reveal', tile: state.bombs[0] }, seededRng(1))
        expect(bust).toMatchObject({ status: 'lost', hit: state.bombs[0] })
        expect(mines.multiplier(bust)).toBe(0)
        expect(mines.view(bust).bombs).toEqual(state.bombs)
        for (const tile of safe.slice(1)) s = mines.act(s, { type: 'reveal', tile }, seededRng(1))
        expect(s.status).toBe('cashed')
        expect(mines.multiplier(s)).toBe(minesMultiplier(5, 20))
        expect(() => mines.cashOut(mines.start(seededRng(5), { mines: 5 }))).toThrow(RangeError)
        for (const bad of [{ mines: 0 }, { mines: 25 }, { mines: 2.5 }, { mines: '3' }]) expect(() => mines.start(seededRng(1), bad)).toThrow(RangeError)
        for (const tile of [-1, 25, 1.5, '3', null]) expect(() => mines.act(state, { type: 'reveal', tile }, seededRng(1))).toThrow(RangeError)
    })
})

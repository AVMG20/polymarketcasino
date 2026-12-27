import { describe, expect, it } from 'vitest'
import { hilo, HILO_RTP, HILO_SKIPS, hiloMultiplier, hiloOptions, hiloWins, type HiloState } from '../shared/games/hilo'
import type { Rng } from '../shared/rng'

/** Draws exactly these card indexes (0..51: rank = i % 13 + 1). */
function deck(...cards: number[]): Rng {
    let i = 0
    return { next: () => (cards[i++ % cards.length]! + 0.5) / 52 }
}

describe('card climb rules', () => {
    it('offers higher/lower or same, and every guess has the same edge', () => {
        expect(hiloOptions(1).map(o => [o.guess, o.wins])).toEqual([['higher', 12], ['same', 1]])
        expect(hiloOptions(13).map(o => [o.guess, o.wins])).toEqual([['lower', 12], ['same', 1]])
        expect(hiloOptions(7).map(o => [o.guess, o.wins])).toEqual([['higher', 7], ['lower', 7]])
        for (let rank = 1; rank <= 13; rank++) {
            for (const option of hiloOptions(rank)) {
                // The count of winning ranks is right.
                const wins = Array.from({ length: 13 }, (_, i) => i + 1).filter(next => hiloWins(rank, option.guess, next)).length
                expect(wins).toBe(option.wins)
                // A first right guess returns RTP, rounded down.
                expect(hiloMultiplier([option.wins]) * option.chance).toBeLessThanOrEqual(HILO_RTP + 1e-9)
                expect(hiloMultiplier([option.wins]) * option.chance).toBeGreaterThan(HILO_RTP - 0.0001)
            }
        }
        // The edge is taken once: two right 50/50-ish guesses are fair after the first.
        expect(hiloMultiplier([7, 7])).toBe(Math.floor(HILO_RTP * (13 / 7) ** 2 * 10_000) / 10_000)
        expect(hiloMultiplier([])).toBe(1)
    })

    it('climbs on right guesses, busts on a wrong one and skips a limited number of times', () => {
        // 7♠, then 9♠ (higher), then 2♠ (higher: bust).
        let s = hilo.start(deck(6, 8, 1), {})
        expect(s.card).toEqual({ rank: 7, suit: 0 })
        const rng = deck(8, 1)
        s = hilo.act(s, { type: 'guess', guess: 'higher' }, rng)
        expect(s).toMatchObject({ status: 'open', wins: [7], card: { rank: 9 } })
        expect(hilo.canCashOut(s)).toBe(true)
        const bust = hilo.act(s, { type: 'guess', guess: 'higher' }, rng)
        expect(bust.status).toBe('lost')
        expect(hilo.multiplier(bust)).toBe(0)
        expect(() => hilo.act(bust, { type: 'skip' }, rng)).toThrow(RangeError)

        let skip: HiloState = hilo.start(deck(0), {})
        for (let i = 0; i < HILO_SKIPS; i++) skip = hilo.act(skip, { type: 'skip' }, deck(i + 2))
        expect(() => hilo.act(skip, { type: 'skip' }, deck(0))).toThrow(RangeError)
        expect(hilo.canCashOut(skip)).toBe(false)
        // An ace only offers higher or same.
        const ace = hilo.start(deck(0), {})
        expect(() => hilo.act(ace, { type: 'guess', guess: 'lower' }, deck(5))).toThrow(RangeError)
        expect(hilo.act(ace, { type: 'guess', guess: 'same' }, deck(13)).status).toBe('open')
    })
})

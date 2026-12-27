import { describe, expect, it } from 'vitest'
import { RAKEBACK, rakebackOf } from '../shared/rakeback'

describe('rakeback', () => {
    it('is 1% of the stake, rounded down to 0.0001, and nothing for a stake too small', () => {
        expect(RAKEBACK).toBe(0.01)
        expect(rakebackOf(100)).toBe(1)
        expect(rakebackOf(10.0001)).toBe(0.1)
        expect(rakebackOf(1_234.5678)).toBe(12.3456)
        expect(rakebackOf(0.0199)).toBe(0.0001)
        expect(rakebackOf(0.0099)).toBe(0)
        expect(rakebackOf(0)).toBe(0)
    })
})

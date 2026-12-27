import { describe, expect, it } from 'vitest'
import { addDays, amsterdamDayStart } from '../shared/economy'

describe('amsterdamDayStart', () => {
    it('is local midnight in winter and in summer', () => {
        expect(amsterdamDayStart('2026-11-16').toISOString()).toBe('2026-11-15T23:00:00.000Z')
        expect(amsterdamDayStart('2026-07-10').toISOString()).toBe('2026-07-09T22:00:00.000Z')
        // The clocks go back on 25 October 2026: that day lasts 25 hours.
        expect(amsterdamDayStart('2026-10-26').getTime() - amsterdamDayStart('2026-10-25').getTime()).toBe(25 * 3_600_000)
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
        expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    })
})

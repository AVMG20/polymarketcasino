import { describe, expect, it } from 'vitest'
const { casinoTier, casinoValue, LEADERBOARD_SIZE } = await import('../shared/social')
const T = await import('../shared/tycoon')

const chipsOf = (kind: 'zone' | 'game' | 'upgrade', id: string, levels = 1) => {
    if (kind === 'zone') return T.findZone(id)!.cost.chips
    const def = kind === 'game' ? T.findTycoonGame(id)! : T.findUpgrade(id)!
    return def.levels.slice(0, levels).reduce((sum, cost) => sum + cost.chips, 0)
}

describe('casino value', () => {
    it('is the chips everything finished cost at catalog prices', () => {
        expect(casinoValue({ zones: ['backroom'], games: { plinko: 1, spinata: 1 }, upgrades: { cage: 0, marketing: 0, hospitality: 0 } })).toBe(0)
        const value = casinoValue({ zones: ['backroom', 'main'], games: { plinko: 3, spinata: 1, limbo: 2, roulette: 1 }, upgrades: { cage: 2, marketing: 0, hospitality: 1 } })
        expect(value).toBe(chipsOf('zone', 'main') + chipsOf('game', 'plinko', 3) + chipsOf('game', 'limbo', 2) + chipsOf('game', 'roulette')
            + chipsOf('upgrade', 'cage', 2) + chipsOf('upgrade', 'hospitality'))
        // Starters' first level is free.
        expect(chipsOf('game', 'plinko', 1)).toBe(0)
        expect(value).toBeGreaterThan(0)
    })

    it('ignores unknown and out-of-range entries', () => {
        const base = casinoValue({ zones: ['backroom'], games: { limbo: 5 }, upgrades: { cage: 0, marketing: 0 } })
        expect(casinoValue({ zones: ['backroom', 'moon'] as never, games: { limbo: 9, nope: 3 }, upgrades: { cage: 0, marketing: 0, decor: 12, houseCut: 4 } as never })).toBe(base)
    })

    it('names the furthest zone as the tier', () => {
        expect(casinoTier(['backroom'])).toBe('backroom')
        expect(casinoTier(['backroom', 'main', 'pit'])).toBe('pit')
    })
})

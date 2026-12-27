import { describe, expect, it } from 'vitest'
import { DECOR } from '../shared/decor'
import { buildSpot, layoutOf, layoutReachable, layoutStateOf } from '../shared/floor/placement'
import * as L from '../shared/legacy'
import { COINS_PER_GEM } from '../shared/economy'
import * as T from '../shared/tycoon'
import * as V from '../shared/visitors'
import { casinoLevel, casinoXp, gameUnlockLevel, levelUnlocks, MAX_CASINO_LEVEL } from '../shared/casino-level'

const ALL_ZONES = T.ZONES.map(zone => zone.id)
const MAX_GAMES = Object.fromEntries(T.TYCOON_GAMES.map(game => [game.slug, T.MAX_LEVEL]))
const MAX_UPGRADES = Object.fromEntries(T.UPGRADES.map(upgrade => [upgrade.id, upgrade.levels.length])) as Record<T.UpgradeId, number>
const SPECIALS = DECOR.filter(def => def.special).map(def => def.type)
const EVERY_PERK = Object.fromEntries(L.PERKS.map(perk => [perk.id, perk.cost.length]))

function tour(over: Partial<L.LegacyState> = {}): L.LegacyState {
    return { ...L.newLegacy(), ...over }
}

describe('cities and their ladders', () => {
    it('deals every game one place on every ladder, two starters that fit the Backroom', () => {
        for (const city of L.CITIES) {
            const games = L.cityGames(city.id)
            expect([...games].sort(), city.id).toEqual(T.TYCOON_GAMES.map(game => game.slug).sort())
            for (const slug of city.first) expect(T.findTycoonGame(slug), `${city.id}: ${slug}`).toBeTruthy()
            const starters = L.starterGames(city.id)
            expect(starters).toHaveLength(2)
            const placements: Record<string, { x: number, y: number }> = {}
            for (const slug of starters) {
                const layout = layoutOf(layoutStateOf({ zones: ['backroom'], games: Object.fromEntries(Object.keys(placements).map(s => [s, 1])), placements }))
                const spot = buildSpot(layout, slug)
                expect(spot, `${city.id}: ${slug}`).not.toBeNull()
                placements[slug] = spot!
            }
            expect(layoutReachable(layoutOf(layoutStateOf({ zones: ['backroom'], games: Object.fromEntries(starters.map(s => [s, 1])), placements })))).toBe(true)
        }
        expect(L.starterGames()).toEqual(['plinko', 'spinata'])
    })

    it('costs and earns the same XP in every city, and unlocks everything before the top level', () => {
        const home = casinoXp({ zones: ALL_ZONES, games: MAX_GAMES, upgrades: MAX_UPGRADES })
        for (const city of L.CITIES) {
            const legacy = tour({ city: city.id })
            const view = { zones: ALL_ZONES, games: MAX_GAMES, upgrades: MAX_UPGRADES, legacy }
            expect(casinoXp(view), city.id).toBe(home)
            expect(casinoLevel(view).level).toBe(MAX_CASINO_LEVEL)
            expect(levelUnlocks(legacy).flatMap(u => u.games).length + T.TYCOON_GAMES.filter(g => gameUnlockLevel(g.slug, legacy) === 1).length).toBe(T.TYCOON_GAMES.length)
            const start = { zones: ['backroom' as const], games: Object.fromEntries(L.starterGames(city.id).map(s => [s, 1])), upgrades: {} as never, legacy }
            expect(casinoXp(start), 'starters are free').toBe(0)
        }
    })

    it('plays differently: seats, tiers, prices and pace follow the city and the perks', () => {
        const neon = tour({ city: 'neon' })
        expect(T.seatsOf('spinata', 1, neon)).toBe(T.seatsOf('spinata', 1) + 2)
        expect(T.seatsOf('blackjack', 1, neon)).toBe(T.seatsOf('blackjack', 1) - 1)
        const start = (legacy: L.LegacyState) => ({ zones: ['backroom'], games: { plinko: 1, spinata: 1 }, upgrades: {}, legacy })
        expect(V.tierOdds(start(tour())).whale).toBe(0)
        expect(V.tierOdds(start(tour({ city: 'dunes' }))).whale).toBeGreaterThan(0)
        expect(V.tierOdds(start(tour({ perks: { regulars: 1 } }))).regular).toBeGreaterThan(0)
        expect(V.tierOdds(start(tour({ perks: { regulars: 1 } }))).highroller).toBe(0)
        const state = { zones: ['backroom' as const], games: { plinko: 1, spinata: 1 }, upgrades: { cage: 0, marketing: 0, hospitality: 0, crew: 0 } }
        const home = T.nextCost(state, 'zone', 'main')!
        const alps = T.nextCost({ ...state, legacy: tour({ city: 'alps' }) }, 'zone', 'main')!
        expect(alps.buildMs).toBeCloseTo(home.buildMs / 2, -5)
        expect(alps.chips).toBeGreaterThan(home.chips)
        expect(T.nextCost({ ...state, legacy: tour({ perks: { haggler: 3 } }) }, 'zone', 'main')!.chips).toBeLessThan(home.chips)
        expect(T.cageCapacity(0, tour({ perks: { vault: 3 } }))).toBe(T.cageCapacity(0) * 2)
        expect(T.nextCost({ ...state, legacy: tour() }, 'zone', 'main')).toEqual(home)
    })

    it('never makes a rush cheaper than converting, or a build step a loss', () => {
        const decor = SPECIALS.map((type, i) => ({ id: i + 1, type, x: 0, y: 0 }))
        for (const city of L.CITIES) {
            for (const perks of [{}, EVERY_PERK]) {
                const legacy = tour({ city: city.id, perks, done: [...L.CITY_IDS] })
                const top = { zones: ALL_ZONES, games: MAX_GAMES, upgrades: MAX_UPGRADES, decor, legacy, rushUntil: null, campaign: null }
                expect(T.rushExtraCoins(top) / T.rushGems(top), city.id).toBeLessThanOrEqual(COINS_PER_GEM / 1.25 + 1e-9)
                // The rush itself keeps to that: with every ad running and the best rule, the extra never passes it.
                const ads = T.CAMPAIGNS.map(c => ({ id: c.id, until: 1e15 }))
                for (const rules of V.ruleCombos(top)) {
                    const view = { ...T.floorView(top), campaigns: ads, rules }
                    const extra = (V.expectedPerHour({ ...view, rushUntil: 1e15 }, 0) - V.expectedPerHour(view, 0)) * T.RUSH_MS / 3_600_000
                    expect(extra).toBeLessThanOrEqual(T.rushExtraCoins(top) + 1)
                }
                // Every game built adds income, from the start to the last one.
                let games: Record<string, number> = {}
                let before = 0
                for (const slug of L.cityGames(city.id)) {
                    games = { ...games, [slug]: 1 }
                    const now = V.expectedPerHour({ zones: ALL_ZONES, games, upgrades: {}, legacy })
                    expect(now, `${city.id}: ${slug}`).toBeGreaterThan(before)
                    before = now
                }
            }
        }
    })

    it('reads a stored tour leniently', () => {
        expect(L.readLegacy(null)).toEqual(L.newLegacy())
        expect(L.readLegacy({ city: 'atlantis', perks: { fame: 99, nope: 2, crew: -1 }, done: ['neon', 'x', 'neon'], crowns: 2.7, sold: '3' }))
            .toEqual({ ...L.newLegacy(), perks: { fame: 3 }, done: ['neon'], crowns: 2 })
    })
})

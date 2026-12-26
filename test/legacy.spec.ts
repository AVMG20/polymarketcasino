import { and, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DECOR } from '../shared/decor'
import { buildSpot, layoutOf, layoutReachable, layoutStateOf } from '../shared/floor/placement'
import * as L from '../shared/legacy'
import { COINS_PER_GEM } from '../shared/economy'
import * as T from '../shared/tycoon'
import * as V from '../shared/visitors'
import { casinoLevel, casinoXp, gameUnlockLevel, levelUnlocks, MAX_CASINO_LEVEL } from '../shared/casino-level'

vi.mock('../server/utils/hub', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../server/utils/hub')>()
    return { ...actual, hub: { ...actual.hub, setStars: async ({ stars }: { stars: number }) => ({ applied: true, stars, best: stars, bounty: 0, total: stars, title: 'x' }) } }
})

const { buyPerk, parsePerkBody, parseReopenBody, reopenCasino } = await import('../server/utils/legacy')
const { buyDecor, getTycoonState, placeItem, startBuild } = await import('../server/utils/tycoon')
const { starSummaryOf } = await import('../server/utils/stars')
const { getLeaderboard, resetLeaderboardCache } = await import('../server/utils/social')
const { playRound } = await import('../server/utils/rounds')
const { chipsOf, chipLedgerSum, coinsOf, giveChips, ledgerSum, seedPlayer } = await import('./setup/players')
const { db } = await import('../server/database')
const { casinoDecor, casinoProfiles, chipTransactions } = await import('../server/database/schema')

const ALL_ZONES = T.ZONES.map(zone => zone.id)
const MAX_GAMES = Object.fromEntries(T.TYCOON_GAMES.map(game => [game.slug, T.MAX_LEVEL]))
const MAX_UPGRADES = Object.fromEntries(T.UPGRADES.map(upgrade => [upgrade.id, upgrade.levels.length])) as Record<T.UpgradeId, number>
const SPECIALS = DECOR.filter(def => def.special).map(def => def.type)
const EVERY_PERK = Object.fromEntries(L.PERKS.map(perk => [perk.id, perk.cost.length]))

function tour(over: Partial<L.LegacyState> = {}): L.LegacyState {
    return { ...L.newLegacy(), ...over }
}

/** A finished casino, ready to sell. */
function finished(options: { chips?: number, legacy?: Partial<L.LegacyState>, specials?: boolean } = {}): string {
    const id = seedPlayer(0, 0, { chips: options.chips ?? 0 })
    db.update(casinoProfiles).set({
        zones: ALL_ZONES,
        games: MAX_GAMES,
        upgrades: MAX_UPGRADES,
        legacy: options.legacy ? { ...tour(options.legacy) } : {}
    }).where(eq(casinoProfiles.playerId, id)).run()
    if (options.specials) for (const type of SPECIALS) db.insert(casinoDecor).values({ playerId: id, type, special: type, x: null, y: null }).run()
    return id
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

describe('selling up', () => {
    beforeAll(() => resetLeaderboardCache())

    it('refuses an unfinished casino, a locked city and odd bodies', async () => {
        const young = seedPlayer(0)
        await expect(reopenCasino(young, { city: 'neon' })).rejects.toMatchObject({ statusCode: 403 })
        const id = finished()
        await expect(reopenCasino(id, { city: 'orbit' })).rejects.toMatchObject({ statusCode: 403, statusMessage: 'Finish 4 cities first' })
        for (const body of [null, {}, { city: 'atlantis' }, { city: 3 }, []]) expect(() => parseReopenBody(body)).toThrow()
        for (const body of [null, { perk: 'nope' }, { perk: 1 }]) expect(() => parsePerkBody(body)).toThrow()
        expect(parseReopenBody({ city: 'isla' })).toEqual({ city: 'isla' })
    })

    it('empties the building and takes along what it promised', async () => {
        const id = finished({ chips: 1_700_000, specials: true })
        db.update(casinoProfiles).set({ golden: ['roulette'], cageRakeback: 12.5, door: 'closed' }).where(eq(casinoProfiles.playerId, id)).run()
        // Free furniture on the floor, and a plant bought with chips.
        const now = Date.now()
        getTycoonState(id, now)
        await buyDecor(id, { type: 'plant' }, now)
        const before = getTycoonState(id, now)
        const stars = starSummaryOf(id).level
        const ledger = ledgerSum(id)
        const chipLedger = chipLedgerSum(id)

        const { state, coins, stars: change } = await reopenCasino(id, { city: 'neon' }, now)
        expect(state.zones).toEqual(['backroom'])
        expect(state.games).toEqual({ nova7s: 1, krakenways: 1 })
        expect(state.upgrades).toEqual({ cage: 0, marketing: 0, hospitality: 0, crew: 0 })
        expect(state.house!.rules.door).toBe('open')
        expect(state.golden).toEqual(['roulette'])
        expect(state.legacy).toMatchObject({ city: 'neon', done: ['polynux'], sold: 1, crowns: 4 + 2 + 1 + 3 })
        expect(state.legacy!.value).toBeGreaterThan(1_900_000)
        // The suitcase; the rest stays behind, through the ledger.
        expect(state.chips).toBe(100_000)
        expect(chipLedgerSum(id) - chipLedger).toBeCloseTo(100_000 - before.chips, 4)
        expect(db.select().from(chipTransactions).where(and(eq(chipTransactions.playerId, id), eq(chipTransactions.reason, 'legacy:sale'))).all()).toHaveLength(1)
        // The cage and the pots were paid out as coins.
        expect(coins).toBe(Math.floor(before.cage.stored) + 12.5)
        expect(ledgerSum(id) - ledger).toBeCloseTo(coins!, 4)
        expect(coinsOf(id).coins).toBe(coins)
        expect(state.cage.stored).toBeGreaterThanOrEqual(T.STARTER_CAGE - 1)
        expect(state.cage.rakeback).toBe(0)
        // The trophy, the specials and the bought plant wait in storage; the Backroom has its own furniture again.
        const types = state.decor!.map(item => item.type)
        expect(types).toContain('trophy-polynux')
        for (const type of SPECIALS) expect(types).toContain(type)
        const placed = state.decor!.filter(item => item.x !== null)
        expect(placed.length).toBeGreaterThan(0)
        expect(placed.every(item => ['plant', 'lamp', 'palm'].includes(item.type))).toBe(true)
        // The bought plant, and any of the Backroom's pieces whose old spot a starter took.
        expect(state.decor!.filter(item => item.type === 'plant' && item.x === null).length).toBeGreaterThanOrEqual(1)
        // Both starters stand in the Backroom, and can be played.
        for (const slug of Object.keys(state.games)) expect(state.placements![slug]).toBeTruthy()
        expect(layoutReachable(layoutOf(layoutStateOf(state)))).toBe(true)
        // No star is lost, the sale earns one (reported with it), and the board keeps counting.
        expect(stars).toBe(6)
        expect(starSummaryOf(id).level).toBe(stars + 1)
        expect(change).toMatchObject({ level: stars + 1 })
        expect(change!.goals).toContain('tour-1')
        resetLeaderboardCache()
        expect(getLeaderboard(id).me).toMatchObject({ city: 'neon', sold: 1, value: state.legacy!.value })
        const round = await playRound(id, 'nova7s', { bet: 10, options: {} })
        expect(round.stake).toBe(10)
        await expect(playRound(id, 'limbo', { bet: 10, options: { target: 2 } })).rejects.toMatchObject({ statusCode: 403 })
    })

    it('sells once however often it is tapped', async () => {
        const id = finished({ chips: 50_000 })
        const results = await Promise.allSettled(Array.from({ length: 8 }, () => reopenCasino(id, { city: 'isla' })))
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
        const state = getTycoonState(id)
        expect(state.legacy).toMatchObject({ city: 'isla', sold: 1, crowns: 6 })
        // Everything fits in the suitcase.
        expect(chipsOf(id)).toBe(50_000)
    })

    it('goes round again: the same city pays less, a trophy comes once, the crew and the blueprints work', async () => {
        const id = finished({ legacy: { city: 'neon', done: ['polynux', 'neon'], sold: 2, crowns: 9, value: 10 } })
        await buyPerk(id, { perk: 'crew' })
        const bought = await buyPerk(id, { perk: 'blueprints' })
        expect(bought.state.legacy).toMatchObject({ crowns: 2, perks: { crew: 1, blueprints: 1 } })
        await expect(buyPerk(id, { perk: 'regulars' })).rejects.toMatchObject({ statusCode: 400 })
        await expect(buyPerk(id, { perk: 'crew' })).rejects.toMatchObject({ statusCode: 400 })

        const { state } = await reopenCasino(id, { city: 'alps' })
        expect(state.legacy).toMatchObject({ crowns: 2 + 4, sold: 3 })
        expect(state.builders).toBe(2)
        expect(state.upgrades.crew).toBe(1)
        // The first Backroom games: a new one opens at level 2 for the price of level 1.
        giveChips(id, 1_000_000)
        const slug = L.cityGames('alps')[2]!
        const price = T.nextCost(state, 'game', slug)!
        const built = await startBuild(id, { kind: 'game', id: slug })
        expect(built.state.chips).toBe(1_000_000 - price.chips)
        expect(built.state.constructions[0]).toMatchObject({ id: slug, level: 2 })
        expect(getTycoonState(id, Date.now() + price.buildMs + 1_000).games[slug]).toBe(2)
    })

    it('spends every crown once in a burst', async () => {
        const id = finished({ legacy: { crowns: 3 } })
        const results = await Promise.allSettled(Array.from({ length: 6 }, () => buyPerk(id, { perk: 'fame' })))
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(2)
        expect(getTycoonState(id).legacy).toMatchObject({ crowns: 0, perks: { fame: 2 } })
    })
})

describe('the Rooftop door', () => {
    it('moves what stood in the new doorway: games to the nearest spot, decorations into storage', () => {
        const id = finished()
        db.update(casinoProfiles).set({ placements: { hilo: { x: 12, y: 2 } } }).where(eq(casinoProfiles.playerId, id)).run()
        const item = db.insert(casinoDecor).values({ playerId: id, type: 'plant', x: 14, y: 3 }).returning().get()
        const state = getTycoonState(id)
        expect(state.placements!.hilo).not.toEqual({ x: 12, y: 2 })
        expect(state.decor!.find(d => d.id === item.id)).toMatchObject({ x: null, y: null })
        expect(() => placeItem(id, { item: 'decor', id: item.id, x: 13, y: 2 })).toThrow()
    })

    it('never sells a trophy', async () => {
        const id = finished({ chips: 1_000 })
        await expect(buyDecor(id, { type: 'trophy-neon' })).rejects.toMatchObject({ statusCode: 403 })
    })
})

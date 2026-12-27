import { describe, expect, it } from 'vitest'
import { casinoLevel, casinoXp, gameUnlockLevel, LEVEL_XP, levelUnlocks, MAX_CASINO_LEVEL } from '../shared/casino-level'
import { DECOR, specialBonus, type DecorType } from '../shared/decor'
import * as T from '../shared/tycoon'
import { DOORWAYS, PLOTS, PROPS, homeSpot, zoneAt, doorBackTiles, doorFrontTiles, type Tile } from '../shared/floor/layout'
import { NavGrid } from '../shared/floor/nav'
import { buildSpot, furnitureGrants, layoutOf, layoutReachable, layoutStateOf, placementProblem, type LayoutInput, type LayoutPiece } from '../shared/floor/placement'
import { COINS_PER_GEM } from '../shared/economy'
import {
    CAMPAIGNS,
    campaignBlocker,
    campaignCost,
    floorView,
    specialOdds,
    fullIncomePerHour,
    rushExtraCoins,
    rushGems,
    RUSH_MAX_GEMS,
    RUSH_MS,
    TYCOON_GAMES,
    UPGRADES,
    ZONES,
    type ZoneId
} from '../shared/tycoon'
import { missionReward } from '../shared/missions'
import { expectedFloor, expectedPerHour, ruleCombos, tierOdds, type FloorView } from '../shared/visitors'

const HOUR = 3_600_000
const ALL_ZONES = ZONES.map(zone => zone.id)
const SPECIALS = DECOR.filter(def => def.special).map(def => def.type)

/** A casino's layout: these zones, these games built (at home unless placed), these decorations placed. */
function layout(zones: ZoneId[], games: string[], decor: { id: number, type: DecorType, x: number, y: number }[] = [], placements: Record<string, Tile> = {}): LayoutInput {
    return layoutOf(layoutStateOf({ zones, games: Object.fromEntries(games.map(slug => [slug, 1])), placements, decor }))
}
const STARTERS = ['plinko', 'spinata']
const plant = (x: number, y: number) => ({ x, y })
const plantProblem = (l: LayoutInput, at: Tile) => placementProblem(l, { kind: 'decor', type: 'plant' }, at)

describe('placement rules', () => {
    it('keeps everything inside one owned room, off the doorways and the porch', () => {
        const backroom = layout(['backroom'], STARTERS)
        expect(plantProblem(backroom, plant(18, 18))).toBeNull()
        expect(plantProblem(backroom, plant(10, 16))).toBe('Not in a room you own')
        expect(plantProblem(backroom, plant(-1, 3))).toBe('Not in a room you own')
        expect(plantProblem(backroom, plant(18, 22))).toBe('Not in a room you own') // the porch
        // Both sides of a doorway, also one into a room nobody owns yet (its FOR SALE sign stands there).
        expect(plantProblem(backroom, plant(14, 17))).toBe('Keep the doorways clear')
        expect(plantProblem(backroom, plant(17, 14))).toBe('Keep the doorways clear')
        expect(plantProblem(backroom, plant(18, 21))).toBe('Keep the doorways clear') // inside the entrance
        const two = layout(['backroom', 'main'], STARTERS)
        expect(plantProblem(two, plant(13, 17))).toBe('Keep the doorways clear')
        expect(placementProblem(two, { kind: 'decor', type: 'sofa' }, { x: 13, y: 15 })).toBe('Keep it inside one room')
        // Every doorway tile is refused in a full casino.
        const full = layout(ALL_ZONES, STARTERS)
        for (const door of DOORWAYS) {
            for (const t of [...doorFrontTiles(door), ...doorBackTiles(door)]) {
                if (zoneAt(t.x, t.y)) expect(plantProblem(full, t), `${t.x},${t.y}`).toBe('Keep the doorways clear')
            }
        }
    })

    it('refuses overlaps and the tiles where guests stand, and needs open floor in front of a machine', () => {
        const l = layout(['backroom'], [...STARTERS, 'limbo'])
        const plinko = PLOTS.plinko!.rect
        expect(plantProblem(l, plant(plinko.x, plinko.y))).toBe('Something is in the way')
        expect(plantProblem(l, plant(20, 19))).toBe('Something is in the way') // the cage
        expect(plantProblem(l, plant(16, 17))).toBe('Blocks where guests stand') // Pegfall's front row
        expect(plantProblem(l, plant(20, 21))).toBe('Blocks where guests stand') // the cage's front
        // A machine faces +gy: its front row must be open floor in the same room.
        expect(placementProblem(l, { kind: 'game', id: 'limbo' }, { x: 16, y: 20 })).toBe('Needs open floor in front')
        expect(placementProblem(l, { kind: 'game', id: 'limbo' }, { x: 15, y: 17 })).toBe('Blocks where guests stand')
        // Its own spot doesn't count: moving it a tile is fine.
        expect(placementProblem(l, { kind: 'game', id: 'limbo' }, { x: 20, y: 16 })).toBeNull()
        // A flat rug is walked over: it may lie where guests stand, in the entrance, and under a machine's front row.
        const carpet = (x: number, y: number) => placementProblem(l, { kind: 'decor', type: 'red-carpet' }, { x, y })
        expect(carpet(16, 17)).toBeNull()
        expect(carpet(17, 21)).toBeNull()
        expect(carpet(plinko.x, plinko.y)).toBe('Something is in the way')
        const rugged = layout(['backroom'], [...STARTERS, 'limbo'], [{ id: 1, type: 'red-carpet', x: 16, y: 17 }])
        expect(placementProblem(rugged, { kind: 'game', id: 'limbo' }, { x: 16, y: 15 })).not.toBe('Needs open floor in front')
        // A game standing on a rug, a rug on a plant: no overlaps at all.
        const rug = layout(['backroom'], STARTERS, [{ id: 1, type: 'rug', x: 16, y: 18 }])
        expect(plantProblem(rug, plant(17, 19))).toBe('Something is in the way')
        expect(placementProblem(rug, { kind: 'decor', type: 'rug' }, { x: 17, y: 18 })).toBe('Something is in the way')
        expect(placementProblem(rug, { kind: 'decor', id: 1, type: 'rug' }, { x: 17, y: 18 })).toBeNull()
        expect(placementProblem(rug, { kind: 'game', id: 'nope' }, { x: 17, y: 18 })).toBe('Unknown item')
    })

    it('keeps every front and doorway reachable from the entrance', () => {
        // A wall of plants across the backroom with one gap: closing the gap cuts off the way to the Table Pit.
        const wall: LayoutPiece[] = Array.from({ length: 7 }, (_, i) => ({ key: `decor:${i + 1}`, rect: { x: 14 + i, y: 16, w: 1, h: 1 }, blocks: true, front: [] }))
        const base = layout(['backroom'], [])
        const walled: LayoutInput = { zones: base.zones, pieces: [...base.pieces, ...wall] }
        expect(layoutReachable(walled)).toBe(true)
        expect(plantProblem(walled, plant(21, 16))).toBe('Blocks the way through')
        // A rug never blocks: it lies in the gap just fine.
        expect(placementProblem(walled, { kind: 'decor', type: 'rug' }, { x: 20, y: 15 })).toBe('Something is in the way')
        const rugGap: LayoutInput = { zones: base.zones, pieces: [...base.pieces, ...wall.slice(0, 6)] }
        expect(placementProblem(rugGap, { kind: 'decor', type: 'rug' }, { x: 20, y: 16 })).toBeNull()
    })

    it('lays out a full casino at home with all its free furniture, every spot valid and reachable', () => {
        const all = TYCOON_GAMES.map(game => game.slug)
        const l = layout(ALL_ZONES, all)
        for (const slug of all) expect(placementProblem(l, { kind: 'game', id: slug }, homeSpot(slug)!), slug).toBeNull()
        const grants = furnitureGrants(l, new Set())
        expect(grants).toHaveLength(PROPS.length)
        for (const grant of grants) expect(grant.at, grant.key).not.toBeNull()
        const furnished = layout(ALL_ZONES, all, grants.map((g, i) => ({ id: i + 1, type: g.type, ...g.at! })))
        expect(layoutReachable(furnished)).toBe(true)
        // The furniture comes with the rooms, once each.
        const backroom = furnitureGrants(layout(['backroom'], STARTERS), new Set())
        expect(backroom.map(g => g.key)).toEqual(PROPS.filter(p => p.zone === 'backroom').map(p => p.key))
        expect(furnitureGrants(layout(['backroom'], STARTERS), new Set(backroom.map(g => g.key)))).toEqual([])
        // A taken spot puts the piece away instead.
        const taken = PROPS.find(p => p.zone === 'backroom')!
        const blocked = layout(['backroom'], STARTERS, [{ id: 9, type: 'plant', ...taken.rect }])
        expect(furnitureGrants(blocked, new Set()).find(g => g.key === taken.key)!.at).toBeNull()
    })

    it('starts every casino reachable: any rooms, games at home, all its free furniture', () => {
        // Every state the migration can meet: rooms are bought in order, games stood in their own room
        // at home, and the furniture comes at its old spot. Game sets: none, all, all but one, and random ones.
        let seed = 7
        const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648
        let checked = 0
        for (let zi = 0; zi < ZONES.length; zi++) {
            const zones = ALL_ZONES.slice(0, zi + 1)
            const here = TYCOON_GAMES.filter(g => zones.includes(g.zone) && !g.starter).map(g => g.slug)
            const sets = [[], here, ...here.map(slug => here.filter(s => s !== slug)), ...Array.from({ length: 12 }, () => here.filter(() => random() < 0.5))]
            for (const games of sets) {
                const l = layout(zones, [...STARTERS, ...games])
                expect(layoutReachable(l), `${zones.at(-1)} ${games.join(',')}`).toBe(true)
                const grants = furnitureGrants(l, new Set())
                if (games === here) for (const g of grants) expect(g.at, g.key).not.toBeNull()
                const furnished = layout(zones, [...STARTERS, ...games], grants.flatMap((g, i) => (g.at ? [{ id: i + 1, type: g.type, ...g.at }] : [])))
                expect(layoutReachable(furnished), `${zones.at(-1)} ${games.join(',')}`).toBe(true)
                checked++
            }
        }
        expect(checked).toBeGreaterThan(80)
    })

    it('lets a cut-off floor be fixed one move at a time, and never made worse', () => {
        // An old floor where a wall of plants already cuts off the way to the Table Pit's doorway.
        const wall: LayoutPiece[] = Array.from({ length: 8 }, (_, i) => ({ key: `decor:${i + 1}`, rect: { x: 14 + i, y: 16, w: 1, h: 1 }, blocks: true, front: [] }))
        const base = layout(['backroom'], [])
        const stuck: LayoutInput = { zones: base.zones, pieces: [...base.pieces, ...wall] }
        expect(layoutReachable(stuck)).toBe(false)
        // Moves elsewhere that cut nothing more off are fine; so is taking a plant out of the wall.
        expect(plantProblem(stuck, plant(18, 19))).toBeNull()
        expect(placementProblem(stuck, { kind: 'decor', id: 8, type: 'plant' }, { x: 18, y: 19 })).toBeNull()
        // One that cuts off more (the way to the builder's desk) is not.
        expect(plantProblem(stuck, plant(16, 21))).toBe('Blocks the way through')
    })

    it('finds a new game its home spot, else the nearest free one, else none', () => {
        const l = layout(['backroom'], STARTERS)
        expect(buildSpot(l, 'limbo')).toEqual(homeSpot('limbo'))
        const home = homeSpot('limbo')!
        const crowded = layout(['backroom'], STARTERS, [{ id: 1, type: 'plant', x: home.x, y: home.y }])
        const spot = buildSpot(crowded, 'limbo')!
        expect(spot).not.toEqual(home)
        expect(placementProblem(crowded, { kind: 'game', id: 'limbo' }, spot)).toBeNull()
        expect(buildSpot(crowded, 'limbo')).toEqual(spot) // deterministic
        // A game whose old room isn't owned stands in one that is.
        const roulette = buildSpot(l, 'roulette')!
        expect(zoneAt(roulette.x, roulette.y)).toBe('backroom')
        // No free spot at all: a rug over the whole room.
        const full: LayoutInput = { zones: ['backroom'], pieces: [{ key: 'decor:1', rect: { x: 14, y: 14, w: 8, h: 8 }, blocks: false, front: [] }] }
        expect(buildSpot(full, 'limbo')).toBeNull()
    })

    it('walks the layout: machines and furniture block, rugs and unbuilt plots do not', () => {
        const nav = new NavGrid(layout(['backroom'], STARTERS, [{ id: 1, type: 'rug', x: 16, y: 18 }, { id: 2, type: 'plant', x: 18, y: 18 }]))
        expect(nav.isWalkable(16, 18)).toBe(true)
        expect(nav.isWalkable(18, 18)).toBe(false)
        expect(nav.isWalkable(PLOTS.plinko!.rect.x, PLOTS.plinko!.rect.y)).toBe(false)
        expect(nav.isWalkable(PLOTS.limbo!.rect.x, PLOTS.limbo!.rect.y)).toBe(true) // not built
        expect(nav.isWalkable(10, 16)).toBe(false) // main floor, not owned
        expect(nav.owned.has('backroom')).toBe(true)
    })
})

describe('casino level', () => {
    const maxed = { zones: ALL_ZONES, games: Object.fromEntries(TYCOON_GAMES.map(g => [g.slug, g.levels.length])), upgrades: Object.fromEntries(UPGRADES.map(u => [u.id, u.levels.length])) as never }
    const fresh = { zones: ['backroom'] as ZoneId[], games: { plinko: 1, spinata: 1 }, upgrades: { cage: 0, marketing: 0, decor: 0, hospitality: 0, crew: 0 } }

    it('climbs from 1 to the top with the builds, every level further than the last', () => {
        expect(LEVEL_XP).toHaveLength(MAX_CASINO_LEVEL)
        for (let i = 1; i < LEVEL_XP.length; i++) expect(LEVEL_XP[i]!).toBeGreaterThan(LEVEL_XP[i - 1]!)
        // The rooftop's levels (31-35) are a second, quicker chapter.
        for (let i = 2; i < 30; i++) expect(LEVEL_XP[i]! - LEVEL_XP[i - 1]!, `level ${i + 1}`).toBeGreaterThanOrEqual(LEVEL_XP[i - 1]! - LEVEL_XP[i - 2]!)
        expect(casinoLevel(fresh)).toEqual({ level: 1, xp: 0, levelXp: 0, nextXp: LEVEL_XP[1] })
        const top = casinoLevel(maxed)
        expect(top.level).toBe(MAX_CASINO_LEVEL)
        expect(top.nextXp).toBeNull()
        // Every step adds XP, a bigger step more.
        const limbo = casinoXp({ ...fresh, games: { ...fresh.games, limbo: 1 } })
        const wheel = casinoXp({ ...fresh, games: { ...fresh.games, wheel: 1 } })
        expect(limbo).toBeGreaterThan(0)
        expect(wheel).toBeGreaterThan(limbo)
        expect(casinoLevel({ ...fresh, zones: ['backroom', 'main'] }).level).toBeGreaterThan(1)
    })

    it('unlocks every game and decoration on some level, the starters at once, later rooms later', () => {
        for (const game of TYCOON_GAMES) {
            const level = gameUnlockLevel(game.slug)
            expect(level).toBeGreaterThanOrEqual(1)
            expect(level).toBeLessThan(MAX_CASINO_LEVEL)
            if (game.starter) expect(level).toBe(1)
        }
        const zoneIndex = (id: string) => ZONES.findIndex(zone => zone.id === id)
        for (const a of TYCOON_GAMES) {
            for (const b of TYCOON_GAMES) {
                if (zoneIndex(a.zone) < zoneIndex(b.zone)) expect(gameUnlockLevel(a.slug), `${a.slug} before ${b.slug}`).toBeLessThanOrEqual(gameUnlockLevel(b.slug))
            }
        }
        const unlocks = levelUnlocks()
        expect(unlocks.flatMap(u => u.games).sort()).toEqual(TYCOON_GAMES.filter(g => gameUnlockLevel(g.slug) > 1).map(g => g.slug).sort())
        expect(unlocks.flatMap(u => u.decor).sort()).toEqual(DECOR.filter(d => d.level > 1).map(d => d.type).sort())
        for (const u of unlocks) expect(u.games.length + u.decor.length).toBeGreaterThan(0)
    })
})

describe('specials in the visitor model', () => {
    const top: FloorView = { zones: ALL_ZONES, games: Object.fromEntries(TYCOON_GAMES.map(g => [g.slug, 5])), upgrades: { cage: 5, marketing: 5, hospitality: 8, crew: 1 } }
    const all = specialBonus(SPECIALS)
    const richer = DECOR.filter(d => d.special?.stat === 'prestige')

    it('lifts what guests spend and the tier odds while placed, never the crowd', () => {
        const spend = specialBonus(['jackpot-sign'])
        const prestige = specialBonus(['aquarium'])
        expect(spend.prestige).toBe(0)
        expect(prestige.spend).toBe(0)
        expect(specialBonus(['plant', 'jackpot-sign', 'jackpot-sign'])).toEqual(spend)
        expect(expectedPerHour({ ...top, specials: spend })).toBeGreaterThan(expectedPerHour(top))
        expect(tierOdds({ ...top, specials: prestige }).whale).toBeGreaterThan(tierOdds(top).whale)
        expect(expectedFloor({ ...top, specials: all }).demand).toBeCloseTo(expectedFloor(top).demand, 9)
        // At the top: the richer-guests specials take over the old Decor upgrade's ~+15% (no more), all of
        // them together about +30%, and with every ad running they don't stack past +120%.
        const best = (v: FloorView, at?: number) => Math.max(...ruleCombos(v).map(rules => expectedPerHour({ ...v, rules }, at)))
        const lift = (bonus: ReturnType<typeof specialBonus>, at?: number, campaigns: FloorView['campaigns'] = []) => best({ ...top, campaigns, specials: bonus }, at) / best({ ...top, campaigns }, at) - 1
        expect(lift(specialBonus(richer.map(d => d.type)))).toBeGreaterThan(0.12)
        expect(lift(specialBonus(richer.map(d => d.type)))).toBeLessThan(0.22)
        expect(lift(all)).toBeGreaterThan(0.2)
        expect(lift(all)).toBeLessThan(0.35)
        expect(lift(all, 0, CAMPAIGNS.map(c => ({ id: c.id, until: 1e15 })))).toBeLessThan(1.2)
    })

    it('climbs the rarity ladder: a richer-guests special every few levels, each shifting guests up at its level', () => {
        const ladder = richer.filter(d => !d.later)
        const levels = ladder.map(d => d.level)
        for (let i = 1; i < levels.length; i++) {
            expect(levels[i]! - levels[i - 1]!).toBeGreaterThanOrEqual(2)
            expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(5)
        }
        // At the level each one unlocks (the rooms open by then, the earlier ones placed), it moves guests up a tier.
        const roomAt = (level: number) => ALL_ZONES.slice(0, level < 6 ? 1 : level < 11 ? 2 : level < 16 ? 3 : level < 25 ? 4 : level < 28 ? 5 : 6)
        const placed: { id: number, type: DecorType, x: number, y: number }[] = []
        for (const def of ladder) {
            const zones = roomAt(def.level)
            const state = { zones, games: Object.fromEntries(TYCOON_GAMES.filter(g => zones.includes(g.zone)).map(g => [g.slug, 3])), upgrades: { cage: 2, marketing: 2, hospitality: 2, crew: 0 }, rushUntil: null, campaign: null, decor: [...placed] }
            const odds = specialOdds(state, def.type)
            expect(odds.with.tourist, def.type).toBeLessThan(odds.without.tourist - 0.01)
            expect(odds.with.regular + odds.with.highroller + odds.with.whale, def.type).toBeGreaterThan(odds.without.regular + odds.without.highroller + odds.without.whale + 0.01)
            placed.push({ id: placed.length + 1, type: def.type, x: 0, y: 0 })
        }
    })

    it('keeps the maxed rush with every special owned under the gem cap, so the 1.25 premium holds', () => {
        const owned = SPECIALS.map((type, i) => ({ id: i + 1, type, x: null, y: null }))
        const state = { ...top, decor: owned }
        const fair = Math.ceil(rushExtraCoins(state) / COINS_PER_GEM * 1.25)
        expect(fair).toBeLessThanOrEqual(RUSH_MAX_GEMS)
        expect(rushGems(state)).toBe(fair)
        // Every coin the rush can bring costs at least 1.25 × the convert rate in gems.
        expect(rushExtraCoins(state) / rushGems(state)).toBeLessThanOrEqual(COINS_PER_GEM / 1.25 + 1e-9)
    })

    it('prices a rush as if every special the casino owns stood on the floor: never cheaper than converting', () => {
        const owned = SPECIALS.map((type, i) => ({ id: i + 1, type, x: null, y: null }))
        const state = { ...top, rushUntil: null, campaign: null }
        const price = rushGems({ ...state, decor: owned })
        expect(price).toBeGreaterThanOrEqual(rushGems(state))
        const open = CAMPAIGNS.filter(c => !campaignBlocker(state, c.id, 0)).map(c => c.id)
        for (const mix of [[], open]) {
            for (const rules of ruleCombos(state)) {
                // Every special placed during the rush, any ads, any rules.
                const base = { ...state, rules, specials: all, campaigns: mix.map(id => ({ id, until: RUSH_MS })) }
                const extra = (expectedPerHour({ ...base, rushUntil: RUSH_MS }, 0) - expectedPerHour(base, 0)) * RUSH_MS / HOUR
                expect(extra / price).toBeLessThan(COINS_PER_GEM)
            }
        }
    })
})

describe('decorations on the server', () => {

    it('prices campaigns and mission rewards from every special owned, placed or put away', () => {
        const base = { zones: ALL_ZONES, games: Object.fromEntries(TYCOON_GAMES.map(g => [g.slug, 3])), upgrades: { cage: 3, marketing: 3, decor: 6, hospitality: 2, crew: 0 } }
        const stored = { ...base, decor: SPECIALS.map((type, i) => ({ id: i + 1, type, x: null, y: null })) }
        const placed = { ...base, decor: SPECIALS.map((type, i) => ({ id: i + 1, type, x: 1, y: 1 })) }
        expect(fullIncomePerHour(stored)).toBe(fullIncomePerHour(placed))
        expect(fullIncomePerHour(stored)).toBeGreaterThan(fullIncomePerHour(base))
        for (const c of CAMPAIGNS) expect(campaignCost(stored, c.id, 0), c.id).toBe(campaignCost(placed, c.id, 0))
        expect(missionReward(stored, 1)).toBe(missionReward(placed, 1))
    })
})

describe('putting games away', () => {
    const top = { zones: ALL_ZONES, games: Object.fromEntries(TYCOON_GAMES.map(g => [g.slug, 5])), upgrades: { cage: 5, marketing: 5, hospitality: 8, crew: 1 } }

    it('takes a put-away game off the visitor model: no seats, no prestige, the rooms stay', () => {
        const away = ['limbo', 'roulette', 'baccarat']
        const state = { ...top, rushUntil: null, campaign: null }
        const view = floorView({ ...state, storedGames: away })
        for (const slug of away) expect(view.games[slug]).toBeUndefined()
        expect(T.floorSeats({ ...state, storedGames: away })).toBe(T.floorSeats(state) - away.reduce((n, slug) => n + T.seatsOf(slug, 5), 0))
        expect(expectedFloor(view).seats).toBe(T.floorSeats({ ...state, storedGames: away }))
        expect(expectedPerHour(view)).toBeLessThan(expectedPerHour(floorView(state)))
        // A top machine's prestige leaves with it.
        expect(tierOdds(view).whale).toBeLessThan(tierOdds(floorView(state)).whale)
        // Without zones they are read from every built game: putting the only game of a room away keeps the room.
        const noZones = { games: { plinko: 1, spinata: 1, limbo: 1, roulette: 1 }, upgrades: { cage: 0, marketing: 0, hospitality: 0, crew: 0 }, rushUntil: null, campaign: null }
        expect(floorView({ ...noZones, storedGames: ['roulette'] }).zones).toEqual(expect.arrayContaining([T.findTycoonGame('roulette')!.zone]))
    })

    it('prices campaigns, rushes and mission rewards as if every built game stood on the floor', () => {
        const state = { zones: ALL_ZONES, games: Object.fromEntries(TYCOON_GAMES.map(g => [g.slug, 3])), upgrades: { cage: 3, marketing: 5, hospitality: 2, crew: 0 }, rushUntil: null, campaign: null }
        const away = { ...state, storedGames: TYCOON_GAMES.map(g => g.slug).filter(slug => slug !== 'plinko') }
        // Income does drop, so the prices must not.
        expect(expectedPerHour(floorView(away))).toBeLessThan(expectedPerHour(floorView(state)) / 2)
        expect(fullIncomePerHour(away)).toBe(fullIncomePerHour(state))
        expect(rushGems(away)).toBe(rushGems(state))
        expect(missionReward(away, 1)).toBe(missionReward(state, 1))
        for (const c of CAMPAIGNS) expect(campaignCost(away, c.id, 0), c.id).toBe(campaignCost(state, c.id, 0))
    })
})

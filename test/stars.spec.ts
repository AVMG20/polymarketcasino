import { describe, expect, it } from 'vitest'
import { COSMETICS, isFree } from '../shared/cosmetics'
import { DECOR } from '../shared/decor'
import { CHIP_COSMETICS, goalLevel, goalSummary, starGoals, starLevel, starTitle, STAR_GOALS, STAR_LEVELS, STAR_TITLES, type StarView } from '../shared/stars'
import { newLegacy, type LegacyState } from '../shared/legacy'
import { MAX_LEVEL, TYCOON_GAMES, UPGRADES, ZONES, type UpgradeId } from '../shared/tycoon'

const SLUGS = TYCOON_GAMES.map(game => game.slug)
const SPECIALS = DECOR.filter(def => def.special).map(def => def.type)
const FOR_SALE = CHIP_COSMETICS
const STARTERS = Object.fromEntries(TYCOON_GAMES.filter(game => game.starter).map(game => [game.slug, 1]))
const NO_UPGRADES = Object.fromEntries(UPGRADES.map(upgrade => [upgrade.id, 0])) as Record<UpgradeId, number>
const MAX_UPGRADES = Object.fromEntries(UPGRADES.map(upgrade => [upgrade.id, upgrade.levels.length])) as Record<UpgradeId, number>

/** A new casino's view: the backroom and its two starters, nothing played or bought. */
const newView = (over: Partial<StarView> = {}): StarView => ({
    casino: { zones: ['backroom'], games: { ...STARTERS }, upgrades: NO_UPGRADES },
    decor: [],
    played: [],
    cosmetics: [],
    ...over
})
const tour = (...done: LegacyState['done']): LegacyState => ({ ...newLegacy(), city: 'orbit', done, sold: done.length })
/** Everything built to the top, every special, every game played, every cosmetic bought, three cities finished. */
const doneView = (): StarView => ({
    casino: { zones: ZONES.map(zone => zone.id), games: Object.fromEntries(SLUGS.map(slug => [slug, MAX_LEVEL])), upgrades: MAX_UPGRADES, legacy: tour('polynux', 'neon', 'isla') },
    decor: SPECIALS.map(type => ({ type })),
    played: SLUGS,
    cosmetics: FOR_SALE
})
const goal = (view: StarView, key: string) => starGoals(view).find(g => g.key === key)!

describe('star goals', () => {
    it('has ten goals and a ten-level track the hub can take', () => {
        expect(STAR_GOALS).toHaveLength(10)
        expect(new Set(STAR_GOALS.map(g => g.key)).size).toBe(10)
        expect(STAR_LEVELS).toHaveLength(10)
        expect(new Set(STAR_LEVELS.map(l => l.key)).size).toBe(10)
        for (const [i, level] of STAR_LEVELS.entries()) {
            expect(level.key).toMatch(/^[a-z0-9-]{1,40}$/)
            expect(level.name.length).toBeLessThanOrEqual(60)
            expect(level.description.length).toBeLessThanOrEqual(300)
            expect(level.key).toBe(`goals-${i + 1}`)
            expect(level).toMatchObject({ name: STAR_GOALS[i]!.name, description: STAR_GOALS[i]!.description })
        }
        // The old chip keys are retired by the new ones.
        expect(STAR_LEVELS.some(level => level.key.startsWith('hold-'))).toBe(false)
        expect(starTitle(0)).toBeNull()
        expect(STAR_TITLES).toHaveLength(10)
        expect(starTitle(1)).toBe('Opening night')
        expect(starTitle(10)).toBe(STAR_TITLES[9])
    })

    it('starts a new casino at level 0, with the progress of every goal', () => {
        const view = newView()
        expect(goalLevel(view)).toBe(0)
        expect(goal(view, 'level-10')).toMatchObject({ done: false, have: 1, need: 10 })
        expect(goal(view, 'level-30')).toMatchObject({ have: 1, need: 30 })
        expect(goal(view, 'tour-3')).toMatchObject({ done: false, have: 0, need: 3 })
        expect(goal(view, 'build-all')).toMatchObject({ done: false, have: 2, need: SLUGS.length })
        expect(goal(view, 'play-all')).toMatchObject({ have: 0, need: SLUGS.length })
        expect(goal(view, 'all-specials')).toMatchObject({ have: 0, need: SPECIALS.length })
        expect(goal(view, 'max-all')).toMatchObject({ have: 0, need: SLUGS.length })
        expect(goal(view, 'all-cosmetics')).toMatchObject({ have: 0, need: FOR_SALE.length })
    })

    it('gives ten stars for everything, and counts goals in any order', () => {
        expect(goalLevel(doneView())).toBe(10)
        expect(starGoals(doneView()).every(g => g.done && g.have === g.need)).toBe(true)
        // Only the late goals: still a star each.
        expect(goalLevel(newView({ cosmetics: FOR_SALE }))).toBe(1)
        expect(goalLevel(newView({ played: SLUGS, decor: SPECIALS.map(type => ({ type })) }))).toBe(2)
        // One short of a goal is no star; a casino level past one caps its progress.
        expect(goalLevel(newView({ played: SLUGS.slice(1), cosmetics: FOR_SALE.slice(1) }))).toBe(0)
        const built = { ...doneView(), decor: [], played: [], cosmetics: [] }
        built.casino.legacy = null
        expect(goal(built, 'level-30')).toMatchObject({ done: true, have: 30, need: 30 })
        expect(goalLevel(built)).toBe(5)
    })

    it('counts the World Tour: a sale proves a finished casino, three cities make the last star', () => {
        const casino = (legacy: LegacyState) => newView({ casino: { ...newView().casino, legacy } })
        const done = (view: StarView) => starGoals(view).filter(g => g.done).map(g => g.key)
        expect(done(casino(tour()))).toEqual([])
        // Back in a Backroom, everything a casino had to have before it was sold still counts (a tour from before these goals too).
        expect(done(casino(tour('polynux')))).toEqual(['level-10', 'level-20', 'level-30', 'build-all', 'max-all', 'tour-1'])
        expect(goal(casino(tour('polynux', 'neon')), 'tour-3')).toMatchObject({ done: false, have: 2, need: 3 })
        expect(goal(casino(tour('polynux', 'neon', 'alps')), 'tour-3').done).toBe(true)
        // Selling twice in one city is one city.
        expect(goal(casino({ ...tour('polynux'), sold: 4 }), 'tour-3').have).toBe(1)
    })

    it('never puts a level under the one the hub holds', () => {
        expect(starLevel(3, 5)).toBe(5)
        expect(starLevel(6, 5)).toBe(6)
        expect(starLevel(0, 0)).toBe(0)
        expect(goalSummary(newView({ cosmetics: FOR_SALE }), 5)).toMatchObject({ level: 5, reported: 5 })
    })

    it('ignores what is not a goal: free and gem-only cosmetics, plain decorations, other games, put-away specials still count', () => {
        const free = COSMETICS.filter(isFree).map(def => def.key)
        expect(goal(newView({ cosmetics: free }), 'all-cosmetics').have).toBe(0)
        // A star level is never sold for gems: gem-only cosmetics never count, and the goal needs none.
        const gemOnly = COSMETICS.filter(def => def.gems > 0 && def.chips === 0).map(def => def.key)
        expect(gemOnly.length).toBeGreaterThan(0)
        expect(FOR_SALE.length).toBeGreaterThan(0)
        expect(FOR_SALE.every(key => COSMETICS.find(def => def.key === key)!.chips > 0)).toBe(true)
        expect(goal(newView({ cosmetics: gemOnly }), 'all-cosmetics').have).toBe(0)
        const plain = DECOR.filter(def => !def.special).map(def => ({ type: def.type }))
        expect(goal(newView({ decor: plain }), 'all-specials').have).toBe(0)
        expect(goal(newView({ played: ['not-a-game', 'dice'] }), 'play-all').have).toBe(1)
        expect(goalSummary(newView(), 3)).toMatchObject({ level: 3, max: 10, reported: 3 })
    })
})

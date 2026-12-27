import { casinoLevel, type LevelView } from './casino-level'
import { COSMETICS } from './cosmetics'
import { DECOR, ownedSpecials, type OwnedDecor } from './decor'
import type { LegacyView } from './legacy'
import { MAX_LEVEL, TYCOON_GAMES } from './tycoon'

/**
 * The casino's star level, 0 to 10: how many of the ten casino goals the
 * player has reached, in any order. Every goal is something built, bought,
 * played or sold, and goals reached before a casino was sold on the World Tour
 * stay reached (`kept`). A level the hub holds never goes down either
 * (`starLevel`): other goals in an update leave everyone the stars they have.
 * The level is reported to the hub whenever it rises (backend/internal/app/stars.go).
 *
 * The hub sees a level track (`STAR_LEVELS`): the ten goals, listed as in the
 * Stars sheet. The hub lights the first n entries for level n, whichever goals
 * were reached. The title of a level (`starTitle`) is the casino's own.
 */

export const CASINO_GAME_SLUG = 'casino'

export type StarGoalKey =
    | 'level-10' | 'level-20' | 'level-30'
    | 'play-all' | 'build-all' | 'all-cosmetics' | 'all-specials' | 'max-all'
    | 'tour-1' | 'tour-3'

export interface StarGoalDef {
    key: StarGoalKey
    name: string
    description: string
}

/** Cities whose casino must be finished and sold for the last goal. */
const TOUR_CITIES = 3

/** The ten goals, in the order the Stars sheet lists them: about the order they come in. */
export const STAR_GOALS: readonly StarGoalDef[] = [
    { key: 'level-10', name: 'Open for business', description: 'Reach casino level 10' },
    { key: 'level-20', name: 'Big league', description: 'Reach casino level 20' },
    { key: 'level-30', name: 'Grand casino', description: 'Reach casino level 30' },
    { key: 'build-all', name: 'Full floor', description: 'Build every game, up to the Rooftop' },
    { key: 'play-all', name: 'Tried them all', description: 'Play a round of every game' },
    { key: 'all-cosmetics', name: 'Best dressed', description: 'Own every cosmetic sold for chips' },
    { key: 'all-specials', name: 'Collector', description: 'Own every special decoration' },
    { key: 'max-all', name: 'Top of the line', description: `Bring every game to level ${MAX_LEVEL}` },
    { key: 'tour-1', name: 'On the road', description: 'Sell your finished casino and open one in another city' },
    { key: 'tour-3', name: 'World famous', description: `Finish and sell a casino in ${TOUR_CITIES} different cities` }
]

export const MAX_STAR_LEVEL = STAR_GOALS.length

/**
 * The level track the hub shows: the goals in Stars-sheet order (manifest keys,
 * `[a-z0-9-]{1,40}`; the `goals-<n>` keys stay so the hub keeps its rows).
 */
export const STAR_LEVELS: readonly { key: string, name: string, description: string }[] = STAR_GOALS.map((goal, i) => ({
    key: `goals-${i + 1}`,
    name: goal.name,
    description: goal.description
}))

/** The casino's title for each level, 1 to 10 (celebrations, the Stars sheet, the star track). */
export const STAR_TITLES: readonly string[] = [
    'Opening night', 'Rising star', 'Local favourite', 'Talk of the town', 'High stakes',
    'Big shot', 'Headliner', 'High society', 'Casino mogul', 'Casino legend'
]

/** The title of a star level (null at 0). */
export function starTitle(level: number): string | null {
    return level > 0 ? STAR_TITLES[Math.min(level, STAR_TITLES.length) - 1] ?? null : null
}

/** What the goals read: the build, the decorations owned, the games played and the cosmetics bought. */
export interface StarView {
    casino: LevelView & { legacy?: LegacyView | null }
    decor: readonly Pick<OwnedDecor, 'type'>[]
    /** Slugs of the games the player has a settled round of (anywhere, visits included). */
    played: readonly string[]
    /** Cosmetic keys bought (only the ones sold for chips count: free and gem-only ones never do). */
    cosmetics: readonly string[]
    /** Goals reached in casinos sold since (the World Tour): done for good. */
    kept?: readonly string[]
}

export interface StarGoal extends StarGoalDef {
    done: boolean
    /** Progress: `have` of `need` (casino level 12 of 20, 14 of 24 games built). */
    have: number
    need: number
}

export interface StarSummary {
    /** 0-10: the goals done, or the stars earned with older goals when those are more. */
    level: number
    max: number
    /** The level the hub has confirmed; differs from `level` while a report is due. */
    reported: number
    goals: StarGoal[]
}

const SPECIALS = DECOR.filter(def => def.special).map(def => def.type)
/** What a sale proves: only a casino with everything built can be sold (`progressOf` 1). */
const SOLD_GOALS: readonly StarGoalKey[] = ['level-10', 'level-20', 'level-30', 'build-all', 'max-all']
/** The cosmetics the Best dressed goal asks for: every one sold for chips (a star level is never sold for gems). */
export const CHIP_COSMETICS = COSMETICS.filter(def => def.chips > 0).map(def => def.key)

function progress(have: number, need: number): { have: number, need: number } {
    return { have: Math.min(have, need), need }
}

function count<T>(list: readonly T[], test: (item: T) => boolean): number {
    return list.filter(test).length
}

/** Every goal with its progress, in STAR_GOALS order. */
export function starGoals(view: StarView): StarGoal[] {
    const level = casinoLevel(view.casino).level
    const games = TYCOON_GAMES.map(game => game.slug)
    const sold = view.casino.legacy?.done.length ?? 0
    const kept = new Set([...(view.kept ?? []), ...(sold > 0 ? SOLD_GOALS : [])])
    const levelOf = (slug: string) => view.casino.games[slug] ?? 0
    const played = new Set(view.played)
    const specials = new Set(ownedSpecials(view.decor))
    const cosmetics = new Set(view.cosmetics)
    const tally: Record<StarGoalKey, { have: number, need: number }> = {
        'level-10': progress(level, 10),
        'level-20': progress(level, 20),
        'level-30': progress(level, 30),
        'build-all': progress(count(games, slug => levelOf(slug) >= 1), games.length),
        'play-all': progress(count(games, slug => played.has(slug)), games.length),
        'all-specials': progress(count(SPECIALS, type => specials.has(type)), SPECIALS.length),
        'max-all': progress(count(games, slug => levelOf(slug) >= MAX_LEVEL), games.length),
        'all-cosmetics': progress(count(CHIP_COSMETICS, key => cosmetics.has(key)), CHIP_COSMETICS.length),
        'tour-1': progress(sold, 1),
        'tour-3': progress(sold, TOUR_CITIES)
    }
    return STAR_GOALS.map((def) => {
        const { have, need } = tally[def.key]
        return kept.has(def.key) ? { ...def, have: need, need, done: true } : { ...def, have, need, done: have >= need }
    })
}

/** The number of goals done. */
export function goalLevel(view: StarView): number {
    return count(starGoals(view), goal => goal.done)
}

/** The star level: the goals done, but never under a level the hub holds already (stars earned with older goals stay). */
export function starLevel(goalsDone: number, reported: number): number {
    return Math.min(MAX_STAR_LEVEL, Math.max(goalsDone, reported))
}

/** What the wallet and the Stars sheet show. */
export function goalSummary(view: StarView, reported: number): StarSummary {
    const goals = starGoals(view)
    return { level: starLevel(count(goals, goal => goal.done), reported), max: MAX_STAR_LEVEL, reported, goals }
}

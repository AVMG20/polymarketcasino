import { casinoLevel, type LevelView } from './casino-level'
import { COSMETICS } from './cosmetics'
import { DECOR, ownedSpecials, type OwnedDecor } from './decor'
import type { LegacyView } from './legacy'
import { MAX_LEVEL, TYCOON_GAMES } from './tycoon'

/**
 * The casino's star level, 0 to 10: how many of the ten casino goals the
 * player has reached, in any order. Every goal is something built, bought or
 * played, and goals reached before a casino was sold on the World Tour stay
 * reached (`kept`), so the level never goes down. The level is reported to the hub
 * whenever it differs from what the hub holds (server/utils/stars.ts).
 *
 * The hub sees a level track (`STAR_LEVELS`): the ten goals, listed as in the
 * Stars sheet. The hub lights the first n entries for level n, whichever goals
 * were reached. The title of a level (`starTitle`) is the casino's own.
 */

export const CASINO_GAME_SLUG = 'casino'

export type StarGoalKey =
    | 'level-5' | 'level-10' | 'level-15' | 'level-20' | 'level-25'
    | 'build-all' | 'play-all' | 'all-specials' | 'max-all' | 'all-cosmetics'

export interface StarGoalDef {
    key: StarGoalKey
    name: string
    description: string
}

/** The ten goals, in the order the Stars sheet lists them. */
export const STAR_GOALS: readonly StarGoalDef[] = [
    { key: 'level-5', name: 'Open for business', description: 'Reach casino level 5' },
    { key: 'level-10', name: 'Neighbourhood joint', description: 'Reach casino level 10' },
    { key: 'level-15', name: 'Going places', description: 'Reach casino level 15' },
    { key: 'level-20', name: 'Big league', description: 'Reach casino level 20' },
    { key: 'level-25', name: 'Grand casino', description: 'Reach casino level 25' },
    { key: 'build-all', name: 'Full floor', description: 'Build every game below the Rooftop' },
    { key: 'play-all', name: 'Tried them all', description: 'Play a round of every game below the Rooftop' },
    { key: 'all-specials', name: 'Collector', description: 'Own every special decoration from below the Rooftop' },
    { key: 'max-all', name: 'Top of the line', description: `Bring every game below the Rooftop to level ${MAX_LEVEL}` },
    { key: 'all-cosmetics', name: 'Best dressed', description: 'Own every cosmetic sold for chips' }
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
    /** Progress: `have` of `need` (casino level 12 of 15, 14 of 21 games built). */
    have: number
    need: number
}

export interface StarSummary {
    /** Goals done: 0-10. */
    level: number
    max: number
    /** The level the hub has confirmed; differs from `level` while a report is due. */
    reported: number
    goals: StarGoal[]
}

// The Rooftop came after the goals: they keep asking for what they always did, so nobody loses a star to an update.
const SPECIALS = DECOR.filter(def => def.special && !def.later).map(def => def.type)
const GOAL_GAMES = () => TYCOON_GAMES.filter(game => game.zone !== 'rooftop').map(game => game.slug)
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
    const games = GOAL_GAMES()
    const kept = new Set(view.kept)
    const levelOf = (slug: string) => view.casino.games[slug] ?? 0
    const played = new Set(view.played)
    const specials = new Set(ownedSpecials(view.decor))
    const cosmetics = new Set(view.cosmetics)
    const tally: Record<StarGoalKey, { have: number, need: number }> = {
        'level-5': progress(level, 5),
        'level-10': progress(level, 10),
        'level-15': progress(level, 15),
        'level-20': progress(level, 20),
        'level-25': progress(level, 25),
        'build-all': progress(count(games, slug => levelOf(slug) >= 1), games.length),
        'play-all': progress(count(games, slug => played.has(slug)), games.length),
        'all-specials': progress(count(SPECIALS, type => specials.has(type)), SPECIALS.length),
        'max-all': progress(count(games, slug => levelOf(slug) >= MAX_LEVEL), games.length),
        'all-cosmetics': progress(count(CHIP_COSMETICS, key => cosmetics.has(key)), CHIP_COSMETICS.length)
    }
    return STAR_GOALS.map((def) => {
        const { have, need } = tally[def.key]
        return kept.has(def.key) ? { ...def, have: need, need, done: true } : { ...def, have, need, done: have >= need }
    })
}

/** The star level: the number of goals done. */
export function goalLevel(view: StarView): number {
    return count(starGoals(view), goal => goal.done)
}

/** What the wallet and the Stars sheet show. */
export function goalSummary(view: StarView, reported: number): StarSummary {
    const goals = starGoals(view)
    return { level: count(goals, goal => goal.done), max: MAX_STAR_LEVEL, reported, goals }
}

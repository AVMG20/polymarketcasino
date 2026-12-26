/**
 * My Casino, social: the casino leaderboard and visiting other players'
 * casinos (read-only), with a heart a visitor can leave once a day. Nothing
 * here moves money: no coins, chips or gems ever pass between players.
 *
 * **Casino value** (the leaderboard's score) is what everything finished in
 * a casino cost to build, in chips, at catalog prices: owned zones, every
 * game level and every upgrade level. A starter game's first level is free;
 * a construction counts once it is done. It is the same for every player at
 * the same build, and gems can't buy it (a gem skip only makes a build finish
 * sooner). Casinos sold on the World Tour keep counting (`LegacyState.value`), so
 * the score only grows.
 */

import type { FloorNow } from './visitors'
import type { AvatarLook, ZoneSkins } from './cosmetics'
import type { OwnedDecor } from './decor'
import { ladderStep, type CityId, type LegacyView } from './legacy'
import { TYCOON_GAMES, UPGRADES, ZONES, type CampaignId, type ZoneId } from './tycoon'

/** What the value reads: owned zones, game levels and upgrade levels (missing = 0). */
type BuildView = { zones: readonly string[], games: Record<string, number>, upgrades: Partial<Record<string, number>>, legacy?: LegacyView | null }

/** Chips it took to build everything finished in this casino (see above). */
export function casinoValue(state: BuildView): number {
    let chips = 0
    for (const zone of ZONES) if (state.zones.includes(zone.id)) chips += zone.cost.chips
    for (const game of TYCOON_GAMES) {
        const levels = ladderStep(game.slug, state.legacy)!.levels
        const level = Math.max(0, Math.min(levels.length, Math.floor(state.games[game.slug] ?? 0)))
        for (let i = 0; i < level; i++) chips += levels[i]!.chips
    }
    for (const upgrade of UPGRADES) {
        const level = Math.max(0, Math.min(upgrade.levels.length, Math.floor(state.upgrades[upgrade.id] ?? 0)))
        for (let i = 0; i < level; i++) chips += upgrade.levels[i]!.chips
    }
    return chips
}

/** The furthest zone a casino owns (its tier badge). */
export function casinoTier(zones: readonly string[]): ZoneId {
    let tier: ZoneId = 'backroom'
    for (const zone of ZONES) if (zones.includes(zone.id)) tier = zone.id
    return tier
}

/** Who owns a casino, as other players see them. */
export interface CasinoOwner {
    id: string
    name: string
    image: string | null
    /** What their avatar wears (shared/cosmetics.ts). Missing on old payloads. */
    avatar?: AvatarLook
}

/** One row of GET /api/tycoon/leaderboard. */
export interface LeaderboardEntry {
    /** 1 = the most valuable casino. */
    rank: number
    owner: CasinoOwner
    /** Casino value in chips (`casinoValue`), casinos sold on the World Tour included. */
    value: number
    /** The city it stands in, and how many casinos its owner sold before it. Missing on old payloads. */
    city?: CityId
    sold?: number
    /** The furthest zone owned. */
    tier: ZoneId
    /** Zones owned, in catalog order. */
    zones: ZoneId[]
    /** Games built. */
    games: number
    /** Share of everything buildable that is built, 0..1. */
    progress: number
    /** Hearts from visitors, all time. */
    likes: number
}

/** GET /api/tycoon/leaderboard: the top casinos and the player's own row. */
export interface LeaderboardResponse {
    entries: LeaderboardEntry[]
    /** The player's own row (also when it is outside the top), or null without a casino. */
    me: LeaderboardEntry | null
    /** Casinos ranked. */
    total: number
    /** Server ms the ranking was made (it is cached for a few seconds). */
    rankedAt: number
}

/** The leaderboard lists this many casinos. */
export const LEADERBOARD_SIZE = 50

/**
 * GET /api/tycoon/visit/:playerId: what anyone may see of a casino. No
 * balances (coins, chips, the cage), no gem purchases; of the constructions only
 * the games being built for the first time (`building`: they take floor space).
 */
export interface CasinoVisit {
    serverNow: number
    owner: CasinoOwner
    rank: number | null
    value: number
    /** The city it stands in, and how many casinos its owner sold before it. Missing on old payloads. */
    city?: CityId
    sold?: number
    tier: ZoneId
    zones: ZoneId[]
    /** Built games standing on the floor and their level (1..5); put-away ones are private. */
    games: Record<string, number>
    /** Games with the golden skin. */
    golden: string[]
    /** The casino level (shared/casino-level.ts). Missing on old payloads. */
    level?: number
    /** The room look the floor draws (0-5, `roomLook` of the level: carpet, walls, lights). Missing on old payloads. */
    look?: number
    /** Where each game on the floor stands (its origin tile): built ones and `building` ones, home spots included. Missing on old payloads = every game at home. */
    placements?: Record<string, { x: number, y: number }>
    /** Games under their first construction: they stand on the floor already (draw them as building). Missing on old payloads. */
    building?: string[]
    /** The decorations standing on the floor (put-away ones are private). Missing on old payloads. */
    decorations?: OwnedDecor[]
    /** The skin on each owned zone (missing = classic). */
    skins?: ZoneSkins
    /** Visitors on the floor now, the seats they fill and the queue at the door. */
    visitors: number
    seats: number
    queue: number
    /** Who is on the floor now (seated guests per tier, seats, turned away; the owner's income stays private). Missing on old payloads. */
    floor?: Pick<FloorNow, 'visitors' | 'seats' | 'turnedAway'>
    /** The ad campaign running now, or null. */
    campaign: CampaignId | null
    likes: number
    /** The viewer already left a heart here today (Amsterdam day). */
    likedToday: boolean
}

/** POST /api/tycoon/visit/:playerId/like */
export interface LikeResponse {
    likes: number
    /** This request left the heart (false: one was already left today). */
    liked: boolean
}

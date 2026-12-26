/**
 * The World Tour (prestige). When everything in a casino is built its owner
 * can sell up and reopen in another city: the building starts over from the
 * Backroom, and the player takes along Crowns (spent on perks for good), a
 * trophy, their decorations, cosmetics, golden skins, stars and a suitcase of
 * chips.
 *
 * Every city changes how the game is played, not just how fast:
 * - its **ladder**: which games are there from the start and which come last
 *   (the same prices, times and unlock levels, dealt to other games);
 * - its **house style** (`CityMods`): who walks in, what they spend, how many
 *   seats a machine has, what building costs and how long it takes.
 *
 * Everything here is pure and shared. Never touch odds or payouts from here:
 * a city changes the tycoon, never a game's RTP.
 */

import { CITY_IDS, type CityId } from './cities'
import { baseUnlockLevel } from './casino-level'
import { TYCOON_GAMES, type Archetype, type Cost } from './tycoon'

export { CITY_IDS, isCity, type CityId } from './cities'

// ── Cities ───────────────────────────────────────────────────────────────

/** What a city (and the perks) multiply. 1 = as at home. */
export interface CityMods {
    /** Guests who come. */
    crowd: number
    /** What every guest spends. */
    spend: number
    /** Prestige: richer guests. */
    prestige: number
    /** Whale odds. */
    whales: number
    /** Tourist odds. */
    tourists: number
    /** Chip prices of builds. */
    chips: number
    /** Construction time. */
    time: number
    /** Cage capacity. */
    cage: number
    /** What each Hospitality level does. */
    hospitality: number
    /** Extra seats at slots, and at everything else. */
    slotSeats: number
    tableSeats: number
    /** Rooms ahead of the unlock a guest tier walks in (99 = every tier from the start). */
    tiersEarly: number
}

export interface CityDef {
    id: CityId
    name: string
    tagline: string
    /** The house style in a few plain lines: what is good, what hurts. */
    good: readonly string[]
    bad: readonly string[]
    /** Accent, hex. */
    color: string
    mods: Partial<CityMods>
    /** The games in the order they unlock; games left out follow in the home town's order. */
    first: readonly string[]
    /** Cities that must be finished before this one opens. */
    needs: number
}

export const CITIES: readonly CityDef[] = [
    {
        id: 'polynux',
        name: 'Polynux City',
        tagline: 'Where it all started',
        good: ['Everything as you know it'],
        bad: [],
        color: '#a879ff',
        mods: {},
        first: [],
        needs: 0
    },
    {
        id: 'neon',
        name: 'Neon Harbour',
        tagline: 'Slot city: it never sleeps and it never sits down at a table',
        good: ['Slots have 2 extra seats', 'You open with Supernova 7s and Kraken Ways'],
        bad: ['Every other game has a seat less', 'Tables come last'],
        color: '#22d3ee',
        mods: { slotSeats: 2, tableSeats: -1 },
        first: ['nova7s', 'krakenways', 'spinata', 'piggyriot', 'xenoslot', 'candymadness', 'emberportals', 'aethergates', 'trashpanda', 'stickypaws', 'bookofshadows', 'fireinthehole', 'plinko', 'limbo', 'wheel'],
        needs: 1
    },
    {
        id: 'dunes',
        name: 'Las Dunas',
        tagline: 'High rollers only, and the odd whale in a private jet',
        good: ['Every kind of guest comes from day one', 'Whales are 4 times as likely', 'You open with Blackjack and Roulette'],
        bad: ['Far fewer guests: every empty seat shows'],
        color: '#f59e0b',
        mods: { crowd: 0.66, spend: 1.2, whales: 4, tourists: 0.4, tiersEarly: 99 },
        first: ['blackjack', 'roulette', 'dice', 'three-card-poker', 'baccarat', 'casino-holdem', 'hilo', 'wheel', 'aethergates', 'nova7s'],
        needs: 1
    },
    {
        id: 'isla',
        name: 'Isla Fortuna',
        tagline: 'Package tours, paper umbrellas and a very busy bar',
        good: ['A third more guests, all day long', 'Hospitality counts double', 'You open with Poly Masters and Gem Dig'],
        bad: ['Holiday budgets: few rich guests'],
        color: '#10b981',
        mods: { crowd: 1.32, prestige: 0.6, hospitality: 2 },
        first: ['polymasters', 'mines', 'magichands', 'limbo', 'plinko', 'spinata', 'candymadness', 'wheel', 'hilo', 'krakenways', 'dice'],
        needs: 1
    },
    {
        id: 'alps',
        name: 'Frostpeak',
        tagline: 'A short season: build fast, collect often',
        good: ['Construction takes half the time', 'Guests spend 30% more'],
        bad: ['The cage holds 30% less', 'Building costs 10% more'],
        color: '#93c5fd',
        mods: { time: 0.5, spend: 1.3, cage: 0.7, chips: 1.1 },
        first: ['hilo', 'wheel', 'bookofshadows', 'fireinthehole', 'magichands', 'roulette', 'trashpanda', 'casino-holdem', 'piggyriot', 'limbo'],
        needs: 1
    },
    {
        id: 'orbit',
        name: 'Orbit One',
        tagline: 'The last stop: a casino where the sun rises sixteen times a day',
        good: ['Guests spend 60% more', 'Whales are twice as likely', 'You open with Xeno Slot and Aethergates'],
        bad: ['Everything has to be flown up: building costs 40% more and takes 20% longer'],
        color: '#c084fc',
        mods: { spend: 1.6, whales: 2, chips: 1.4, time: 1.2 },
        first: ['xenoslot', 'aethergates', 'limbo', 'emberportals', 'polymasters', 'nova7s', 'plinko', 'baccarat', 'magichands', 'krakenways', 'mines', 'blackjack'],
        needs: 4
    }
]

export function findCity(id: string): CityDef | undefined {
    return CITIES.find(city => city.id === id)
}

// ── Perks ────────────────────────────────────────────────────────────────

export type PerkId = 'fame' | 'blackbook' | 'foreman' | 'haggler' | 'vault' | 'suitcase' | 'regulars' | 'crew' | 'blueprints'

export interface PerkDef {
    id: PerkId
    name: string
    /** What rank n gives (index = n - 1). */
    ranks: readonly string[]
    /** Crowns for rank n (index = n - 1). */
    cost: readonly number[]
}

/** Chips that fit in the suitcase, by rank of the perk (0 = without it). */
export const SUITCASE_CHIPS: readonly number[] = [100_000, 250_000, 500_000, 1_000_000]

const FAME = 0.08
const BLACKBOOK = 0.15
const FOREMAN = 0.12
const HAGGLER = 0.06
const VAULT = 0.35

export const PERKS: readonly PerkDef[] = [
    { id: 'fame', name: 'Famous Name', ranks: ['8% more guests', '16% more guests', '24% more guests'], cost: [1, 2, 3] },
    { id: 'blackbook', name: 'Black Book', ranks: ['Richer guests: +15% prestige', 'Richer guests: +30% prestige', 'Richer guests: +45% prestige'], cost: [1, 2, 3] },
    { id: 'foreman', name: 'Old Foreman', ranks: ['Builds 12% faster', 'Builds 24% faster', 'Builds 36% faster'], cost: [1, 2, 3] },
    { id: 'haggler', name: 'Haggler', ranks: ['Builds 6% cheaper', 'Builds 12% cheaper', 'Builds 18% cheaper'], cost: [1, 2, 3] },
    { id: 'vault', name: 'Deep Vault', ranks: ['The cage holds 35% more', 'The cage holds 70% more', 'The cage holds twice as much'], cost: [1, 1, 2] },
    { id: 'suitcase', name: 'Bigger Suitcase', ranks: ['Take 250K chips along', 'Take 500K chips along', 'Take a million chips along'], cost: [1, 2, 3] },
    { id: 'regulars', name: 'Loyal Regulars', ranks: ['Better guests come one room earlier'], cost: [3] },
    { id: 'crew', name: 'Crew on Speed Dial', ranks: ['The Construction Crew moves along'], cost: [3] },
    { id: 'blueprints', name: 'Old Blueprints', ranks: ['A new game opens at level 2'], cost: [4] }
]

export function findPerk(id: string): PerkDef | undefined {
    return PERKS.find(perk => perk.id === id)
}

// ── The player's tour ────────────────────────────────────────────────────

/** What the rules read of a tour: where the casino stands, the perks bought and the cities finished. */
export interface LegacyView {
    city: CityId
    perks: Partial<Record<PerkId, number>>
    done: readonly CityId[]
}

/** A player's World Tour (`TycoonState.legacy`; stored in `casino_profiles.legacy`). */
export interface LegacyState extends LegacyView {
    done: CityId[]
    /** Casinos sold so far. */
    sold: number
    /** Crowns not spent yet. */
    crowns: number
    /** What the casinos sold cost to build, in chips (the leaderboard adds it up). */
    value: number
    /** When the casino in this city opened (ms), or null for the first one. */
    since: number | null
}

export function newLegacy(): LegacyState {
    return { city: 'polynux', perks: {}, done: [], sold: 0, crowns: 0, value: 0, since: null }
}

/** A stored tour, read leniently (unknown cities and perks are dropped). */
export function readLegacy(raw: unknown): LegacyState {
    const out = newLegacy()
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
    const r = raw as Record<string, unknown>
    const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)
    if (findCity(String(r.city))) out.city = r.city as CityId
    if (Array.isArray(r.done)) out.done = CITY_IDS.filter(id => (r.done as unknown[]).includes(id))
    if (r.perks && typeof r.perks === 'object') {
        for (const perk of PERKS) {
            const rank = Math.min(perk.cost.length, whole((r.perks as Record<string, unknown>)[perk.id]))
            if (rank > 0) out.perks[perk.id] = rank
        }
    }
    out.sold = whole(r.sold)
    out.crowns = whole(r.crowns)
    out.value = whole(r.value)
    out.since = whole(r.since) || null
    return out
}

/** The star goals a stored tour keeps from casinos sold (`goals`, next to the LegacyState on the row; never sent to the client). */
export function keptGoals(raw: unknown): string[] {
    const goals = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).goals : null
    return Array.isArray(goals) ? goals.filter((key): key is string => typeof key === 'string') : []
}

export function perkRank(legacy: Pick<LegacyView, 'perks'> | null | undefined, id: PerkId): number {
    return legacy?.perks[id] ?? 0
}

/** Word gets around: every city finished makes guests spend this much more, everywhere … */
export const REPUTATION_SPEND = 0.12
/** … and practice makes quicker: every city finished takes this much off the construction time, up to five. */
export const PRACTICE_TIME = 0.08

const HOME_MODS: CityMods = { crowd: 1, spend: 1, prestige: 1, whales: 1, tourists: 1, chips: 1, time: 1, cage: 1, hospitality: 1, slotSeats: 0, tableSeats: 0, tiersEarly: 0 }

/** The city, the perks and the reputation together. */
export function modsOf(legacy: LegacyView | null | undefined): CityMods {
    if (!legacy) return HOME_MODS
    const mods = { ...HOME_MODS, ...findCity(legacy.city)?.mods }
    mods.crowd *= 1 + FAME * perkRank(legacy, 'fame')
    mods.prestige *= 1 + BLACKBOOK * perkRank(legacy, 'blackbook')
    mods.time *= 1 - FOREMAN * perkRank(legacy, 'foreman')
    mods.chips *= 1 - HAGGLER * perkRank(legacy, 'haggler')
    mods.cage *= perkRank(legacy, 'vault') >= 3 ? 2 : 1 + VAULT * perkRank(legacy, 'vault')
    mods.tiersEarly += perkRank(legacy, 'regulars')
    mods.spend *= 1 + REPUTATION_SPEND * legacy.done.length
    mods.time *= 1 - PRACTICE_TIME * Math.min(5, legacy.done.length)
    return mods
}

// ── The ladder ───────────────────────────────────────────────────────────

/** What a game costs in a city: the prices and times of its place on the ladder. */
export interface LadderStep {
    levels: readonly Cost[]
    /** Casino level it unlocks at. */
    unlock: number
    /** Built from the start. */
    starter: boolean
}

const ladders = new Map<CityId, Map<string, LadderStep>>()

/** A city's games in the order they unlock. */
export function cityGames(city: CityId): string[] {
    const home = TYCOON_GAMES.map(game => game.slug)
    const first = (findCity(city)?.first ?? []).filter(slug => home.includes(slug))
    return [...first, ...home.filter(slug => !first.includes(slug))]
}

function ladder(city: CityId): Map<string, LadderStep> {
    let steps = ladders.get(city)
    if (!steps) {
        steps = new Map(cityGames(city).map((slug, i) => {
            const place = TYCOON_GAMES[i]!
            return [slug, { levels: place.levels, unlock: baseUnlockLevel(place.slug), starter: !!place.starter }]
        }))
        ladders.set(city, steps)
    }
    return steps
}

/** A game's place on the ladder of a casino's city (undefined: no such game). */
export function ladderStep(slug: string, legacy?: Pick<LegacyView, 'city'> | null): LadderStep | undefined {
    return ladder(legacy?.city ?? 'polynux').get(slug)
}

/** The games a casino in this city opens with. */
export function starterGames(city: CityId = 'polynux'): string[] {
    return cityGames(city).filter(slug => ladder(city).get(slug)!.starter)
}

/** Extra seats a city gives a kind of game. */
export function extraSeats(archetype: Archetype, legacy?: LegacyView | null): number {
    const mods = modsOf(legacy)
    return archetype === 'slot' ? mods.slotSeats : mods.tableSeats
}

// ── Selling up ───────────────────────────────────────────────────────────

/** Crowns for selling a finished casino. */
export const SALE_CROWNS = 4
/** On top, the first time a city is finished. */
export const NEW_CITY_CROWNS = 2
/** On top, for owning every special decoration. */
export const COLLECTOR_CROWNS = 1
/** Chips that don't fit in the suitcase buy a crown per this many … */
export const CHIPS_PER_CROWN = 500_000
/** … up to this many crowns. */
export const MAX_CHIP_CROWNS = 3

export interface SaleOffer {
    /** Crowns, item by item. */
    parts: { label: string, crowns: number }[]
    crowns: number
    /** Chips that go along, and the ones that stay behind. */
    keep: number
    leave: number
}

/** What selling the casino now brings. */
export function saleOffer(legacy: LegacyState, chips: number, everySpecial: boolean): SaleOffer {
    const keep = Math.min(Math.max(0, chips), SUITCASE_CHIPS[perkRank(legacy, 'suitcase')] ?? SUITCASE_CHIPS[0]!)
    const leave = Math.max(0, chips - keep)
    const parts = [{ label: 'A finished casino', crowns: SALE_CROWNS }]
    if (!legacy.done.includes(legacy.city)) parts.push({ label: `First time in ${findCity(legacy.city)!.name}`, crowns: NEW_CITY_CROWNS })
    if (everySpecial) parts.push({ label: 'Every special decoration', crowns: COLLECTOR_CROWNS })
    const fromChips = Math.min(MAX_CHIP_CROWNS, Math.floor(leave / CHIPS_PER_CROWN))
    if (fromChips > 0) parts.push({ label: 'Chips left behind', crowns: fromChips })
    return { parts, crowns: parts.reduce((sum, part) => sum + part.crowns, 0), keep, leave }
}

/** Why `city` can't be the next stop, or null. `done` counts the city being sold. */
export function cityBlocker(legacy: LegacyState, city: string): string | null {
    const def = findCity(city)
    if (!def) return 'No such city'
    const done = new Set([...legacy.done, legacy.city]).size
    if (done < def.needs) return `Finish ${def.needs} cities first`
    return null
}

/** Why the next rank of a perk can't be bought, or null. */
export function perkBlocker(legacy: LegacyState, id: string): string | null {
    const perk = findPerk(id)
    if (!perk) return 'No such perk'
    const cost = perk.cost[perkRank(legacy, perk.id)]
    if (cost === undefined) return `${perk.name} is at its best`
    if (legacy.crowns < cost) return `Costs ${cost} ${cost === 1 ? 'crown' : 'crowns'}`
    return null
}

/** POST /api/tycoon/legacy/reopen: sell the finished casino and open one in `city`. */
export interface ReopenBody {
    city: CityId
}

/** POST /api/tycoon/legacy/perk: buy the next rank of a perk with crowns. */
export interface PerkBody {
    perk: PerkId
}

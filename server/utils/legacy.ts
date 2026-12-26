import { and, eq, isNotNull, isNull, not, or, like } from 'drizzle-orm'
import type { Tx } from '../database'
import { casinoDecor, casinoProfiles } from '../database/schema'
import { DECOR, ownedSpecials } from '../../shared/decor'
import { buildSpot } from '../../shared/floor/placement'
import {
    cityBlocker,
    findCity,
    findPerk,
    keptGoals,
    perkBlocker,
    perkRank,
    saleOffer,
    starterGames,
    type LegacyState,
    type PerkBody,
    type ReopenBody
} from '../../shared/legacy'
import { roundCoins, sumCoins } from '../../shared/money'
import { casinoValue } from '../../shared/social'
import { starGoals } from '../../shared/stars'
import { builderCount, progressOf, STARTER_CAGE, type TycoonActionResponse } from '../../shared/tycoon'
import { coinTransaction } from './ledger'
import { ownStarChange, starView } from './stars'
import { accrueCage, advanceCasino, casinoLayout, floorChanged, getTycoonState, saveCasino, upgradeLevels } from './tycoon'

/**
 * The World Tour on the server (rules: shared/legacy.ts): selling a finished
 * casino and opening one in another city, and the perks crowns buy.
 *
 * A sale is one coin unit (BEGIN IMMEDIATE): the casino as it stands is read
 * inside it, so of a burst of sales the first one empties the building and
 * the rest find an unfinished casino. Crowns and perks live in
 * `casino_profiles.legacy`, written only here, under the same lock.
 */

const SPECIALS = DECOR.filter(def => def.special).map(def => def.type)

/** Write the tour (with the star goals kept from casinos sold). */
function saveLegacy(tx: Tx, playerId: string, legacy: LegacyState, goals: readonly string[]) {
    tx.update(casinoProfiles).set({ legacy: { ...legacy, goals } }).where(eq(casinoProfiles.playerId, playerId)).run()
}

function goalsKept(tx: Tx, playerId: string): string[] {
    return keptGoals(tx.select({ legacy: casinoProfiles.legacy }).from(casinoProfiles).where(eq(casinoProfiles.playerId, playerId)).get()?.legacy)
}

function bodyObject(body: unknown): Record<string, unknown> {
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
}

/** POST /api/tycoon/legacy/reopen body: `{ city }`. Anything else is a 400. */
export function parseReopenBody(body: unknown): ReopenBody {
    const { city } = bodyObject(body)
    const def = typeof city === 'string' ? findCity(city) : undefined
    if (!def) throw createError({ statusCode: 400, statusMessage: 'city names a city' })
    return { city: def.id }
}

/** POST /api/tycoon/legacy/perk body: `{ perk }`. Anything else is a 400. */
export function parsePerkBody(body: unknown): PerkBody {
    const { perk } = bodyObject(body)
    const def = typeof perk === 'string' ? findPerk(perk) : undefined
    if (!def) throw createError({ statusCode: 400, statusMessage: 'perk names a perk' })
    return { perk: def.id }
}

/**
 * Sell the finished casino and open a new one in `city`. The cage is paid out
 * like a collect; chips over the suitcase stay behind (`legacy:sale`). What
 * goes along: coins, the suitcase, cosmetics, golden skins, the gem builder,
 * bought decorations (into storage; the free furniture comes again with each
 * room), stars, crowns and perks. The build, the campaigns and the house rule
 * start over.
 */
export async function reopenCasino(playerId: string, body: ReopenBody, now = Date.now()): Promise<TycoonActionResponse> {
    const { value, stars } = await coinTransaction((coins) => {
        const { tx } = coins
        const casino = advanceCasino(tx, playerId, now)
        if (progressOf(casino) < 1 || casino.constructions.length) throw createError({ statusCode: 403, statusMessage: 'Finish building everything first' })
        const blocked = cityBlocker(casino.legacy, body.city)
        if (blocked) throw createError({ statusCode: 403, statusMessage: blocked })

        const old = casino.legacy
        const owned = new Set(ownedSpecials(casino.decor))
        const offer = saleOffer(old, casino.chips, SPECIALS.every(type => owned.has(type)))
        const goals = [...new Set([...goalsKept(tx, playerId), ...starGoals(starView(playerId, tx, now)).filter(goal => goal.done).map(goal => goal.key)])]

        // The last collect: the guest income and both rakeback pots.
        accrueCage(casino, now)
        const cage = Math.floor(casino.cageStored)
        const pots = sumCoins([casino.pots.rakeback, casino.pots.visitors])
        tx.update(casinoProfiles).set({ cageRakeback: 0, cageVisitors: 0 }).where(eq(casinoProfiles.playerId, playerId)).run()
        let balance: number | null = null
        if (cage > 0) balance = coins.credit({ playerId, amount: cage, category: 'cage' }).coins
        if (pots > 0) balance = coins.credit({ playerId, amount: pots, category: 'rakeback' }).coins
        if (offer.leave > 0) coins.debitChips({ playerId, amount: roundCoins(offer.leave), reason: 'legacy:sale' })

        // The decorations: free furniture is handed out again room by room, the rest goes into storage with the trophy.
        tx.delete(casinoDecor).where(and(eq(casinoDecor.playerId, playerId), isNotNull(casinoDecor.grantKey), not(like(casinoDecor.grantKey, 'trophy:%')))).run()
        tx.update(casinoDecor).set({ x: null, y: null }).where(and(eq(casinoDecor.playerId, playerId), or(isNull(casinoDecor.grantKey), like(casinoDecor.grantKey, 'trophy:%')))).run()
        tx.insert(casinoDecor).values({ playerId, type: `trophy-${old.city}`, x: null, y: null, grantKey: `trophy:${old.city}` }).onConflictDoNothing().run()

        const legacy: LegacyState = {
            city: body.city,
            perks: old.perks,
            done: old.done.includes(old.city) ? old.done : [...old.done, old.city],
            sold: old.sold + 1,
            crowns: old.crowns + offer.crowns,
            value: old.value + casinoValue(casino),
            since: now
        }
        casino.legacy = legacy
        casino.zones = ['backroom']
        casino.games = Object.fromEntries(starterGames(body.city).map(slug => [slug, 1]))
        casino.upgrades = upgradeLevels(perkRank(legacy, 'crew') > 0 ? { crew: 1 } : {})
        casino.builders = builderCount(casino.upgrades, casino.gemBuilder)
        casino.campaigns = []
        casino.storedGames = []
        casino.decor = []
        casino.cageStored = STARTER_CAGE
        // The starters may belong to rooms that aren't there yet: each takes the free spot nearest to its own.
        casino.placements = {}
        const standing: Record<string, number> = {}
        for (const slug of Object.keys(casino.games)) {
            const spot = buildSpot(casinoLayout({ ...casino, games: standing }), slug)
            if (!spot) throw createError({ statusCode: 500, statusMessage: 'No room for the first games' })
            casino.placements = { ...casino.placements, [slug]: spot }
            standing[slug] = 1
        }
        saveCasino(tx, casino)
        tx.update(casinoProfiles).set({ door: 'open', rulesAt: null }).where(eq(casinoProfiles.playerId, playerId)).run()
        saveLegacy(tx, playerId, legacy, goals)
        coins.checkStars(playerId)
        return { balance, collected: sumCoins([cage, pots]) }
    }, playerId)
    floorChanged(playerId)
    return { state: getTycoonState(playerId, now), coins: value.balance, gems: null, collected: value.collected, stars: ownStarChange(playerId, stars) }
}

/**
 * Buy the next rank of a perk with crowns. A perk can change the guests, so
 * the cage runs up to now first; Crew on Speed Dial also brings the crew into
 * the casino standing now.
 */
export async function buyPerk(playerId: string, body: PerkBody, now = Date.now()): Promise<TycoonActionResponse> {
    const { stars } = await coinTransaction(({ tx, checkStars }) => {
        const casino = advanceCasino(tx, playerId, now)
        const blocked = perkBlocker(casino.legacy, body.perk)
        if (blocked) throw createError({ statusCode: 400, statusMessage: blocked })
        const rank = perkRank(casino.legacy, body.perk)
        const cost = findPerk(body.perk)!.cost[rank]!
        accrueCage(casino, now)
        if (body.perk === 'crew' && casino.upgrades.crew < 1 && !casino.constructions.some(row => row.kind === 'upgrade' && row.target === 'crew')) {
            casino.upgrades = { ...casino.upgrades, crew: 1 }
        }
        saveCasino(tx, casino)
        saveLegacy(tx, playerId, { ...casino.legacy, crowns: casino.legacy.crowns - cost, perks: { ...casino.legacy.perks, [body.perk]: rank + 1 } }, goalsKept(tx, playerId))
        checkStars(playerId)
    }, playerId)
    return { state: getTycoonState(playerId, now), coins: null, gems: null, collected: 0, stars: ownStarChange(playerId, stars) }
}

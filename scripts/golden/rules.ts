// My Casino's rules: random but valid casinos in every city (perks, campaigns, rushes, decorations, house
// rules, things put away), and what every rule the server uses answers for them, over days of floor ticks.
import { casinoLevel, gameUnlockLevel, levelForXp, roomLook } from '../../shared/casino-level'
import { CITY_IDS } from '../../shared/cities'
import { normalizeAvatar, normalizeSkins } from '../../shared/cosmetics'
import { DECOR, ownedSpecials, type DecorType, type OwnedDecor } from '../../shared/decor'
import { addDays, amsterdamDay, amsterdamDayStart, COINS_PER_GEM, CONVERT_MAX_GEMS, CONVERT_MIN_GEMS, nextAmsterdamMidnight } from '../../shared/economy'
import { GRID_H, GRID_W } from '../../shared/floor/layout'
import { NavGrid } from '../../shared/floor/nav'
import { doorwayProblem, findSpot, furnitureGrants, layoutOf, layoutStateOf, placementProblem, type PlaceTarget } from '../../shared/floor/placement'
import { cityBlocker, cityGames, keptGoals, perkBlocker, PERKS, readLegacy, saleOffer, starterGames, type LegacyState } from '../../shared/legacy'
import { BONUS_HOURS, missionReward, MISSIONS, pickMissions, roundMissionEvents, WELCOME_AFTER_MS } from '../../shared/missions'
import { rakebackOf } from '../../shared/rakeback'
import { randomInt, randomPick, randomSample, seededRng } from '../../shared/rng'
import { casinoTier, casinoValue } from '../../shared/social'
import { CHIP_COSMETICS, goalSummary } from '../../shared/stars'
import {
    activeCampaign, bankroll, buildBlocker, builderCount, BUILDER_GEMS, cageCapacity, campaignBlocker, campaignCost, CAMPAIGNS, decorRefund, floorView, fullIncomePerHour,
    GOLDEN_GEMS, newGameSpot, nextCost, progressOf, RUSH_MS, rushGems, seatsOf, skipGems, splitStake, STARTER_CAGE, TYCOON_GAMES, UPGRADES, ZONES,
    type BuildKind, type Construction, type RunningCampaignRef, type UpgradeId, type ZoneId
} from '../../shared/tycoon'
import { expectedPerHour, floorNow, houseState, RULES_COOLDOWN_MS, runFloor, seedOf, TICK_MS, tierOdds, unlockedRules, type DoorRule } from '../../shared/visitors'
import { write } from './lib'

const HOUR = 3_600_000
const rng = seededRng(20261227)
const int = (min: number, max: number) => randomInt(rng, min, max)
const chance = (p: number) => rng.next() < p

interface Casino {
    zones: ZoneId[]
    games: Record<string, number>
    upgrades: Record<UpgradeId, number>
    constructions: Construction[]
    builders: number
    rushUntil: number | null
    campaigns: RunningCampaignRef[]
    rules: { door: DoorRule }
    placements: Record<string, { x: number, y: number }>
    storedGames: string[]
    decor: OwnedDecor[]
    legacy: LegacyState
    campaign: null
}

function randomLegacy(city: LegacyState['city']): LegacyState {
    const perks: LegacyState['perks'] = {}
    for (const perk of PERKS) if (chance(0.4)) perks[perk.id] = int(1, perk.cost.length)
    const done = CITY_IDS.filter(() => chance(0.35))
    return { city, perks: chance(0.3) ? {} : perks, done, sold: done.length + int(0, 2), crowns: int(0, 6), value: int(0, 3_000_000), since: chance(0.5) ? 1_790_000_000_000 : null }
}

function randomCasino(i: number, now: number): Casino {
    const legacy = randomLegacy(CITY_IDS[i % CITY_IDS.length]!)
    // From a fresh backroom to a finished casino, in the order the city deals the games.
    const stage = i % 10 === 9 ? 1 : i < CITY_IDS.length ? 0 : rng.next()
    const zones = ZONES.slice(0, 1 + Math.round(stage * (ZONES.length - 1))).map(zone => zone.id)
    const games: Record<string, number> = {}
    const order = cityGames(legacy.city)
    const built = Math.max(2, Math.round(stage * order.length))
    for (const slug of order.slice(0, built)) games[slug] = stage === 0 ? 1 : i % 20 === 9 ? 5 : int(1, 5)
    const upgrades = Object.fromEntries(UPGRADES.map(u => [u.id, i % 20 === 9 ? u.levels.length : Math.min(u.levels.length, Math.floor(rng.next() * (stage * 1.2) * (u.levels.length + 1)))])) as Record<UpgradeId, number>
    const casino: Casino = {
        zones, games, upgrades, constructions: [], builders: builderCount(upgrades, chance(0.4)), rushUntil: chance(0.35) ? now + int(-2, 30) * HOUR / 2 : null, campaigns: [],
        rules: { door: chance(0.4) ? 'open' : randomPick(rng, ['limit', 'closed'] as const) }, placements: {}, storedGames: [], decor: [], legacy, campaign: null
    }
    for (const campaign of CAMPAIGNS) if (chance(0.35)) casino.campaigns.push({ id: campaign.id, until: now + int(-20, 200) * HOUR / 4 + int(0, 900_000) })
    if (stage > 0) {
        for (const slug of Object.keys(games)) if (chance(0.08)) casino.storedGames.push(slug)
        // Some things moved, wherever they fit; the odd one dropped where it doesn't (an old layout).
        for (const slug of Object.keys(games)) {
            if (casino.storedGames.includes(slug) || !chance(0.3)) continue
            const spot = chance(0.1) ? { x: int(0, GRID_W - 3), y: int(0, GRID_H - 3) } : findSpot(layoutOf(layoutStateOf(casino)), { kind: 'game', id: slug }, { x: int(0, GRID_W - 1), y: int(0, GRID_H - 1) })
            if (spot) casino.placements[slug] = spot
        }
        let id = 1
        for (const def of DECOR) {
            if (!chance(def.special ? stage * 0.7 : 0.35)) continue
            const target: PlaceTarget = { kind: 'decor', type: def.type }
            const spot = chance(0.25) ? null : findSpot(layoutOf(layoutStateOf(casino)), target, { x: int(0, GRID_W - 1), y: int(0, GRID_H - 1) })
            casino.decor.push({ id: id++, type: def.type, x: spot?.x ?? null, y: spot?.y ?? null })
        }
    }
    const waiting = order.slice(built)
    if (waiting.length && chance(0.4)) casino.constructions.push({ kind: 'game', id: waiting[0]!, level: 1, startedAt: now - HOUR, readyAt: now + HOUR })
    if (chance(0.3)) casino.constructions.push({ kind: 'upgrade', id: 'marketing', level: upgrades.marketing + 1, startedAt: now - HOUR, readyAt: now + 2 * HOUR })
    return casino
}

const everything: [BuildKind, string][] = [
    ...ZONES.map((zone): [BuildKind, string] => ['zone', zone.id]),
    ...TYCOON_GAMES.map((game): [BuildKind, string] => ['game', game.slug]),
    ...UPGRADES.map((upgrade): [BuildKind, string] => ['upgrade', upgrade.id]),
    ['zone', 'cellar'], ['game', 'poker'], ['upgrade', 'decor'], ['chair', 'red'] as never
]

function answers(casino: Casino, seed: number, now: number) {
    const view = floorView(casino)
    const layout = layoutOf(layoutStateOf(casino))
    const capacity = cageCapacity(casino.upgrades.cage, casino.legacy)
    const from = now - int(1, 3 * 24 * 60) * 60_000 - int(0, 59_999)
    const cage = { stored: int(0, capacity * 10_000) / 10_000, capacity }
    const run = runFloor(view, seed, from, now, { cage, hours: true, notable: true })
    const full = runFloor(view, seed, from, now, { cage, stopWhenFull: true })
    const nav = new NavGrid(layout)
    const spots = []
    for (let i = 0; i < 40; i++) {
        const game = randomPick(rng, TYCOON_GAMES).slug
        const item = chance(0.5) && casino.decor.length ? randomPick(rng, casino.decor) : null
        const target: PlaceTarget = chance(0.4) ? { kind: 'game', id: game } : item ? { kind: 'decor', id: item.id, type: item.type } : { kind: 'decor', type: randomPick(rng, DECOR).type }
        const at = { x: int(-1, GRID_W), y: int(-1, GRID_H) }
        spots.push({ game: target.kind === 'game' ? target.id : '', decorId: target.kind === 'decor' ? target.id ?? 0 : 0, decorType: target.kind === 'decor' ? target.type : '', at, problem: placementProblem(layout, target, at) ?? '', doorway: doorwayProblem(target, at), near: i % 10 ? null : findSpot(layout, target, at) })
    }
    const given = chance(0.5) ? [] : ['backroom:plant:21,17', 'pit:lamp:18,6', 'main:statue:10,20']
    const level = casinoLevel(casino)
    const stars = {
        specials: ownedSpecials(casino.decor),
        played: TYCOON_GAMES.map(game => game.slug).filter(() => chance(0.9)),
        cosmetics: chance(0.3) ? [...CHIP_COSMETICS] : randomSample(rng, [...CHIP_COSMETICS, 'hat:crown'], 5),
        kept: chance(0.3) ? ['level-10', 'play-all'] : []
    }
    const reported = int(0, 10)
    return {
        from,
        cage,
        run: { income: run.income, stored: run.stored, lost: run.lost, hours: run.hours, notable: run.notable },
        full: { stored: full.stored },
        floor: floorNow(view, seed, now),
        odds: tierOdds(view),
        expected: [expectedPerHour(view, now), expectedPerHour(view)],
        house: houseState(view, now, now - 4 * 60_000),
        unlocked: unlockedRules(view),
        fullIncome: fullIncomePerHour(casino),
        rushGems: rushGems(casino),
        campaigns: CAMPAIGNS.map(c => ({ cost: campaignCost(casino, c.id, now), blocker: campaignBlocker(casino, c.id, now) ?? '' })),
        active: activeCampaign(casino, now)?.id ?? '',
        rewards: [0.5, 0.75, 1, 3].map(hours => missionReward(casino, hours)),
        value: casinoValue(casino),
        level,
        look: roomLook(level.level),
        progress: progressOf(casino),
        tier: casinoTier(casino.zones),
        capacity,
        seats: TYCOON_GAMES.map(game => seatsOf(game.slug, casino.games[game.slug] ?? 0, casino.legacy)),
        unlocks: TYCOON_GAMES.map(game => gameUnlockLevel(game.slug, casino.legacy)),
        build: everything.map(([kind, id]) => {
            const cost = nextCost(casino, kind, id)
            return { kind, id, cost: cost && { chips: cost.chips, buildMs: cost.buildMs }, blocker: buildBlocker(casino, kind, id) ?? '', spot: kind === 'game' && !casino.games[id] ? newGameSpot(casino, id) : null }
        }),
        standing: layoutStateOf(casino).games,
        walkable: Array.from({ length: GRID_H }, (_, y) => Array.from({ length: GRID_W }, (_, x) => (nav.isWalkable(x, y) ? '.' : '#')).join('')),
        spots,
        given,
        furniture: furnitureGrants(layout, new Set(given)),
        sale: ([[0, false], [120_000, true], [2_400_000, false], [9_000_000.5, true]] as const).map(([chips, every]) => {
            const { crowns, keep, leave } = saleOffer(casino.legacy, chips, every)
            return { chips, every, crowns, keep, leave }
        }),
        cities: [...CITY_IDS, 'atlantis'].map(city => cityBlocker(casino.legacy, city) ?? ''),
        perks: [...PERKS.map(perk => perk.id), 'luck'].map(perk => perkBlocker(casino.legacy, perk) ?? ''),
        stars: { ...stars, reported, summary: goalSummary({ casino, decor: stars.specials.map(type => ({ type: type as DecorType })), played: stars.played, cosmetics: stars.cosmetics, kept: stars.kept }, reported) }
    }
}

const cases = []
for (let i = 0; i < 120; i++) {
    const now = 1_790_000_000_000 + int(0, 400 * 24 * 60) * 60_000 + int(0, 59_999)
    const casino = randomCasino(i, now)
    const player = `player-${i}`
    const { campaign: _, ...view } = casino
    cases.push({ player, now, view, want: answers(casino, seedOf(player, 'salt'), now) })
}
write('rules-casinos.json.gz', cases)

const goalsSeen = new Set(cases.flatMap(c => c.want.stars.summary.goals.filter(goal => goal.done).map(goal => goal.key)))
console.log('goals reached:', goalsSeen.size, 'whale visits:', cases.reduce((n, c) => n + c.want.run.notable.length, 0),
    'spot answers:', [...new Set(cases.flatMap(c => c.want.spots.map(s => s.problem)))].length,
    'build answers:', new Set(cases.flatMap(c => c.want.build.map(b => b.blocker))).size)

// The small ones.
const minute = 60_000
const instants = [Date.UTC(2026, 2, 28, 22, 59, 59, 999), Date.UTC(2026, 2, 28, 23), Date.UTC(2026, 2, 29, 0, 59), Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 2, 29, 21, 59), Date.UTC(2026, 2, 29, 22), Date.UTC(2026, 9, 24, 21, 59), Date.UTC(2026, 9, 24, 22), Date.UTC(2026, 9, 25, 0, 30), Date.UTC(2026, 9, 25, 1, 30), Date.UTC(2026, 9, 25, 22, 59), Date.UTC(2026, 9, 25, 23), Date.UTC(2026, 11, 31, 23, 30), Date.UTC(2028, 1, 28, 23, 1)]
for (let i = 0; i < 300; i++) instants.push(1_780_000_000_000 + int(0, 900 * 24 * 60) * minute + int(0, 59_999))
const rounds = []
for (let i = 0; i < 200; i++) {
    const stake = randomPick(rng, [0, 10, 100, 12.5])
    const payout = Math.round(stake * randomPick(rng, [0, 0.5, 1, 1.2, 4.9999999, 5, 24.9, 25, 60, 75, 250]) * 10_000) / 10_000
    const round = { playerId: 'me', game: randomPick(rng, ['spinata', 'dice', 'blackjack', 'mines', 'unknown']), stake, payout, multiple: chance(0.3) ? randomPick(rng, [0, 3, 5, 80]) : undefined, host: randomPick(rng, [undefined, 'me', 'friend']) }
    rounds.push({ ...round, multiple: round.multiple ?? null, host: round.host ?? '', events: roundMissionEvents(round) })
}
const draws = seededRng(99)
const picks = Array.from({ length: 300 }, () => {
    const eligible = MISSIONS.map(mission => mission.id).filter(() => chance(0.8))
    return { eligible, picked: pickMissions(draws, eligible) }
})
const stakes = Array.from({ length: 300 }, () => {
    const amount = () => (chance(0.15) ? 0 : int(0, 10 ** int(2, 9)) / 10_000)
    const [stake, coins, chips] = [amount(), amount(), amount()]
    return { stake, coins, chips, split: splitStake(stake, coins, chips), bankroll: bankroll(coins, chips), rakeback: rakebackOf(stake) }
})
const tours: unknown[] = [null, [], 'x', {}, { city: 'mars', done: 'neon' }, { city: 'neon', perks: { fame: 9, blackbook: 1.7, luck: 2, crew: -1, vault: '2' }, done: ['orbit', 'polynux', 'mars', 'polynux'], sold: 2.9, crowns: -3, value: 12.5, since: 0, goals: ['level-10', 4, 'tour-1'] }, { city: 'alps', sold: 3, crowns: 5, value: 1_000_000, since: 1_790_000_000_000, goals: 'level-10' }]
const looks: unknown[] = [null, 'x', [], {}, { hat: 'crown', outfit: 'nope', accessory: 3, hair: 'afro', haircolor: 'auto', skintone: 'cocoa' }]
const skins: unknown[] = [null, [], {}, { main: 'royal', pit: 'classic', lounge: 'nope', highlimit: 4, cellar: 'oak' }]

write('rules-small.json', {
    consts: { STARTER_CAGE, RUSH_MS, BUILDER_GEMS, GOLDEN_GEMS, TICK_MS, RULES_COOLDOWN_MS, WELCOME_AFTER_MS, BONUS_HOURS, COINS_PER_GEM, CONVERT_MIN_GEMS, CONVERT_MAX_GEMS },
    days: instants.map(at => ({ at, day: amsterdamDay(new Date(at)), start: amsterdamDayStart(amsterdamDay(new Date(at))).getTime(), next: nextAmsterdamMidnight(new Date(at)).getTime(), back: addDays(amsterdamDay(new Date(at)), -40) })),
    seeds: ['', 'a', 'player-1', 'Zoë 🎰', 'c7a1c3a0-7d1c-4b5e'].map(id => ({ id, bare: seedOf(id), salted: seedOf(id, 'pepper') })),
    skips: Array.from({ length: 400 }, (_, i) => [0, 1, 59_999, minute, 10 * minute, HOUR, 8 * HOUR, 12 * HOUR][i] ?? int(0, 12 * HOUR)).map(ms => ({ ms, gems: skipGems(ms) })),
    refunds: Array.from({ length: 15 }, (_, i) => decorRefund(i - 1)),
    levels: Array.from({ length: 300 }, () => int(0, 200_000)).map(xp => ({ xp, level: levelForXp(xp) })),
    starters: CITY_IDS.map(city => ({ city, starters: starterGames(city), games: cityGames(city) })),
    rounds,
    picks,
    stakes,
    tours: tours.map(raw => ({ raw, legacy: readLegacy(raw), kept: keptGoals(raw) })),
    looks: looks.map(raw => ({ raw, look: normalizeAvatar(raw) })),
    skins: skins.map(raw => ({ raw, skins: normalizeSkins(raw) }))
})

import { afterEach, describe, expect, it, vi } from 'vitest'
const { GAMES } = await import('../shared/games/registry')
const { normalizeCoins, sumCoins } = await import('../shared/money')
const T = await import('../shared/tycoon')
const V = await import('../shared/visitors')
const { gameUnlockLevel } = await import('../shared/casino-level')

const SEC = 1_000
const MIN = 60 * SEC
const HOUR = 60 * MIN

/** Every richer-guests special, standing on the floor. */
const PRESTIGE_PLACED = (await import('../shared/decor')).DECOR.filter(d => d.special?.stat === 'prestige').map((d, i) => ({ id: i + 1, type: d.type, x: 0, y: 0 }))

function blankState(over: Partial<import('../shared/tycoon').TycoonState> = {}): import('../shared/tycoon').TycoonState {
    return {
        serverNow: 0,
        chips: 0,
        zones: ['backroom'],
        games: { plinko: 1, spinata: 1 },
        upgrades: { cage: 0, marketing: 0, hospitality: 0, crew: 0 },
        constructions: [],
        builders: 1,
        cage: { stored: 0, capacity: T.cageCapacity(0), perHour: 0 },
        floor: { visitors: { tourist: 0, regular: 0, highroller: 0, whale: 0 }, seats: 0, turnedAway: 0, perHour: 0, income: { tourist: 0, regular: 0, highroller: 0, whale: 0 }, expectedPerHour: 0, odds: { tourist: 1, regular: 0, highroller: 0, whale: 0 }, tickEndsAt: 0 },
        rushUntil: null,
        campaign: null,
        golden: [],
        progress: 0,
        gemsEnabled: true,
        ...over
    }
}

describe('catalog and rules', () => {
    it('lists every game of the registry once, with five levels and seats at each', () => {
        expect(T.TYCOON_GAMES.map(game => game.slug).sort()).toEqual(GAMES.map(game => game.slug).sort())
        for (const game of T.TYCOON_GAMES) {
            expect(game.levels).toHaveLength(T.MAX_LEVEL)
            expect(T.seatsOf(game.slug, T.MAX_LEVEL)).toBe(T.seatsOf(game.slug, 1) + T.MAX_LEVEL - 1)
            expect(T.findZone(game.zone)).toBeDefined()
            if (game.starter) expect(game.levels[0]).toEqual({ chips: 0, coins: 0, buildMs: 0 })
            else expect(game.levels[0]!.buildMs).toBeGreaterThan(0)
            // Builds cost chips only.
            for (const level of game.levels) expect(level.coins).toBe(0)
        }
        for (const zone of T.ZONES) expect(zone.cost.coins).toBe(0)
        expect(T.UPGRADE_IDS).toEqual(['cage', 'marketing', 'hospitality', 'crew'])
        expect(T.HOSPITALITY_LEVELS).toHaveLength(T.findUpgrade('hospitality')!.levels.length)
        for (const zone of T.ZONES) if (zone.requires) expect(T.findZone(zone.requires)).toBeDefined()
        for (const upgrade of T.UPGRADES) expect(upgrade.requiresZone).toHaveLength(upgrade.levels.length)
    })

    it('never lowers guest income with a new game', () => {
        // Built in catalog order, with every earlier game at level 1 or 3: each new one adds income.
        for (const earlier of [1, 3]) {
            let games: Record<string, number> = {}
            for (const game of T.TYCOON_GAMES) {
                const zones = T.ZONES.slice(0, T.ZONES.findIndex(zone => zone.id === game.zone) + 1).map(zone => zone.id)
                const state = blankState({ zones, games })
                const after = blankState({ zones, games: { ...games, [game.slug]: 1 } })
                if (Object.keys(games).length) expect(T.baseGuestsPerHour(after), game.slug).toBeGreaterThan(T.baseGuestsPerHour(state))
                games = { ...games, [game.slug]: game.starter ? 1 : earlier }
            }
        }
    })

    it('keeps guest income (coins) and the cage bounded', () => {
        const maxed = blankState({
            zones: T.ZONES.map(zone => zone.id),
            games: Object.fromEntries(T.TYCOON_GAMES.map(game => [game.slug, T.MAX_LEVEL])),
            upgrades: { cage: 5, marketing: 5, hospitality: 8, crew: 1 },
            decor: PRESTIGE_PLACED
        })
        // Every seat full, with every guests ad: still capped (default rules; the richer rules and the wealth ads more).
        expect(T.fullIncomePerHour(maxed) * 24).toBeLessThanOrEqual(220_000)
        expect(T.baseGuestsPerHour(maxed) * 24).toBeGreaterThan(140_000)
        expect(T.baseGuestsPerHour(maxed) * 24).toBeLessThan(165_000)
        const guestsAds = T.CAMPAIGNS.filter(c => c.goal === 'guests').map(c => ({ id: c.id, until: 1 }))
        expect(T.guestsPerHour({ ...maxed, campaigns: guestsAds }, 0)).toBeLessThanOrEqual(T.fullIncomePerHour(maxed))
        for (const rules of V.ruleCombos(maxed)) {
            expect(T.guestsPerHour({ ...maxed, rules, campaign: { id: 'tv', until: 1 } }, 0)).toBeLessThanOrEqual(V.bestFullFloorPerHour(maxed))
        }
        // The richest a full floor gets: every rule and wealth ad (what a rush is priced from).
        expect(V.bestFullFloorPerHour(maxed) * 24).toBeLessThanOrEqual(420_000)
        expect(T.cageCapacity(99)).toBe(T.cageCapacity(T.MAX_LEVEL))
        expect(T.cageCapacity(T.MAX_LEVEL)).toBeGreaterThan(T.cageCapacity(0))
        // A rush doubles what guests spend (the default rules have no costs).
        expect(T.guestsPerHour({ ...maxed, rushUntil: 10 }, 0)).toBeCloseTo(T.guestsPerHour(maxed, 0) * 2, 1)
        expect(T.progressOf(maxed)).toBe(1)
        expect(T.progressOf(blankState())).toBeGreaterThan(0)
    })

    it('prices the next step and says why a build cannot start', () => {
        const state = blankState()
        expect(T.nextCost(state, 'game', 'limbo')).toEqual(T.findTycoonGame('limbo')!.levels[0])
        expect(T.nextCost(state, 'game', 'plinko')).toEqual(T.findTycoonGame('plinko')!.levels[1])
        expect(T.nextCost(state, 'game', 'dice')).toEqual(T.findTycoonGame('dice')!.levels[0])
        expect(T.nextCost(state, 'zone', 'backroom')).toBeNull()
        expect(T.nextCost(state, 'game', 'nope')).toBeNull()
        expect(T.nextCost({ ...state, games: { plinko: 5 } }, 'game', 'plinko')).toBeNull()

        expect(T.buildBlocker(state, 'game', 'limbo')).toBeNull()
        // Games unlock by casino level, not by room (shared/casino-level.ts).
        expect(T.buildBlocker(state, 'game', 'roulette')).toBe(`Reach casino level ${gameUnlockLevel('roulette')}`)
        expect(T.buildBlocker(state, 'zone', 'pit')).toBe('Open the Main Floor first')
        expect(T.buildBlocker(state, 'zone', 'backroom')).toMatch(/already own/)
        expect(T.buildBlocker(state, 'game', 'nope')).toBe('Unknown game')
        expect(T.buildBlocker({ ...state, games: { plinko: 5 } }, 'game', 'plinko')).toMatch(/top level/)
        expect(T.buildBlocker(state, 'game', 'dice')).toBe(`Reach casino level ${gameUnlockLevel('dice')}`)
        const busy = { ...state, constructions: [{ kind: 'game' as const, id: 'limbo', level: 1, startedAt: 0, readyAt: 1 }] }
        expect(T.buildBlocker(busy, 'game', 'limbo')).toBe('Already under construction')
        expect(T.buildBlocker(busy, 'upgrade', 'cage')).toBe('Your builder is busy')
        expect(T.buildBlocker({ ...busy, builders: 2 }, 'upgrade', 'cage')).toBeNull()
        expect(T.buildBlocker(state, 'upgrade', 'hospitality')).toBe('Open the Main Floor first')
        // The Decor upgrade is gone (refunded).
        expect(T.buildBlocker(state, 'upgrade', 'decor')).toBe('Unknown upgrade')
        expect(T.buildBlocker(state, 'upgrade', 'cage')).toBeNull()
        // The House Cut upgrade left with economy v2.
        expect(T.buildBlocker(state, 'upgrade', 'houseCut')).toBe('Unknown upgrade')
    })

    it('counts builders from the Construction Crew and the gem builder, three at most', () => {
        const crew = T.findUpgrade('crew')!
        expect(crew.levels).toHaveLength(1)
        expect(crew.requiresZone).toEqual(['lounge'])
        expect(T.builderCount({ crew: 0 }, false)).toBe(1)
        expect(T.builderCount({ crew: 1 }, false)).toBe(2)
        expect(T.builderCount({ crew: 0 }, true)).toBe(2)
        expect(T.builderCount({ crew: 1 }, true)).toBe(T.MAX_BUILDERS)
        expect(T.MAX_BUILDERS).toBe(3)
        expect(T.buildBlocker(blankState(), 'upgrade', 'crew')).toBe('Open the Slot Lounge first')
        const lounge = blankState({ zones: ['backroom', 'main', 'pit', 'lounge'] })
        expect(T.buildBlocker(lounge, 'upgrade', 'crew')).toBeNull()
        expect(T.buildBlocker({ ...lounge, upgrades: { ...lounge.upgrades, crew: 1 } }, 'upgrade', 'crew')).toBe('Construction Crew is at the top level')
        const busy = { ...lounge, builders: 3, constructions: ['limbo', 'wheel', 'roulette'].map(id => ({ kind: 'game' as const, id, level: 1, startedAt: 0, readyAt: 1 })) }
        expect(T.buildBlocker(busy, 'upgrade', 'crew')).toBe('Every builder is busy')
    })

    it('prices skips from the time left, on the dear side of the guide, from 1 to at most 200 gems', () => {
        expect(T.skipGems(0)).toBe(1)
        expect(T.skipGems(-5)).toBe(1)
        expect(T.skipGems(10 * MIN)).toBeGreaterThanOrEqual(3)
        expect(T.skipGems(10 * MIN)).toBeLessThanOrEqual(5)
        expect(T.skipGems(HOUR)).toBeGreaterThanOrEqual(10)
        expect(T.skipGems(HOUR)).toBeLessThanOrEqual(15)
        expect(T.skipGems(8 * HOUR)).toBeGreaterThanOrEqual(40)
        expect(T.skipGems(8 * HOUR)).toBeLessThanOrEqual(60)
        expect(T.skipGems(1_000 * HOUR)).toBe(200)
    })

    it('extrapolates the cage at the client: the tick rate, then the expected rate, capped', () => {
        const base = blankState()
        const state = blankState({ serverNow: 0, cage: { stored: 100, capacity: 10_000, perHour: 120 }, floor: { ...base.floor, perHour: 120, expectedPerHour: 200, tickEndsAt: 15 * MIN } })
        expect(T.cageAt(state, 0)).toBe(100)
        expect(T.cageAt(state, 15 * MIN)).toBe(normalizeCoins(100 + 30))
        expect(T.cageAt(state, 75 * MIN)).toBe(normalizeCoins(100 + 30 + 200))
        expect(T.cageAt(state, 1_000 * HOUR)).toBe(10_000)
        // Over capacity (the starter cage) it never goes down.
        expect(T.cageAt({ ...state, cage: { ...state.cage, stored: 12_000 } }, HOUR)).toBe(12_000)
    })
})

describe('visitors and ad campaigns', () => {
    it('seats come from built games, the crowd from the seats, marketing and campaigns', () => {
        expect(T.floorSeats(blankState())).toBe(T.seatsOf('plinko', 1) + T.seatsOf('spinata', 1))
        expect(T.seatsOf('plinko', 3)).toBe(T.seatsOf('plinko', 1) + 2)
        expect(T.seatsOf('nope', 1)).toBe(0)
        // A new casino is busy, not full: Flyers have seats to fill.
        expect(T.visitorCount(blankState(), 0)).toBeGreaterThan(0)
        expect(T.visitorCount(blankState(), 0)).toBeLessThan(T.floorSeats(blankState()))
        // A casino with the Main Floor built is not full: a campaign has something to fill.
        const start = blankState({ zones: ['backroom', 'main'], games: Object.fromEntries(T.TYCOON_GAMES.filter(g => g.zone === 'backroom' || g.zone === 'main').map(g => [g.slug, 1])) })
        expect(T.visitorDemand(start, 0)).toBeLessThan(T.floorSeats(start))
        expect(T.visitorDemand({ ...start, upgrades: { ...start.upgrades, marketing: 3 } }, 0)).toBeGreaterThan(T.visitorDemand(start, 0))
        const flyers = { ...start, campaign: { id: 'flyers' as const, until: HOUR } }
        expect(T.visitorDemand(flyers, 0)).toBeGreaterThan(T.visitorDemand(start, 0))
        expect(T.visitorDemand(flyers, HOUR)).toBe(T.visitorDemand(start, HOUR))
        expect(T.visitorCount(flyers, 0)).toBeLessThanOrEqual(T.floorSeats(start))
        expect(T.guestsPerHour(flyers, 0)).toBeGreaterThan(T.guestsPerHour(start, 0))
        expect(T.guestsPerHour(start, 0)).toBeLessThanOrEqual(T.fullIncomePerHour(start))
        // Marketing makes the wealth campaigns stronger (it brings the crowd itself).
        expect(T.campaignEffect('invites', 5).prestige).toBeGreaterThan(T.campaignEffect('invites', 0).prestige)
        expect(T.campaignBoost('flyers', 5)).toBe(T.campaignBoost('flyers', 0))
    })

    it('splits guest income where a campaign ends', () => {
        const games = Object.fromEntries(T.TYCOON_GAMES.filter(g => g.zone === 'backroom' || g.zone === 'main').map(g => [g.slug, 2]))
        const state = blankState({ zones: ['backroom', 'main'], games, campaign: { id: 'flyers', until: 1_000 * HOUR } })
        const view = T.floorView(state)
        const t0 = 1_000 * HOUR - 20 * MIN
        const both = V.runFloor(view, 7, t0, t0 + 2 * HOUR).income
        const during = V.runFloor(view, 7, t0, 1_000 * HOUR).income
        const after = V.runFloor({ ...view, campaign: null }, 7, 1_000 * HOUR, t0 + 2 * HOUR).income
        expect(both).toBe(normalizeCoins(during + after))
        expect(during / (20 / 60)).toBeGreaterThan(after / (100 / 60))
    })

    it('gates campaigns on Marketing and rooms, and runs different kinds side by side', () => {
        const state = blankState()
        expect(T.campaignBlocker(state, 'flyers', 0)).toBeNull()
        expect(T.campaignBlocker(state, 'tv', 0)).toMatch(/Marketing/)
        expect(T.campaignBlocker({ ...state, upgrades: { ...state.upgrades, marketing: 5 } }, 'invites', 0)).toMatch(/High Limit/)
        expect(T.campaignBlocker({ ...state, zones: ['backroom', 'main', 'pit', 'lounge', 'highlimit'], upgrades: { ...state.upgrades, marketing: 5 } }, 'invites', 0)).toBeNull()
        const running = blankState({ campaigns: [{ id: 'flyers', until: HOUR }], upgrades: { cage: 0, marketing: 2, hospitality: 0, crew: 0 } })
        expect(T.campaignBlocker(running, 'billboard', 0)).toBeNull()
        expect(T.campaignBlocker(running, 'flyers', 0)).toBeNull()
        expect(T.activeCampaigns({ campaigns: [{ id: 'flyers', until: HOUR }, { id: 'billboard', until: 2 * HOUR }] }, 0).map(c => c.id)).toEqual(['flyers', 'billboard'])
        expect(T.activeCampaign({ campaigns: [{ id: 'billboard', until: 2 * HOUR }, { id: 'flyers', until: HOUR }] }, HOUR)!.id).toBe('billboard')
        // An older payload with a single campaign reads the same.
        expect(T.campaignsOf({ campaign: { id: 'tv', until: 5 } })).toEqual([{ id: 'tv', until: 5 }])
        expect(T.campaignCost(state, 'flyers')).toBeGreaterThanOrEqual(T.MIN_CAMPAIGN_CHIPS)
        // At most a week queued: a TV ad six days out can't take another day.
        const tv = blankState({ campaign: { id: 'tv', until: 6.5 * 24 * HOUR }, upgrades: { cage: 0, marketing: 4, hospitality: 0, crew: 0 } })
        expect(T.campaignBlocker(tv, 'tv', 0)).toMatch(/week/)
        expect(T.campaignBlocker(tv, 'tv', 24 * HOUR)).toBeNull()
    })

    it('prices a stacked campaign 1.5× per run still queued, and back to 1× once it runs out', () => {
        const state = blankState({ games: { plinko: 3, spinata: 3, limbo: 2 }, upgrades: { cage: 0, marketing: 4, hospitality: 0, crew: 0 } })
        const ms = T.findCampaign('billboard')!.ms
        const base = T.campaignCost(state, 'billboard', 0)
        expect(Math.abs(base - T.fullIncomePerHour(state) * T.findCampaign('billboard')!.costHours)).toBeLessThanOrEqual(50)
        for (const queued of [1, 2, 3, 5]) {
            const running = { ...state, campaign: { id: 'billboard' as const, until: queued * ms } }
            expect(T.campaignStacks(running, 'billboard', 0)).toBe(queued)
            const price = T.campaignCost(running, 'billboard', 0)
            expect(Math.abs(price - base * T.CAMPAIGN_STACK_FACTOR ** queued)).toBeLessThanOrEqual(base * 0.01 + 100)
            // Part of a run left still counts as a run.
            expect(T.campaignCost(running, 'billboard', 0.5 * ms)).toBe(price)
            // Another campaign running doesn't stack on this one; the old one ran out: 1× again.
            expect(T.campaignCost(running, 'tv', 0)).toBe(T.campaignCost(state, 'tv', 0))
            expect(T.campaignCost(running, 'billboard', queued * ms)).toBe(base)
        }
    })

    it('pays a guests ad back on empty seats and a wealth ad on a full top floor, and none on a floor that is nearly full', () => {
        const maxed = blankState({
            zones: T.ZONES.map(zone => zone.id),
            games: Object.fromEntries(T.TYCOON_GAMES.map(game => [game.slug, T.MAX_LEVEL])),
            upgrades: { cage: 5, marketing: 5, hospitality: 8, crew: 1 },
            decor: PRESTIGE_PLACED
        })
        // Even a maxed casino leaves seats empty without a campaign.
        expect(T.occupancy(maxed, 0)).toBeLessThan(0.8)
        const back = (state: ReturnType<typeof blankState>, id: import('../shared/tycoon').CampaignId) => V.campaignGain(T.floorView(state), id, 0).coins * 0.97 / T.campaignCost(state, id, 0)
        // Every ad pays somewhere: the guests ads on a half-empty Main Floor or Pit, the wealth ads at the top.
        const pit = blankState({
            zones: ['backroom', 'main', 'pit'],
            games: Object.fromEntries(T.TYCOON_GAMES.filter(g => ['backroom', 'main', 'pit'].includes(g.zone)).map(g => [g.slug, 3])),
            upgrades: { cage: 2, marketing: 2, hospitality: 3, crew: 0 }
        })
        for (const id of ['flyers', 'billboard'] as const) expect(back(pit, id), id).toBeGreaterThan(1.15)
        for (const id of ['invites', 'jet'] as const) expect(back(maxed, id), id).toBeGreaterThan(1)
        expect(back(pit, 'invites')).toBeLessThan(1)
        // On a floor the other guests ads already fill, one more doesn't pay.
        const busy = { ...maxed, campaigns: [{ id: 'billboard' as const, until: 1e15 }, { id: 'tv' as const, until: 1e15 }] }
        expect(V.campaignGain(T.floorView(busy), 'flyers', 0).coins * 0.97 / T.campaignCost(busy, 'flyers', 0)).toBeLessThan(1)
    })
})

describe('gem purchases', () => {
    afterEach(() => {
        vi.useRealTimers()
    })

    it('never makes a rush a cheaper way to coins than converting, under any ads and rules', () => {
        // Every stage of a casino: each zone open, its games at each level, upgrades from none to the top.
        for (const [zi] of T.ZONES.entries()) {
            const open = T.ZONES.slice(0, zi + 1).map(zone => zone.id)
            for (const level of [1, 3, 5]) {
                for (const upgrade of [0, Math.min(5, zi), 5]) {
                    const state = blankState({
                        zones: open,
                        games: Object.fromEntries(T.TYCOON_GAMES.filter(game => open.includes(game.zone)).map(game => [game.slug, level])),
                        upgrades: { cage: upgrade, marketing: upgrade, hospitality: upgrade, crew: 0 },
                        decor: PRESTIGE_PLACED
                    })
                    const price = T.rushGems(state)
                    const open_ = T.CAMPAIGNS.filter(c => !T.campaignBlocker(state, c.id, 0)).map(c => c.id)
                    // Every mix of the ads the casino can run (none, each, all) under every rule.
                    const mixes = [[], ...open_.map(id => [id]), open_, open_.filter(id => T.findCampaign(id)!.goal === 'wealth')]
                    for (const mix of mixes) {
                        for (const rules of V.ruleCombos(state)) {
                            // Rush now with the ads running, under any rules: every coin the rush adds over its
                            // four hours, collected as often as you like (no cage cap).
                            const base = { ...state, rules, campaigns: mix.map(id => ({ id, until: T.RUSH_MS })) }
                            const extra = (T.guestsPerHour({ ...base, rushUntil: T.RUSH_MS }, 0) - T.guestsPerHour(base, 0)) * T.RUSH_MS / HOUR
                            expect(extra / price, `${open.at(-1)} L${level} upgrades ${upgrade} ${mix.join('+')} ${JSON.stringify(rules)}`).toBeLessThan(1_000)
                        }
                    }
                }
            }
        }
    })
})

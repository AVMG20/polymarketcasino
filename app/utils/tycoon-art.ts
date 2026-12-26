import type { Component } from 'vue'
import { Building2, Castle, Cherry, Crown, DoorClosed, Gem, HardHat, LayoutGrid, LockOpen, Megaphone, ScrollText, Spade, Sparkles, Store, Users, Vault, Wine } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { findDecor, placedSpecials, specialBonus, type DecorType } from '#shared/decor'
import { ZONE_RECTS } from '#shared/floor/layout'
import { formatCoins } from '#shared/money'
import {
    cageCapacity, CAMPAIGNS, HOSPITALITY_LEVELS, campaignEffect, seatsOf, findTycoonGame, findUpgrade, findZone, floorSeats, floorView, fullIncomePerHour, guestsPerHour, visitorCount,
    type BuildKind, type CampaignId, type TycoonState, type UpgradeId, type VisitorView, type ZoneId
} from '#shared/tycoon'
import { expectedFloor, richerLevel, RULE_UNLOCKS, seatedTotal, tierOdds, VISITOR_MODEL, VISITOR_TIERS, type VisitorTierDef } from '#shared/visitors'
import { formatFixed } from '~/utils/format-decimal'
import { tierPlural } from '~/utils/visitor-tiers'
import CasinoCoinIcon from '~/components/casino/CoinIcon.vue'

/** The hand-drawn pictures of TycoonIllo (zones, upgrades, gem shop items). */
export type IlloName =
    | 'backroom' | 'main' | 'pit' | 'lounge' | 'highlimit' | 'penthouse' | 'rooftop'
    | 'cage' | 'marketing' | 'hospitality' | 'crew'
    | 'rush' | 'builder' | 'golden' | 'wardrobe'
    | 'dice' | 'cherry' | 'bigwin' | 'cards' | 'coins' | 'visit' | 'chest'

/**
 * How a build item looks in the game UI: a game's cover, or (zones and
 * upgrades) its TycoonIllo picture; `icon` is the small glyph for badges.
 */
export interface BuildArt {
    cover: string | null
    icon: Component | null
    illo: IlloName | null
    /** Main colour, hex. */
    color: string
}

const ZONE_ART: Record<string, { icon: Component, color: string }> = {
    backroom: { icon: DoorClosed, color: '#b7791f' },
    main: { icon: Store, color: '#ff9f1c' },
    pit: { icon: Spade, color: '#22c55e' },
    lounge: { icon: Cherry, color: '#ec4899' },
    highlimit: { icon: Crown, color: '#8b5cf6' },
    penthouse: { icon: Castle, color: '#eab308' },
    rooftop: { icon: Building2, color: '#38bdf8' }
}

const UPGRADE_ART: Record<string, { icon: Component, color: string }> = {
    cage: { icon: Vault, color: '#f59e0b' },
    marketing: { icon: Megaphone, color: '#3b82f6' },
    hospitality: { icon: Wine, color: '#ff5470' },
    crew: { icon: HardHat, color: '#f59e0b' }
}

/** Building something new (a game, a zone, the crew) rather than levelling up what stands: the hard hat vs the up arrow. */
export function isNewBuild(kind: BuildKind, id: string, level: number): boolean {
    return level === 0 && (kind !== 'upgrade' || id === 'crew')
}

export function buildArt(kind: BuildKind, id: string): BuildArt {
    if (kind === 'game') return { cover: findGame(id)?.cover ?? null, icon: null, illo: null, color: findTycoonGame(id)?.accent ?? '#a879ff' }
    const art = (kind === 'zone' ? ZONE_ART : UPGRADE_ART)[id]
    return { cover: null, icon: art?.icon ?? null, illo: art ? id as IlloName : null, color: art?.color ?? '#a879ff' }
}

export function zoneArt(id: string): { icon: Component, color: string } {
    return ZONE_ART[id] ?? { icon: Store, color: '#a879ff' }
}

const CAMPAIGN_COLOR: Record<CampaignId, string> = { flyers: '#ff9a2e', billboard: '#4aa6ff', tv: '#ff5470', invites: '#c084fc', jet: '#fbbf24' }

export function campaignColor(id: CampaignId): string {
    return CAMPAIGN_COLOR[id] ?? '#4aa6ff'
}

/** A crowd multiplier as "×1,5" (up to two decimals, Dutch). */
export function formatBoost(boost: number): string {
    const rounded = Math.round(boost * 100) / 100
    const digits = Number.isInteger(rounded) ? 0 : Number.isInteger(Math.round(rounded * 100) / 10) ? 1 : 2
    return `×${formatFixed(rounded, digits)}`
}

const ODDS = new Intl.NumberFormat('nl-NL', { style: 'percent', maximumSignificantDigits: 2 })
/** A tier's share as the cards show it: "9,7%", "<0,1%" for a sliver. */
export function formatShare(share: number): string {
    return share > 0 && share < 0.001 ? '<0,1%' : ODDS.format(share)
}
/** The colour of the richer-guests stat (the specials' gem). */
export const GEM_COLOR = '#5fe3c0'
/** A share as a whole percentage: "45%". */
const fillPct = (share: number) => `${Math.round(share * 100)}%`
/** The campaign the next Marketing level unlocks, if any. */
const unlockedAt = (level: number) => CAMPAIGNS.find(c => c.requiresMarketing > 0 && c.requiresMarketing === level) ?? null
const RULE_NAMES: Record<string, string> = { door: 'Door policy' }
/** What each Hospitality level adds. */

/** The tile badge of a wealth step: the share of richer guests (above Tourists) after it (▲), the title says now → next. */
function richBadge(before: StatState, after: StatState, what: string): BuildEffect {
    const a = formatShare(richerShare(before))
    const b = formatShare(richerShare(after))
    return { icon: Gem, text: `${b}▲`, title: `${what}: richer guests (Regulars, High Rollers, Whales) ${a} → ${b} of the guests who come`, color: GEM_COLOR }
}

/** One effect of the next step, as an icon badge: `text` is short, `title` explains. */
export interface BuildEffect {
    icon: Component
    text: string
    title: string
    color: string
}

/** What the build and income stats read of the state (zones and rules when known: the visitor model uses them). */
type StatState = VisitorView & Partial<Pick<TycoonState, 'builders'>>

/** Expected coins an hour (no luck) of a state at `now`: what the HUD's "avg" shows. */
function expected(state: StatState, now: number): number {
    return guestsPerHour(state, now)
}

/** A state whose floor has exactly these specials standing (put-away ones don't count). */
function withSpecials(state: StatState, types: readonly string[]): StatState {
    return { ...state, specials: specialBonus(types) }
}

/**
 * Coins an hour (expected, no luck) a special adds while it stands on the
 * floor, against the casino as it is: the same measure a build's card shows.
 * A placed one counts what it adds now; one not on the floor what it would.
 */
export function specialGain(state: StatState, type: DecorType, now: number): number {
    const others = placedSpecials(state.decor ?? []).filter(t => t !== type)
    const gain = expected(withSpecials(state, [...others, type]), now) - expected(withSpecials(state, others), now)
    return Math.max(0, Math.round(gain))
}

/** How many more of one richer guest tier come in (0.12: 12% more). */
export interface TierRise {
    tier: VisitorTierDef
    rise: number
}

/**
 * What a special does, as one stat. Rarity lifts every richer tier (Regulars,
 * High Rollers, Whales) at once: `rises` holds the tiers that come already, in
 * tier order, against the floor without it; `locked` the richer tiers whose
 * room isn't open yet (they'll come more too once it is), and `room` the room
 * that opens the first of those; `bonus` the prestige share the specials add
 * (the same for every casino: "+12% richer guests"). Or the spend lift.
 */
export type SpecialLift =
    | { kind: 'rarity', bonus: number, rises: TierRise[], locked: VisitorTierDef[], room: string | null }
    | { kind: 'spend', share: number }

/** The rarity lift of going from the `without` specials to the `with` ones, for every tier above Tourists. */
function rarityLift(state: StatState, without: readonly string[], withThem: readonly string[], now: number): SpecialLift {
    const before = tierOdds(floorView(withSpecials(state, without)), now)
    const after = tierOdds(floorView(withSpecials(state, withThem)), now)
    const rises: TierRise[] = []
    const locked: VisitorTierDef[] = []
    for (const tier of VISITOR_TIERS) {
        if (tier.id === 'tourist') continue
        if (before[tier.id] > 0) rises.push({ tier, rise: after[tier.id] / before[tier.id] - 1 })
        else locked.push(tier)
    }
    const room = locked[0]?.unlockZone ? findZone(locked[0].unlockZone)?.name ?? null : null
    const bonus = specialBonus(withThem).prestige - specialBonus(without).prestige
    return { kind: 'rarity', bonus, rises, locked, room }
}

/** One special's stat, against the casino as it is (a placed one counts what it does now). */
export function specialLift(state: StatState, type: DecorType, now: number): SpecialLift | null {
    const special = findDecor(type)?.special
    if (!special) return null
    if (special.stat === 'spend') return { kind: 'spend', share: special.bonus }
    const others = placedSpecials(state.decor ?? []).filter(t => t !== type)
    return rarityLift(state, others, [...others, type], now)
}

/** What the specials on the floor do together: their rarity lift and their spend lift (null when none of that kind stands). */
export function specialsLift(state: StatState, now: number): { rarity: SpecialLift | null, spend: SpecialLift | null } {
    const placed = placedSpecials(state.decor ?? [])
    const bonus = specialBonus(placed)
    return {
        rarity: bonus.prestige > 0 ? rarityLift(state, [], placed, now) : null,
        spend: bonus.spend > 0 ? { kind: 'spend', share: bonus.spend } : null
    }
}

/**
 * What a set of specials standing on the floor does together, against the
 * floor with none: the rarity lift (every tier above Tourists), the spend
 * lift, and the coins an hour.
 */
export function specialsSummary(state: StatState, types: readonly string[], now: number): { lifts: SpecialLift[], gain: number } {
    const lifts: SpecialLift[] = []
    const bonus = specialBonus(types)
    if (bonus.prestige > 0) lifts.push(rarityLift(state, [], types, now))
    if (bonus.spend > 0) lifts.push({ kind: 'spend', share: bonus.spend })
    const gain = types.length ? Math.max(0, Math.round(expected(withSpecials(state, types), now) - expected(withSpecials(state, []), now))) : 0
    return { lifts, gain }
}

/** "Regulars", "High Rollers & Whales", "Regulars, High Rollers & Whales". */
export function tierList(tiers: readonly VisitorTierDef[]): string {
    const names = tiers.map(t => tierPlural(t.id, 2))
    return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`
}

/** The muted line under a rarity lift while richer tiers are still locked, or null. */
export function lockedTiersHint(lift: SpecialLift): string | null {
    if (lift.kind !== 'rarity' || !lift.locked.length) return null
    const when = lift.locked.length === 1 && lift.room ? `once the ${lift.room} opens` : 'once their rooms open'
    return `more ${tierList(lift.locked)} ${when}`
}

/** Coins an hour the specials standing on the floor add together. */
export function specialsGain(state: StatState, now: number): number {
    const placed = placedSpecials(state.decor ?? [])
    if (!placed.length) return 0
    return Math.max(0, Math.round(expected(withSpecials(state, placed), now) - expected(withSpecials(state, []), now)))
}

/** A state with an upgrade at `level`. */
function withUpgrade(state: StatState, id: UpgradeId, level: number): StatState {
    return { ...state, upgrades: { ...state.upgrades, [id]: level } }
}

/** A state with a game at `level` (0 = not built), standing on the floor (a put-away one as if placed). */
function withGame(state: StatState, id: string, level: number): StatState {
    const games = { ...state.games }
    if (level > 0) games[id] = level
    else delete games[id]
    return { ...state, games, storedGames: state.storedGames?.filter(slug => slug !== id) }
}

/** A state with a zone open. */
function withZone(state: StatState, id: string): StatState {
    const zones = [...(state.zones ?? ['backroom'])]
    if (!zones.includes(id)) zones.push(id)
    return { ...state, zones }
}

/** The share of the guests above Tourists (Regulars, High Rollers, Whales together). */
function richerShare(state: StatState, now?: number): number {
    return 1 - tierOdds(floorView(state), now).tourist
}

/**
 * What a step does to the guest mix, as rows: one "Richer guests" row (the
 * share of the guests above Tourists, now → after: every richer tier rises
 * together, so naming one would read as if only that one did), plus a row for
 * a tier that starts coming with this step (a new room's).
 */
export function tierRows(before: StatState, after: StatState, now?: number): BuildStat[] {
    const was = tierOdds(floorView(before), now)
    const will = tierOdds(floorView(after), now)
    const rich = VISITOR_TIERS.filter(t => t.id !== 'tourist')
    const open = rich.filter(t => will[t.id] > 0)
    const locked = rich.filter(t => will[t.id] <= 0)
    const a = formatShare(richerShare(before, now))
    const b = formatShare(richerShare(after, now))
    const detail = open.map(t => `${tierPlural(t.id, 2)} ${formatShare(was[t.id])} → ${formatShare(will[t.id])}`).join(', ')
    const rows: BuildStat[] = open.length
        ? [{
                icon: Gem,
                label: 'Richer guests',
                now: a,
                next: b,
                trend: a === b ? 0 : Math.sign(richerShare(after, now) - richerShare(before, now)),
                arrow: true,
                color: GEM_COLOR,
                title: `Guests richer than Tourists, as a share of everyone who comes (they spend more): ${detail}${locked.length ? `. ${tierList(locked)} come once their room opens` : ''}`
            }]
        : []
    for (const t of open) {
        if (was[t.id] > 0) continue
        const def = VISITOR_TIERS.find(d => d.id === t.id)!
        rows.push({ icon: Users, label: `${def.name}s`, now: null, next: formatShare(will[t.id]), trend: 1, arrow: true, color: def.color, title: `${def.name}s start coming (${formatCoins(def.spend)} coins an hour each): their share of the guests` })
    }
    return rows
}

/** Guests on the floor on average now → after a step (Marketing, Hospitality, ads). */
function guestsRow(before: StatState, after: StatState, now?: number): BuildStat {
    const count = (s: StatState) => {
        const f = expectedFloor(floorView(s), now)
        return Math.round(seatedTotal(f.visitors))
    }
    const a = count(before)
    const b = count(after)
    return { icon: Users, label: 'Guests', now: `~${a}`, next: `~${b}`, trend: Math.sign(b - a), arrow: true, color: '#7dd3fc', title: 'Guests on your floor on average (they need free seats), now and after this step' }
}

/** Whether the next level of a game is one of the top levels that draw richer guests. */
export function richerStep(kind: BuildKind, level: number): boolean {
    return kind === 'game' && richerLevel(level + 1)
}

/** The game levels (2-5) that draw richer guests, for the pips. */
export const RICHER_LEVELS: readonly number[] = [2, 3, 4, 5].filter(l => richerLevel(l))

/** One line above a card's rows when the next step does something special (a top machine level), else null. */
export function buildHeadline(kind: BuildKind, id: string, level: number): string | null {
    if (!richerStep(kind, level)) return null
    const max = findTycoonGame(id)?.levels.length ?? 5
    return level + 1 >= max ? 'Max level: draws High Rollers and Whales ▲' : `Level ${level + 1}: draws richer guests ▲`
}

/** Floor tiles a room adds (games and decorations stand anywhere in the rooms you own). */
function floorTiles(id: string): number {
    const r = ZONE_RECTS[id as ZoneId]
    return r ? r.w * r.h : 0
}

/** What the next level of `kind:id` (now at `level`) adds. */
export function buildEffects(kind: BuildKind, id: string, level: number, state: StatState | null = null, now = Date.now()): BuildEffect[] {
    const next = level + 1
    if (kind === 'zone') {
        const tiles = floorTiles(id)
        const tier = VISITOR_TIERS.find(t => t.unlockZone === id)
        return [
            ...(tier ? [{ icon: Users, text: `${tier.name}s`, title: `${tier.name}s start to visit (${formatCoins(tier.spend)} coins an hour each)`, color: tier.color }] : []),
            ...(tiles ? [{ icon: LayoutGrid, text: `+${tiles}`, title: `${tiles} more tiles of floor for games and decorations`, color: '#ffc93a' }] : []),
            ...(state && !tier ? [richBadge(state, withZone(state, id), 'A new room makes the casino classier')] : [])
        ]
    }
    if (kind === 'game') {
        if (!findTycoonGame(id)) return []
        // Built: what it adds to the cage now. Not built yet: what it would once built.
        const built = level > 0
        const at = built ? level : 1
        const earns = state ? gameIncomePerHour(withGame(state, id, at), id, at, now) : fullIncomePerHour({ games: { [id]: at } })
        const richer = state && built && richerStep(kind, level) ? [richBadge(state, withGame(state, id, next), `Level ${next} draws richer guests`)] : []
        return [...richer, {
            icon: CasinoCoinIcon,
            text: `${built ? '' : '+'}${formatCoins(earns)}/h`,
            // By its seats: a three-seat machine earns half again what a two-seat one does at the same level.
            title: `${built ? 'This game adds' : 'Once built, this game adds'} about ${formatCoins(earns)} coins an hour to your cage (${seatsOf(id, at, state?.legacy)} seats)`,
            color: '#ffc93a'
        }]
    }
    switch (id) {
        case 'cage':
            return [{ icon: Vault, text: `${formatCoins(cageCapacity(next, state?.legacy), true)}`, title: `The cage holds ${formatCoins(cageCapacity(next, state?.legacy))} coins (now ${formatCoins(cageCapacity(level, state?.legacy))})`, color: '#ffc93a' }]
        case 'marketing': {
            const unlock = unlockedAt(next)
            return [
                { icon: Users, text: `+${Math.round(VISITOR_MODEL.brand * 100)}%`, title: `${Math.round(VISITOR_MODEL.brand * 100)}% more guests come in`, color: '#7dd3fc' },
                { icon: Megaphone, text: fillPct(campaignEffect('invites', next).prestige), title: `Stronger wealth ads: VIP Invitations' pull ${fillPct(campaignEffect('invites', level).prestige)} → ${fillPct(campaignEffect('invites', next).prestige)}`, color: '#4aa6ff' },
                ...(unlock ? [{ icon: LockOpen, text: unlock.name, title: `Unlocks the ${unlock.name} campaign`, color: '#ffc93a' }] : [])
            ]
        }
        case 'hospitality': {
            if (!state) return [{ icon: Sparkles, text: 'Richer', title: findUpgrade(id)?.description ?? 'Richer guests', color: '#c084fc' }]
            return [richBadge(state, withUpgrade(state, 'hospitality', next), 'More and richer guests')]
        }
        case 'crew':
            return [{ icon: HardHat, text: '+1', title: 'One more builder: one more construction at once', color: '#ffc93a' }]
    }
    return []
}

/** One line of the detail card: what something is now and what the next step makes it. */
export interface BuildStat {
    icon: Component
    label: string
    /** Null when it is new (not built yet). */
    now: string | null
    next: string
    color: string
    title?: string
    /** Whether `next` is more (1) or less (-1) than `now`; colours the change. */
    trend?: number
    /** Show ▲ / ▼ by the change (tier shares, guests). */
    arrow?: boolean
}

/**
 * What one game adds to the cage an hour at `level` (which `state.games`
 * must hold): the casino's expected income with it, minus without it (the
 * same guests may sit elsewhere, so this is what building it is worth, not a
 * share of the total). Never below 0.
 */
export function gameIncomePerHour(state: StatState, id: string, level: number, now: number): number {
    if (level < 1) return 0
    const gain = expected(withGame(state, id, level), now) - expected(withGame(state, id, 0), now)
    return Math.max(0, Math.round(gain * 100) / 100)
}

/** The cage's expected coins an hour now and after a step (a step never reads as a loss). */
function cageRow(before: StatState, after: StatState, now: number): BuildStat {
    const cageNow = expected(before, now)
    const cageNext = Math.max(cageNow, expected(after, now))
    return {
        icon: CasinoCoinIcon,
        label: 'Your income',
        now: `${formatCoins(cageNow)}/h`,
        next: `${formatCoins(cageNext)}/h`,
        trend: Math.sign(Math.round(cageNext - cageNow)),
        color: '#ffc93a',
        title: 'Coins an hour your cashier cage earns on average (good and quiet hours even out), now and after this step'
    }
}

/** The detail card's rows for the next level of `kind:id` (now at `level`), against the live state. */
export function buildStats(kind: BuildKind, id: string, level: number, state: StatState | null, now: number): BuildStat[] {
    const next = level + 1
    if (kind === 'zone') {
        const tiles = floorTiles(id)
        const tier = VISITOR_TIERS.find(t => t.unlockZone === id)
        const rule = RULE_UNLOCKS.find(r => r.zone === id)
        return [
            ...(tiles ? [{ icon: LayoutGrid, label: 'Floor space', now: null, next: `+${tiles} tiles`, color: '#ffc93a', title: 'More floor for games and decorations: place them anywhere in a room you own' }] : []),
            ...(tier ? [{ icon: Users, label: 'New guests', now: null, next: `${tier.name}s`, color: tier.color, title: `${tier.name}s start to visit: ${formatCoins(tier.spend)} coins an hour each` }] : []),
            ...(rule ? [{ icon: ScrollText, label: 'House rule', now: null, next: RULE_NAMES[rule.rule] ?? rule.rule, color: '#a879ff', title: `Unlocks the ${RULE_NAMES[rule.rule] ?? rule.rule} house rule` }] : []),
            ...(state ? tierRows(state, withZone(state, id), now) : [])
        ]
    }
    if (kind === 'game') {
        const def = findTycoonGame(id)
        if (!def || next > def.levels.length) return []
        if (!state) {
            const income = (l: number) => (l > 0 ? `+${formatCoins(fullIncomePerHour({ games: { [id]: l } }))}/h` : null)
            return [{ icon: CasinoCoinIcon, label: 'Income, full', now: income(level), next: income(next)!, color: '#ffc93a', title: 'Coins an hour this game earns with every seat taken' }]
        }
        // What the player cares about: what this game brings in, now and after.
        // Each level adds a seat and makes guests there spend a little more; the best seats fill first.
        const after = withGame(state, id, next)
        // A put-away game reads as placed: the step is what it changes on the floor.
        const before = level > 0 ? withGame(state, id, level) : state
        const gameNow = level > 0 ? gameIncomePerHour(state, id, level, now) : 0
        const gameNext = Math.max(gameNow, gameIncomePerHour(after, id, next, now))
        return [
            // One income number, the same one the tile's badge shows; the casino total lives in the HUD.
            { icon: CasinoCoinIcon, label: 'This game earns', now: level > 0 ? `${formatCoins(gameNow)}/h` : null, next: `${formatCoins(gameNext)}/h`, trend: Math.sign(Math.round(gameNext - gameNow)), color: '#ffc93a', title: `Coins an hour this game brings into your cage on average, now and after this step: it earns by its seats (${seatsOf(id, Math.max(1, level), state.legacy)} now)` },
            { icon: Users, label: 'Guests / seats', now: `${visitorCount(before, now)}/${floorSeats(before)}`, next: `${visitorCount(after, now)}/${floorSeats(after)}`, color: '#7dd3fc', title: 'Guests on your floor on average / seats. Every level adds a seat and makes guests there spend more. Marketing and ads bring more guests; Hospitality, specials and wealth ads richer ones.' },
            // The top levels draw richer guests: the whole mix, up and down.
            ...(richerStep(kind, level) ? tierRows(before, after, now) : [])
        ]
    }
    switch (id as UpgradeId) {
        case 'cage':
            return [{ icon: Vault, label: 'Cage holds', now: formatCoins(cageCapacity(level, state?.legacy)), next: formatCoins(cageCapacity(next, state?.legacy)), color: '#ffc93a' }]
        case 'marketing': {
            const unlock = unlockedAt(next)
            const after = state ? withUpgrade(state, 'marketing', next) : null
            return [
                ...(state && after ? [guestsRow(state, after, now)] : []),
                { icon: Megaphone, label: 'Wealth ads', now: `+${fillPct(campaignEffect('invites', level).prestige)}`, next: `+${fillPct(campaignEffect('invites', next).prestige)}`, color: '#4aa6ff', title: 'The wealth ads pull harder: the prestige VIP Invitations add (the Private Jet grows the same way)' },
                ...(unlock ? [{ icon: LockOpen, label: 'Unlocks', now: null, next: unlock.name, color: '#ffc93a', title: `The ${unlock.name} campaign` }] : []),
                ...(state && after ? [cageRow(state, after, now)] : [])
            ]
        }
        case 'hospitality': {
            if (!state) return [{ icon: Sparkles, label: 'Guests', now: null, next: 'Richer', color: '#c084fc', title: findUpgrade(id)?.description }]
            const after = withUpgrade(state, 'hospitality', next)
            const rows: BuildStat[] = [guestsRow(state, after, now), ...tierRows(state, after, now)]
            const income = cageRow(state, after, now)
            // No income change yet (only Tourists come, so a richer mix shows once the Main Floor opens): say when, not "0".
            if (income.trend) rows.push(income)
            else if (!(state.zones ?? []).includes('main')) rows.push({ ...income, now: null, next: 'once the Main Floor opens', trend: 0 })
            return rows
        }
        case 'crew': {
            const builders = state?.builders ?? 1
            return [{ icon: HardHat, label: 'Builders', now: String(builders), next: String(builders + 1), color: '#ffc93a', title: 'Constructions that can run at once' }]
        }
    }
    return []
}

/** The one line under the name in the detail card. */
export function buildLine(kind: BuildKind, id: string, level: number): string | null {
    if (kind === 'zone') return 'A new room on your floor'
    if (kind === 'game') return level === 0 ? 'A new machine on your floor' : 'A bigger machine on your floor'
    if (id === 'hospitality') return HOSPITALITY_LEVELS[level] ? `Next: ${HOSPITALITY_LEVELS[level]} · more and richer guests` : `${HOSPITALITY_LEVELS.at(-1)}: the best service in town`
    if (id === 'crew') return 'A second crew for good: one more builder'
    if (id === 'marketing') {
        const unlocks = CAMPAIGNS.filter(c => c.requiresMarketing > level).map(c => `${c.name} at Lv ${c.requiresMarketing}`).join(', ')
        return unlocks ? `More guests and stronger ads · ${unlocks}` : 'More guests and stronger ads'
    }
    return null
}

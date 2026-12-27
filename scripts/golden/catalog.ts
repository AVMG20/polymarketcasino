// The My Casino catalogs as JSON, embedded by the Go backend
// (backend/internal/rules/catalog.json). Run it after changing a catalog in shared/.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { baseUnlockLevel, LEVEL_XP, ROOM_LOOK_LEVELS } from '../../shared/casino-level'
import { COSMETICS, DEFAULT_AVATAR } from '../../shared/cosmetics'
import { DECOR } from '../../shared/decor'
import { ARCH_SIZE, CAGE, DESK, DOORWAYS, GRID_H, GRID_W, homeSpot, PORCH, PROPS, SPAWN, ZONE_ORDER, ZONE_RECTS } from '../../shared/floor/layout'
import { CASINO_ICON } from '../../shared/icon'
import { CITIES, modsOf, PERKS, SUITCASE_CHIPS } from '../../shared/legacy'
import { MISSIONS } from '../../shared/missions'
import { STAR_GOALS, STAR_LEVELS } from '../../shared/stars'
import { cageCapacity, CAMPAIGNS, DECOR_REFUND_CHIPS, seatsOf, TYCOON_GAMES, UPGRADES, ZONES, type Cost } from '../../shared/tycoon'
import { houseState, VISITOR_MODEL, VISITOR_TIERS } from '../../shared/visitors'

const cost = ({ chips, buildMs }: Cost) => ({ chips, buildMs })

const catalog = {
    zones: ZONES.map(zone => ({ id: zone.id, name: zone.name, requires: zone.requires ?? '', cost: cost(zone.cost) })),
    tycoonGames: TYCOON_GAMES.map(game => ({
        slug: game.slug,
        zone: game.zone,
        archetype: game.archetype,
        starter: !!game.starter,
        unlock: baseUnlockLevel(game.slug),
        seats: seatsOf(game.slug, 1),
        home: homeSpot(game.slug),
        size: ARCH_SIZE[game.archetype],
        levels: game.levels.map(cost)
    })),
    upgrades: UPGRADES.map(({ id, name, levels, requiresZone }) => ({ id, name, levels: levels.map(cost), requiresZone: requiresZone.map(zone => zone ?? '') })),
    campaigns: CAMPAIGNS.map(({ id, goal, ms, fills, prestige, whales, requiresMarketing, requiresZone, costHours }) => ({ id, goal, ms, fills, prestige, whales, requiresMarketing, requiresZone: requiresZone ?? '', costHours })),
    cageCapacity: [0, 1, 2, 3, 4, 5].map(level => cageCapacity(level)),
    decorRefund: DECOR_REFUND_CHIPS,
    levelXp: LEVEL_XP,
    roomLookLevels: ROOM_LOOK_LEVELS,
    tiers: VISITOR_TIERS.map(({ id, spend, unlockZone }) => ({ id, spend, unlockZone: unlockZone ?? '' })),
    model: VISITOR_MODEL,
    // The texts of the house rules, as the rules panel of a casino with every rule unlocked shows them.
    houseRules: houseState({ zones: ZONES.map(zone => zone.id), games: {}, upgrades: {} }, 0, null).options.map(({ rule, value, label, description }) => ({ rule, value, label, description })),
    decor: DECOR.map(({ type, name, chips, level, w, h, blocks, special, trophy }) => ({ type, name, chips, level, w, h, blocks, special, trophy })),
    cosmetics: COSMETICS.map(({ key, slot, id, name, gems, chips }) => ({ key, slot, id, name, gems, chips })),
    defaultAvatar: DEFAULT_AVATAR,
    cities: CITIES.map(({ id, name, first, needs }) => ({ id, name, first, needs, mods: modsOf({ city: id, perks: {}, done: [] }) })),
    perks: PERKS.map(({ id, name, cost }) => ({ id, name, cost })),
    suitcase: SUITCASE_CHIPS,
    missions: MISSIONS.map(({ id, title, target, hours, group, multiple, weight }) => ({ id, title, target, hours, group, multiple, weight: weight ?? 1 })),
    starGoals: STAR_GOALS,
    starLevels: STAR_LEVELS,
    icon: CASINO_ICON,
    floor: {
        width: GRID_W,
        height: GRID_H,
        zones: ZONE_ORDER.map(zone => ({ zone, rect: ZONE_RECTS[zone] })),
        porch: PORCH,
        spawn: SPAWN,
        doorways: DOORWAYS,
        cage: CAGE,
        desk: DESK,
        furniture: PROPS.map(({ key, kind, zone, rect }) => ({ key, type: kind, zone, at: { x: rect.x, y: rect.y } }))
    }
}

// One line per entry, so a change reads well in a diff.
const lines = (list: readonly unknown[]) => `[\n${list.map(item => '  ' + JSON.stringify(item)).join(',\n')}\n]`
const text = `{\n${Object.entries(catalog).map(([key, value]) => `${JSON.stringify(key)}: ${Array.isArray(value) && typeof value[0] === 'object' ? lines(value) : JSON.stringify(value)}`).join(',\n')}\n}\n`
writeFileSync(resolve(import.meta.dirname, '../../backend/internal/rules/catalog.json'), text)
console.log(`catalog.json: ${text.length} bytes`)

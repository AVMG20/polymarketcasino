<script setup lang="ts">
import { CITY_IDS, type CityId } from '#shared/cities'
import { SKIN_IDS, type SkinId } from '#shared/cosmetics'
import { DECOR } from '#shared/decor'
import { PLOTS, PROPS, ZONE_RECTS } from '#shared/floor/layout'
import { findSpot, layoutOf } from '#shared/floor/placement'
import { TYCOON_GAMES, ZONES, type ZoneId } from '#shared/tycoon'
import CasinoFloor from '~/components/tycoon/CasinoFloor.vue'
import type { FloorApi, FloorDecoration, FloorPlot, FloorScene, FloorTarget } from '~/utils/floor/types'

/**
 * Dev only: the casino floor on a mock scene, with controls for every state
 * and buttons for every FloorApi effect. The URL sets the start:
 * `?zones=7&level=5&decor=5&cage=5&place=all&city=neon&skin=frost&games=0&ui=0`
 * (`&player=&seated=0&guests=4000`: no names and a full house, for pictures of the floor).
 */
if (!import.meta.dev) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true })

definePageMeta({ layout: false })
useHead({ title: 'Floor (dev)' })

const query = useRoute().query
const num = (key: string, fallback: number) => (typeof query[key] === 'string' ? Number(query[key]) : fallback)

const zonesOwned = ref(num('zones', 1))
const zoneBuilding = ref(num('zoneBuilding', 0) === 1)
const level = ref(num('level', 1))
const building = ref(num('building', 0) === 1)
const golden = ref(false)
const decor = ref(num('decor', 0))
const cageLevel = ref(num('cage', 0))
const hospitality = ref(0)
const rush = ref(false)
const guestsPerHour = ref(num('guests', 40))
const cageFill = ref(0.4)
const seated = ref(num('seated', 2))
const paused = ref(false)
const phone = ref(false)
const games = ref(num('games', 1) === 1)
const ui = num('ui', 1) === 1
/** What stands on the floor: nothing, the free furniture, or one of everything in the catalog that fits. */
const placed = ref<'none' | 'furniture' | 'all'>(query.place === 'all' || query.place === 'furniture' ? query.place : 'none')
const city = ref<CityId>(CITY_IDS.find(id => id === query.city) ?? 'polynux')
const skin = ref<SkinId>(SKIN_IDS.find(id => id === query.skin) ?? 'classic')
const log = ref<string[]>([])
const floor = ref<FloorApi | null>(null)
const playingOn = ref(false)

const NAMES = ['Alice', 'Bram', 'Chen', 'Dewi', 'Eli', 'Fenna', 'Gijs']

const owned = computed(() => new Set<ZoneId>(ZONES.slice(0, zonesOwned.value).map(z => z.id)))

const decorations = computed<FloorDecoration[]>(() => {
    if (placed.value === 'furniture') return PROPS.filter(p => owned.value.has(p.zone)).map((p, i) => ({ id: i + 1, type: p.kind, x: p.rect.x, y: p.rect.y }))
    const out: FloorDecoration[] = []
    if (placed.value === 'none') return out
    const spots = games.value ? Object.fromEntries(Object.values(PLOTS).filter(p => owned.value.has(p.zone)).map(p => [p.id, { x: p.rect.x, y: p.rect.y }])) : {}
    const rooms = [...owned.value]
    // The big pieces first, each near its own room, so a full floor still takes most of them.
    const queue = [...DECOR].sort((a, b) => b.w * b.h - a.w * a.h)
    queue.forEach((def, i) => {
        const roof = def.level > 30 && owned.value.has('rooftop')
        const r = ZONE_RECTS[roof ? 'rooftop' : rooms[i % rooms.length]!]
        const layout = layoutOf({ zones: rooms, games: spots, decor: out })
        const at = findSpot(layout, { kind: 'decor', type: def.type }, { x: r.x + r.w / 2, y: r.y + r.h / 2 })
        if (at) out.push({ id: i + 1, type: def.type, ...at })
    })
    return out
})

const scene = computed<FloorScene>(() => {
    const now = Date.now()
    const next = ZONES[zonesOwned.value]
    const zones = ZONES.map(z => ({
        id: z.id,
        owned: owned.value.has(z.id),
        skin: skin.value,
        available: !!next && z.id === next.id && !zoneBuilding.value,
        construction: zoneBuilding.value && next && z.id === next.id ? { startedAt: now - 40_000, readyAt: now + 95_000 } : null
    }))
    const plots: FloorPlot[] = TYCOON_GAMES.map((g, i) => {
        const zoneOwned = owned.value.has(g.zone)
        const lv = g.starter ? Math.max(1, level.value) : level.value
        const isBuilding = zoneOwned && building.value && i % 3 === 1
        let status: FloorPlot['status'] = 'locked'
        if (zoneOwned) status = isBuilding ? 'building' : lv >= 1 ? 'built' : 'available'
        if (zoneOwned && !isBuilding && lv === 0 && i % 5 === 4) status = 'locked'
        const live = g.archetype === 'cards'
        return {
            id: g.slug,
            archetype: g.archetype,
            accent: g.accent,
            zone: g.zone,
            status,
            rect: PLOTS[g.slug]?.rect ?? null,
            level: status === 'built' || status === 'building' ? (isBuilding ? Math.max(0, lv - 1) : lv) : 0,
            golden: golden.value && i % 2 === 0,
            construction: isBuilding ? { startedAt: now - 20_000, readyAt: now + 60_000 * (1 + i) } : null,
            occupancy: live ? { seated: NAMES.slice(0, seated.value).map(name => ({ name, image: null })), seats: g.slug === 'blackjack' ? 5 : 6 } : null
        }
    })
    return {
        zones,
        plots: games.value ? plots : [],
        decorations: decorations.value,
        city: city.value,
        cage: { fill: cageFill.value, stored: Math.round(cageFill.value * 1200) },
        decor: decor.value,
        cageLevel: cageLevel.value,
        hospitality: hospitality.value,
        guestsPerHour: guestsPerHour.value,
        rush: rush.value,
        player: { name: typeof query.player === 'string' ? query.player : 'Arno', image: null },
        clockOffset: 0
    }
})

function onInteract(t: FloorTarget) {
    log.value = [`interact ${JSON.stringify(t)}`, ...log.value].slice(0, 8)
}

function builtSlug(): string {
    const built = scene.value.plots.filter(p => p.status === 'built')
    return built[Math.floor(Math.random() * built.length)]?.id ?? 'plinko'
}

function celebrate(big: boolean) {
    const slug = builtSlug()
    floor.value?.celebrate(slug, { payout: big ? 25_000 : 180, stake: 100, chipsEarned: big ? 0 : 3.5, big })
}

function togglePlaying() {
    playingOn.value = !playingOn.value
    for (const p of scene.value.plots) floor.value?.playing(p.id, playingOn.value)
}
</script>

<template>
  <div class="flex h-dvh flex-col bg-background text-foreground lg:flex-row">
    <div class="relative min-h-0 flex-1" :class="phone ? 'flex items-center justify-center bg-black/40' : ''">
      <div :class="phone ? 'relative h-[760px] max-h-full w-[390px] overflow-hidden rounded-2xl border border-border' : 'absolute inset-0'">
        <CasinoFloor ref="floor" class="absolute inset-0" :scene="scene" :paused="paused" @interact="onInteract" />
      </div>
    </div>
    <aside v-if="ui" class="max-h-[45dvh] shrink-0 space-y-3 overflow-y-auto border-t border-border p-3 text-sm lg:max-h-none lg:w-80 lg:border-l lg:border-t-0">
      <h1 class="font-semibold">
        Floor (dev)
      </h1>
      <label class="block">Zones owned: {{ zonesOwned }}
        <input v-model.number="zonesOwned" type="range" min="1" max="7" class="w-full">
      </label>
      <label class="flex items-center gap-2"><input v-model="zoneBuilding" type="checkbox"> Next zone under construction</label>
      <label class="block">Game level: {{ level }}
        <input v-model.number="level" type="range" min="0" max="5" class="w-full">
      </label>
      <label class="flex items-center gap-2"><input v-model="building" type="checkbox"> Some games building</label>
      <label class="flex items-center gap-2"><input v-model="golden" type="checkbox"> Golden skins</label>
      <label class="flex items-center gap-2"><input v-model="games" type="checkbox"> Games</label>
      <label class="block">Decorations
        <select v-model="placed" class="w-full rounded border border-border bg-background p-1">
          <option value="none">None</option>
          <option value="furniture">The free furniture</option>
          <option value="all">One of everything</option>
        </select>
      </label>
      <label class="block">City
        <select v-model="city" class="w-full rounded border border-border bg-background p-1">
          <option v-for="id in CITY_IDS" :key="id" :value="id">{{ id }}</option>
        </select>
      </label>
      <label class="block">Floor skin
        <select v-model="skin" class="w-full rounded border border-border bg-background p-1">
          <option v-for="id in SKIN_IDS" :key="id" :value="id">{{ id }}</option>
        </select>
      </label>
      <label class="block">Decor: {{ decor }}
        <input v-model.number="decor" type="range" min="0" max="5" class="w-full">
      </label>
      <label class="block">Cage level: {{ cageLevel }}
        <input v-model.number="cageLevel" type="range" min="0" max="5" class="w-full">
      </label>
      <label class="block">Hospitality: {{ hospitality }}
        <input v-model.number="hospitality" type="range" min="0" max="8" class="w-full">
      </label>
      <label class="block">Guests per hour: {{ guestsPerHour }}
        <input v-model.number="guestsPerHour" type="range" min="0" max="4000" step="20" class="w-full">
      </label>
      <label class="flex items-center gap-2"><input v-model="rush" type="checkbox"> Guest rush</label>
      <label class="block">Cage fill: {{ Math.round(cageFill * 100) }}%
        <input v-model.number="cageFill" type="range" min="0" max="1" step="0.05" class="w-full">
      </label>
      <label class="block">Seated at card tables: {{ seated }}
        <input v-model.number="seated" type="range" min="0" max="6" class="w-full">
      </label>
      <label class="flex items-center gap-2"><input v-model="paused" type="checkbox"> Paused</label>
      <label class="flex items-center gap-2"><input v-model="phone" type="checkbox"> Phone frame (390px)</label>
      <div class="grid grid-cols-2 gap-2">
        <button class="rounded-lg bg-secondary px-2 py-2" @click="celebrate(false)">
          Celebrate
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="celebrate(true)">
          Big win
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="togglePlaying">
          Playing {{ playingOn ? 'off' : 'on' }}
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="floor?.collected(350, { currency: 'coins' })">
          Collected
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="floor?.walkTo({ kind: 'cage' })">
          Walk to cage
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="floor?.walkTo({ kind: 'builder' })">
          Walk to desk
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="floor?.walkTo({ kind: 'game', id: 'plinko' })">
          Walk to Pegfall
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="ZONES[zonesOwned] && floor?.walkTo({ kind: 'zone', id: ZONES[zonesOwned]!.id })">
          Walk to sale
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="floor?.focus({ kind: 'game', id: 'roulette' })">
          Focus roulette
        </button>
        <button class="rounded-lg bg-secondary px-2 py-2" @click="floor?.focus({ kind: 'cage' })">
          Focus cage
        </button>
      </div>
      <ul class="space-y-1 font-mono text-xs text-muted-foreground">
        <li v-for="(line, i) in log" :key="i">
          {{ line }}
        </li>
      </ul>
    </aside>
  </div>
</template>

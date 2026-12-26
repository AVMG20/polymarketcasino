<script setup lang="ts">
import { ArrowLeft, Check, CircleMinus, CirclePlus, Crown, Globe, Lock, MapPin, Plane, X } from 'lucide-vue-next'
import { DECOR } from '#shared/decor'
import { findGame } from '#shared/games/registry'
import { CITIES, cityBlocker, cityGames, findCity, ladderStep, saleOffer, type CityDef, type CityId } from '#shared/legacy'
import { formatCoins } from '#shared/money'
import { TYCOON_GAMES, UPGRADES, ZONES } from '#shared/tycoon'
import posters from '~/utils/floor/art/sprites/posters.json'

/**
 * The World Tour: sell a finished casino and open one in another city. The
 * six cities as little models, what each changes, the perks crowns buy, and
 * the sale itself (held, not tapped: it empties the building).
 */
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [], opened: [city: CityId, crowns: number], build: [] }>()

const tycoon = useTycoon()
const sound = useTycoonSound()
const legacy = computed(() => tycoon.legacy.value)
const tab = ref<'cities' | 'perks'>('cities')
const picked = ref<CityId | null>(null)
const city = computed(() => (picked.value ? findCity(picked.value)! : null))
/** The sale's last page is open. */
const selling = ref(false)

const progress = computed(() => tycoon.state.value?.progress ?? 0)
const finished = computed(() => progress.value >= 1 && !tycoon.state.value?.constructions.length)
const TABS = [{ value: 'cities', label: 'Cities' }, { value: 'perks', label: 'Perks' }] as const

watch(() => props.open, (open) => {
    if (!open) return
    tab.value = 'cities'
    picked.value = null
    selling.value = false
})

// Every step starts at its top.
const page = ref<HTMLElement | null>(null)
watch([picked, selling, tab], () => page.value?.scrollTo({ top: 0 }), { flush: 'post' })

function back() {
    if (selling.value) selling.value = false
    else if (picked.value) picked.value = null
    else emit('close')
}
useEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape' && props.open) back()
})

function poster(id: CityId): string {
    return `/floor/posters/${id}.webp?v=${posters[id].v}`
}

type Status = { kind: 'here' | 'done' | 'open' } | { kind: 'locked', why: string }
function statusOf(def: CityDef): Status {
    if (legacy.value.city === def.id) return { kind: 'here' }
    const why = cityBlocker(legacy.value, def.id)
    if (why) return { kind: 'locked', why }
    return { kind: legacy.value.done.includes(def.id) ? 'done' : 'open' }
}

/** What is still to build here, in a few words. */
const missing = computed(() => {
    const s = tycoon.state.value
    if (!s) return []
    const rooms = ZONES.filter(zone => !s.zones.includes(zone.id)).length
    const games = TYCOON_GAMES.filter(game => (s.games[game.slug] ?? 0) < game.levels.length).length
    const upgrades = UPGRADES.filter(upgrade => (s.upgrades[upgrade.id] ?? 0) < upgrade.levels.length).length
    const words = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : [])
    return [...words(rooms, 'room to open', 'rooms to open'), ...words(games, 'game to max', 'games to max'), ...words(upgrades, 'upgrade to max', 'upgrades to max')]
})

/** The first games of a city's ladder and the level each unlocks at. */
const openers = computed(() => (picked.value
    ? cityGames(picked.value).slice(0, 7).map(slug => ({ slug, name: findGame(slug)?.name ?? slug, ...ladderStep(slug, { city: picked.value! })! }))
    : []))

const everySpecial = computed(() => {
    const owned = new Set<string>(tycoon.decor.value.map(item => item.type))
    return DECOR.filter(def => def.special).every(def => owned.has(def.type))
})
const offer = computed(() => saleOffer(legacy.value, tycoon.chips.value, everySpecial.value))

// Hold to sell: a bar fills while the button is down.
const HOLD_MS = 1_200
const held = ref(0)
let holdFrom = 0
let frame = 0
function tick() {
    held.value = Math.min(1, (performance.now() - holdFrom) / HOLD_MS)
    if (held.value >= 1) {
        release()
        void sell()
        return
    }
    frame = requestAnimationFrame(tick)
}
function press() {
    if (!finished.value || tycoon.busy.value) return
    holdFrom = performance.now()
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(tick)
}
function release() {
    cancelAnimationFrame(frame)
    held.value = 0
}
onBeforeUnmount(() => cancelAnimationFrame(frame))

async function sell() {
    const to = picked.value
    if (!to) return
    const crowns = offer.value.crowns
    const response = await tycoon.reopen(to)
    if (!response) return
    sound.play('levelUp')
    emit('opened', to, crowns)
}
</script>

<template>
  <Transition name="tour">
    <div v-if="open" class="g-ui tour absolute inset-0 z-50 flex flex-col overflow-hidden" role="dialog" aria-label="World Tour">
      <div class="stars pointer-events-none absolute inset-0" />
      <header class="relative z-10 flex shrink-0 items-center gap-3 px-3 pt-3 pb-2 sm:px-6 sm:pt-5">
        <button v-if="picked" type="button" class="g-btn g-dark size-11 shrink-0 rounded-full" aria-label="Back to the cities" @click="back"><ArrowLeft class="size-5" :stroke-width="3" /></button>
        <span v-else class="grid size-11 shrink-0 place-items-center rounded-full bg-[#4aa6ff] shadow-[0_3px_0_#1d5fc2,inset_0_2px_0_rgb(255_255_255/0.4)]"><Globe class="size-6 text-white" :stroke-width="2.5" /></span>
        <h2 class="g-title min-w-0 truncate leading-none uppercase sm:text-4xl" :class="city && city.name.length > 10 ? 'text-[19px]' : 'text-2xl'">{{ city ? city.name : 'World Tour' }}</h2>
        <span class="crowns g-num ml-auto flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xl leading-none" title="Crowns: earned by selling a finished casino, spent on perks">
          <Crown class="size-5 fill-[#ffc93a] text-[#ffc93a]" :stroke-width="2.5" />{{ legacy.crowns }}
        </span>
        <button type="button" class="g-btn g-red size-11 shrink-0 rounded-full" aria-label="Close" @click="emit('close')"><X class="size-5" :stroke-width="3.5" /></button>
      </header>

      <nav v-if="!picked" class="relative z-10 flex shrink-0 gap-2 px-3 pb-3 sm:px-6">
        <button v-for="t in TABS" :key="t.value" type="button" class="g-btn h-11 rounded-2xl px-5 text-lg uppercase" :class="tab === t.value ? 'g-blue' : 'g-dark'" :aria-pressed="tab === t.value" @click="tab = t.value">{{ t.label }}</button>
      </nav>

      <div ref="page" class="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 sm:px-6">
        <!-- One city: what it changes, and the sale. -->
        <div v-if="city" class="mx-auto grid max-w-6xl grid-cols-1 gap-x-10 gap-y-4 md:grid-cols-2 md:items-center">
          <div class="relative mx-auto w-full max-w-[26rem] max-md:-mt-[12%] md:max-w-none" :class="selling ? 'max-md:hidden' : ''">
            <span class="glow absolute inset-[8%] rounded-full" :style="{ '--city': city.color }" />
            <img :src="poster(city.id)" :alt="city.name" class="poster relative w-full" draggable="false">
          </div>
          <div class="space-y-4">
            <p class="text-lg leading-6 font-semibold sm:text-xl">{{ city.tagline }}.</p>
            <template v-if="!selling">
              <ul class="space-y-1.5 text-[15px] leading-5 font-semibold sm:text-base">
                <li v-for="line in city.good" :key="line" class="flex gap-2"><CirclePlus class="mt-0.5 size-4.5 shrink-0 text-[#3fd25a]" :stroke-width="3" />{{ line }}</li>
                <li v-for="line in city.bad" :key="line" class="flex gap-2"><CircleMinus class="mt-0.5 size-4.5 shrink-0 text-[#ff8fa3]" :stroke-width="3" />{{ line }}</li>
              </ul>
              <div>
                <h3 class="g-title mb-2 text-lg">First on the floor</h3>
                <ul class="flex flex-wrap gap-2">
                  <li v-for="game in openers" :key="game.slug" class="w-[4.5rem] text-center" :title="game.starter ? `${game.name}: there from the start` : `${game.name}: casino level ${game.unlock}`">
                    <span class="relative block aspect-square overflow-hidden rounded-2xl border-2 border-black/50"><TycoonGameArt :slug="game.slug" />
                      <span class="g-num absolute right-1 bottom-1 rounded-full border-2 border-black/50 px-1.5 text-[11px] leading-4" :class="game.starter ? 'bg-[#3fd25a] text-white' : 'bg-[#1b1329]/90 text-[#ffc93a]'">{{ game.starter ? 'Start' : `Lv ${game.unlock}` }}</span>
                    </span>
                    <span class="mt-1 block text-xs leading-[14px] font-semibold text-balance">{{ game.name }}</span>
                  </li>
                </ul>
              </div>
              <p v-if="statusOf(city).kind === 'locked'" class="flex items-center gap-2 text-base font-semibold text-[#ffc93a]"><Lock class="size-5" :stroke-width="3" />{{ (statusOf(city) as { why: string }).why }}</p>
              <button v-else-if="finished" type="button" class="g-btn g-green h-14 w-full rounded-2xl px-6 text-xl uppercase sm:w-auto" @click="selling = true">
                <Plane class="size-6" :stroke-width="2.75" /> Move to {{ city.name }}
              </button>
              <div v-else class="g-well max-w-md rounded-2xl p-3.5">
                <p class="flex items-baseline justify-between gap-3 font-semibold"><span>Finish your casino to sell it</span><span class="g-num text-lg">{{ Math.floor(progress * 100) }}%</span></p>
                <span class="mt-2 block h-3 overflow-hidden rounded-full bg-black/45"><span class="block h-full rounded-full bg-gradient-to-r from-[#4aa6ff] to-[#7dd3fc]" :style="{ width: `${progress * 100}%` }" /></span>
                <p v-if="missing.length" class="mt-2 text-sm text-[var(--g-muted)]">{{ missing.join(', ') }}.</p>
                <button type="button" class="g-btn g-blue mt-3 h-11 rounded-xl px-4 text-base" @click="emit('build')">Keep building</button>
              </div>
            </template>

            <!-- The sale: what comes along, what stays, and what it pays. -->
            <template v-else>
              <div class="g-well space-y-1.5 rounded-2xl p-3.5">
                <p v-for="part in offer.parts" :key="part.label" class="flex items-center justify-between gap-3 font-semibold"><span>{{ part.label }}</span><span class="g-num flex items-center gap-1 text-lg text-[#ffc93a]">+{{ part.crowns }}<Crown class="size-4 fill-current" :stroke-width="2.5" /></span></p>
                <p class="flex items-center justify-between gap-3 border-t border-white/10 pt-2 text-lg font-bold"><span>You earn</span><span class="g-num flex items-center gap-1 text-2xl text-[#ffc93a]">{{ offer.crowns }}<Crown class="size-5 fill-current" :stroke-width="2.5" /></span></p>
              </div>
              <div class="grid grid-cols-1 gap-3 text-[15px] leading-5 sm:grid-cols-2">
                <div>
                  <h3 class="g-title mb-1 text-lg text-[#7ee08f]">Comes along</h3>
                  <ul class="space-y-1 font-semibold">
                    <li>All your coins, and {{ formatCoins(offer.keep) }} chips</li>
                    <li>Stars, crowns and perks</li>
                    <li>Outfits, room skins and golden skins</li>
                    <li>Every decoration, in storage</li>
                    <li>A trophy from {{ findCity(legacy.city)?.name }}</li>
                  </ul>
                </div>
                <div>
                  <h3 class="g-title mb-1 text-lg text-[#ff8fa3]">Stays behind</h3>
                  <ul class="space-y-1 font-semibold">
                    <li>Every room, game and upgrade</li>
                    <li v-if="offer.leave > 0">{{ formatCoins(offer.leave) }} chips that don't fit in the suitcase</li>
                    <li>Running ads</li>
                  </ul>
                </div>
              </div>
              <button
                type="button"
                class="g-btn g-gold relative h-16 w-full touch-none overflow-hidden rounded-2xl px-6 text-xl uppercase select-none"
                :disabled="tycoon.busy.value"
                @pointerdown.prevent="press"
                @pointerup="release"
                @pointerleave="release"
                @pointercancel="release"
                @keydown.enter.prevent="press"
                @keyup.enter="release"
                @contextmenu.prevent
              >
                <span class="absolute inset-y-0 left-0 bg-white/45" :style="{ width: `${held * 100}%` }" />
                <span class="relative flex items-center gap-2"><Plane class="size-6" :stroke-width="2.75" /> Hold to sell and move</span>
              </button>
            </template>
          </div>
        </div>

        <TycoonTourPerks v-else-if="tab === 'perks'" class="mx-auto max-w-6xl" />

        <!-- The six cities. -->
        <ul v-else class="mx-auto grid max-w-[min(72rem,calc((100dvh-9rem)*1.2))] grid-cols-2 gap-x-2 gap-y-1 md:grid-cols-3 md:gap-x-6">
          <li v-for="def in CITIES" :key="def.id">
            <button type="button" class="card group relative flex w-full flex-col items-center pb-4 text-center" :style="{ '--city': def.color }" :aria-label="def.name" @click="picked = def.id">
              <span class="relative -mt-[9%] w-full">
                <span class="glow absolute inset-[14%] rounded-full opacity-70 transition-opacity group-hover:opacity-100" />
                <img :src="poster(def.id)" alt="" class="poster relative w-full transition-transform duration-300 group-hover:-translate-y-1.5" :class="statusOf(def).kind === 'locked' ? 'brightness-[0.28] saturate-50' : ''" draggable="false">
                <span v-if="statusOf(def).kind === 'locked'" class="absolute inset-0 grid place-items-center"><Lock class="size-10 text-[#ffc93a] drop-shadow-[0_3px_0_rgb(0_0_0/0.6)]" :stroke-width="3" /></span>
              </span>
              <span class="-mt-[4%] g-title relative text-xl leading-none sm:text-[1.7rem]">{{ def.name }}</span>
              <span class="mt-1.5 flex min-h-6 items-center gap-1.5 text-[13px] leading-4 font-semibold sm:text-sm">
                <template v-if="statusOf(def).kind === 'here'"><MapPin class="size-4 text-[#3fd25a]" :stroke-width="3" /><span class="text-[#7ee08f]">You are here</span></template>
                <template v-else-if="statusOf(def).kind === 'done'"><Check class="size-4 text-[#ffc93a]" :stroke-width="4" /><span class="text-[#ffe066]">Finished</span></template>
                <span v-else-if="statusOf(def).kind === 'locked'" class="text-[var(--g-muted)]">{{ (statusOf(def) as { why: string }).why }}</span>
                <span v-else class="line-clamp-2 max-w-[17rem] text-[var(--g-muted)]">{{ def.good[0] }}</span>
              </span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.tour {
  background:
    radial-gradient(90% 60% at 50% 110%, #4a2f86 0%, transparent 70%),
    linear-gradient(180deg, #120d26, #1d1440 55%, #2b1a57);
}
.stars {
  background-image:
    radial-gradient(1.5px 1.5px at 20% 30%, #fff, transparent),
    radial-gradient(1px 1px at 70% 15%, #cfe0ff, transparent),
    radial-gradient(1.5px 1.5px at 45% 70%, #ffe6f6, transparent),
    radial-gradient(1px 1px at 88% 55%, #fff, transparent),
    radial-gradient(1px 1px at 8% 80%, #fff, transparent);
  background-size: 340px 280px, 220px 260px, 420px 360px, 300px 340px, 260px 220px;
  opacity: 0.55;
}
.crowns {
  background: linear-gradient(180deg, #1b1329, #241a36);
  border: 2px solid #0e0917;
  box-shadow: 0 3px 0 #0e0917, inset 0 2px 0 rgb(0 0 0 / 0.35);
}
.glow { background: radial-gradient(circle, color-mix(in oklab, var(--city) 55%, transparent), transparent 68%); }
.poster { filter: drop-shadow(0 18px 18px rgb(0 0 0 / 0.35)); }
.card { border-radius: 24px; outline-offset: -4px; }
.tour-enter-active { transition: opacity 0.25s ease, transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1); }
.tour-leave-active { transition: opacity 0.18s ease; }
.tour-enter-from { opacity: 0; transform: translateY(24px); }
.tour-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .tour-enter-active { transition: opacity 0.2s ease; }
  .tour-enter-from { transform: none; }
}
</style>

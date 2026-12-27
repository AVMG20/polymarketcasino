<script setup lang="ts">
import '~/assets/css/live-table.css'
import { ChevronRight, DoorOpen, Eye, Hammer, Loader2, MessageCircle, Trophy, Volume2, VolumeX } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { formatCoins } from '#shared/money'
import type { ScoreEntry } from '#shared/tables/protocol'
import type { TableClock, TableFeedItem } from '~/composables/useLiveTable'
import type { TableSlug, ViewName } from '~/utils/live-table/camera'
import type { TableStage } from '~/utils/live-table/stage'
import { GAME_EMBED } from '~/utils/game-embed'

/**
 * A live table: the scene across the whole screen under the game bar, the dealer's line by their head, the controls
 * in a dock at your side of the table, and the chat with the session's score in a drawer that stays shut until you
 * want it. The dock keeps the tallest height it has had, so the table never jumps between betting and playing.
 */
const props = withDefaults(defineProps<{
    slug: TableSlug
    connected: boolean
    clock: TableClock
    /** What the dealer says. */
    say: string
    /** What to do now, in the dock. */
    prompt: string
    /** The prompt is good or bad news. */
    tone?: '' | 'win' | 'lose' | 'turn'
    /** Your decision is on the clock: the last seconds get loud. */
    hurry?: boolean
    focus?: 'table' | 'hero' | 'dealer'
    /** A thud through the table (a bust): bump it to feel it. */
    thud?: number
    watching: number
    seated: boolean
    leaving: boolean
    /** First open seat, for the dock's sit button; null when the table is full. */
    openSeat: number | null
    /** Taking a seat needs the game built; anyone can watch. */
    canSit?: boolean
    /** Seats taken, for the watching panel. */
    players?: number
    feed: TableFeedItem[]
    scoreboard: ScoreEntry[]
    /** You in your seat, and how your session goes. */
    me?: { name: string, image: string | null, net: number, streak: number } | null
    /** Sends a chat line; returns whether it went out. */
    sendChat: (text: string) => boolean
}>(), { tone: '', me: null, focus: 'table', thud: 0, players: 0 })
const emit = defineEmits<{ leave: [], sit: [seat: number], build: [], stage: [stage: TableStage | null], change: [], view: [view: ViewName] }>()

const sound = useTableSound()
sound.ambience()
const embed = inject(GAME_EMBED, null)
const session = useCasinoSession()
const tycoon = useTycoon()
const name = computed(() => findGame(props.slug)?.name ?? 'this table')

// ─── the room fills what the page's bars leave ────────────────────────────────
const anchor = ref<HTMLElement | null>(null)
const dockEl = ref<HTMLElement | null>(null)
const top = ref(56)
/** Height the dock takes off the scene, and the height it holds. */
const covered = ref(150)
const held = ref(0)
/** A phone on its side: the dock stands beside the table instead of under it. */
const beside = ref(false)
let heldFor = ''
let observer: ResizeObserver | null = null

function measure() {
    let y = 0
    // Offsets, not rects: the overlay may still be zooming in.
    for (let el = anchor.value; el; el = el.offsetParent as HTMLElement | null) {
        if (getComputedStyle(el).position === 'fixed') break
        y += el.offsetTop
    }
    top.value = Math.max(0, y)
    beside.value = window.innerHeight < 520 && window.innerWidth > window.innerHeight * 1.2
    const dock = dockEl.value
    if (!dock) return
    if (beside.value) {
        covered.value = 0
        held.value = 0
        heldFor = ''
        return
    }
    const layout = `${props.seated}|${props.connected}|${window.innerWidth}`
    if (layout !== heldFor) {
        heldFor = layout
        held.value = 0
    }
    const inner = dock.firstElementChild as HTMLElement | null
    if (inner && inner.scrollHeight > held.value) held.value = inner.scrollHeight
    const foot = Number.parseFloat(getComputedStyle(dock).paddingBottom) || 0
    covered.value = held.value + foot
}
watch(() => [props.seated, props.connected], () => nextTick(measure))
onMounted(() => {
    measure()
    observer = new ResizeObserver(() => measure())
    if (dockEl.value?.firstElementChild) observer.observe(dockEl.value.firstElementChild)
    window.addEventListener('resize', measure)
})
onBeforeUnmount(() => {
    observer?.disconnect()
    window.removeEventListener('resize', measure)
})

// ─── the drawer ───────────────────────────────────────────────────────────────
const drawer = ref(false)
const read = ref(0)
const lastChatId = computed(() => [...props.feed].reverse().find(item => item.kind === 'chat')?.id ?? 0)
const unread = computed(() => !drawer.value && lastChatId.value > read.value)
watch([drawer, lastChatId], ([open]) => {
    if (open) read.value = lastChatId.value
})
const REACTIONS = ['👏', '😂', '😮', '🍀', '💸'] as const
function react(text: string) {
    if (props.sendChat(text)) sound.play('press')
}

const lens = ref<HTMLElement | null>(null)
watch(() => props.thud, () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    lens.value?.animate([
        { transform: 'translate(0, 0)' }, { transform: 'translate(-3px, 7px)' }, { transform: 'translate(3px, -4px)' }, { transform: 'translate(-1px, 2px)' }, { transform: 'none' }
    ], { duration: 320, easing: 'ease-out' })
})

function sit(seat: number) {
    sound.play('press')
    emit('sit', seat)
}
</script>

<template>
  <GameFrame :slug="slug" wide>
    <template #actions>
      <TableBankroll v-if="embed" class="mr-1 max-sm:hidden" />
      <button v-if="seated" type="button" class="lt-bar-btn" :disabled="leaving" :title="leaving ? 'Standing up after this hand' : 'Leave your seat'" @click="$emit('leave')">
        <DoorOpen class="size-5" :stroke-width="2.5" /><span class="hidden md:inline">{{ leaving ? 'Leaving' : 'Leave' }}</span>
      </button>
      <button type="button" class="lt-bar-btn icon" :title="sound.muted.value ? 'Sound on' : 'Mute'" :aria-label="sound.muted.value ? 'Sound on' : 'Mute'" @click="sound.toggle()">
        <VolumeX v-if="sound.muted.value" class="size-5" :stroke-width="2.5" />
        <Volume2 v-else class="size-5" :stroke-width="2.5" />
      </button>
    </template>

    <div ref="anchor" class="-mt-3 h-0" />
    <div class="lt-table lt-room" :class="[`lt-${slug}`, { beside, chatting: drawer }]" :style="{ top: `${top}px` }">
      <div ref="lens" class="lt-view">
        <LiveTableScene v-slot="scene" :slug="slug" :covered="covered" :focus="focus" @stage="s => $emit('stage', s)" @change="$emit('change')" @view="v => $emit('view', v)">
          <Transition name="lt-say" mode="out-in">
            <p v-if="say" :key="say" class="lt-say" :style="scene.at(scene.view === 'wide' ? 1.15 : -0.72, 5.3, 1.35)">{{ say }}</p>
          </Transition>
          <slot name="felt" v-bind="scene" />
        </LiveTableScene>
      </div>
      <LiveTableHurry :clock="clock" :active="!!hurry" />

      <div class="lt-corner left"><slot name="corner" /></div>
      <div class="lt-corner right">
        <button type="button" class="lt-round" :class="{ on: drawer }" :title="`${watching} at the table`" aria-label="Table chat and score" :aria-expanded="drawer" @click="drawer = !drawer">
          <MessageCircle class="size-5" :stroke-width="2.5" />
          <span v-if="unread" class="dot" />
        </button>
        <span class="lt-watchers"><Eye class="size-3.5" :stroke-width="2.75" />{{ watching }}</span>
      </div>

      <!-- Your side of the table. -->
      <div ref="dockEl" class="lt-dock">
        <div class="lt-dock-in" :style="{ minHeight: held ? `${held}px` : undefined }">
          <div v-if="!connected" class="lt-prompt"><Loader2 class="size-5 animate-spin" /><p class="txt">{{ seated ? 'Back in a moment' : 'Finding the table' }}</p></div>
          <template v-else-if="!seated">
            <div class="lt-watch">
              <div class="min-w-0 flex-1">
                <p class="t">{{ canSit && openSeat !== null ? 'Pull up a chair' : 'You are watching' }}</p>
                <p class="s">
                  <template v-if="!canSit">Build {{ name }} to take a seat.</template>
                  <template v-else-if="openSeat === null">Every seat is taken. One opens when someone leaves.</template>
                  <template v-else>{{ players ? `${players} playing.` : 'The table is all yours.' }} Tap a seat, or take the first free one.</template>
                </p>
              </div>
              <button v-if="!canSit" type="button" class="lb-tile lb-tile-green shrink-0" @click="$emit('build')"><Hammer class="size-5" :stroke-width="2.75" /> BUILD</button>
              <button v-else-if="openSeat !== null" type="button" class="lb-tile lb-tile-green shrink-0" @click="sit(openSeat)">SIT DOWN</button>
            </div>
          </template>
          <template v-else>
            <div class="lt-prompt" :class="tone">
              <LiveTableRing :clock="clock" />
              <div class="you">
                <p class="txt" aria-live="polite">{{ prompt }}</p>
                <div v-if="me" class="lt-me" :title="`${me.name}: what this session won or lost`">
                  <span class="av"><TableAvatar :name="me.name" :image="me.image" :size="30" /></span>
                  <span class="who">
                    <span class="nm">{{ me.name }}</span>
                    <span :key="me.net" class="net" :class="me.net > 0 ? 'up' : me.net < 0 ? 'down' : ''">{{ me.net === 0 ? 'Even' : `${me.net > 0 ? '+' : '−'}${formatCoins(Math.abs(me.net))}` }}</span>
                  </span>
                  <LiveTableStreakMedal v-if="me.streak >= 2" :streak="me.streak" :size="34" class="medal" />
                </div>
              </div>
              <!-- The game bar has no room for it on a phone. -->
              <span v-if="embed && tone !== 'turn'" class="lt-purse" title="Your coins and chips"><CasinoCoinIcon class="size-4" />{{ formatCoins(session.coins.value, session.coins.value >= 100_000) }}<CasinoChipIcon class="ml-1 size-4" />{{ formatCoins(tycoon.chips.value, tycoon.chips.value >= 100_000) }}</span>
              <slot name="tools" />
            </div>
            <div class="lt-controls"><slot name="controls" /></div>
          </template>
        </div>
      </div>

      <!-- The table's chatter and the session's score. -->
      <Transition name="lt-drawer">
        <aside v-if="drawer" class="lt-drawer g-ui">
          <header class="flex items-center gap-2">
            <h2 class="g-title flex-1 text-xl uppercase">At the table</h2>
            <button type="button" class="g-btn g-dark size-11 rounded-full" aria-label="Close" @click="drawer = false"><ChevronRight class="size-5" :stroke-width="3" /></button>
          </header>
          <ol v-if="scoreboard.length" class="g-well shrink-0 space-y-1 rounded-2xl p-1.5">
            <li v-for="(row, i) in scoreboard.slice(0, 6)" :key="row.playerId" class="flex min-h-9 items-center gap-2 rounded-xl px-1.5 text-[13px] font-semibold" :class="[row.seated ? '' : 'opacity-60', i === 0 && row.net > 0 ? 'bg-[#ffc93a]/10' : '']">
              <Trophy v-if="i === 0 && row.net > 0" class="size-4 text-[#ffc93a]" :stroke-width="2.75" />
              <span v-else class="g-num w-4 text-center text-sm text-[var(--g-muted)]">{{ i + 1 }}</span>
              <TableAvatar :name="row.name" :image="row.image" :size="24" />
              <span class="min-w-0 flex-1 truncate">{{ row.name }}</span>
              <LiveTableStreakMedal v-if="row.winStreak >= 2" :streak="row.winStreak" :size="24" />
              <span class="g-num inline-flex items-center gap-1 text-sm" :class="row.net > 0 ? 'text-[#7ee08f]' : 'text-[var(--g-muted)]'">{{ row.net > 0 ? '+' : row.net < 0 ? '−' : '' }}{{ formatCoins(Math.abs(row.net)) }}</span>
            </li>
          </ol>
          <TableFeed class="min-h-0 flex-1" :items="feed" :can-chat="connected" :send="sendChat" />
          <div class="flex gap-1.5">
            <button v-for="r in REACTIONS" :key="r" type="button" class="g-well h-11 flex-1 rounded-xl text-xl" :disabled="!connected" :aria-label="`Send ${r}`" @click="react(r)">{{ r }}</button>
          </div>
        </aside>
      </Transition>
    </div>

    <template #rules>
      <slot name="rules" />
      <p class="text-muted-foreground">
        A live table: up to five players share each round. Bets on the layout are taken when betting closes (from your coins first, then your chips) and held until the hand settles; every win pays chips.
        The first bet starts the clock; skip a round and you keep your seat. If you drop out mid-hand, the clock plays for you (stand or fold) and the hand still settles; if the casino restarts mid-hand, every bet comes back.
      </p>
    </template>
  </GameFrame>
</template>

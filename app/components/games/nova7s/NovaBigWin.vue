<script setup lang="ts">
// The big win: the lights go down round the machine, the amount climbs on a wall
// of LED tubes and the name of the win grows with it. The coins, the bell and the
// tunnel behind it belong to the stage. Tap or Space finishes the count, then closes.
import NovaLed from '~/components/games/nova7s/NovaLed.vue'
import { formatCoins } from '#shared/money'

export interface NovaTier {
    label: string
    mult: number
}

const TIERS: readonly NovaTier[] = [
    { label: 'Big win', mult: 15 },
    { label: 'Mega win', mult: 40 },
    { label: 'Stellar win', mult: 120 },
    { label: 'Supernova', mult: 1000 }
]

const props = defineProps<{ calm: boolean }>()
const emit = defineEmits<{ tier: [index: number], count: [progress: number], finish: [tier: number], tap: [] }>()

const open = ref(false)
const shown = ref(0)
const tier = ref(-1)
const title = ref('')
const note = ref('')
const done = ref(false)
const multiple = computed(() => (bet > 0 ? shown.value / bet : 0))

let target = 0
let bet = 1
let raf = 0
let from = 0
let duration = 1
let auto = false
let closeTimer: ReturnType<typeof setTimeout> | null = null
let finished: (() => void) | null = null

const tierFor = (mult: number) => TIERS.reduce((best, t, i) => (mult >= t.mult ? i : best), -1)

function step(now: number) {
    const p = Math.max(0, Math.min(1, (now - from) / duration))
    // Slow, then faster and faster: the end is where it gets loud.
    shown.value = Math.floor(target * (p < 1 ? 0.04 * p + 0.96 * p ** 2.1 : 1))
    emit('count', p)
    const at = tierFor(shown.value / bet)
    if (at > tier.value) {
        tier.value = at
        title.value = TIERS[at]!.label
        emit('tier', at)
    }
    if (p < 1) raf = requestAnimationFrame(step)
    else finish()
}

function finish() {
    if (done.value) return
    cancelAnimationFrame(raf)
    shown.value = target
    const at = tierFor(target / bet)
    if (at > tier.value) {
        tier.value = at
        title.value = TIERS[at]!.label
        emit('tier', at)
    }
    done.value = true
    emit('finish', tier.value)
    closeTimer = setTimeout(close, auto ? 1900 : 5200)
}

function close() {
    if (!open.value) return
    cancelAnimationFrame(raf)
    if (closeTimer) clearTimeout(closeTimer)
    closeTimer = null
    open.value = false
    finished?.()
    finished = null
}

/** Space or a tap; true when it was used. */
function press(): boolean {
    if (!open.value) return false
    emit('tap')
    if (done.value) close()
    else finish()
    return true
}

function show(options: { amount: number, bet: number, title?: string, note?: string, auto?: boolean, fast?: boolean }): Promise<void> {
    target = options.amount
    bet = options.bet || 1
    const last = tierFor(target / bet)
    title.value = options.title ?? (last < 0 ? 'Win' : TIERS[0]!.label)
    note.value = options.note ?? ''
    auto = !!options.auto
    shown.value = 0
    tier.value = -1
    done.value = false
    open.value = true
    duration = (last < 0 ? 1500 : 2600 + last * 1700) * (options.fast ? 0.55 : 1)
    from = performance.now() + 180
    raf = requestAnimationFrame(step)
    return new Promise(resolve => (finished = resolve))
}

onBeforeUnmount(close)
defineExpose({ show, press, close, open })
</script>

<template>
  <Transition name="bw">
    <div v-if="open" class="bw" :class="[`bw--${tier}`, { 'is-done': done, 'is-calm': props.calm }]" @click="press">
      <div class="bw-body">
        <p :key="title" class="bw-title" :data-text="title">{{ title }}</p>
        <div class="bw-led"><NovaLed :text="formatCoins(shown)" align="center" :glow="1.5" /></div>
        <p class="bw-mult">{{ formatNumber(Math.floor(multiple * 10) / 10) }}× bet<template v-if="note"> · {{ note }}</template></p>
        <span class="sr-only" aria-live="polite">{{ done ? `${title}: ${formatCoins(shown)}` : '' }}</span>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.bw {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  cursor: pointer;
  container-type: size;
  background: radial-gradient(75% 60% at 50% 42%, rgb(20 1 3 / 0.86), rgb(20 1 3 / 0.55) 60%, rgb(20 1 3 / 0.2));
}
.bw-body { display: grid; width: min(94cqw, 980px); justify-items: center; gap: clamp(6px, 2cqh, 20px); padding-bottom: 14cqh; }
.bw-title {
  margin: 0;
  font-family: Audiowide, sans-serif;
  font-size: clamp(38px, min(12cqw, 19cqh), 132px);
  line-height: 1;
  letter-spacing: 0.01em;
  text-align: center;
  text-transform: uppercase;
  color: #fff4dc;
  text-shadow: 0 0 0.05em #ffcf8a, 0 0 0.16em #ff8a1f, 0 0 0.42em #ff4a10, 0 0 1em #d01408;
  animation: bw-in 0.6s cubic-bezier(0.2, 1.7, 0.35, 1);
}
.bw--2 .bw-title, .bw--3 .bw-title { animation: bw-in 0.6s cubic-bezier(0.2, 1.7, 0.35, 1), bw-hum 0.12s steps(2) 0.6s 8; }
.bw--3 .bw-title { color: #fff; text-shadow: 0 0 0.06em #fff, 0 0 0.2em #ffd9a0, 0 0 0.5em #ff7a1c, 0 0 1.2em #ff2a10; }
.bw-led {
  width: min(94cqw, 860px);
  height: clamp(74px, 24cqh, 168px);
  border-radius: 26px;
  background: linear-gradient(180deg, #060102, #1b0405);
  box-shadow: inset 0 4px 20px #000, 0 0 0 3px #1a0204, 0 0 0 7px #d8cfcc, 0 0 0 9px #57433f, 0 0 70px rgb(255 60 20 / 0.45);
}
.bw-mult { margin: 0; font-family: Audiowide, sans-serif; font-size: clamp(16px, 4cqw, 28px); color: #ffc27a; text-shadow: 0 0 12px rgb(255 120 30 / 0.8); }
.is-done .bw-led { animation: bw-slam 0.4s cubic-bezier(0.2, 1.8, 0.4, 1); }
.bw-enter-active { transition: opacity 0.2s; }
.bw-leave-active { transition: opacity 0.3s; }
.bw-enter-from, .bw-leave-to { opacity: 0; }
@keyframes bw-in { 0% { opacity: 0; transform: scale(2.4); } 100% { opacity: 1; transform: none; } }
@keyframes bw-hum { 0% { opacity: 1; } 100% { opacity: 0.72; } }
@keyframes bw-slam { 0% { transform: scale(1.12); } 100% { transform: none; } }
.is-calm :is(.bw-title, .bw-led) { animation: none !important; }
</style>

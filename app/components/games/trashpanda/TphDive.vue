<script setup lang="ts">
// Dumpster Dive pick game. The server already decided what comes out of each
// pick (`dive.picks`, in order); whichever can the player clicks shows the
// next one. Autoplay and "Pick for me" choose cans on a timer.
import { ArrowRightIcon, HandIcon, PauseIcon } from 'lucide-vue-next'
import type { TphDive, TphDiveItem } from '#shared/slots/trashpanda'
import { DIVE_BINS } from '#shared/slots/trashpanda'
import type { TphSoundEvent } from '~/utils/slots/trashpanda-synth'
import InkPic from '~/components/games/ink/InkPic.vue'

const props = defineProps<{
    dive: TphDive
    bet: number
    /** What the dive pays; below `dive.total` only when the max win cuts it. */
    payout: number
    auto: boolean
    turbo: boolean
    play: (event: TphSoundEvent, intensity?: number) => void
}>()

const emit = defineEmits<{ done: [], shake: [], pot: [pot: number] }>()

interface Can {
    item: TphDiveItem | null
    state: 'closed' | 'opening' | 'open' | 'leftover'
    ateDonut: boolean
}

const cans = ref<Can[]>(Array.from({ length: DIVE_BINS }, () => ({ item: null, state: 'closed', ateDonut: false })))
const pickIndex = ref(0)
const pot = ref(0)
const potPulse = ref(0)
const shield = ref(false)
const keyFound = ref(false)
const finished = ref(false)
const summary = ref(false)
const busy = ref(false)
const autoPick = ref(props.auto)
/** Space / skip while already auto-picking: pick faster. */
const fast = ref(false)
const note = ref('Pick a trash can. Find cash, dodge the guard dogs.')
const noteTone = ref<'idle' | 'good' | 'bad'>('idle')
let destroyed = false
let autoTimer: ReturnType<typeof setTimeout> | null = null

const itemArt = (item: TphDiveItem) => (item.kind === 'cash' ? (item.value >= 25 ? 'bag' : item.value >= 5 ? 'cash' : 'coins') : item.kind)

function itemLabel(item: TphDiveItem, ateDonut = false): string {
    if (ateDonut) return 'Ate your donut'
    switch (item.kind) {
        case 'cash': return formatNumber(item.value * props.bet)
        case 'double': return 'Double!'
        case 'donut': return 'Donut'
        case 'key': return 'Golden key'
        case 'dog': return 'Guard dog'
    }
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms * (props.turbo ? 0.75 : 1) * (fast.value ? 0.4 : 1)))

function cashTier(value: number) {
    return value >= 50 ? 4 : value >= 25 ? 3 : value >= 10 ? 2 : value >= 5 ? 1 : 0
}

async function open(index: number) {
    const can = cans.value[index]
    if (!can || can.state !== 'closed' || busy.value || finished.value || destroyed) return
    const pick = props.dive.picks[pickIndex.value]
    if (!pick) return
    busy.value = true
    pickIndex.value++
    can.state = 'opening'
    props.play('lid-rattle')
    await wait(260)
    if (destroyed) return
    can.item = pick.item
    can.ateDonut = pick.ateDonut
    can.state = 'open'
    props.play('bin-open')
    await wait(140)

    const item = pick.item
    if (item.kind === 'cash') {
        props.play('cash', cashTier(item.value))
        note.value = `${formatNumber(item.value * props.bet)} in the trash!`
        noteTone.value = 'good'
    } else if (item.kind === 'double') {
        props.play('double')
        note.value = 'Double! The haul is doubled'
        noteTone.value = 'good'
    } else if (item.kind === 'donut') {
        props.play('donut')
        note.value = 'A donut. The next dog eats it instead of you'
        noteTone.value = 'good'
    } else if (item.kind === 'key') {
        props.play('key')
        note.value = `Golden key! Night Heist free spins after the dive`
        noteTone.value = 'good'
        keyFound.value = true
    } else if (pick.ateDonut) {
        props.play('dog-eat')
        note.value = 'The guard dog ate your donut. Keep digging'
        noteTone.value = 'idle'
    } else {
        props.play('dog-bark')
        emit('shake')
        note.value = 'Busted! The guard dog chased you off'
        noteTone.value = 'bad'
    }
    if (pick.pot !== pot.value) emit('pot', pick.pot)
    pot.value = pick.pot
    potPulse.value++
    shield.value = pick.shield

    const last = pickIndex.value >= props.dive.picks.length
    if (last) {
        if (item.kind !== 'dog') {
            note.value = 'Only dogs left. Clean getaway!'
            noteTone.value = 'good'
        }
        await finish()
    }
    busy.value = false
    scheduleAuto()
}

async function finish() {
    finished.value = true
    stopAuto()
    await wait(900)
    if (destroyed) return
    // Show what the other cans held.
    const left = [...props.dive.leftovers]
    for (const can of cans.value) {
        if (can.state !== 'closed') continue
        const item = left.shift()
        if (!item) break
        can.item = item
        can.state = 'leftover'
    }
    await wait(1300)
    if (destroyed) return
    summary.value = true
    props.play('dive-end')
    await wait(props.auto ? 1600 : 2600)
    if (!destroyed) emit('done')
}

function stopAuto() {
    if (autoTimer) clearTimeout(autoTimer)
    autoTimer = null
}

function scheduleAuto() {
    stopAuto()
    if (!autoPick.value || finished.value || destroyed) return
    autoTimer = setTimeout(() => {
        const closed = cans.value.map((c, i) => (c.state === 'closed' ? i : -1)).filter(i => i >= 0)
        // Cosmetic: which can gets opened doesn't change what comes out.
        const i = closed[Math.floor(Math.random() * closed.length)]
        if (i !== undefined) void open(i)
    }, (props.turbo ? 560 : 750) * (fast.value ? 0.4 : 1))
}

function toggleAuto() {
    autoPick.value = !autoPick.value
    props.play('click')
    if (autoPick.value) scheduleAuto()
    else stopAuto()
}

/** Skip button / Space: finish picking on autopilot, fast. */
function hurry() {
    if (summary.value) {
        emit('done')
        return
    }
    if (!autoPick.value) {
        toggleAuto()
        return
    }
    // Hammering the button must not push the next pick back.
    if (fast.value) return
    fast.value = true
    if (!busy.value) scheduleAuto()
}

defineExpose({ hurry })

onMounted(() => {
    scheduleAuto()
})

onBeforeUnmount(() => {
    destroyed = true
    stopAuto()
})
</script>

<template>
  <div class="dive">
    <div class="dive-head">
      <p class="dive-pot"><span>Haul</span><strong :key="potPulse">{{ formatNumber(pot * bet) }}</strong></p>
      <span class="dive-perk" :class="{ 'is-on': shield }" title="Donut: the next dog eats it"><InkPic game="trashpanda" name="donut" size="var(--perk)" /></span>
      <span class="dive-perk" :class="{ 'is-on': keyFound }" title="Golden key: free spins after the dive"><InkPic game="trashpanda" name="key" size="var(--perk)" /></span>
    </div>

    <div class="dive-grid">
      <button v-for="(can, i) in cans" :key="i" type="button" class="can" :class="[`is-${can.state}`, can.item ? `has-${can.item.kind}` : '']" :disabled="can.state !== 'closed' || finished || busy" :aria-label="can.item ? itemLabel(can.item, can.ateDonut) : `Trash can ${i + 1}`" @click="open(i)">
        <InkPic v-if="!can.item" game="trashpanda" name="can-closed" size="var(--can)" class="can-pic" />
        <template v-else>
          <InkPic game="trashpanda" :name="itemArt(can.item)" size="var(--can)" class="can-pic can-item" />
          <span class="can-label">{{ itemLabel(can.item, can.ateDonut) }}</span>
        </template>
      </button>
    </div>

    <div class="dive-foot">
      <p :class="`is-${noteTone}`" role="status">{{ note }}</p>
      <button v-if="!finished" type="button" class="dive-key" :class="{ 'is-on': autoPick }" @click="toggleAuto"><component :is="autoPick ? PauseIcon : HandIcon" class="size-4" />{{ autoPick ? 'Picking…' : 'Pick for me' }}</button>
    </div>

    <Transition name="dive-pop">
      <div v-if="summary" class="dive-end">
        <p>{{ dive.cleared ? 'Clean getaway' : 'Dive over' }}</p>
        <strong>{{ formatNumber(payout) }}</strong>
        <p v-if="dive.keyFound" class="is-key">And the golden key opens a Night Heist</p>
        <button type="button" class="dive-key is-on" @click="emit('done')">Continue<ArrowRightIcon class="size-5" /></button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.dive { --can: min(23cqw, 24cqh); --perk: clamp(26px, 6.4cqw, 44px); position: absolute; inset: 0; display: flex; flex-direction: column; gap: 1.4cqh; padding: 1.8cqw; background: #17303b; }
.dive-head { display: flex; align-items: center; gap: 1.4cqw; }
.dive-pot { display: flex; flex: 1; align-items: baseline; gap: 9px; font-size: clamp(13px, 2.6cqw, 17px); font-weight: 600; color: var(--soft); }
.dive-pot strong { font: clamp(23px, 6cqw, 40px)/1.05 var(--loud); color: #ffd257; paint-order: stroke; -webkit-text-stroke: 6px var(--ink); transform-origin: 0 60%; animation: dive-pot 0.4s cubic-bezier(0.2, 1.8, 0.4, 1); }
.dive-perk { display: grid; padding: 2px; place-items: center; border: 3px solid var(--ink); border-radius: 50%; background: var(--well); filter: grayscale(1) brightness(0.55); transition: filter 0.3s, background 0.3s; }
.dive-perk.is-on { background: #ffc531; filter: none; }

.dive-grid { display: grid; flex: 1; min-height: 0; grid-template: repeat(3, minmax(0, 1fr)) / repeat(4, minmax(0, 1fr)); gap: 1.1cqw; }
.can { position: relative; display: grid; min-height: 0; place-items: center; border-radius: 12px; background: #244855; transition: background 0.2s; }
.can:nth-child(8n + 2), .can:nth-child(8n + 4), .can:nth-child(8n + 5), .can:nth-child(8n + 7) { background: #1f3e4a; }
.can-pic { transition: transform 0.18s cubic-bezier(0.2, 1.6, 0.4, 1); }
.can:not(:disabled) { cursor: pointer; }
.can:not(:disabled):hover { background: #356a7a; }
.can:not(:disabled):hover .can-pic { transform: translateY(-4%) rotate(-5deg) scale(1.08); }
.can:focus-visible, .dive-key:focus-visible { outline: 3px solid #fff6e3; outline-offset: 2px; }
.can.is-opening .can-pic { animation: dive-rattle 0.26s linear; }
.can.is-open .can-item { animation: dive-reveal 0.45s cubic-bezier(0.2, 1.8, 0.4, 1); }
.can.is-leftover { filter: grayscale(0.6) brightness(0.55); }
.can.is-leftover .can-pic { transform: scale(0.8); }
.can.is-open.has-dog { background: #8a2636; }
.can.is-open.has-key, .can.is-open.has-double { background: #67408f; }
.can.is-open.has-cash { background: #9a6a1c; }
.can.is-open.has-donut { background: #8f3f68; }
.can-label { position: absolute; bottom: 2%; left: 50%; max-width: 104%; overflow: hidden; translate: -50% 0; font: clamp(12px, 3.3cqw, 23px)/1.2 var(--loud); text-overflow: ellipsis; white-space: nowrap; color: #fff6e3; paint-order: stroke; -webkit-text-stroke: 5px var(--ink); }
.has-cash .can-label { color: #ffd257; }

.dive-foot { display: flex; min-height: 40px; align-items: center; justify-content: space-between; gap: 10px; }
.dive-foot p { flex: 1; min-width: 0; font-size: clamp(12.5px, 2.7cqw, 17px); font-weight: 600; line-height: 1.25; text-wrap: balance; }
.dive-foot .is-good { color: #ffd257; }
.dive-foot .is-bad { color: #ffa79a; }
.dive-key { display: inline-flex; min-height: 40px; align-items: center; gap: 6px; padding: 0 14px; border: 3.5px solid var(--ink); border-radius: 12px; background: var(--tool); box-shadow: inset -3px -4px 0 rgb(0 0 0 / 0.26), inset 3px 3px 0 rgb(255 255 255 / 0.3); font: 15px var(--loud); white-space: nowrap; color: #fff6e3; }
.dive-key.is-on { background: #ffc531; box-shadow: inset -3px -4px 0 #d98a1c, inset 3px 3px 0 #ffe88f; color: var(--ink); }

.dive-end { position: absolute; inset: 0; z-index: 1; display: grid; align-content: center; justify-items: center; gap: 1.6cqh; padding: 16px; background: rgb(11 26 34 / 0.92); text-align: center; }
.dive-end p { font: clamp(20px, 5cqw, 34px)/1.1 var(--loud); color: #9dffb8; paint-order: stroke; -webkit-text-stroke: 6px var(--ink); }
.dive-end .is-key { font-size: clamp(15px, 3.4cqw, 22px); color: #e2b8ff; }
.dive-end strong { font: clamp(46px, 14cqw, 96px)/1.05 var(--loud); color: #ffd257; paint-order: stroke; -webkit-text-stroke: 12px var(--ink); }
.dive-end button { min-height: 46px; margin-top: 6px; padding: 0 20px; font-size: 18px; }

.dive-pop-enter-active { transition: opacity 0.25s, transform 0.35s cubic-bezier(0.2, 1.5, 0.4, 1); }
.dive-pop-enter-from { opacity: 0; transform: scale(0.85); }
@keyframes dive-pot { from { transform: scale(1.3); } }
@keyframes dive-rattle {
  20% { transform: rotate(-8deg) translateY(-3%); }
  40% { transform: rotate(7deg); }
  60% { transform: rotate(-6deg) translateY(-4%); }
  80% { transform: rotate(5deg); }
}
@keyframes dive-reveal { from { opacity: 0; transform: scale(0.2) translateY(30%); } }
@media (prefers-reduced-motion: reduce) {
  .can-pic, .dive-pot strong { animation: none !important; }
}
</style>

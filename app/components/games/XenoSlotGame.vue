<script setup lang="ts">
// Xeno Slot: a 1950s creature feature on a farm. One full-bleed Pixi scene (app/utils/slots/xenoslot-stage.ts) with its desk
// under it. This component runs the round: it plays the server's result on the stage and settles once everything was shown.
import '@fontsource/bangers/400.css'
import { LoaderCircleIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { costFor } from '#shared/money'
import { XS_BUY_COST, XS_COLS, XS_LINES, type XenoSlotResult, type XsLineWin, type XsSymbol } from '#shared/slots/xenoslot'
import XenoBuy from '~/components/games/xenoslot/XenoBuy.vue'
import XenoConsole from '~/components/games/xenoslot/XenoConsole.vue'
import XenoInfo from '~/components/games/xenoslot/XenoInfo.vue'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { XENO_BAR_THEME } from '~/utils/slots/slot-themes'
import { turboPace } from '~/utils/slots/turbo-pace'
import type { XenoShow } from '~/utils/slots/xenoslot-show'
import type { XenoStage } from '~/utils/slots/xenoslot-stage'

const info = findGame('xenoslot')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<XenoSlotResult>('xenoslot')
const sound = useXenoSlotSound()
const { soundOn, volume, musicVolume } = sound
const autoplay = useSlotAutoplay()

const embed = inject(GAME_EMBED, null)
const topBar = useTopBar()
/** The scene fills what the page's header leaves. */
const headroom = computed(() => (embed ? '3.5rem' : topBar.height.value))

// --- round state --------------------------------------------------------------------
type Phase = 'loading' | 'idle' | 'spinning' | 'showing'
const phase = ref<Phase>('loading')
const failed = ref(false)
const win = ref(0)
const winPop = ref(0)
const poor = ref(0)
const turbo = ref(readFlag('xenoslot-turbo'))
const showInfo = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const mode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})
const buyPrice = computed(() => costFor(bet.value, XS_BUY_COST))

const TIPS = [
    '3 cows in a beam start the raid',
    'Only cows the ship takes pay',
    'Goo barrels make every cow around them bigger',
    'Xeno counts as anything',
    'The vegetables are watching',
    'Two crop circles take the herd twice'
]
let tip = Math.floor(Math.random() * TIPS.length)
let tipTimer: ReturnType<typeof setInterval> | null = null
const idleTip = () => stage?.say(TIPS[tip++ % TIPS.length]!)

function readFlag(name: string) {
    try {
        return import.meta.client && localStorage.getItem(name) === 'true'
    } catch {
        return false
    }
}
function toggleTurbo() {
    turbo.value = !turbo.value
    sound.play('click')
    calm()
    try {
        localStorage.setItem('xenoslot-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}

function setBet(value: number) {
    if (busy.value) return
    const next = Math.max(info.minBet, Math.min(info.maxBet, Math.floor(value) || info.minBet))
    if (next === bet.value) return
    sound.play('bet', next > bet.value ? 1 : 0)
    bet.value = next
}

// --- the scene ---------------------------------------------------------------------------------
const canvasEl = ref<HTMLElement>()
const deskEl = ref<{ $el: HTMLElement, closeMixer: () => void }>()
let app: import('pixi.js').Application | null = null
let stage: XenoStage | null = null
let show: XenoShow | null = null
let observer: ResizeObserver | null = null
let destroyed = false
/** Something to look at before the first spin. */
let lastGrid: XsSymbol[][] = [['king', 'ten', 'bell'], ['ace', 'diamond', 'jack'], ['queen', 'wild', 'seven'], ['jack', 'bonus', 'ace'], ['ten', 'king', 'queen']]
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const amount = (multiple: number) => formatNumber(multiple * bet.value < 1000 ? multiple * bet.value : Math.floor(multiple * bet.value))
const timing = turboPace(() => turbo.value, calm)
/** Back to the player's own speed after a hurried part. */
function calm() {
    if (stage) stage.clock.rate = timing.rate()
}
function hurry() {
    if (!stage) return
    if (show?.running) {
        calm()
        show.tap()
    } else stage.clock.rate = 6
}

async function build() {
    try {
        const [P, { XenoArt }, { XenoStage: Stage }, { XenoShow: Show }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/xenoslot-art'),
            import('~/utils/slots/xenoslot-stage'),
            import('~/utils/slots/xenoslot-show'),
            document.fonts.load('24px "Bangers"').catch(() => {})
        ])
        const art = await XenoArt.load(P)
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        const place = stage = new Stage(app, art, { sound: (name, k, pan) => sound.play(name, k, pan), amount }, quiet)
        await place.fetch('dusk', size.width, size.height - deskHeight())
        if (destroyed) return
        canvasEl.value.appendChild(app.canvas)
        calm()
        show = new Show(place, { total: total => countTo(Math.min(cap, total * bet.value)), amount, calm, heat: sound.setHeat })
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (deskEl.value) observer.observe(deskEl.value.$el)
        resize()
        place.rest(lastGrid)
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0) idleTip()
        }, 6500)
        // The night is ready before anyone needs it.
        void place.fetch('night').catch(() => {})
    } catch (error) {
        console.error(error)
        failed.value = true
    }
}

/** What the desk covers, without the top of the big button. */
const deskHeight = () => deskEl.value?.$el.offsetHeight ?? 110

function resize() {
    if (!app || !stage || !canvasEl.value) return
    const { clientWidth: width, clientHeight: height } = canvasEl.value
    if (!width || !height) return
    app.renderer.resize(width, height)
    stage.resize(width, height, deskHeight())
}

// --- the meter -------------------------------------------------------------------------------------
const meter = {}
/** What the round pays: the meter never shows more. */
let cap = 0
function countTo(to: number, ms = 420) {
    const from = win.value
    if (to > from) winPop.value++
    void stage!.clock.tween(ms, k => (win.value = from + (to - from) * k), undefined, 0, meter)
}

// --- the round --------------------------------------------------------------------------------------
async function spin(buy = false) {
    if (phase.value !== 'idle' || !stage || !show || destroyed) return
    sound.unlock()
    cycle = null
    deskEl.value?.closeMixer()
    const cost = buy ? buyPrice.value : bet.value
    if (balance.value < cost) {
        poor.value++
        sound.play('broke')
        stage.say('Not enough coins and chips for this bet')
        stage.ship.feel('wow', 1200)
        autoplay.stop()
        return
    }
    const before = balance.value
    let started = false
    calm()
    const at = performance.now()
    const data = await requestSpin(cost, buy ? { buy } : undefined, () => {
        started = true
        phase.value = 'spinning'
        setBalance(before - cost)
        stage!.clock.cancel(meter)
        win.value = 0
        show!.reset()
        stage!.say('')
        stage!.spin()
    })
    if (destroyed || !stage) return
    if (!data) {
        if (started) {
            setBalance(before)
            await show.land(lastGrid, false)
        }
        autoplay.stop()
        stage.say(errorMsg.value || 'The spin did not go through')
        phase.value = 'idle'
        return
    }
    // The reels always turn for a moment, however fast the server is.
    const least = turbo.value ? 190 : 420
    const spent = performance.now() - at
    if (spent < least) await stage.clock.wait((least - spent) * stage.clock.rate)

    const result = data.gameData
    cap = data.payout
    try {
        await present(result, data.payout)
    } catch (error) {
        console.error(error)
        autoplay.stop()
        // Whatever broke, the next spin starts at a barn that is right.
        if (!destroyed) stage.reset(result.grid)
        sound.setMusic('farm')
        sound.duck(1)
    }
    if (destroyed) return
    calm()
    stage.clock.cancel(meter)
    win.value = data.payout
    setBalance(data.balance)
    phase.value = 'idle'
    isSpinning.value = false
    if (data.payout > 0) stage.say(`You won ${formatNumber(data.payout)}`)
    else idleTip()
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: result.bonus !== null }, balance.value, bet.value)
    if (again) {
        await stage.clock.wait(turbo.value ? 110 : data.payout > 0 ? 420 : 220)
        if (autoplay.active && !destroyed) void spin()
    } else if (result.lines.length && !result.bonus) void showLines(result.lines)
}

async function present(result: XenoSlotResult, payout: number) {
    const s = stage!
    const shown = show!
    lastGrid = result.grid
    await shown.land(result.grid, !result.buy)
    phase.value = 'showing'
    calm()
    const fast = turbo.value || autoplay.active
    if (result.lines.length) {
        await shown.lines(result.lines, fast)
        const base = Math.min(payout, result.baseWin * bet.value)
        await celebrate(base, result.baseWin)
    }
    const { bonus } = result
    if (!bonus) return
    autoplay.bonusHit()
    await timing.moment(async () => {
        const before = Math.min(payout, result.baseWin * bet.value)
        sound.duck(0.25)
        await shown.bonus(bonus, result.bonusCells, () => {
            sound.setMusic('raid')
            sound.duck(1, 0.6)
        })
        calm()
        const won = payout - before
        if (won / bet.value >= 10) await celebrate(won, won / bet.value)
        else await shown.sum(won / bet.value)
        s.clock.cancel(meter)
        win.value = payout
        sound.duck(0.3)
        await shown.home(result.grid, () => {
            sound.setMusic('farm')
            sound.duck(1, 0.9)
        })
    })
}

async function celebrate(value: number, multiple: number) {
    await timing.moment(async () => {
        sound.duck(0.3)
        await show!.celebrate(value, multiple, format, autoplay.active)
        sound.duck(1, 0.6)
    })
}

/** Between spins the winning lines take turns, until the next spin. */
let cycle: object | null = null
async function showLines(lines: readonly XsLineWin[]) {
    const token = cycle = {}
    const order = lines.toSorted((a, b) => b.win - a.win)
    const NAMES: Record<string, string> = { ten: 'peas', jack: 'tomatoes', queen: 'corn', king: 'pumpkins', ace: 'eggplants', bell: 'cowbells', seven: 'ray guns', diamond: 'brains', wild: 'Xenos' }
    await stage!.clock.wait(900)
    for (let i = 0; cycle === token && !destroyed && stage && show; i++) {
        const line = order[i % order.length]!
        stage.say(`Line ${line.line + 1} of ${XS_LINES}: ${Math.min(line.count, XS_COLS)} ${NAMES[line.symbol]}, ${amount(line.win)}`)
        if (i < order.length) sound.play('line', i)
        await show.line(line)
        await stage.clock.wait(1500)
        // One line does not need to say it twice.
        if (order.length === 1 && i > 1) return
    }
}

/** The big count-up: every digit while it fits, else short. */
function format(value: number) {
    const full = formatNumber(Math.floor(value), false)
    return full.length <= 10 ? full : formatNumber(value)
}

// --- controls ----------------------------------------------------------------------------------------------
function press() {
    sound.unlock()
    if (autoplay.active) {
        autoplay.stop()
        sound.play('click')
        return
    }
    if (phase.value === 'idle') void spin()
    else if (phase.value !== 'loading') hurry()
}
function openAuto() {
    sound.unlock()
    sound.play('click')
    if (autoplay.active) autoplay.stop()
    else if (phase.value === 'idle') showAuto.value = true
}
function startAuto(settings: SlotAutoSettings) {
    autoplay.start(settings, balance.value)
    if (phase.value === 'idle') void spin()
}
function openBuy() {
    if (busy.value) return
    sound.unlock()
    sound.play('click')
    showBuy.value = true
}

function onKey(event: KeyboardEvent) {
    if (event.code !== 'Space' || showInfo.value || showAuto.value || showBuy.value) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return
    // A focused button would click as well.
    event.preventDefault()
    if (event.type === 'keydown' && !event.repeat) {
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        press()
    }
}
function spot(event: PointerEvent) {
    const rect = canvasEl.value?.getBoundingClientRect()
    return rect ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : null
}
function onScene(event: PointerEvent) {
    if (phase.value === 'showing' || phase.value === 'spinning') return hurry()
    const at = spot(event)
    if (!at || !stage || phase.value !== 'idle') return
    sound.unlock()
    stage.point(at.x, at.y)
    stage.poke(at.x, at.y)
}
/** They all keep an eye on you. */
function onMove(event: PointerEvent) {
    const at = spot(event)
    if (at) stage?.point(at.x, at.y)
}

onMounted(() => {
    sound.start()
    void build()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
})
onBeforeUnmount(() => {
    destroyed = true
    cycle = null
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('keyup', onKey)
    if (tipTimer) clearInterval(tipTimer)
    observer?.disconnect()
    sound.stop()
    const art = stage?.art
    safeDestroy(() => stage?.destroy())
    safeDestroy(() => app?.destroy({ removeView: true }, { children: true }))
    safeDestroy(() => art?.destroy())
    stage = app = show = null
})
</script>

<template>
  <div class="xeno" :style="{ '--headroom': headroom }">
    <h1 class="sr-only">{{ info.name }}</h1>
    <div ref="canvasEl" class="xeno-scene" @pointerdown="onScene" @pointermove="onMove" />

    <div v-if="phase === 'loading'" class="xeno-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Something is moving in the corn…</p></template>
    </div>

    <XenoConsole
      ref="deskEl" v-model:sound-on="soundOn" v-model:volume="volume" v-model:music-volume="musicVolume"
      :bet="bet" :min-bet="info.minBet" :max-bet="info.maxBet" :balance="balance" :win="win" :pop="winPop" :poor="poor" :busy="busy" :loading="phase === 'loading'" :mode="mode" :auto-left="autoplay.left" :turbo="turbo" :buy-price="buyPrice"
      @press="press" @auto="openAuto" @turbo="toggleTurbo" @info="sound.play('click'), showInfo = true" @buy="openBuy" @bet="setBet" @unlock="sound.unlock()"
    />

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="XENO_BAR_THEME" :spin-cost="bet" :balance="balance" @start="startAuto" />
    <XenoBuy v-model:open="showBuy" :price="buyPrice" :bet="bet" :balance="balance" @buy="spin(true)" />
    <XenoInfo v-model:open="showInfo" :bet="bet" />
  </div>
</template>

<style scoped>
.xeno {
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 300px;
  overflow: hidden;
  background: linear-gradient(#3a1678, #b52c6c 60%, #ff8a3c);
  color: #fff1d2;
  font-family: 'Bricolage Grotesque', system-ui, sans-serif;
  user-select: none;
}
.xeno-scene { position: absolute; inset: 0; touch-action: manipulation; }
.xeno-scene :deep(canvas) { display: block; }
.xeno-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 24px; font: 26px/1.3 'Bangers', sans-serif; letter-spacing: 0.03em; text-align: center; }
</style>

<script setup lang="ts">
// Aether Gates: a full-bleed rendered Pixi scene (app/utils/slots/aethergates-stage.ts) with its altar under it. This component
// runs the round: it plays the server's result on the stage and settles once everything has been shown.
import '@fontsource/marko-one'
import { findGame } from '#shared/games/registry'
import { AETHER_PAY_SYMBOLS, aetherStake, AG_COLS, AG_FREE_SPINS, AG_FREE_SPINS_SUPER, AG_ROWS, type AetherFeature, type AetherGatesResult, type AetherSymbol, type MultDrop } from '#shared/slots/aethergates'
import AgBuy from '~/components/games/aethergates/AgBuy.vue'
import AgConsole from '~/components/games/aethergates/AgConsole.vue'
import AgInfo from '~/components/games/aethergates/AgInfo.vue'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import { AG_FONT } from '~/utils/slots/aethergates-art'
import type { AgShow } from '~/utils/slots/aethergates-show'
import type { AgStage } from '~/utils/slots/aethergates-stage'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { AETHER_BAR_THEME } from '~/utils/slots/slot-themes'
import { turboPace } from '~/utils/slots/turbo-pace'

const info = findGame('aethergates')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<AetherGatesResult>('aethergates')
const sound = useAethergatesSound()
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
const progress = ref(0)
const win = ref(0)
const winPop = ref(0)
const poor = ref(0)
const turbo = ref(readFlag('aethergates-turbo'))
/** Every spin costs more, gates land about twice as often. */
const ante = ref(false)
const storm = ref(false)
const showInfo = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const spinCost = computed(() => aetherStake(bet.value, ante.value ? 'bonusChance' : null))
const mode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})

const TIPS = [
    '8 of a kind pay, wherever they are',
    'Every win hatches the storm eggs',
    'The seal multiplies all you win',
    '3 gates open the free spins',
    '4 gates open the super spins',
    'In the storm the seal never resets'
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
        localStorage.setItem('aethergates-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}
function toggleAnte() {
    if (busy.value) return
    ante.value = !ante.value
    sound.unlock()
    sound.play('egg', ante.value ? 2 : 0)
    stage?.owl.feel(ante.value ? 'joy' : 'watch', 900)
    if (ante.value) stage?.owl.blaze(0.8)
    stage?.say(ante.value ? 'Gates land about twice as often' : 'Bonus chance is off')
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
const deckEl = ref<{ $el: HTMLElement, closeMixer: () => void }>()
let app: import('pixi.js').Application | null = null
let stage: AgStage | null = null
let show: AgShow | null = null
let observer: ResizeObserver | null = null
let destroyed = false
let lastGrid: AetherSymbol[][] = Array.from({ length: AG_COLS }, (_, col) => Array.from({ length: AG_ROWS }, (_, row) => AETHER_PAY_SYMBOLS[(col * 3 + row * 5) % 8]!))
let lastMults: MultDrop[] = [{ col: 4, row: 1, value: 10 }]
lastGrid[4]![1] = 'multiplier'
lastGrid[1]![2] = 'scatter'
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const amount = (multiple: number) => formatNumber(multiple * bet.value < 1000 ? multiple * bet.value : Math.floor(multiple * bet.value))
const timing = turboPace(() => turbo.value, calm)
/** Back to normal speed after a hurried part. */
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
        const [P, { AgArt }, { AgStage: Stage }, { AgShow: Show }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/aethergates-art'),
            import('~/utils/slots/aethergates-stage'),
            import('~/utils/slots/aethergates-show'),
            document.fonts.load(`24px "${AG_FONT}"`).catch(() => {})
        ])
        const art = await AgArt.load(P, done => (progress.value = done))
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        const place = stage = new Stage(app, art, { sound: (name, k, pan) => sound.play(name, k, pan) }, quiet)
        await place.fetch('day', size.width, size.height - deckHeight())
        if (destroyed) return
        canvasEl.value.appendChild(app.canvas)
        calm()
        show = new Show(place, { total: total => countTo(total * bet.value), amount, calm, heat: sound.setHeat })
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (deckEl.value) observer.observe(deckEl.value.$el)
        resize()
        place.setMeter(0)
        place.rest(lastGrid, lastMults)
        // It wakes up when you come in.
        place.owl.settle('calm')
        void place.owl.spread(place.wingsAt, 1200)
        place.idle = true
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0) idleTip()
        }, 6000)
        // The storm is ready before anyone needs it.
        void place.fetch('storm').catch(() => {})
    } catch (error) {
        console.error(error)
        failed.value = true
    }
}

/** What the altar covers of the scene. */
const deckHeight = () => (deckEl.value?.$el.offsetHeight ?? 128)

function resize() {
    if (!app || !stage || !canvasEl.value) return
    const { clientWidth: width, clientHeight: height } = canvasEl.value
    if (!width || !height) return
    app.renderer.resize(width, height)
    stage.resize(width, height, deckHeight())
}

// --- the meter -------------------------------------------------------------------------------------
const meter = {}
function countTo(to: number, ms = 380) {
    const from = win.value
    if (to > from) winPop.value++
    void stage!.clock.tween(ms, k => (win.value = from + (to - from) * k), undefined, 0, meter)
}

// --- the round --------------------------------------------------------------------------------------
async function spin(buy?: 'buyFreeSpins' | 'superBonus') {
    if (phase.value !== 'idle' || !stage || destroyed) return
    sound.unlock()
    deckEl.value?.closeMixer()
    const feature: AetherFeature | null = buy ?? (ante.value ? 'bonusChance' : null)
    const cost = aetherStake(bet.value, feature)
    if (balance.value < cost) {
        poor.value++
        sound.play('broke')
        stage.say('Not enough coins and chips for this bet')
        stage.owl.feel('wow', 1200)
        autoplay.stop()
        return
    }
    const before = balance.value
    let swept: Promise<void> | null = null
    calm()
    const data = await requestSpin(cost, feature ? { feature } : undefined, () => {
        phase.value = 'spinning'
        setBalance(before - cost)
        stage!.idle = false
        stage!.clock.cancel(meter)
        win.value = 0
        show!.reset()
        sound.setHeat(0)
        stage!.say('')
        stage!.owl.flap(0.5, 420)
        swept = stage!.sweep()
    })
    if (destroyed || !stage) return
    if (swept) await swept
    if (!data) {
        if (swept) {
            setBalance(before)
            await stage.deal(lastGrid, lastMults, () => 0, () => {})
        }
        autoplay.stop()
        stage.say(errorMsg.value || 'The spin did not go through')
        stage.idle = true
        phase.value = 'idle'
        return
    }

    try {
        await present(data.gameData, data.payout)
    } catch (error) {
        console.error(error)
        autoplay.stop()
        // Whatever broke, the next spin starts from a board that is right.
        storm.value = false
        if (!destroyed) stage.calm(lastGrid, lastMults)
    }
    if (destroyed) return
    calm()
    stage.clock.cancel(meter)
    win.value = data.payout
    setBalance(data.balance)
    stage.idle = true
    phase.value = 'idle'
    isSpinning.value = false
    if (data.payout > 0) stage.say(`You won ${formatNumber(data.payout)}`)
    else idleTip()
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: data.gameData.bonusTriggered }, balance.value, spinCost.value)
    if (again) {
        await stage.clock.wait(turbo.value ? 120 : data.payout > 0 ? 480 : 240)
        if (autoplay.active && !destroyed) void spin()
    }
}

async function present(result: AetherGatesResult, payout: number) {
    const s = stage!
    const { base, bonus } = result
    lastGrid = base.restGrid
    lastMults = base.restMults
    const fast = turbo.value || autoplay.active
    await show!.land(result.grid, result.gridMults, !turbo.value && (!result.feature || result.feature === 'bonusChance'))
    phase.value = 'showing'
    calm()
    await show!.play(base, fast)
    calm()
    const first = Math.min(payout, result.baseWinMult * bet.value)
    const cheer = (won: number, multiple: number, over = false) => timing.moment(() => show!.celebrate(won, multiple, format, autoplay.active && !turbo.value, over))
    if (!bonus) return cheer(first, result.baseWinMult)

    await cheer(first, result.baseWinMult)
    autoplay.bonusHit()
    sound.duck(0.2)
    const isSuper = result.bonusTier === 'super'
    await timing.moment(async () => {
        await show!.feature(bonus, result.bonusTier!, { grid: base.restGrid, spins: isSuper ? AG_FREE_SPINS_SUPER : AG_FREE_SPINS }, autoplay.active && !turbo.value, () => {
            storm.value = true
            sound.setMusic(isSuper ? 'super' : 'storm')
            sound.duck(1, 0.6)
        })
        calm()
        sound.duck(0.25)
        const won = payout - first
        await show!.farewell(won, won / bet.value, format, autoplay.active && !turbo.value)
        s.clock.cancel(meter)
        win.value = payout
        await show!.home(lastGrid, lastMults, () => {
            storm.value = false
            sound.setMusic('temple')
            sound.duck(1, 0.8)
        })
    })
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
function onScene(event: PointerEvent) {
    if (phase.value === 'showing' || phase.value === 'spinning') return hurry()
    // Wake the owl.
    const rect = canvasEl.value?.getBoundingClientRect()
    if (!rect || !stage || phase.value !== 'idle') return
    const at = stage.owl.front.getBounds()
    if (event.clientX - rect.left < at.minX || event.clientX - rect.left > at.maxX || event.clientY - rect.top < at.minY || event.clientY - rect.top > at.maxY) return
    sound.unlock()
    sound.play('hoot')
    stage.owl.feel('wow', 1100)
    stage.owl.flap(0.8)
    stage.owl.ruffle()
    stage.moult(3, 0.3)
}
/** It keeps an eye on you. */
function onMove(event: PointerEvent) {
    const rect = canvasEl.value?.getBoundingClientRect()
    if (!rect || !stage || phase.value !== 'idle') return
    const at = stage.screen(stage.owl.at.x, stage.owl.at.y)
    stage.owl.look((event.clientX - rect.left - at.x) / rect.width * 2, (event.clientY - rect.top - at.y) / rect.height * 1.6)
}

onMounted(() => {
    sound.start()
    void build()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
})
onBeforeUnmount(() => {
    destroyed = true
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
  <div class="aether" :style="{ '--headroom': headroom }">
    <h1 class="sr-only">Aether Gates</h1>
    <div ref="canvasEl" class="aether-scene" @pointerdown="onScene" @pointermove="onMove" />

    <Transition name="aether-fade">
      <div v-if="phase === 'loading'" class="aether-loading" role="status">
        <p v-if="failed">The scene could not load. Reload the page to try again.</p>
        <template v-else>
          <p>Waking the Gatekeeper</p>
          <span><i :style="{ width: `${progress * 100}%` }" /></span>
        </template>
      </div>
    </Transition>

    <AgConsole
      ref="deckEl" v-model:sound-on="soundOn" v-model:volume="volume" v-model:music-volume="musicVolume"
      :bet="bet" :min-bet="info.minBet" :max-bet="info.maxBet" :cost="spinCost" :balance="balance" :win="win" :pop="winPop" :poor="poor" :busy="busy" :loading="phase === 'loading'" :mode="mode" :auto-left="autoplay.left" :turbo="turbo" :ante="ante" :storm="storm"
      @press="press" @auto="openAuto" @turbo="toggleTurbo" @info="sound.play('click'), showInfo = true" @buy="openBuy" @ante="toggleAnte" @bet="setBet" @unlock="sound.unlock()"
    />

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="AETHER_BAR_THEME" :spin-cost="spinCost" :balance="balance" @start="startAuto" />
    <AgBuy v-model:open="showBuy" :bet="bet" :balance="balance" :ante="ante" @buy="spin" @ante="toggleAnte" />
    <AgInfo v-model:open="showInfo" :bet="bet" />
  </div>
</template>

<style scoped>
.aether {
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 300px;
  overflow: hidden;
  background: linear-gradient(#6aa8f5, #ffe9cf 60%, #f6e4ea);
  font-family: 'Bricolage Grotesque', system-ui, sans-serif;
  user-select: none;
}
.aether-scene { position: absolute; inset: 0; touch-action: manipulation; }
.aether-scene :deep(canvas) { display: block; }
.aether-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 24px; font: 21px 'Marko One', Georgia, serif; text-align: center; color: #2a2258; }
.aether-loading span { width: 210px; height: 14px; overflow: hidden; border: 3px solid #b8741c; border-radius: 99px; background: #1a2370; }
.aether-loading i { display: block; height: 100%; border-radius: 99px; background: #ffca5e; transition: width 0.2s; }
.aether-fade-leave-active { transition: opacity 0.3s; }
.aether-fade-leave-to { opacity: 0; }
</style>

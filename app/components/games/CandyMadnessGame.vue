<script setup lang="ts">
// Candy Madness: a full-bleed rendered scene (app/utils/slots/candymadness-stage.ts) where Gob the gummy monster holds the board in
// his mouth, with a sweet-shop counter under it. This component runs the round: it plays the server's result on the stage and
// settles once everything has been shown.
import '@fontsource/bagel-fat-one/latin-400.css'
import '@fontsource/fredoka/400.css'
import '@fontsource/fredoka/500.css'
import '@fontsource/fredoka/600.css'
import { LoaderCircleIcon } from 'lucide-vue-next'
import { candyMadnessStake, type CandyFeature, type CandyMadnessResult } from '#shared/games/candymadness'
import { findGame } from '#shared/games/registry'
import CandyAuto from '~/components/games/candymadness/CandyAuto.vue'
import CandyBuy from '~/components/games/candymadness/CandyBuy.vue'
import CandyConsole from '~/components/games/candymadness/CandyConsole.vue'
import CandyRules from '~/components/games/candymadness/CandyRules.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import type { CandyShow } from '~/utils/slots/candymadness-show'
import type { CandyGrid, CandyStage } from '~/utils/slots/candymadness-stage'
import { isBigWin } from '~/utils/slots/candymadness-ui'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { turboPace } from '~/utils/slots/turbo-pace'

const info = findGame('candymadness')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<CandyMadnessResult>('candymadness')
const sound = useCandyMadnessSound()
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
const rushing = ref(false)
const win = ref(0)
const winPop = ref(0)
const poor = ref(0)
const turbo = ref(readFlag('candymadness-turbo'))
const hunting = ref(false)
const showRules = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const spinCost = computed(() => candyMadnessStake(bet.value, hunting.value ? 'bonusHunt' : null))
const mode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})

const TIPS = [
    'Four of a kind that touch pop',
    'Pop on the same square again and it doubles',
    'The jar multiplies the whole spin',
    'Three lollipops and the sugar kicks in',
    'On a Sugar Rush the spots stay',
    'Tickle Gob. He likes it'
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
    sound.unlock()
    sound.play('click')
    calm()
    try {
        localStorage.setItem('candymadness-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}

function setBet(value: number) {
    if (busy.value) return
    const next = Math.max(info.minBet, Math.min(info.maxBet, Math.floor(value) || info.minBet))
    if (next === bet.value) return
    sound.unlock()
    sound.play('bet', next > bet.value ? 1 : 0)
    bet.value = next
}

watch(hunting, (on) => {
    sound.play('hunt', on ? 1 : 0)
    stage?.hunt(on)
    if (on) stage?.say('Hunting: a lollipop on every spin')
    else idleTip()
})

// --- the scene ---------------------------------------------------------------------------------
const canvasEl = ref<HTMLElement>()
const deckEl = ref<InstanceType<typeof CandyConsole>>()
let app: import('pixi.js').Application | null = null
let stage: CandyStage | null = null
let show: CandyShow | null = null
let observer: ResizeObserver | null = null
let destroyed = false
let lastGrid: CandyGrid = [
    ['orange', 'grape', 'blue', 'banana', 'green', 'red', 'blue'],
    ['blue', 'banana', 'grape', 'green', 'orange', 'grape', 'banana'],
    ['red', 'green', 'orange', 'blue', 'grape', 'banana', 'green'],
    ['banana', 'blue', 'scatter', 'grape', 'red', 'green', 'orange'],
    ['green', 'grape', 'banana', 'orange', 'blue', 'grape', 'red'],
    ['grape', 'red', 'green', 'banana', 'grape', 'orange', 'blue'],
    ['banana', 'orange', 'grape', 'blue', 'green', 'banana', 'grape']
]
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const amount = (multiple: number) => {
    const value = multiple * bet.value
    return formatNumber(value < 1000 ? value : Math.floor(value))
}
/** Plain spins hurry on turbo; a rush and a big win only a little. */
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
        const [P, { CandyArt }, { CandyStage: Stage }, { CandyShow: Show }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/candymadness-art'),
            import('~/utils/slots/candymadness-stage'),
            import('~/utils/slots/candymadness-show'),
            document.fonts.load('24px "Bagel Fat One"').catch(() => {})
        ])
        const art = await CandyArt.load(P)
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        canvasEl.value.appendChild(app.canvas)
        stage = new Stage(app, art, { sound: (name, k, pan) => sound.play(name, k, pan), amount }, quiet)
        show = new Show(stage, { total: (multiple, ms) => countTo(multiple * bet.value, ms), calm, sum: text => `×${formatNumber(Number(text))}` })
        calm()
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (deckEl.value?.deck) observer.observe(deckEl.value.deck)
        resize()
        stage.rest(lastGrid)
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0 && !hunting.value) idleTip()
        }, 6000)
        // The rush is ready before anyone needs it.
        void art.rush().catch(() => {})
    } catch (error) {
        console.error(error)
        failed.value = true
    }
}

function resize() {
    if (!app || !stage || !canvasEl.value || !deckEl.value) return
    const { clientWidth: width, clientHeight: height } = canvasEl.value
    if (!width || !height) return
    app.renderer.resize(width, height)
    stage.resize(width, height, deckEl.value.inset())
}

// --- the meter -------------------------------------------------------------------------------------
const meter = {}
/** What the meter showed when the rush began. */
let meterFrom = 0
function countTo(to: number, ms = 300) {
    const from = win.value
    const goal = meterFrom + to
    if (goal > from) winPop.value++
    void stage!.clock.tween(ms, k => (win.value = from + (goal - from) * k), undefined, 0, meter)
}

// --- the round --------------------------------------------------------------------------------------
async function spin(buy = false) {
    if (phase.value !== 'idle' || !stage || destroyed) return
    sound.unlock()
    deckEl.value?.closeMixer()
    const feature: CandyFeature | null = buy ? 'buyFreeSpins' : hunting.value ? 'bonusHunt' : null
    const cost = candyMadnessStake(bet.value, feature)
    if (balance.value < cost) {
        poor.value++
        sound.play('broke')
        stage.say('Not enough coins and chips for this spin')
        stage.gob.feel('sad', 1600)
        stage.gob.lean(-2)
        autoplay.stop()
        return
    }
    const before = balance.value
    let swallowed: Promise<unknown> | null = null
    calm()
    const data = await requestSpin(cost, feature ? { feature } : undefined, () => {
        phase.value = 'spinning'
        setBalance(before - cost)
        stage!.clock.cancel(meter)
        win.value = 0
        meterFrom = 0
        stage!.say('')
        stage!.jar.set(0, '×0')
        swallowed = Promise.all([stage!.swallow(), stage!.melt()])
    })
    if (destroyed || !stage) return
    if (swallowed) await swallowed
    if (!data) {
        if (swallowed) {
            setBalance(before)
            await stage.deal(lastGrid, () => 0, () => {})
        }
        autoplay.stop()
        stage.gob.feel('sad', 1400)
        stage.say(errorMsg.value || 'The spin did not go through')
        phase.value = 'idle'
        return
    }
    const result = data.gameData
    lastGrid = result.base.restGrid

    try {
        await present(result, data.payout)
    } catch (error) {
        console.error(error)
        autoplay.stop()
        // Whatever broke, the next spin starts from a board that is right.
        if (!destroyed) {
            await stage.reset(lastGrid)
            sound.setMusic('valley')
        }
    }
    if (destroyed) return
    rushing.value = false
    calm()
    stage.clock.cancel(meter)
    win.value = data.payout
    setBalance(data.balance)
    phase.value = 'idle'
    isSpinning.value = false
    if (data.payout > 0) stage.say(`You won ${formatNumber(data.payout)}`)
    else if (!autoplay.active && !hunting.value) idleTip()
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: !!result.bonus }, balance.value, spinCost.value)
    if (again) {
        await stage.clock.wait(data.payout > 0 ? 420 : 200)
        if (autoplay.active && !destroyed) void spin()
    }
}

async function present(result: CandyMadnessResult, payout: number) {
    const s = show!
    const { base, bonus } = result
    const fast = turbo.value || autoplay.active
    await s.land(result.grid, result.feature !== 'buyFreeSpins')
    phase.value = 'showing'
    calm()
    await s.play(base, 0, fast)
    calm()
    const first = Math.min(payout, base.win * bet.value)
    if (isBigWin(base.win)) await timing.moment(() => s.celebrate(first, first / bet.value, format, autoplay.active, result.capped && !bonus))
    if (!bonus) return

    // The lollipops of the first drop may have been covered by what fell since: they come from the drop itself.
    if (base.steps.length) await stage!.show(result.grid)
    autoplay.bonusHit()
    await timing.moment(async () => {
        calm()
        sound.duck(0.2, 0.3)
        await s.enter(result.scatterCells, () => {
            sound.setMusic('rush')
            sound.duck(1, 0.4)
        })
        rushing.value = true
        win.value = 0
        meterFrom = 0
        await s.spins(bonus)
        calm()
        sound.duck(0.25)
        const won = Math.max(0, payout - first)
        await s.celebrate(won, won / bet.value, format, autoplay.active, result.capped)
        stage!.clock.cancel(meter)
        win.value = payout
        rushing.value = false
        calm()
        await s.leave(lastGrid, () => {
            sound.setMusic('valley')
            sound.duck(1, 0.8)
        })
    })
}

/** The big count-up: every digit while it fits, else short. */
function format(value: number) {
    if (value < 100) return formatNumber(value)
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
    if (event.code !== 'Space' || showRules.value || showAuto.value || showBuy.value) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return
    // A focused button would click as well.
    event.preventDefault()
    if (event.type === 'keydown' && !event.repeat) {
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        press()
    }
}
function local(event: PointerEvent) {
    const rect = canvasEl.value!.getBoundingClientRect()
    return [event.clientX - rect.left, event.clientY - rect.top] as const
}
function onScene(event: PointerEvent) {
    if (phase.value === 'showing' || phase.value === 'spinning') return hurry()
    if (!stage || phase.value !== 'idle' || !stage.onFace(...local(event))) return
    sound.unlock()
    sound.play('giggle')
    stage.gob.feel('joy', 1000)
    stage.gob.boing(1.8)
    stage.gob.lean(Math.random() < 0.5 ? -2.4 : 2.4)
}
function onMove(event: PointerEvent) {
    if (phase.value === 'idle') stage?.point(...local(event))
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
  <div class="candy" :style="{ '--headroom': headroom }">
    <h1 class="sr-only">Candy Madness</h1>
    <div ref="canvasEl" class="candy-scene" @pointerdown="onScene" @pointermove="onMove" />

    <div v-if="phase === 'loading'" class="candy-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Gob is brushing his teeth…</p></template>
    </div>

    <CandyConsole
      ref="deckEl" v-model:sound-on="soundOn" v-model:volume="volume" v-model:music-volume="musicVolume"
      :bet="bet" :min-bet="info.minBet" :max-bet="info.maxBet" :balance="balance" :cost="spinCost" :win="win" :pop="winPop" :poor="poor" :busy="busy" :loading="phase === 'loading'" :mode="mode" :auto-left="autoplay.left" :turbo="turbo" :hunting="hunting" :rushing="rushing"
      @press="press" @auto="openAuto" @turbo="toggleTurbo" @info="sound.unlock(), sound.play('click'), showRules = true" @buy="openBuy" @bet="setBet" @unlock="sound.unlock()"
    />

    <CandyAuto v-model:open="showAuto" :spin-cost="spinCost" :balance="balance" @start="startAuto" />
    <CandyBuy v-model:open="showBuy" v-model:hunting="hunting" :bet="bet" :balance="balance" @buy="spin(true)" />
    <CandyRules v-model:open="showRules" :bet="bet" />
  </div>
</template>

<style scoped>
.candy {
  --fat: 'Bagel Fat One', system-ui, sans-serif;
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 300px;
  overflow: hidden;
  background: linear-gradient(#ffb21f, #ffe98a 60%, #ff8fc8);
  color: #5b2a1c;
  font-family: 'Fredoka', system-ui, sans-serif;
  user-select: none;
}
.candy-scene { position: absolute; inset: 0; touch-action: manipulation; }
.candy-scene :deep(canvas) { display: block; }
.candy-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; font: 20px/1.3 var(--fat); text-align: center; color: #a5144f; }
</style>

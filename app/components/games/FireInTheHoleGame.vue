<script setup lang="ts">
// Fire in the Hole: a full-bleed Pixi scene (app/utils/slots/fireinthehole-stage.ts) with the deck of the same mine under
// it. This component runs the round: it plays the server's result on the stage and settles once everything has been shown.
import { LoaderCircleIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { costFor, payFor } from '#shared/money'
import { FITH_BUY_COST, type FireBonus, type FireBuy, type FireGrid, type FireInTheHoleOutcome } from '#shared/slots/fireinthehole'
import FithBuy from '~/components/games/fireinthehole/FithBuy.vue'
import FithConsole from '~/components/games/fireinthehole/FithConsole.vue'
import FithInfo from '~/components/games/fireinthehole/FithInfo.vue'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import type { FithDeep } from '~/utils/slots/fireinthehole-deep'
import type { FithDig } from '~/utils/slots/fireinthehole-dig'
import type { FithShow } from '~/utils/slots/fireinthehole-show'
import type { FithStage } from '~/utils/slots/fireinthehole-stage'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { FIRE_BAR_THEME } from '~/utils/slots/slot-themes'
import { turboPace } from '~/utils/slots/turbo-pace'

const info = findGame('fireinthehole')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<FireInTheHoleOutcome>('fireinthehole')
const sound = useFireInTheHoleSound()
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
const message = ref('')
const turbo = ref(readFlag('fireinthehole-turbo'))
const showInfo = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const mode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})

const TIPS = [
    'Dynamite always goes off',
    'A stick on the lowest row opens the next',
    'Every row you open has gold in it',
    'Row six is nothing but gold',
    'Lanterns survive every blast',
    'Three lanterns lead to the Glitterdeep',
    '5 gems of a kind that touch pay'
]
let tip = Math.floor(Math.random() * TIPS.length)
let tipTimer: ReturnType<typeof setInterval> | null = null
function idleTip() {
    message.value = TIPS[tip++ % TIPS.length]!
}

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
        localStorage.setItem('fireinthehole-turbo', String(turbo.value))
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
const deckEl = ref<{ $el: HTMLElement, closeMixer: () => void }>()
const beam = ref({ x: 0, y: 0, width: 300, height: 30 })
let app: import('pixi.js').Application | null = null
let stage: FithStage | null = null
let show: FithShow | null = null
let dig: FithDig | null = null
let deep: FithDeep | null = null
let observer: ResizeObserver | null = null
let destroyed = false
let lastGrid: FireGrid = [['ruby', 'quartz', 'sapphire'], ['emerald', 'amethyst', 'quartz'], ['quartz', 'emerald', 'dynamite'], ['sapphire', 'ruby', 'amethyst'], ['amethyst', 'lantern', 'quartz'], ['quartz', 'emerald', 'ruby']]
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** What `multiple` × bet is in coins, without float noise: 76.1 × 100.000 is 7.610.000. */
const coins = (multiple: number) => payFor(bet.value, multiple)
const amount = (multiple: number) => formatNumber(coins(multiple) < 1000 ? coins(multiple) : Math.floor(coins(multiple)))
const timing = turboPace(() => turbo.value, calm)
/** The shaft goes off in chains: with turbo it needs a bit more time than the falling gems. */
const pace = () => timing.rate(phase.value === 'showing' ? 1.45 : undefined)
/** Back to normal speed after a hurried part. */
function calm() {
    if (stage) stage.clock.rate = pace()
}
function hurry() {
    if (!stage) return
    if (show?.running) {
        calm()
        show.tap()
    } else stage.clock.rate = 7
}

async function build() {
    try {
        const [P, { FithArt }, { FithStage: Stage }, { FithShow: Show }, { FithDig: Dig }, { FithDeep: Deep }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/fireinthehole-art'),
            import('~/utils/slots/fireinthehole-stage'),
            import('~/utils/slots/fireinthehole-show'),
            import('~/utils/slots/fireinthehole-dig'),
            import('~/utils/slots/fireinthehole-deep'),
            document.fonts.load('24px "Lilita One"').catch(() => {})
        ])
        const art = await FithArt.load(P)
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        const inset = deckHeight()
        const place = stage = new Stage(app, art, { sound: (name, k, pan) => sound.play(name, k, pan), placed: at => (beam.value = at) }, quiet)
        await place.fetch('mine', size.width, size.height - inset)
        if (destroyed) return
        canvasEl.value.appendChild(app.canvas)
        place.board.amount = amount
        calm()
        show = new Show(place)
        dig = new Dig(place, show, { amount, total: total => countTo(coins(total)), message: text => (message.value = text), calm })
        deep = new Deep(place, show, { amount, total: total => countTo(digWin + coins(total)), message: text => (message.value = text), heat: heat => sound.setHeat(heat), calm })
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (deckEl.value) observer.observe(deckEl.value.$el)
        resize()
        place.board.rest(padded(lastGrid), 3)
        place.setSign('×1', '', false)
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0) idleTip()
        }, 6500)
        // The way down is ready before anyone needs it.
        void place.fetch('deep').catch(() => {})
    } catch (error) {
        console.error(error)
        failed.value = true
    }
}

const padded = (grid: FireGrid): FireGrid => grid.map(col => Array.from({ length: 6 }, (_, row) => col[row] ?? 'rock'))
/** What the deck covers, with the top of the big button in the wide layout. */
const deckHeight = () => {
    const deck = deckEl.value?.$el
    return deck ? deck.offsetHeight + (deck.offsetWidth > 760 ? 24 : 2) : 120
}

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
/** What the shaft paid before the bonus, in coins. */
let digWin = 0

async function spin(buy?: FireBuy) {
    if (phase.value !== 'idle' || !stage || destroyed) return
    sound.unlock()
    deckEl.value?.closeMixer()
    const cost = buy ? costFor(bet.value, FITH_BUY_COST[buy]) : bet.value
    if (balance.value < cost) {
        poor.value++
        sound.play('broke')
        message.value = 'Not enough coins and chips for this bet'
        autoplay.stop()
        return
    }
    const before = balance.value
    let swept: Promise<void> | null = null
    calm()
    const data = await requestSpin(cost, buy ? { buy } : undefined, () => {
        phase.value = 'spinning'
        setBalance(before - cost)
        stage!.clock.cancel(meter)
        win.value = 0
        digWin = 0
        message.value = buy ? 'Mind your ears' : ''
        swept = dig!.sweep()
    })
    if (destroyed || !stage) return
    if (swept) await swept
    if (!data) {
        if (swept) {
            setBalance(before)
            await stage.board.deal(padded(lastGrid), 3, new Set(), () => {}, () => {})
        }
        autoplay.stop()
        message.value = errorMsg.value || 'The spin did not go through'
        phase.value = 'idle'
        return
    }

    try {
        await present(data.gameData, data.payout)
    } catch (error) {
        console.error(error)
        autoplay.stop()
        // Whatever broke, the next spin starts from a shaft that is right.
        const last = data.gameData.steps.at(-1)
        if (!destroyed && stage.place === 'mine') stage.board.rest(last?.grid ?? data.gameData.grid, last?.rows ?? 3)
    }
    if (destroyed) return
    calm()
    stage.clock.cancel(meter)
    win.value = data.payout
    setBalance(data.balance)
    phase.value = 'idle'
    isSpinning.value = false
    if (data.payout > 0) message.value = `You won ${formatNumber(data.payout)}`
    else idleTip()
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: data.gameData.feature }, balance.value, bet.value)
    if (again) {
        await stage.clock.wait(turbo.value ? 120 : data.payout > 0 ? 520 : 260)
        if (autoplay.active && !destroyed) void spin()
    }
}

async function present(result: FireInTheHoleOutcome, payout: number) {
    const s = stage!
    // Leftovers of a scene switch never outlive a round.
    lastGrid = result.grid.map(col => col.slice(0, 3))
    await dig!.land(result, !turbo.value && !result.buy)
    phase.value = 'showing'
    calm()
    if (result.thrown) await dig!.shout(result)
    await dig!.play(result, autoplay.active && !turbo.value)
    calm()
    digWin = Math.min(payout, coins(result.baseWin))
    if (result.baseWin > 0) {
        s.clock.cancel(meter)
        win.value = digWin
    }
    if (result.baseWin >= 10) message.value = `The dig paid ${formatNumber(digWin)}`
    await timing.moment(() => show!.celebrate(digWin, result.baseWin, format, autoplay.active))
    if (result.bonus) await timing.moment(() => playDeep(result, result.bonus!, payout))
}

async function playDeep(result: FireInTheHoleOutcome, bonus: FireBonus, payout: number) {
    const s = stage!
    autoplay.bonusHit()
    sound.duck(0.3)
    await deep!.enter(bonus, result.lanterns)
    sound.setMusic('deep')
    sound.duck(1, 0.6)
    calm()
    await deep!.play(bonus)
    calm()
    sound.duck(0.25)
    const won = payout - digWin
    await show!.celebrate(won, won / bet.value, format, autoplay.active)
    s.clock.cancel(meter)
    win.value = payout
    message.value = `The Glitterdeep paid ${formatNumber(won)}`
    sound.setMusic('mine')
    sound.duck(1, 0.8)
    const last = result.steps.at(-1)
    await deep!.leave(last?.grid ?? result.grid, result.rows, `×${result.steps.length || 1}`)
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
    // Poke the canary, or whoever lives in the rock.
    const rect = canvasEl.value?.getBoundingClientRect()
    if (!rect || !stage || phase.value !== 'idle') return
    const [x, y] = [event.clientX - rect.left, event.clientY - rect.top]
    stage.point(x, y)
    if (stage.pokeHole(x, y)) return sound.play('pick')
    if (!stage.cinder.hit(x, y)) return
    sound.unlock()
    sound.play('tweet')
    void stage.cinder.cheer(700, 1)
}

function onMove(event: PointerEvent) {
    const rect = canvasEl.value?.getBoundingClientRect()
    if (rect && event.pointerType === 'mouse') stage?.point(event.clientX - rect.left, event.clientY - rect.top)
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
    stage = app = show = dig = deep = null
})
</script>

<template>
  <div class="fith" :style="{ '--headroom': headroom }">
    <h1 class="sr-only">Fire in the Hole</h1>
    <div ref="canvasEl" class="fith-scene" @pointerdown="onScene" @pointermove="onMove" />

    <div v-if="phase === 'loading'" class="fith-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Waking the canary…</p></template>
    </div>
    <p v-show="phase !== 'loading'" class="fith-note" :style="{ left: `${beam.x}px`, top: `${beam.y}px`, width: `${beam.width}px`, height: `${beam.height}px`, fontSize: `${Math.max(12.5, Math.min(23, beam.height * 0.44))}px` }" aria-live="polite">{{ message }}</p>

    <FithConsole
      ref="deckEl" v-model:sound-on="soundOn" v-model:volume="volume" v-model:music-volume="musicVolume"
      :bet="bet" :min-bet="info.minBet" :max-bet="info.maxBet" :balance="balance" :win="win" :pop="winPop" :poor="poor" :busy="busy" :loading="phase === 'loading'" :mode="mode" :auto-left="autoplay.left" :turbo="turbo"
      @press="press" @auto="openAuto" @turbo="toggleTurbo" @info="sound.play('click'), showInfo = true" @buy="openBuy" @bet="setBet" @unlock="sound.unlock()"
    />

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="FIRE_BAR_THEME" :spin-cost="bet" :balance="balance" @start="startAuto" />
    <FithBuy v-model:open="showBuy" :bet="bet" :balance="balance" @buy="spin" />
    <FithInfo v-model:open="showInfo" :bet="bet" />
  </div>
</template>

<style scoped>
.fith {
  --loud: 'Lilita One', system-ui, sans-serif;
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 300px;
  overflow: hidden;
  background: #3f4f93;
  color: #ffeed4;
  font-family: 'Bricolage Grotesque', system-ui, sans-serif;
  user-select: none;
}
.fith-scene { position: absolute; inset: 0; touch-action: manipulation; }
.fith-scene :deep(canvas) { display: block; }
.fith-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; font-size: 17px; font-weight: 700; text-align: center; color: #fff3d2; }
.fith-note { position: absolute; display: grid; place-content: center; translate: -50% 0; font-weight: 700; line-height: 1.1; text-align: center; white-space: nowrap; color: #fff3d8; text-shadow: 0 2px 0 #5a2c0d, 0 0 5px rgb(74 33 8 / 0.9); pointer-events: none; }
</style>

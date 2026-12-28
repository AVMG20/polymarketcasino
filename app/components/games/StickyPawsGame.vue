<script setup lang="ts">
// Sticky Paws: a full-bleed inked Pixi scene (app/utils/slots/stickypaws-stage.ts) with its deck under it. This component runs
// the round: it plays the server's result on the stage and settles once everything has been shown.
import { LoaderCircleIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { costFor } from '#shared/money'
import { SP_BUY_COST, SP_SPINS, type PawBuy, type PawFeature, type PawGrid, type StickyPawsOutcome } from '#shared/slots/stickypaws'
import InkBuy from '~/components/games/ink/InkBuy.vue'
import InkConsole from '~/components/games/ink/InkConsole.vue'
import PawInfo from '~/components/games/stickypaws/PawInfo.vue'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { PAWS_BAR_THEME } from '~/utils/slots/slot-themes'
import type { PawShow } from '~/utils/slots/stickypaws-show'
import type { PawStage } from '~/utils/slots/stickypaws-stage'
import { turboPace } from '~/utils/slots/turbo-pace'

const info = findGame('stickypaws')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<StickyPawsOutcome>('stickypaws')
const sound = useStickyPawsSound()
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
const turbo = ref(readFlag('stickypaws-turbo'))
const showInfo = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const mode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})
const offers = computed(() => ([
    { id: 'light', art: 'torch', name: 'Lights on', text: 'A spin that wins, with a flashlight on the board.' },
    { id: 'night', art: 'siren', name: 'Night Shift', text: `${SP_SPINS.night} free spins. Paw prints stay until the light finds them.` },
    { id: 'score', art: 'sack', name: 'The Big Score', text: `${SP_SPINS.score} free spins. Paw prints stay all night.` }
] as const).map(offer => ({ ...offer, price: costFor(bet.value, SP_BUY_COST[offer.id]) })))

const TIPS = [
    '5 of a kind that touch pay',
    'Every win leaves a paw print',
    'Win there again: silver, then gold',
    'The flashlight shows what prints hide',
    'Honey multiplies everything around it',
    'Royal honey multiplies the whole board',
    'A swag sack takes every coin',
    '3 sirens start the Night Shift'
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
        localStorage.setItem('stickypaws-turbo', String(turbo.value))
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
let app: import('pixi.js').Application | null = null
let stage: PawStage | null = null
let show: PawShow | null = null
let observer: ResizeObserver | null = null
let destroyed = false
let lastGrid: PawGrid = [
    'popsicle', 'milk', 'sneaker', 'sock', 'cheese',
    'cheese', 'pearls', 'burger', 'milk', 'sock',
    'sneaker', 'cheese', 'wild', 'popsicle', 'burger',
    'sock', 'watch', 'milk', 'cheese', 'sneaker',
    'burger', 'sock', 'torch', 'pearls', 'milk',
    'milk', 'popsicle', 'cheese', 'sneaker', 'watch'
]
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const amount = (multiple: number) => formatNumber(multiple * bet.value < 1000 ? multiple * bet.value : Math.floor(multiple * bet.value))
const timing = turboPace(() => turbo.value, calm)
const pace = () => timing.rate()
/** Back to normal speed after a hurried part. */
function calm() {
    if (stage) stage.clock.rate = pace()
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
        const [P, { InkArt }, { PawStage: Stage }, { PawShow: Show }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/ink-art'),
            import('~/utils/slots/stickypaws-stage'),
            import('~/utils/slots/stickypaws-show'),
            document.fonts.load('24px "Lilita One"').catch(() => {})
        ])
        const art = await InkArt.load(P, 'stickypaws')
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        const place = stage = new Stage(app, art, { sound: (name, k, pan) => sound.play(name, k, pan), amount }, quiet)
        await place.fetch('dusk', size.width, size.height - deckHeight())
        if (destroyed) return
        canvasEl.value.appendChild(app.canvas)
        calm()
        show = new Show(place, { total: total => countTo(total * bet.value), amount, calm })
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (deckEl.value) observer.observe(deckEl.value.$el)
        resize()
        place.rest(lastGrid)
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0) idleTip()
        }, 6000)
        // The night is ready before anyone needs it.
        void place.fetch('night').catch(() => {})
    } catch (error) {
        console.error(error)
        failed.value = true
    }
}

/** What the deck covers, with the top of the big button in the wide layout. */
const deckHeight = () => {
    const deck = deckEl.value?.$el
    return deck ? deck.offsetHeight + (deck.offsetWidth > 760 ? 20 : 0) : 120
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
async function spin(buy?: PawBuy) {
    if (phase.value !== 'idle' || !stage || destroyed) return
    sound.unlock()
    deckEl.value?.closeMixer()
    const cost = buy ? costFor(bet.value, SP_BUY_COST[buy]) : bet.value
    if (balance.value < cost) {
        poor.value++
        sound.play('broke')
        stage.say('Not enough coins and chips for this bet')
        stage.raccoon.feel('oh', 1200)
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
        show!.reset()
        stage!.say('')
        stage!.wipePrints()
        swept = stage!.sweep()
    })
    if (destroyed || !stage) return
    if (swept) await swept
    if (!data) {
        if (swept) {
            setBalance(before)
            await stage.deal(lastGrid, () => 0, () => {})
        }
        autoplay.stop()
        stage.say(errorMsg.value || 'The spin did not go through')
        phase.value = 'idle'
        return
    }

    try {
        await present(data.gameData, data.payout)
    } catch (error) {
        console.error(error)
        autoplay.stop()
        // Whatever broke, the next spin starts from a board that is right.
        const { spin: first } = data.gameData
        if (!destroyed) stage.rest(first.steps.at(-1)?.grid ?? first.grid, first.prints)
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
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: data.gameData.feature !== null }, balance.value, bet.value)
    if (again) {
        await stage.clock.wait(turbo.value ? 120 : data.payout > 0 ? 480 : 240)
        if (autoplay.active && !destroyed) void spin()
    }
}

async function present(result: StickyPawsOutcome, payout: number) {
    const { spin: first, feature } = result
    lastGrid = first.steps.at(-1)?.grid ?? first.grid
    const fast = turbo.value || autoplay.active
    await show!.land(first.grid, !turbo.value && !result.buy)
    phase.value = 'showing'
    calm()
    await show!.play(first, fast)
    calm()
    const base = Math.min(payout, result.baseWin * bet.value)
    await timing.moment(() => show!.celebrate(feature ? base : payout, result.baseWin, format, autoplay.active))
    if (feature) await timing.moment(() => playFeature(feature, first.sirens, payout, base))
}

async function playFeature(feature: PawFeature, sirens: readonly number[], payout: number, base: number) {
    autoplay.bonusHit()
    sound.duck(0.25)
    await show!.feature(feature, sirens, autoplay.active && !turbo.value, () => {
        sound.setMusic(feature.kind)
        sound.duck(1, 0.6)
    })
    calm()
    sound.duck(0.25)
    const won = payout - base
    await show!.celebrate(won, won / bet.value, format, autoplay.active)
    stage!.clock.cancel(meter)
    win.value = payout
    await show!.home(lastGrid, () => {
        sound.setMusic('street')
        sound.duck(1, 0.8)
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
    // Poke the raccoon.
    const rect = canvasEl.value?.getBoundingClientRect()
    if (!rect || !stage || phase.value !== 'idle') return
    const at = stage.raccoon.view.getBounds()
    if (event.clientX - rect.left < at.minX || event.clientX - rect.left > at.maxX || event.clientY - rect.top < at.minY || event.clientY - rect.top > at.maxY) return
    sound.unlock()
    sound.play('laugh')
    stage.raccoon.feel('joy', 1000, 1)
    stage.raccoon.hop(26)
}
/** He keeps an eye on you. */
function onMove(event: PointerEvent) {
    const rect = canvasEl.value?.getBoundingClientRect()
    if (!rect || !stage) return
    const { view } = stage.raccoon
    const at = view.getGlobalPosition()
    stage.raccoon.glance((event.clientX - rect.left - at.x) / rect.width * 2 * Math.sign(view.scale.x))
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
  <div class="paws" :style="{ '--headroom': headroom }">
    <h1 class="sr-only">Sticky Paws</h1>
    <div ref="canvasEl" class="paws-scene" @pointerdown="onScene" @pointermove="onMove" />

    <div v-if="phase === 'loading'" class="paws-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Checking if the coast is clear…</p></template>
    </div>

    <InkConsole
      ref="deckEl" v-model:sound-on="soundOn" v-model:volume="volume" v-model:music-volume="musicVolume" buy-label="Buy loot"
      :bet="bet" :min-bet="info.minBet" :max-bet="info.maxBet" :balance="balance" :win="win" :pop="winPop" :poor="poor" :busy="busy" :loading="phase === 'loading'" :mode="mode" :auto-left="autoplay.left" :turbo="turbo"
      @press="press" @auto="openAuto" @turbo="toggleTurbo" @info="sound.play('click'), showInfo = true" @buy="openBuy" @bet="setBet" @unlock="sound.unlock()"
    />

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="PAWS_BAR_THEME" :spin-cost="bet" :balance="balance" @start="startAuto" />
    <InkBuy v-model:open="showBuy" game="stickypaws" title="Buy loot" :bet="bet" :balance="balance" :offers="offers" @buy="spin" />
    <PawInfo v-model:open="showInfo" :bet="bet" />
  </div>
</template>

<style scoped>
.paws {
  --loud: 'Lilita One', system-ui, sans-serif;
  --deck: #4a3449;
  --deck-lip: #ffc531;
  --well: #33233a;
  --soft: #d9c0b8;
  --tool: #7a5570;
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 300px;
  overflow: hidden;
  background: #94614f;
  color: #fff1d6;
  font-family: 'Bricolage Grotesque', system-ui, sans-serif;
  user-select: none;
}
.paws-scene { position: absolute; inset: 0; touch-action: manipulation; }
.paws-scene :deep(canvas) { display: block; }
.paws-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; font-size: 17px; font-weight: 700; text-align: center; }
</style>

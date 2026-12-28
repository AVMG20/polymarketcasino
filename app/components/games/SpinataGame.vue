<script setup lang="ts">
// Spiñata: a full-bleed paper scene (app/utils/slots/spinata-stage.ts) on a cardboard table
// with the controls. This component runs the round: it plays the server's result on the
// stage and settles once everything has been shown.
import { InfoIcon, LoaderCircleIcon, MinusIcon, PlusIcon, RepeatIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { costFor } from '#shared/money'
import {
    PAYTABLE, SCATTER_PAY, SPN_BONUS_TRIGGER, SPN_BUY_BONUS_COST, SPN_COLS, SPN_FREE_SPINS, SPN_LINES, SPN_ROWS, SPN_SCATTER_TRIGGER, SPN_TRACK_CAP, SPN_TRACK_START,
    type Cell, type LineWin, type SpinataResult, type SpinSymbol
} from '#shared/slots/spinata'
import SpArt from '~/components/games/spinata/SpArt.vue'
import SpBuy from '~/components/games/spinata/SpBuy.vue'
import SpInfo from '~/components/games/spinata/SpInfo.vue'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { SPINATA_BAR_THEME } from '~/utils/slots/slot-themes'
import type { SpinataShow } from '~/utils/slots/spinata-show'
import type { SpinataStage } from '~/utils/slots/spinata-stage'
import { turboPace } from '~/utils/slots/turbo-pace'

const info = findGame('spinata')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<SpinataResult>('spinata')
const sound = useSpinataSound()
const { soundOn, volume, musicVolume } = sound
const autoplay = useSlotAutoplay()

const embed = inject(GAME_EMBED, null)
const topBar = useTopBar()
/** The scene fills what the page's header leaves. */
const headroom = computed(() => (embed ? '3.5rem' : topBar.height.value))

// --- bet ---------------------------------------------------------------------------------
const LADDER = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000].flatMap(e => [e, 2 * e, 5 * e]).filter(v => v >= info.minBet && v <= info.maxBet)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const editing = ref(false)
const draft = ref(bet.value)
const draftText = useAmountInput(draft, { integer: true, shorthand: true })
const betInput = ref<HTMLInputElement>()
const buyCost = computed(() => costFor(bet.value, SPN_BUY_BONUS_COST))

function setBet(value: number) {
    if (busy.value) return
    const next = Math.max(info.minBet, Math.min(info.maxBet, Math.floor(value) || info.minBet))
    if (next === bet.value) return
    sound.play('bet', next > bet.value ? 1 : 0)
    bet.value = next
}
const betUp = () => setBet(LADDER.find(v => v > bet.value) ?? info.maxBet)
const betDown = () => setBet(LADDER.findLast(v => v < bet.value) ?? info.minBet)

function editBet() {
    if (busy.value) return
    draft.value = bet.value
    draftText.value = String(bet.value)
    editing.value = true
    void nextTick(() => {
        betInput.value?.focus()
        betInput.value?.select()
    })
}
function commitBet() {
    if (!editing.value) return
    editing.value = false
    if (draft.value > 0) setBet(draft.value)
}

// --- round state ----------------------------------------------------------------------------
type Phase = 'loading' | 'idle' | 'spinning' | 'showing'
const phase = ref<Phase>('loading')
const failed = ref(false)
const win = ref(0)
const winPop = ref(0)
const winText = computed(() => formatNumber(win.value < 1000 ? win.value : Math.floor(win.value)))
/** The free spin being played, and the candy fed so far; null outside the fiesta. */
const fiesta = ref<{ round: number, pot: number } | null>(null)
const night = ref(false)
/** The stick is raised and waits for the player. */
const swinging = ref(false)
const poor = ref(0)
const turbo = ref(readFlag('spinata-turbo'))
const message = ref('')
const showInfo = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const showSound = ref(false)
const buttonMode = computed(() => {
    if (autoplay.active) return 'auto'
    if (swinging.value) return 'whack'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})
const buttonLabel = computed(() => ({ auto: `Stop autoplay, ${autoplay.left} left`, stop: 'Stop the reels', skip: 'Hurry up', spin: 'Spin', whack: 'Whack the burro' })[buttonMode.value])

const NAMES: Record<LineWin['symbol'], string> = { ten: '10', jack: 'J', queen: 'Q', king: 'K', ace: 'A', maracas: 'maracas', cactus: 'cacti', sombrero: 'sombreros', flower: 'flowers', wild: 'wilds' }
const TIPS = [
    `${SPN_SCATTER_TRIGGER} stars bring the night: ${SPN_FREE_SPINS} free spins`,
    `${SPN_BONUS_TRIGGER} piñatas: the burro gets it`,
    `Fiesta wilds light lanterns, up to ×${SPN_TRACK_CAP}`,
    'Don\'t poke the burro'
]
let tip = 0
let tipTimer: ReturnType<typeof setInterval> | null = null
const idleTip = () => (message.value = TIPS[tip++ % TIPS.length]!)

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
    if (stage) stage.clock.rate = pace()
    try {
        localStorage.setItem('spinata-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}

// --- the scene ----------------------------------------------------------------------------------
const canvasEl = ref<HTMLElement>()
const consoleEl = ref<HTMLElement>()
const strip = ref({ x: 0, y: 0, width: 300, height: 30 })
let app: import('pixi.js').Application | null = null
let stage: SpinataStage | null = null
let show: SpinataShow | null = null
let observer: ResizeObserver | null = null
let destroyed = false
/** Something to look at before the first spin. */
let lastGrid: SpinSymbol[][] = [['ace', 'sombrero', 'ten'], ['maracas', 'king', 'cactus'], ['flower', 'wild', 'queen'], ['jack', 'cactus', 'ace'], ['scatter', 'maracas', 'bonus']]
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const timing = turboPace(() => turbo.value, calm)
const pace = () => timing.rate()

async function build() {
    try {
        const [P, { SpinataArt }, { SpinataStage: Stage }, { SpinataShow: Show }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/spinata-art'),
            import('~/utils/slots/spinata-stage'),
            import('~/utils/slots/spinata-show')
        ])
        const art = await SpinataArt.load(P)
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        canvasEl.value.appendChild(app.canvas)
        stage = new Stage(app, art, { sound: (name, k, pan) => sound.play(name, k, pan), placed: at => (strip.value = at) }, quiet)
        stage.clock.rate = pace()
        stage.reels.rest(lastGrid)
        show = new Show(stage)
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (consoleEl.value) observer.observe(consoleEl.value)
        resize()
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0) idleTip()
        }, 6500)
    } catch (error) {
        console.error(error)
        failed.value = true
    }
}

function resize() {
    if (!app || !stage || !canvasEl.value || !consoleEl.value) return
    const { clientWidth: width, clientHeight: height } = canvasEl.value
    if (!width || !height) return
    app.renderer.resize(width, height)
    stage.resize(width, height, consoleEl.value.offsetHeight)
}

function onPointer(event: PointerEvent) {
    const rect = canvasEl.value?.getBoundingClientRect()
    if (rect) stage?.point(event.clientX - rect.left, event.clientY - rect.top)
}

// --- timing ---------------------------------------------------------------------------------------
const wait = (ms: number) => stage!.clock.wait(ms)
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

const meter = {}
function countTo(to: number, ms = 520) {
    const from = win.value
    if (to > from) winPop.value++
    return stage!.clock.tween(ms, k => (win.value = from + (to - from) * k), undefined, 0, meter)
}

// --- the round ----------------------------------------------------------------------------------------
async function spin(feature?: 'buyBonus') {
    if (phase.value !== 'idle' || !stage || destroyed) return
    sound.unlock()
    editing.value = false
    cycle = null
    const cost = feature ? buyCost.value : bet.value
    if (balance.value < cost) {
        poor.value++
        sound.play('broke')
        message.value = 'Not enough coins and chips for this bet'
        autoplay.stop()
        return
    }
    const before = balance.value
    let started = false
    calm()
    const at = performance.now()
    const data = await requestSpin(cost, feature ? { feature } : undefined, () => {
        started = true
        phase.value = 'spinning'
        setBalance(before - cost)
        stage!.clock.cancel(meter)
        win.value = 0
        message.value = feature ? 'Here come the stars' : 'Good luck'
        sound.play('spin')
        stage!.startReels()
    })
    if (destroyed || !stage) return
    if (!data) {
        if (started) {
            setBalance(before)
            await stage.land(lastGrid, new Set(), () => {}, false)
        }
        autoplay.stop()
        message.value = errorMsg.value || 'The spin did not go through'
        phase.value = 'idle'
        return
    }
    // The reels always turn for a moment, however fast the server is.
    const least = turbo.value ? 130 : 380
    const spent = performance.now() - at
    if (spent < least) await wait((least - spent) * stage.clock.rate)

    const result = data.gameData
    try {
        await present(result, data.payout)
    } catch (error) {
        console.error(error)
        autoplay.stop()
    }
    if (destroyed) return
    calm()
    stage.clock.cancel(meter)
    win.value = data.payout
    setBalance(data.balance)
    fiesta.value = null
    night.value = swinging.value = false
    phase.value = 'idle'
    isSpinning.value = false
    if (data.payout > 0) message.value = `You won ${formatNumber(data.payout)}`
    else idleTip()
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: result.freeSpinsTriggered }, balance.value, bet.value)
    if (again) {
        await wait(turbo.value ? 120 : 400)
        if (autoplay.active && !destroyed) void spin()
    } else if (result.lines.length > 1 && !result.freeSpinsTriggered) void showLines(result)
}

/** Reels that take their time: one more star (or piñata) would do it. */
function suspense(grid: SpinSymbol[][]) {
    const slow = new Set<number>()
    if (turbo.value) return slow
    for (const [symbol, need] of [['scatter', SPN_SCATTER_TRIGGER], ['bonus', SPN_BONUS_TRIGGER]] as const) {
        let seen = 0
        for (let col = 0; col < SPN_COLS; col++) {
            if (seen >= need - 1) slow.add(col)
            seen += grid[col]!.filter(s => s === symbol).length
        }
    }
    return slow
}

const cellsOf = (grid: SpinSymbol[][], symbol: SpinSymbol): Cell[] => grid.flatMap((reel, col) => reel.flatMap((s, row) => (s === symbol && row < SPN_ROWS ? [{ col, row }] : [])))
const linesText = (count: number, amount: number) => `${count} ${count === 1 ? 'line' : 'lines'} · ${formatNumber(amount)}`

/** Light the lines up and count them in. `amount` is what they pay together. */
async function payLines(lines: LineWin[], grid: SpinSymbol[][], amount: number, total: number, betAmount: number, mult = 1) {
    const s = stage!
    const multiple = amount / betAmount
    const big = multiple >= 5
    s.showWins(lines, grid, big)
    sound.play(big ? 'winBig' : 'win', Math.min(6, Math.log2(1 + multiple) * 1.5))
    message.value = mult > 1 ? `${linesText(lines.length, amount / mult)} ×${mult}` : linesText(lines.length, amount)
    void countTo(total, big ? 800 : 450)
    if (big) s.mood('happy', 1200)
    await wait(big ? 1050 : autoplay.active ? 620 : 560)
}

async function celebrate(amount: number, multiple: number) {
    message.value = ''
    await timing.moment(() => show!.celebrate(amount, multiple, format, autoplay.active))
    stage?.candy.clear()
    calm()
}

async function present(result: SpinataResult, payout: number) {
    const s = stage!
    const { grid, bet: betAmount } = result
    await s.land(grid, suspense(grid), () => {})
    lastGrid = grid
    phase.value = 'showing'
    let paid = 0
    /** What the meter may show: never over the capped payout. */
    const add = (amount: number) => (paid = Math.min(payout, paid + amount))

    const lineWin = result.lines.reduce((sum, w) => sum + w.pay, 0) * betAmount / SPN_LINES
    const { isBigWin } = await import('~/utils/slots/spinata-show')
    if (result.lines.length) {
        await payLines(result.lines, grid, lineWin, add(lineWin), betAmount)
        if (isBigWin(lineWin / betAmount) && !result.freeSpinsTriggered) await celebrate(lineWin, lineWin / betAmount)
    }
    if (result.bonusPrizeTriggered) {
        s.showCells(result.bonusSymbolCells, grid, 0xff5c96)
        message.value = `${result.bonusSymbolCount} piñatas!`
        await wait(turbo.value ? 350 : 700)
        const prize = Math.min(result.bonusPrizePayout, payout - paid)
        // The candy lies where the words were.
        message.value = ''
        await timing.moment(() => show!.prize(prize, prize / betAmount, format, autoplay.active && !turbo.value))
        calm()
        await countTo(add(prize), 400)
    }
    if (!result.freeSpinsTriggered) {
        void s.sky.sink(0, 900)
        return
    }
    const stars = (SCATTER_PAY[Math.min(5, result.scatterCount)] ?? 0) * betAmount
    s.showCells(result.scatterCells, grid, 0xffd35e)
    sound.play('star', 5)
    message.value = `${result.scatterCount} stars · ${formatNumber(stars)}`
    void countTo(add(stars), 500)
    await wait(900)
    await timing.moment(() => playFiesta(result, payout, paid))
}

async function playFiesta(result: SpinataResult, payout: number, paid: number) {
    const s = stage!
    const { bet: betAmount } = result
    autoplay.bonusHit()
    calm()
    night.value = true
    message.value = `${SPN_FREE_SPINS} free spins`
    sound.duck(0.15)
    s.clearWins()
    await Promise.all([s.nightfall(), show!.title('fiesta', { hold: 1300 })])
    s.lanterns.light(SPN_TRACK_START)
    void s.setMultiplier(SPN_TRACK_START)
    sound.play('lantern', 1)
    sound.setMusic('fiesta')
    sound.duck(1, 0.4)
    s.fireworks(3, 1200)
    await wait(500)

    let sum = 0
    for (const free of result.freeSpins!) {
        if (destroyed) return
        calm()
        fiesta.value = { round: free.round, pot: fiesta.value?.pot ?? 0 }
        phase.value = 'spinning'
        message.value = ''
        sound.play('spin')
        s.startReels()
        await wait(320)
        await s.land(free.grid, new Set(), () => {}, false)
        phase.value = 'showing'

        // The wilds light their lanterns before the lines pay.
        const lit = cellsOf(free.grid, 'wild').slice(0, free.trackAfter - free.trackBefore)
        if (lit.length) {
            await Promise.all(lit.map((cell, i) => wait(i * 260).then(() => s.feedWild(cell, free.trackBefore + i + 1))))
            sound.setHeat(free.trackAfter / SPN_TRACK_CAP)
            message.value = `Multiplier ×${free.trackAfter}`
            await wait(260)
        }
        if (free.lines.length) {
            sum += free.spinPayout
            await payLines(free.lines, free.grid, free.spinPayout, Math.min(payout, paid + sum), betAmount, free.trackAfter)
            if (free.spinPayout >= betAmount * 5) s.fireworks(Math.min(5, 1 + Math.floor(free.trackAfter / 5)), 900)
            if (free.spinPayout >= betAmount * 40) {
                await celebrate(free.spinPayout, free.spinPayout / betAmount)
            }
        }
        if (free.pinataPrizes.length) {
            s.clearWins()
            const cells = cellsOf(free.grid, 'bonus')
            message.value = 'Candy for the burro'
            await Promise.all(free.pinataPrizes.map((prize, i) => s.feedCandy(cells[i]!, `+${formatNumber(prize * betAmount)}`, i).then(() => {
                if (fiesta.value) fiesta.value = { ...fiesta.value, pot: fiesta.value.pot + prize * betAmount }
                sum += prize * betAmount
                void countTo(Math.min(payout, paid + sum), 300)
            })))
        }
        await wait(340)
    }

    calm()
    s.clearWins()
    const total = Math.min(result.freeSpinsPayout + result.pinataPotTotal, payout - paid)
    fiesta.value = null
    if (total > 0) {
        sound.duck(0.2)
        await show!.finale(total, total / betAmount, format, autoplay.active, (text) => {
            message.value = text
            swinging.value = !!text
        })
        win.value = Math.min(payout, paid + total)
    } else {
        message.value = 'The burro got away with it'
        await s.burro.dodge(1)
        await wait(700)
    }
    calm()
    message.value = 'And it\'s morning again'
    night.value = false
    sound.setMusic('plaza')
    sound.duck(1, 0.8)
    s.unstar()
    s.candy.clear()
    s.reels.rest(result.grid)
    await Promise.all([s.daybreak(), s.burro.whole ? null : s.burro.renew()])
    s.mood('calm')
}

/** Between spins the winning lines take turns, until the next spin. */
let cycle: object | null = null
async function showLines(result: SpinataResult) {
    const token = cycle = {}
    const lines = result.lines.toSorted((a, b) => b.pay - a.pay).slice(0, 12)
    await wait(1100)
    for (let i = 0; cycle === token && !destroyed && stage; i++) {
        const line = lines[i % lines.length]!
        stage.showLine(line, result.grid)
        if (i < lines.length) sound.play('line', i)
        message.value = `Line ${line.line + 1} · ${line.count} ${NAMES[line.symbol]} · ${formatNumber(PAYTABLE[line.symbol][line.count - 3]! * result.bet / SPN_LINES)}`
        await wait(1500)
    }
}

/** The number line's text: every digit while it fits, else short. */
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
    else hurry()
}
function startAuto(settings: SlotAutoSettings) {
    autoplay.start(settings, balance.value)
    if (phase.value === 'idle') void spin()
}
function openAuto() {
    sound.unlock()
    sound.play('click')
    if (autoplay.active) autoplay.stop()
    else if (phase.value === 'idle') showAuto.value = true
}
function openBuy() {
    if (busy.value) return
    sound.unlock()
    sound.play('click')
    showBuy.value = true
}

const dialogOpen = () => showInfo.value || showAuto.value || showBuy.value
function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape' && showSound.value) {
        showSound.value = false
        return
    }
    if (event.code !== 'Space' || dialogOpen()) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return
    // A focused button on the console would click as well.
    event.preventDefault()
    if (event.type === 'keydown' && !event.repeat) {
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        press()
    }
}
function onDown(event: PointerEvent) {
    if (showSound.value && !(event.target as HTMLElement).closest('.sp-sound')) showSound.value = false
}
/** A tap on the scene hurries it along, or teases the burro. */
function onScene(event: PointerEvent) {
    sound.unlock()
    if (phase.value === 'showing' || phase.value === 'spinning') return hurry()
    const rect = canvasEl.value!.getBoundingClientRect()
    const x = event.clientX - rect.left
    if (phase.value === 'idle' && stage?.onBurro(x, event.clientY - rect.top)) stage.poke(x)
}

const soundIcon = computed(() => (!soundOn.value || volume.value <= 0 ? VolumeXIcon : volume.value < 40 ? Volume1Icon : Volume2Icon))
const stripPlace = computed(() => ({ left: `${strip.value.x}px`, top: `${strip.value.y}px`, width: `${strip.value.width}px`, height: `${strip.value.height}px`, fontSize: `${Math.max(12.5, Math.min(21, strip.value.height * 0.47))}px` }))

onMounted(() => {
    sound.start()
    void build()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('pointerdown', onDown, true)
})
onBeforeUnmount(() => {
    destroyed = true
    cycle = null
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('keyup', onKey)
    window.removeEventListener('pointerdown', onDown, true)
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
  <div class="sp" :class="{ 'is-night': night }" :style="{ '--headroom': headroom }" @pointermove="onPointer">
    <h1 class="sr-only">Spiñata</h1>
    <div ref="canvasEl" class="sp-scene" @pointerdown="onScene" />

    <div v-if="phase === 'loading'" class="sp-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Folding the paper…</p></template>
    </div>

    <!-- The paper strip under the reels -->
    <p v-show="phase !== 'loading'" class="sp-strip" :class="{ 'is-fiesta': fiesta }" :style="stripPlace">
      <span v-if="fiesta" class="sp-count" :aria-label="`Free spin ${fiesta.round} of ${SPN_FREE_SPINS}`">{{ fiesta.round }}/{{ SPN_FREE_SPINS }}</span>
      <span class="sp-words" aria-live="polite">{{ message }}</span>
      <span v-if="fiesta" class="sp-count is-pot" :title="`Candy in the burro: ${formatNumber(fiesta.pot, false)}`"><SpArt name="candy-sweet-pink" sheet="props" :size="strip.height * 0.8" />{{ formatNumber(fiesta.pot) }}</span>
    </p>

    <!-- The table -->
    <div ref="consoleEl" class="sp-table">
      <div class="sp-row">
        <div class="sp-knobs sp-a-utils">
          <button type="button" class="sp-knob" aria-label="Pays and rules" title="Pays and rules" @click="sound.play('click'), showInfo = true"><InfoIcon /></button>
          <div class="sp-sound">
            <button type="button" class="sp-knob" aria-label="Sound" title="Sound" :aria-expanded="showSound" @click="sound.unlock(), showSound = !showSound"><component :is="soundIcon" /></button>
            <div v-if="showSound" class="sp-mixer" role="group" aria-label="Sound">
              <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
              <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
              <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            </div>
          </div>
        </div>
        <div :key="`b${poor}`" class="sp-tag sp-a-bal" :class="{ 'is-shake': poor }">
          <span class="sp-label"><SlotBalanceIcons />Balance</span>
          <span class="sp-value">{{ formatNumber(balance) }}</span>
        </div>
        <div class="sp-bet sp-a-bet">
          <button type="button" class="sp-knob" aria-label="Lower bet" :disabled="busy || bet <= info.minBet" @click="betDown"><MinusIcon /></button>
          <div class="sp-tag">
            <span class="sp-label">Bet</span>
            <input v-if="editing" ref="betInput" v-model="draftText" class="sp-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commitBet" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
            <button v-else type="button" class="sp-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="editBet">{{ formatNumber(bet) }}</button>
          </div>
          <button type="button" class="sp-knob" aria-label="Raise bet" :disabled="busy || bet >= info.maxBet" @click="betUp"><PlusIcon /></button>
        </div>
        <div class="sp-tag sp-a-win">
          <span class="sp-label">Win</span>
          <span :key="winPop" class="sp-value" :class="{ 'is-hot': win > 0 }">{{ winText }}</span>
        </div>
        <button type="button" class="sp-ticket sp-a-buy" :disabled="busy" :aria-label="`Buy ${SPN_FREE_SPINS} free spins for ${formatNumber(buyCost)}`" @click="openBuy">
          <SpArt name="scatter" :size="52" /><span>Buy the fiesta <b>{{ formatNumber(buyCost) }}</b></span>
        </button>
        <button type="button" class="sp-knob sp-a-auto" :class="{ 'is-on': autoplay.active }" :aria-label="autoplay.active ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="openAuto"><component :is="autoplay.active ? SquareIcon : RepeatIcon" /></button>
        <button type="button" class="sp-spin sp-a-spin" :class="`is-${buttonMode}`" :disabled="phase === 'loading'" :aria-label="buttonLabel" @click="press">
          <span class="sp-fan" :class="{ 'is-turning': phase === 'spinning' }" />
          <span class="sp-cap">{{ buttonMode === 'auto' ? autoplay.left : buttonMode }}</span>
        </button>
        <button type="button" class="sp-knob sp-a-turbo" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="toggleTurbo"><ZapIcon /></button>
      </div>
    </div>

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="SPINATA_BAR_THEME" :spin-cost="bet" :balance="balance" @start="startAuto" />
    <SpBuy v-model:open="showBuy" :cost="buyCost" :balance="balance" @buy="spin('buyBonus')" />
    <SpInfo v-model:open="showInfo" :bet="bet" :rtp="info.rtp" />
  </div>
</template>

<style scoped>
.sp {
  --round: 'Lilita One', 'Arial Black', sans-serif;
  --plain: 'Bricolage Grotesque', system-ui, sans-serif;
  --ink: #43152f;
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 320px;
  overflow: hidden;
  background: linear-gradient(#5dcccc, #ffe0a6 70%);
  color: var(--ink);
  font-family: var(--plain);
  user-select: none;
  container-type: inline-size;
}

.sp-scene { position: absolute; inset: 0; touch-action: manipulation; }
.sp-scene :deep(canvas) { display: block; }
.sp-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; font-size: 17px; font-weight: 800; text-align: center; }

.sp-strip { position: absolute; display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; padding: 0 3.5%; translate: -50% -50%; font-weight: 800; line-height: 1.25; text-align: center; pointer-events: none; }
.sp-strip.is-fiesta { grid-template-columns: auto minmax(0, 1fr) auto; }
.sp-words { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-count { display: flex; align-items: center; gap: 3px; font-family: var(--round); font-size: 1.12em; font-weight: 400; font-variant-numeric: tabular-nums; color: #d8145c; transition: color 1s; }
.is-night .sp-count { color: #7a0f3e; }

/* --- the table: cardboard, paper tags, a rosette that spins --- */
.sp-table { position: absolute; inset: auto 0 0; box-shadow: 0 -10px 22px rgb(70 20 30 / 0.28); }
.sp-table::before { position: absolute; inset: 0; background: url('/slots/spinata/table.webp') repeat-x 0 0 / auto 192px, #f1a961; transition: filter 1.1s; content: ''; }
.is-night .sp-table::before { filter: brightness(0.6) saturate(0.95) hue-rotate(-22deg); }
.sp-row {
  position: relative;
  display: grid;
  max-width: 1760px;
  margin: 0 auto;
  grid-template-columns: auto minmax(104px, 0.9fr) minmax(210px, 1.25fr) minmax(104px, 1fr) auto auto 148px auto;
  grid-template-areas: 'utils bal bet win buy auto spin turbo';
  align-items: center;
  column-gap: 14px;
  padding: 30px 30px 12px;
}
.sp-a-utils { grid-area: utils; }
.sp-a-bal { grid-area: bal; }
.sp-a-bet { grid-area: bet; }
.sp-a-win { grid-area: win; }
.sp-a-buy { grid-area: buy; }
.sp-a-auto { grid-area: auto; }
.sp-a-spin { grid-area: spin; }
.sp-a-turbo { grid-area: turbo; }

.sp-tag { display: grid; min-width: 0; height: 62px; align-content: center; justify-items: center; border: 6px solid transparent; border-width: 5px 12px 7px; border-image: url('/slots/spinata/tag.webp') 34 fill / 19px stretch; text-align: center; filter: drop-shadow(0 3px 2px rgb(90 45 10 / 0.35)); }
.sp-label { display: flex; align-items: center; font-size: 13px; font-weight: 700; line-height: 1.15; color: #94604a; }
.sp-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font-family: var(--round); font-size: 24px; font-weight: 400; font-variant-numeric: tabular-nums; line-height: 1.15; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); outline: none; }
input.sp-value { user-select: text; }
.sp-value.is-hot { color: #d8145c; animation: sp-pop 0.3s ease-out; }
.sp-tag.is-shake { animation: sp-shake 0.4s; }
.sp-bet { display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px; align-items: center; gap: 6px; }

.sp-knob { display: grid; width: 48px; height: 48px; flex: none; place-items: center; background: url('/slots/spinata/button.webp') center / 100% no-repeat; color: #0b7f76; filter: drop-shadow(0 3px 2px rgb(90 45 10 / 0.35)); transition: transform 0.12s, filter 0.15s; }
.sp-knob :deep(svg) { width: 20px; height: 20px; stroke-width: 3; }
.sp-knob:hover:not(:disabled) { transform: rotate(-4deg) scale(1.07); }
.sp-knob:active:not(:disabled) { transform: scale(0.92); }
.sp-knob:disabled { color: #cdb196; }
.sp-knob.is-on { color: #fffaf0; }
.sp-knob.is-on::before { position: absolute; width: 38px; height: 38px; border-radius: 50%; background: #f51f6d; content: ''; }
.sp-knob.is-on :deep(svg) { position: relative; }
.sp-knobs { display: flex; gap: 6px; }

.sp-spin { position: relative; width: 148px; height: 148px; margin: -58px 0 -4px; border-radius: 50%; transition: transform 0.16s cubic-bezier(0.3, 1.6, 0.5, 1); }
.sp-fan { position: absolute; inset: 0; background: url('/slots/spinata/spin-fan.webp') center / contain no-repeat; filter: drop-shadow(0 5px 4px rgb(90 25 20 / 0.45)); }
.sp-spin.is-spin:not(:disabled) .sp-fan { animation: sp-turn 26s linear infinite; }
.sp-fan.is-turning { animation: sp-turn 0.9s linear infinite; }
.sp-cap { position: absolute; inset: 21.5%; display: grid; place-items: center; background: url('/slots/spinata/spin-cap.webp') center / contain no-repeat; font-family: var(--round); font-size: 26px; line-height: 1; text-transform: uppercase; color: #d8145c; }
.sp-spin.is-whack { animation: sp-beat 0.7s ease-in-out infinite; }
.sp-spin.is-whack .sp-cap { font-size: 21px; }
.sp-spin:hover:not(:disabled) { transform: scale(1.04); }
.sp-spin:active:not(:disabled) { transform: scale(0.93); }
.sp-spin:disabled { filter: saturate(0.4); }

.sp-ticket { display: flex; height: 62px; align-items: center; gap: 6px; border: 8px solid transparent; border-width: 6px 16px; border-image: url('/slots/spinata/ticket.webp') 36 40 fill / 18px 20px stretch; font-size: 15px; font-weight: 800; line-height: 1.1; text-align: left; white-space: nowrap; color: #fffaf0; filter: drop-shadow(0 3px 2px rgb(90 45 10 / 0.35)); transition: transform 0.12s, filter 0.15s; }
.sp-ticket b { display: block; font-family: var(--round); font-size: 21px; font-weight: 400; color: #ffe27a; }
.sp-ticket:hover:not(:disabled) { transform: rotate(-1deg) scale(1.03); }
.sp-ticket:active:not(:disabled) { transform: scale(0.96); }
.sp-ticket:disabled { filter: saturate(0.5) brightness(0.97); }

.sp-knob:focus-visible, .sp-spin:focus-visible, .sp-ticket:focus-visible, .sp-value:focus-visible { outline: 3px solid #43152f; outline-offset: 1px; border-radius: 18px; }

.sp-sound { position: relative; }
.sp-mixer { position: absolute; bottom: 58px; left: 0; z-index: 5; display: grid; width: 236px; gap: 4px; padding: 12px 14px; border-radius: 12px; background: #fff3da; box-shadow: 0 0 0 4px #b9824c, 0 12px 26px rgb(60 20 30 / 0.45); font-size: 14px; font-weight: 700; }
.sp-mixer label { display: grid; min-height: 40px; grid-template-columns: 64px 1fr; align-items: center; }
.sp-mixer input { accent-color: #f51f6d; }
.sp-mixer input[type='checkbox'] { width: 22px; height: 22px; justify-self: end; }

@container (max-width: 1240px) {
  .sp-row { grid-template-columns: auto minmax(84px, 0.9fr) minmax(190px, 1.2fr) minmax(84px, 1fr) auto auto 132px auto; column-gap: 8px; padding-inline: 14px; }
  .sp-spin { width: 132px; height: 132px; margin-top: -46px; }
  .sp-cap { font-size: 23px; }
  .sp-ticket :deep(.sp-art) { display: none; }
}

@container (max-width: 920px) {
  .sp-row {
    max-width: 560px;
    grid-template-columns: repeat(4, minmax(44px, 1fr)) 132px;
    grid-template-areas: 'bal bal bal win win' 'bet bet bet bet spin' 'info info auto turbo spin' 'buy buy buy buy buy';
    gap: 7px 6px;
    padding: 32px 10px 10px;
  }
  .sp-a-utils { grid-area: info; justify-content: space-around; }
  .sp-knobs { gap: 0; }
  .sp-a-auto, .sp-a-turbo { justify-self: center; }
  .sp-tag { height: 54px; }
  .sp-value { font-size: 22px; }
  .sp-spin { width: 132px; height: 132px; margin: -8px 0; }
  .sp-ticket { height: 52px; justify-content: center; }
  .sp-ticket :deep(.sp-art) { display: inline-block; zoom: 0.8; }
  .sp-ticket b { display: inline; margin-left: 6px; }
}

/* A phone on its side: one thin row, the reels get the rest. */
@media (max-height: 480px) {
  .sp-row { max-width: none; grid-template-columns: auto minmax(64px, 1fr) minmax(156px, 1.2fr) minmax(64px, 1fr) auto auto 92px auto; grid-template-areas: 'utils bal bet win buy auto spin turbo'; column-gap: 4px; padding: 12px 8px 4px; }
  .sp-a-utils { grid-area: utils; }
  .sp-tag { height: 46px; border-width: 3px 8px 4px; }
  .sp-label { font-size: 10px; }
  .sp-label :deep(.slot-bal) { display: none; }
  .sp-value { font-size: 17px; }
  .sp-knob { width: 44px; height: 44px; }
  .sp-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 0; }
  .sp-spin { width: 92px; height: 92px; margin: -38px 0 -2px; }
  .sp-cap { font-size: 16px; }
  .sp-ticket { height: 46px; border-width: 4px 12px; font-size: 12px; }
  .sp-ticket :deep(.sp-art) { display: none; }
  .sp-ticket b { display: block; margin: 0; font-size: 16px; }
}

@keyframes sp-pop { 40% { transform: scale(1.14); } }
@keyframes sp-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@keyframes sp-beat { 50% { transform: scale(1.09); } }
@keyframes sp-turn { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
  .sp-fan, .sp-spin, .sp-value.is-hot { animation: none !important; }
  .sp-table { transition: none; }
}
</style>

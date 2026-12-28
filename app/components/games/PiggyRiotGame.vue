<script setup lang="ts">
// Piggy Riot: a full-bleed Pixi scene (app/utils/slots/piggyriot-stage.ts) with the console
// of the same cabinet under it. This component runs the round: it plays the server's result
// on the stage and settles once everything has been shown.
import '@fontsource/alfa-slab-one/latin-400.css'
import { InfoIcon, LoaderCircleIcon, MinusIcon, PlusIcon, RepeatIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import { costFor } from '#shared/money'
import { PIG_BUY_COST, PIG_COLORS, PIG_JACKPOTS, PIG_ROWS, type PigBuy, type PigColor, type PiggyRiotResult, type PigSymbol } from '#shared/slots/piggyriot'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import PrArt from '~/components/games/piggyriot/PrArt.vue'
import PrInfo from '~/components/games/piggyriot/PrInfo.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import type { PigHold } from '~/utils/slots/piggyriot-hold'
import type { PigShow } from '~/utils/slots/piggyriot-show'
import type { PigMemory, PigStage } from '~/utils/slots/piggyriot-stage'
import { PIGGY_BAR_THEME } from '~/utils/slots/slot-themes'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { turboPace } from '~/utils/slots/turbo-pace'

const info = findGame('piggyriot')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<PiggyRiotResult>('piggyriot')
const sound = usePiggyRiotSound()
const { soundOn, volume, musicVolume } = sound
const autoplay = useSlotAutoplay()

const embed = inject(GAME_EMBED, null)
const topBar = useTopBar()
/** The scene fills what the page's header leaves. */
const headroom = computed(() => (embed ? '3.5rem' : topBar.height.value))

// --- bet -------------------------------------------------------------------------
const LADDER = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000].flatMap(e => [e, 2 * e, 5 * e]).filter(v => v >= info.minBet && v <= info.maxBet)
const busy = computed(() => phase.value !== 'idle' || autoplay.active)
const editing = ref(false)
const draft = ref(bet.value)
const draftText = useAmountInput(draft, { integer: true, shorthand: true })
const betInput = ref<HTMLInputElement>()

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

const price = (buy: PigBuy) => costFor(bet.value, PIG_BUY_COST[buy])
const cheapest = computed(() => Math.min(...(Object.keys(PIG_BUY_COST) as PigBuy[]).map(price)))

// --- round state --------------------------------------------------------------------
type Phase = 'loading' | 'idle' | 'spinning' | 'showing'
const phase = ref<Phase>('loading')
const failed = ref(false)
const win = ref(0)
const winPop = ref(0)
const winText = computed(() => formatNumber(win.value < 1000 ? win.value : Math.floor(win.value)))
const respins = ref<number | null>(null)
const poor = ref(0)
const turbo = ref(readFlag('piggyriot-turbo'))
const message = ref('')
const showInfo = ref(false)
const showAuto = ref(false)
const showSound = ref(false)
const buttonMode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'showing' ? 'skip' : 'spin'
})
const buttonLabel = computed(() => ({ auto: `Stop autoplay, ${autoplay.left} left`, stop: 'Stop the reels', skip: 'Hurry up', spin: 'Spin' })[buttonMode.value])

const TIPS = [
    'Feed the pigs until one bursts',
    'Three pigs, seven ways to break the bank',
    'No win and no coin? Hungry pigs throw tantrums',
    `Fill the whole board for the GRAND: ${formatNumber(PIG_JACKPOTS.grand, false)}× your bet`,
    'A smashed pig comes back with gold in its cracks'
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
    if (stage) stage.clock.rate = pace()
    try {
        localStorage.setItem('piggyriot-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}

// --- the pigs' memory: decoration, kept in this browser -------------------------------------
const MEMORY = 'piggyriot-pigs'
function readMemory(): Record<PigColor, PigMemory> {
    const fresh = (): PigMemory => ({ fat: Math.random() * 1.6, smashed: 0 })
    const out = { red: fresh(), blue: fresh(), gold: fresh() }
    try {
        const saved = JSON.parse(localStorage.getItem(MEMORY) ?? '{}') as Partial<Record<PigColor, Partial<PigMemory>>>
        for (const color of PIG_COLORS) {
            const { fat, smashed } = saved[color] ?? {}
            if (Number.isFinite(fat)) out[color].fat = Math.max(0, Math.min(3.99, fat!))
            if (Number.isInteger(smashed) && smashed! >= 0) out[color].smashed = smashed!
        }
    } catch { /* nothing saved */ }
    return out
}
const memory = readMemory()
function remember() {
    if (stage) for (const color of PIG_COLORS) memory[color].fat = stage.fatness[color]
    try {
        localStorage.setItem(MEMORY, JSON.stringify(memory))
    } catch { /* storage blocked */ }
}

// --- the scene ---------------------------------------------------------------------------------
const rootEl = ref<HTMLElement>()
const canvasEl = ref<HTMLElement>()
const consoleEl = ref<HTMLElement>()
const place = ref({ pigs: {} as Record<PigColor, { x: number, y: number, size: number }>, scale: 1, side: 0, floor: 0 })
let app: import('pixi.js').Application | null = null
let stage: PigStage | null = null
let show: PigShow | null = null
let hold: PigHold | null = null
let observer: ResizeObserver | null = null
let destroyed = false
let lastGrid: PigSymbol[][] = [['king', 'red', 'apple'], ['vault', 'wild', 'queen'], ['mallet', 'blue', 'sack'], ['ace', 'apple', 'jack'], ['sack', 'gold', 'vault']]
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const timing = turboPace(() => turbo.value, calm)
const pace = () => timing.rate()

async function build() {
    try {
        const [P, { PigArt }, { PigStage: Stage }, { PigShow: Show }, { PigHold: Hold }] = await Promise.all([
            import('pixi.js'),
            import('~/utils/slots/piggyriot-art'),
            import('~/utils/slots/piggyriot-stage'),
            import('~/utils/slots/piggyriot-show'),
            import('~/utils/slots/piggyriot-hold'),
            document.fonts.load('24px "Alfa Slab One"').catch(() => {})
        ])
        const art = await PigArt.load(P)
        if (destroyed || !canvasEl.value) return art.destroy()
        const size = { width: canvasEl.value.clientWidth, height: canvasEl.value.clientHeight }
        const made = await initSlotPixiApp(P.Application, size, () => destroyed)
        if (!made) return art.destroy()
        app = made
        canvasEl.value.appendChild(app.canvas)
        stage = new Stage(P, app, art, {
            sound: (name, k, pan) => sound.play(name, k, pan),
            placed: at => (place.value = at)
        }, quiet, memory)
        stage.clock.rate = pace()
        stage.rest(lastGrid)
        stage.setJackpots(multiple => formatNumber(multiple * bet.value))
        show = new Show(stage)
        hold = new Hold(stage, {
            amount: multiple => formatNumber(multiple * bet.value),
            total: multiple => (win.value = holdFrom + multiple * bet.value),
            message: text => (message.value = text),
            left: n => (respins.value = n),
            heat: heat => sound.setHeat(heat),
            beat: calm,
            smashed: color => broken.push(color)
        })
        observer = new ResizeObserver(resize)
        observer.observe(canvasEl.value)
        if (consoleEl.value) observer.observe(consoleEl.value)
        resize()
        phase.value = 'idle'
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && win.value === 0 && !aiming.value) idleTip()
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
    stage.resize(width, height, consoleEl.value.offsetHeight + 4)
}

watch(bet, () => stage?.setJackpots(multiple => formatNumber(multiple * bet.value)))

function onPointer(event: PointerEvent) {
    const rect = canvasEl.value?.getBoundingClientRect()
    if (rect) stage?.point(event.clientX - rect.left, event.clientY - rect.top)
}

// --- timing -------------------------------------------------------------------------------------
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

// --- the round --------------------------------------------------------------------------------------
/** Pigs smashed this round, for the glue. */
let broken: PigColor[] = []
/** What the meter showed when the hold & spin began. */
let holdFrom = 0

async function spin(buy?: PigBuy) {
    if (phase.value !== 'idle' || !stage || destroyed) return
    sound.unlock()
    editing.value = false
    const cost = buy ? price(buy) : bet.value
    if (balance.value < cost) {
        poor.value++
        sound.play('gasp')
        message.value = 'Not enough coins and chips for this bet'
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
        respins.value = null
        message.value = buy ? 'Mind the shards' : 'Good luck'
        sound.play('spin')
        stage!.startReels()
    })
    if (destroyed || !stage) return
    if (!data) {
        if (started) {
            setBalance(before)
            await stage.land(lastGrid, new Set(), () => {})
        }
        autoplay.stop()
        message.value = errorMsg.value || 'The spin did not go through'
        phase.value = 'idle'
        return
    }
    const result = data.gameData
    // The reels always turn for a moment, however fast the server is.
    const least = turbo.value ? 130 : 380
    const spent = performance.now() - at
    if (spent < least) await wait((least - spent) * stage.clock.rate)

    try {
        await present(result, data.payout, buy)
    } catch (error) {
        console.error(error)
        autoplay.stop()
    }
    if (destroyed) return
    calm()
    stage.clock.cancel(meter)
    win.value = data.payout
    setBalance(data.balance)
    remember()
    respins.value = null
    phase.value = 'idle'
    isSpinning.value = false
    if (data.payout > 0) message.value = `You won ${formatNumber(data.payout)}`
    else idleTip()
    const again = autoplay.finish({ payout: data.payout, bet: bet.value, bonus: !!result.bonus }, balance.value, bet.value)
    if (again) {
        await wait(turbo.value ? 120 : 420)
        if (autoplay.active && !destroyed) void spin()
    }
}

async function present(result: PiggyRiotResult, payout: number, buy?: PigBuy) {
    const s = stage!
    const amount = (multiple: number) => multiple * bet.value
    const reels = result.tantrum?.before ?? result.grid
    const bursting = result.coins.filter(coin => coin.burst)
    // Theatre: now and then a coin that bursts nothing gets the same breathless treatment.
    const scare = !bursting.length && result.coins.length && !turbo.value && Math.random() < 0.075 ? result.coins.at(-1)! : null
    const special = bursting[0] ?? scare
    const slow = new Set<number>()
    if (special && !buy) for (let col = special.col + 1; col < reels.length; col++) slow.add(col)
    let seen = 0
    await s.land(reels, slow, (col) => {
        for (const coin of result.coins) if (coin.col === col) sound.play('coin', seen++)
        if (slow.has(col + 1)) sound.play('riser', 0.9)
    })
    lastGrid = result.grid
    phase.value = 'showing'

    if (result.tantrum) {
        const names = { red: 'Cannonball!', blue: 'Huff and puff!', gold: 'Stampede!' }
        message.value = names[result.tantrum.pig]
        await s.tantrum(result.tantrum, result.grid)
    }

    const plain = result.coins.filter(coin => coin !== scare && !coin.burst)
    const feeding = Promise.all(plain.map((coin, i) => s.feed(coin, i)))

    if (result.wins.length) {
        const big = result.baseWin >= 5
        s.showWins(result.wins, result.grid, big)
        sound.play('win', Math.min(6, Math.log2(1 + result.baseWin) * 1.5))
        const ways = result.wins.reduce((sum, w) => sum + w.ways, 0)
        message.value = `${ways} ${ways === 1 ? 'way' : 'ways'} · ${formatNumber(amount(result.baseWin))}`
        const { isBigWin } = await import('~/utils/slots/piggyriot-show')
        const base = Math.min(amount(result.baseWin), payout)
        void countTo(base, big ? 800 : 450)
        if (big) s.cheer(1100)
        await wait(big ? 1000 : autoplay.active || special ? 620 : 480)
        if (isBigWin(result.baseWin)) await timing.moment(() => show!.celebrate(base, result.baseWin, format, autoplay.active))
    }

    if (scare) {
        await s.feed(scare, 0)
        await s.suspense(scare.color, false, 1100)
        message.value = 'Phew'
    }
    if (!result.bonus) {
        // A quick spin does not wait for the pigs to finish chewing.
        if (!result.wins.length && plain.length && !turbo.value) await wait(240)
        void feeding.then(remember)
        return
    }

    await feeding
    await timing.moment(() => playHold(result, result.bonus!, bursting, payout, buy))
}

async function playHold(result: PiggyRiotResult, bonus: NonNullable<PiggyRiotResult['bonus']>, bursting: PiggyRiotResult['coins'], payout: number, buy?: PigBuy) {
    const s = stage!
    autoplay.bonusHit()
    broken = []
    holdFrom = Math.min(result.baseWin * bet.value, payout)
    sound.duck(0.3)
    message.value = ''
    for (const [i, coin] of bursting.entries()) {
        await s.feed(coin, 0)
        if (buy) await s.swing(coin.color)
        else await s.suspense(coin.color, true, i ? 1000 : 1700)
        s.burst(coin.color)
        broken.push(coin.color)
        await wait(i < bursting.length - 1 ? 420 : 620)
    }
    if (result.panic.length) {
        const { showTitle } = await import('~/utils/slots/piggyriot-show')
        message.value = result.panic.length > 1 ? 'The others panic!' : 'The next one panics!'
        await showTitle(s, 'panic', { hold: 420, size: 0.8 })
        for (const color of result.panic) {
            await s.suspense(color, true, 850)
            s.burst(color)
            broken.push(color)
            await wait(420)
        }
    }
    s.clearWins()
    sound.setMusic('riot')
    sound.duck(1, 0.6)
    calm()
    await hold!.play(bonus, result.coins.map(({ col, row }) => ({ col, row: PIG_ROWS - 1 - row })))
    calm()
    sound.duck(0.25)
    const won = payout - holdFrom
    await show!.celebrate(won, won / bet.value, format, autoplay.active)
    win.value = payout
    respins.value = null
    message.value = 'Back in one piece'
    sound.setMusic('hall')
    sound.duck(1, 0.8)
    await hold!.leave()
    s.rest(result.grid)
    await Promise.all(broken.map((color, i) => wait(i * 260).then(() => {
        memory[color].smashed++
        return s.glue(color, memory[color].smashed)
    })))
}

/** The number line's text: every digit while it fits, else short. */
function format(value: number) {
    const full = formatNumber(Math.floor(value), false)
    return full.length <= 9 ? full : formatNumber(value)
}

// --- controls ----------------------------------------------------------------------------------------------
function press() {
    sound.unlock()
    if (aiming.value) return closeAim()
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
    else if (phase.value === 'idle') {
        closeAim()
        showAuto.value = true
    }
}

// Buying: take the mallet off the wall and pick a pig.
const aiming = ref(false)
const picked = ref<PigBuy | null>(null)
const TAGS: { id: PigColor, name: string }[] = [{ id: 'red', name: 'Boom' }, { id: 'blue', name: 'Grow' }, { id: 'gold', name: 'Greed' }]
const PICKED: Record<PigBuy, string> = {
    red: 'Bombs multiply coins and the whole board',
    blue: 'The board grows to six rows, with a gift in every row',
    gold: 'Piglets add up the board, coins get gilded',
    riot: 'Bombs, new rows and piglets, all at once'
}
function openAim() {
    if (phase.value !== 'idle' || autoplay.active || !stage) return
    sound.unlock()
    aiming.value = true
    picked.value = null
    stage.clearWins()
    stage.aim(true)
}
function closeAim() {
    if (!aiming.value) return
    aiming.value = false
    picked.value = null
    stage?.aim(false)
}
function pick(buy: PigBuy) {
    picked.value = buy
    sound.play('click')
    stage?.pick(buy === 'riot' ? PIG_COLORS : [buy])
}
function smash() {
    const buy = picked.value
    if (!buy || balance.value < price(buy)) return
    closeAim()
    void spin(buy)
}

function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape' && (aiming.value || showSound.value)) {
        event.preventDefault()
        showSound.value = false
        closeAim()
        return
    }
    if (event.code !== 'Space' || showInfo.value || showAuto.value) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return
    // A focused button on the console would click as well.
    if (event.target instanceof HTMLButtonElement && aiming.value) return
    event.preventDefault()
    if (event.type === 'keydown' && !event.repeat) {
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        press()
    }
}
function onDown(event: PointerEvent) {
    if (showSound.value && !(event.target as HTMLElement).closest('.pr-sound')) showSound.value = false
}
function onScene() {
    if (phase.value === 'showing' || phase.value === 'spinning') hurry()
}

const soundIcon = computed(() => (!soundOn.value || volume.value <= 0 ? VolumeXIcon : volume.value < 40 ? Volume1Icon : Volume2Icon))
const notePlace = computed(() => ({ top: `${place.value.floor}px`, maxWidth: `${920 * place.value.scale}px`, fontSize: `${Math.max(12, Math.min(20, 19 * place.value.scale))}px` }))

onMounted(() => {
    sound.start()
    void build()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('pointerdown', onDown, true)
})
onBeforeUnmount(() => {
    destroyed = true
    remember()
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
    stage = app = show = hold = null
})
</script>

<template>
  <div ref="rootEl" class="pr" :style="{ '--headroom': headroom }" @pointermove="onPointer">
    <h1 class="sr-only">Piggy Riot</h1>
    <div ref="canvasEl" class="pr-scene" @pointerdown="onScene" />

    <div v-if="phase === 'loading'" class="pr-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Waking the pigs…</p></template>
    </div>

    <!-- Pick a pig to smash -->
    <Transition name="pr-fade">
      <div v-if="aiming" class="pr-aim" role="group" aria-label="Pick a pig to smash">
        <button
          v-for="tag in TAGS"
          :key="tag.id"
          type="button"
          class="pr-target"
          :class="{ 'is-on': picked === tag.id || picked === 'riot' }"
          :style="{ left: `${place.pigs[tag.id].x}px`, top: `${place.pigs[tag.id].y}px`, width: `${place.pigs[tag.id].size}px`, height: `${place.pigs[tag.id].size}px` }"
          :aria-pressed="picked === tag.id"
          :aria-label="`${tag.name}, ${formatNumber(price(tag.id))}`"
          @click="pick(tag.id)"
        >
          <span class="pr-tag"><b>{{ tag.name }}</b>{{ formatNumber(price(tag.id)) }}</span>
        </button>
        <div class="pr-offer">
          <p>{{ picked ? PICKED[picked] : 'Pick a pig, or take all three' }}</p>
          <div>
            <button type="button" class="pr-pill is-pale" @click="closeAim">Cancel</button>
            <button v-if="picked !== 'riot'" type="button" class="pr-pill is-pale" @click="pick('riot')">All three <b>{{ formatNumber(price('riot')) }}</b></button>
            <button v-if="picked" type="button" class="pr-pill" :disabled="balance < price(picked)" @click="smash">
              {{ balance < price(picked) ? 'Too little for' : 'Smash for' }} <b>{{ formatNumber(price(picked)) }}</b>
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <p v-show="phase !== 'loading' && !aiming" class="pr-note" :style="notePlace" aria-live="polite">
      <span v-if="respins !== null" class="pr-left">{{ respins }} {{ respins === 1 ? 'respin' : 'respins' }}</span>{{ message }}
    </p>

    <!-- The console -->
    <div ref="consoleEl" class="pr-console" :class="{ 'is-hidden': aiming }">
      <div class="pr-deck">
        <div class="pr-well pr-a-bal" :class="{ 'is-shake': poor }" :key="`b${poor}`">
          <span class="pr-label"><SlotBalanceIcons />Balance</span>
          <span class="pr-value" :class="{ 'is-long': formatNumber(balance).length > 6 }">{{ formatNumber(balance) }}</span>
        </div>
        <div class="pr-well pr-a-win" aria-live="off">
          <span class="pr-label">Win</span>
          <span :key="winPop" class="pr-value" :class="{ 'is-hot': win > 0, 'is-long': winText.length > 6 }">{{ winText }}</span>
        </div>
        <div class="pr-bet pr-a-bet">
          <button type="button" class="pr-knob" aria-label="Lower bet" :disabled="busy || bet <= info.minBet" @click="betDown"><MinusIcon /></button>
          <div class="pr-well">
            <span class="pr-label">Bet</span>
            <input v-if="editing" ref="betInput" v-model="draftText" class="pr-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commitBet" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
            <button v-else type="button" class="pr-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="editBet">{{ formatNumber(bet) }}</button>
          </div>
          <button type="button" class="pr-knob" aria-label="Raise bet" :disabled="busy || bet >= info.maxBet" @click="betUp"><PlusIcon /></button>
        </div>

        <button type="button" class="pr-snout pr-a-spin" :class="`is-${buttonMode}`" :disabled="phase === 'loading'" :aria-label="buttonLabel" @click="press">
          <span>{{ buttonMode === 'auto' ? autoplay.left : buttonMode }}</span>
        </button>

        <div class="pr-knobs pr-a-mods">
          <button type="button" class="pr-knob" :class="{ 'is-on': autoplay.active }" :aria-label="autoplay.active ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="openAuto"><component :is="autoplay.active ? SquareIcon : RepeatIcon" /></button>
          <button type="button" class="pr-knob" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="toggleTurbo"><ZapIcon /></button>
        </div>
        <div class="pr-knobs pr-a-utils">
          <button type="button" class="pr-knob" aria-label="Pays and rules" title="Pays and rules" @click="closeAim(), sound.play('click'), showInfo = true"><InfoIcon /></button>
          <div class="pr-sound">
            <button type="button" class="pr-knob" aria-label="Sound" title="Sound" :aria-expanded="showSound" @click="sound.unlock(), showSound = !showSound"><component :is="soundIcon" /></button>
            <div v-if="showSound" class="pr-mixer" role="group" aria-label="Sound">
              <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
              <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
              <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            </div>
          </div>
        </div>

        <button type="button" class="pr-pill pr-smash pr-a-smash" :disabled="busy" :aria-label="`Smash a pig, from ${formatNumber(cheapest)}`" @click="openAim">
          <PrArt name="mallet" :size="44" />
          <span><i>Smash a pig</i><b>from {{ formatNumber(cheapest) }}</b></span>
        </button>
      </div>
    </div>

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="PIGGY_BAR_THEME" :spin-cost="bet" :balance="balance" @start="startAuto" />
    <PrInfo v-model:open="showInfo" :bet="bet" :rtp="info.rtp" />
  </div>
</template>

<style scoped>
.pr {
  --slab: 'Alfa Slab One', Georgia, serif;
  --plain: 'Bricolage Grotesque', system-ui, sans-serif;
  --ink: #4a0f1c;
  --cream: #fff3df;
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 320px;
  overflow: hidden;
  background: #d98c84;
  color: var(--ink);
  font-family: var(--plain);
  user-select: none;
  container-type: inline-size;
}

.pr-scene { position: absolute; inset: 0; touch-action: manipulation; }
.pr-scene :deep(canvas) { display: block; }

.pr-loading { position: absolute; inset: 0 0 30%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; font-size: 17px; font-weight: 800; text-align: center; color: var(--cream); }

/* --- console: enamel deck, sunken readouts, a snout to press --- */
.pr-console { position: absolute; inset: auto 0 0; display: grid; justify-items: center; padding: 0 8px 8px; transition: transform 0.35s cubic-bezier(0.3, 1.2, 0.4, 1), opacity 0.2s; }
.pr-console.is-hidden { transform: translateY(105%); opacity: 0; }

.pr-note { position: absolute; left: 50%; translate: -50% -50%; overflow: hidden; font-weight: 800; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; color: #7d1226; pointer-events: none; }
.pr-left { margin-right: 10px; font-family: var(--slab); font-weight: 400; color: #c01a35; }

.pr-deck {
  position: relative;
  display: grid;
  width: min(100%, 1240px);
  grid-template-columns: auto minmax(110px, 1fr) minmax(200px, 1.3fr) 156px minmax(96px, auto) minmax(110px, 1.2fr) auto;
  grid-template-areas: 'utils bal bet spin mods win smash';
  align-items: center;
  column-gap: 10px;
  border: 22px solid transparent;
  border-width: 16px 22px;
  border-image: url('/slots/piggyriot/deck.webp') 100 fill / 26px stretch;
  filter: drop-shadow(0 8px 14px rgb(70 10 20 / 0.45));
}
.pr-a-bal { grid-area: bal; }
.pr-a-win { grid-area: win; }
.pr-a-bet { grid-area: bet; }
.pr-a-spin { grid-area: spin; }
.pr-a-mods { grid-area: mods; }
.pr-a-utils { grid-area: utils; }
.pr-a-smash { grid-area: smash; }

.pr-well {
  display: grid;
  min-width: 0;
  height: 62px;
  align-content: center;
  justify-items: center;
  border: 12px solid transparent;
  border-width: 6px 12px;
  border-image: url('/slots/piggyriot/well.webp') 62 fill / 20px stretch;
  text-align: center;
}
.pr-label { display: flex; align-items: center; font-size: 12px; font-weight: 700; line-height: 1.2; color: #ffc9b0; }
.pr-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font-family: var(--slab); font-size: 21px; font-variant-numeric: tabular-nums; line-height: 1.25; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: #fff1d6; outline: none; }
input.pr-value { user-select: text; }
.pr-value.is-hot { color: #ffd45e; animation: pr-pop 0.3s ease-out; }
.pr-well.is-shake { animation: pr-shake 0.4s; }

.pr-bet { display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px; align-items: center; gap: 4px; }

.pr-knob { display: grid; width: 48px; height: 48px; flex: none; place-items: center; background: url('/slots/piggyriot/button.webp') center / 100% no-repeat; color: #a30d28; transition: transform 0.12s, filter 0.15s; }
.pr-knob :deep(svg) { width: 19px; height: 19px; stroke-width: 3; }
.pr-knob:hover:not(:disabled) { filter: brightness(1.06); transform: scale(1.06); }
.pr-knob:active:not(:disabled) { transform: scale(0.92); }
.pr-knob:disabled { filter: saturate(0.5) brightness(0.88); color: #b98a80; }
.pr-knob.is-on { filter: sepia(0.5) saturate(3.4) hue-rotate(-28deg) brightness(0.94); color: #7d0a1c; }
.pr-knobs { display: flex; justify-content: center; gap: 4px; }

.pr-snout {
  position: relative;
  width: 156px;
  height: 136px;
  margin: -42px 0 -6px;
  background: url('/slots/piggyriot/snout.webp') center / contain no-repeat;
  filter: drop-shadow(0 6px 5px rgb(90 15 25 / 0.45));
  transition: transform 0.14s cubic-bezier(0.3, 1.6, 0.5, 1), filter 0.15s;
}
.pr-snout span { position: absolute; inset: auto 0 21%; font-family: var(--slab); font-size: 16px; line-height: 1; text-align: center; text-transform: capitalize; color: #8c1027; }
.pr-snout.is-auto span { font-size: 21px; }
.pr-snout.is-spin:not(:disabled) { animation: pr-sniff 4.5s ease-in-out infinite; }
.pr-snout:hover:not(:disabled) { filter: drop-shadow(0 6px 5px rgb(90 15 25 / 0.45)) brightness(1.05); }
.pr-snout:active:not(:disabled) { animation: none; transform: scale(0.93, 0.88) translateY(5px); }
.pr-snout:disabled { filter: grayscale(0.6); }

.pr-pill {
  min-height: 46px;
  border: 14px solid transparent;
  border-width: 4px 18px;
  border-image: url('/slots/piggyriot/pill.webp') 94 fill / 24px stretch;
  font-size: 15px;
  font-weight: 800;
  line-height: 1.1;
  white-space: nowrap;
  color: #fff3df;
  transition: transform 0.12s, filter 0.15s;
}
.pr-pill b { margin-left: 4px; font-family: var(--slab); font-weight: 400; color: #ffdc7d; }
.pr-pill:hover:not(:disabled) { filter: brightness(1.09); }
.pr-pill:active:not(:disabled) { transform: scale(0.96); }
.pr-pill:disabled { filter: saturate(0.45) brightness(0.86); }
.pr-pill.is-pale { border-image-source: url('/slots/piggyriot/deck.webp'); border-image-slice: 100 fill; border-image-width: 18px; color: var(--ink); }
.pr-pill.is-pale b { color: #b0102c; }

.pr-smash { display: flex; align-items: center; gap: 8px; height: 62px; text-align: left; }
.pr-smash i { font-style: normal; }
.pr-smash b { display: block; margin: 2px 0 0; font-size: 17px; }

.pr-knob:focus-visible, .pr-snout:focus-visible, .pr-pill:focus-visible, .pr-value:focus-visible, .pr-target:focus-visible { outline: 3px solid #fff3df; outline-offset: 1px; border-radius: 18px; }

.pr-sound { position: relative; }
.pr-mixer { position: absolute; bottom: 58px; left: 0; z-index: 5; display: grid; width: 236px; gap: 4px; padding: 12px 14px; border-radius: 16px; background: var(--cream); box-shadow: 0 0 0 3px #e2a13a, 0 12px 30px rgb(60 10 20 / 0.5); font-size: 14px; font-weight: 700; }
.pr-mixer label { display: grid; min-height: 40px; grid-template-columns: 64px 1fr; align-items: center; }
.pr-mixer input { accent-color: #c01a35; }
.pr-mixer input[type='checkbox'] { width: 22px; height: 22px; justify-self: end; }

/* --- pick a pig --- */
.pr-aim { position: absolute; inset: 0; z-index: 3; cursor: none; }
.pr-target { position: absolute; translate: -50% -50%; border-radius: 50%; cursor: none; }
.pr-tag { position: absolute; top: 74%; left: 50%; display: grid; min-width: 92px; padding: 5px 12px 7px; border-radius: 6px; rotate: -3deg; translate: -50% 0; background: #fff3df; box-shadow: 0 0 0 2px #d8203c, 0 5px 10px rgb(50 5 15 / 0.5); font-family: var(--slab); font-size: clamp(14px, 1.6cqi + 6px, 20px); line-height: 1.15; color: #b0102c; transition: scale 0.18s cubic-bezier(0.3, 1.7, 0.5, 1); }
.pr-tag b { font-family: var(--plain); font-size: 13px; font-weight: 800; color: var(--ink); }
.pr-target:nth-child(2) .pr-tag { rotate: 2deg; }
.pr-target.is-on .pr-tag { scale: 1.14; background: #ffd873; }
.pr-offer { position: absolute; inset: auto 0 14px; display: grid; justify-items: center; gap: 12px; padding: 0 10px; cursor: default; }
.pr-offer p { font-size: clamp(17px, 2.4cqi, 26px); font-weight: 800; text-align: center; color: #fff6e6; text-shadow: 0 2px 0 rgb(74 15 28 / 0.8), 0 0 16px rgb(40 5 15 / 0.9); }
.pr-offer div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.pr-offer .pr-pill { min-height: 54px; cursor: pointer; }

.pr-fade-enter-active, .pr-fade-leave-active { transition: opacity 0.2s; }
.pr-fade-enter-from, .pr-fade-leave-to { opacity: 0; }

@container (max-width: 1130px) {
  .pr-deck { grid-template-columns: auto minmax(96px, 1fr) minmax(190px, 1.3fr) 136px auto minmax(96px, 1.1fr) auto; column-gap: 6px; border-width: 16px 18px; }
  .pr-smash { gap: 4px; border-width: 4px 10px; }
  .pr-smash i { display: none; }
  .pr-smash b { font-size: 15px; white-space: normal; width: min-content; }
}

@container (max-width: 820px) {
  .pr-console { padding: 0 2px 4px; }
  .pr-deck {
    grid-template-columns: minmax(0, 1fr) 138px minmax(0, 1fr);
    grid-template-areas: 'bal spin win' 'bet spin mods' 'bet spin utils' 'smash smash smash';
    gap: 5px 6px;
    max-width: 560px;
    border-width: 14px 15px;
  }
  .pr-snout { width: 150px; height: 131px; margin: -30px -6px 0; align-self: center; }
  .pr-well { height: 56px; }
  .pr-value { font-size: 18px; }
  .pr-value.is-long { font-size: 14px; line-height: 1.6; }
  .pr-bet { grid-template-columns: 1fr 1fr; justify-items: center; gap: 5px 0; }
  .pr-bet .pr-well { grid-column: 1 / -1; grid-row: 1; width: 100%; }
  .pr-knobs { justify-content: space-evenly; gap: 0; }
  .pr-mixer { right: 0; left: auto; }
  .pr-smash { width: 100%; height: 50px; justify-content: center; justify-self: stretch; gap: 8px; margin-top: 2px; }
  .pr-smash span { display: flex; align-items: baseline; gap: 8px; }
  .pr-smash i { display: inline; }
  .pr-smash b { width: auto; margin: 0; font-size: 17px; white-space: nowrap; }
}

@container (max-width: 385px) {
  .pr-label :deep(.slot-bal) { display: none; }
}

/* A phone on its side: one thin row, the reels get the rest. */
@media (max-height: 480px) {
  .pr-console { padding-bottom: 2px; }
  .pr-deck { grid-template-columns: auto minmax(70px, 1fr) minmax(164px, 1.2fr) 104px auto minmax(70px, 1fr) auto; column-gap: 5px; border-width: 6px 14px; }
  .pr-well { height: 48px; border-width: 3px 8px; }
  .pr-label { font-size: 10px; }
  .pr-label :deep(.slot-bal) { display: none; }
  .pr-value { font-size: 17px; }
  .pr-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 0; }
  .pr-knob { width: 44px; height: 44px; }
  .pr-knobs { gap: 0; }
  .pr-smash { height: 46px; }
  .pr-snout { width: 104px; height: 91px; margin: -30px auto -6px; }
  .pr-snout span { font-size: 13px; }
}

@keyframes pr-pop { 40% { transform: scale(1.14); } }
@keyframes pr-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@keyframes pr-sniff { 0%, 82%, 100% { transform: none; } 86% { transform: translateY(-3px) scale(1.03, 0.97); } 90% { transform: scale(0.98, 1.03); } 94% { transform: translateY(-2px) scale(1.02, 0.98); } }

@media (prefers-reduced-motion: reduce) {
  .pr-snout, .pr-value.is-hot { animation: none !important; }
  .pr-console { transition: none; }
}
</style>

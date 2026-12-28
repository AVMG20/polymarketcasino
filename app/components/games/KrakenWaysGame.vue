<script setup lang="ts">
import '@fontsource/cinzel/700.css'
import '@fontsource/cinzel/900.css'
import '@fontsource/alfa-slab-one/400.css'
import type { Application } from 'pixi.js'
import {
    applyKrakenTumble, krakenwaysStake, krakenWinCells, KW_DEEP_SPINS, KW_MARKS, KW_MAX_WAYS, KW_MAX_WIN, KW_MIDNIGHT_SPINS, KW_SCATTER,
    type KrakenBoard, type KrakenBuy, type KrakenDeep, type KrakenSpin, type KrakenWaysResult
} from '#shared/slots/krakenways'
import { findGame } from '#shared/games/registry'
import { payFor, sumCoins } from '#shared/money'
import type { SlotAutoSettings, SlotBuyOption, SlotSpinMode } from '~/utils/slots/slot-controls'
import KwConsole from '~/components/games/krakenways/KwConsole.vue'
import KwInfo from '~/components/games/krakenways/KwInfo.vue'
import { useKrakenWaysSound } from '~/composables/krakenways-sound'
import { kwArt, loadKwScene, loadKwTextures, loadKwTitle, KW_SCENES, KW_TITLES } from '~/utils/slots/krakenways-assets'
import { kwMinHeight, kwPlacement } from '~/utils/slots/krakenways-layout'
import { kwBanner, kwBigWin, KwDive, kwDescend, kwFaceToFace, kwMove, kwPlunge, kwRelease, kwSceneAt, kwSettle, kwSurface, kwTierOf, kwWake, type KwBigWin } from '~/utils/slots/krakenways-show'
import { KwStage } from '~/utils/slots/krakenways-stage'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'

/**
 * Kraken Ways. The server resolves the whole round (base spin and dive); this
 * component plays it back on the stage, spin by spin, and only then settles.
 */
const info = findGame('krakenways')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, balance, setBalance, spin } = useSlotGame<KrakenWaysResult>('krakenways')
const autoplay = useSlotAutoplay()
const sound = useKrakenWaysSound()
const { soundEnabled, soundVolume, musicVolume } = sound

const LADDER: number[] = []
for (let p = 1; p <= info.maxBet; p *= 10) for (const m of [1, 2, 5]) if (p * m >= info.minBet && p * m <= info.maxBet) LADDER.push(p * m)

const root = ref<HTMLElement>()
const host = ref<HTMLElement>()
const deck = ref<HTMLElement>()
const placement = shallowRef(kwPlacement(1040, 880))
const minHeight = ref(560)
const progress = ref(0)
const ready = ref(false)
const failed = ref(false)
const showInfo = ref(false)
const turbo = ref(false)
const winMeter = ref(0)
const winPulse = ref(0)
/** Between a press of the button and the end of the reveal. */
const playing = ref(false)
const waiting = ref(false)
const hurried = ref(false)
const celebrating = ref(false)

const spinMode = computed<SlotSpinMode>(() => {
    if (celebrating.value) return 'skip'
    if (!playing.value) return 'spin'
    if (waiting.value || hurried.value) return 'wait'
    return 'stop'
})
const canSpin = computed(() => ready.value && !isSpinning.value && balance.value >= bet.value)
const buys = computed<SlotBuyOption[]>(() => [
    {
        id: 'deep', title: 'The Deep', cost: krakenwaysStake(bet.value, { buy: 'deep' }), image: kwArt('buy-deep'),
        description: `${KW_DEEP_SPINS[0]} free spins or more, starting at the surface. The multiplier never resets.`
    },
    {
        id: 'midnight', title: 'Midnight dive', cost: krakenwaysStake(bet.value, { buy: 'midnight' }), image: kwArt('buy-midnight'),
        description: `${KW_MIDNIGHT_SPINS} free spins from ${formatNumber(KW_MARKS[1]!.metres, false)} metres down: ×${KW_MARKS[1]!.tumbles + 1}, a reel held open, a Kraken move every spin.`
    }
])

let app: Application | null = null
let stage: KwStage | null = null
const bigWin = shallowRef<KwBigWin | null>(null)
let observer: ResizeObserver | null = null
let destroyed = false
let nextTimer: ReturnType<typeof setTimeout> | null = null
const IDLE_BOARD: KrakenBoard = { reels: [[9, 0, 5], [1, 8, 3, 6], [7, 2, 4], [6, 11, 1, 5, 9], [3, 8], [5, 2, 7, 4]], top: [2, 10, 6, 0] }
const IDLE_LINES = [`Up to ${formatNumber(KW_MAX_WAYS, false)} ways`, 'Something is watching the glass', '4 bathyspheres cut the bell loose', `Wins up to ${formatNumber(KW_MAX_WIN, false)}× your bet`]
let idleLine = 0

function resize() {
    if (!root.value || !app || !stage) return
    minHeight.value = kwMinHeight(root.value.clientWidth)
    const width = root.value.clientWidth
    const height = root.value.clientHeight
    if (width === 0 || height === 0) return
    app.renderer.resize(width, height)
    placement.value = stage.resize(width, height)
}

/** Keep the console on the bell when the picture shakes or falls. */
function follow(x: number, y: number, scale: number, alpha: number) {
    const el = deck.value
    if (!el) return
    el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    el.style.opacity = String(alpha)
    el.style.visibility = alpha < 0.05 ? 'hidden' : 'visible'
}

onMounted(async () => {
    window.addEventListener('pointerdown', sound.unlock)
    window.addEventListener('keydown', sound.unlock)
    minHeight.value = kwMinHeight(root.value!.clientWidth)
    await nextTick()
    try {
        const { Application: PixiApplication } = await import('pixi.js')
        const [textures] = await Promise.all([
            loadKwTextures((done) => { progress.value = done }),
            loadKwScene('wreck'),
            document.fonts.load('900 22px Cinzel'),
            document.fonts.load('700 22px Cinzel'),
            document.fonts.load('40px "Alfa Slab One"')
        ])
        if (destroyed) return
        app = await initSlotPixiApp(PixiApplication, { width: root.value!.clientWidth, height: root.value!.clientHeight }, () => destroyed)
        if (!app) return
        app.canvas.style.display = 'block'
        host.value!.appendChild(app.canvas)
        stage = new KwStage(app, textures, IDLE_BOARD, { sound: sound.play, view: follow, amount: value => formatNumber(value) })
        stage.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        stage.kraken.open = 0.45
        resize()
        await stage.sea.show('wreck')
        observer = new ResizeObserver(resize)
        observer.observe(root.value!)
        ready.value = true
        rest()
        sound.startMusic()
    } catch (error) {
        if (!destroyed) failed.value = true
        console.error('[krakenways] could not start', error)
        return
    }
    // The rest of the dive loads once the bell hangs still.
    for (const scene of KW_SCENES) void loadKwScene(scene).catch(() => {})
    for (const title of KW_TITLES) void loadKwTitle(title).catch(() => {})
})

function onPointerMove(e: PointerEvent) {
    if (!stage || !root.value) return
    const box = root.value.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    stage.sea.lean.x = x / box.width * 2 - 1
    stage.sea.lean.y = y / box.height * 2 - 1
    // It follows the pointer with its eyes.
    stage.kraken.gaze = { x: x - stage.kraken.x, y: y - stage.kraken.y }
}

onBeforeUnmount(() => {
    destroyed = true
    if (nextTimer) clearTimeout(nextTimer)
    window.removeEventListener('pointerdown', sound.unlock)
    window.removeEventListener('keydown', sound.unlock)
    observer?.disconnect()
    safeDestroy(() => stage?.destroy())
    safeDestroy(() => app?.destroy({ removeView: true }, { children: true }))
    stage = null
    app = null
    sound.leave()
})

// --- the round -----------------------------------------------------------------

function rest() {
    stage?.say(IDLE_LINES[idleLine++ % IDLE_LINES.length]!)
}

/** In the deep turbo only runs the clock a little faster: these are the spins a player waited for. */
let diving = false
const brisk = () => turbo.value && !diving

/** Base speed of the reveal; `hurry` is a press of the button mid-spin. */
function pace(hurry = false) {
    stage?.pace.setSpeed(hurry ? 5 : !turbo.value ? 1 : diving ? 1.4 : 1.7)
}

function toggleTurbo() {
    sound.play('click')
    turbo.value = !turbo.value
    if (!hurried.value) pace()
}

function setBet(value: number) {
    if (playing.value) return
    bet.value = value
    sound.play('bet', { step: LADDER.findIndex(v => v >= value) })
}

function pressSpin() {
    if (celebrating.value) {
        bigWin.value?.skip()
        return
    }
    if (playing.value) {
        if (waiting.value) return
        hurried.value = true
        pace(true)
        return
    }
    void play()
}

/** Space: a celebration takes it first. */
function interceptSpace() {
    if (!celebrating.value) return false
    bigWin.value?.skip()
    return true
}

function addWin(value: number) {
    if (value <= 0) return
    winMeter.value = sumCoins([winMeter.value, value])
    winPulse.value++
}

/** One spin on the board, from landing to the last tumble. */
async function reveal(s: KwStage, spinResult: KrakenSpin, dive: KwDive | null, tumbles: number): Promise<number> {
    const fast = brisk()
    const base = dive === null
    if (base) s.setMultiplier(spinResult.multiplier, false)
    await s.land(spinResult.board, { turbo: fast, tease: base })
    if (spinResult.moves.length > 0) {
        await kwWake(s, fast)
        for (const move of spinResult.moves) await kwMove(s, move, fast)
        await kwSettle(s)
    }
    const grab = spinResult.moves.find(move => move.kind === 'grab')
    let grip = grab?.kind === 'grab' ? grab.tumbles : 0
    for (const [i, step] of spinResult.steps.entries()) {
        const amount = payFor(bet.value, step.pay)
        const ways = step.wins.reduce((sum, w) => sum + w.ways, 0)
        if (base) s.say(`${formatNumber(ways, false)} ${ways === 1 ? 'way' : 'ways'}${step.multiplier > 1 ? ` × ${step.multiplier}` : ''}`)
        addWin(amount)
        await s.win(step, amount, i, fast)
        const board = s.board
        const removed = new Set(krakenWinCells(board, step.wins).filter(cell => !s.held.has(cell)))
        await s.tumble(step, applyKrakenTumble(board, removed, s.held, step.drops), s.held, i)
        tumbles++
        dive?.sink(tumbles)
        if (grip > 0 && --grip === 0) await kwRelease(s)
    }
    await kwRelease(s, true)
    s.lightAll()
    return tumbles
}

async function playDeep(s: KwStage, deep: KrakenDeep, midnight: boolean) {
    sound.play('scatter', { step: 5 })
    for (const id of s.allCells()) {
        const cell = s.cellAt(id)
        if (cell.symbol === KW_SCATTER) cell.play(30, 3)
        else s.pace.to(cell, { alpha: 0.25, duration: 0.3 })
    }
    s.flare(1, 0xff6a3a, 1.4)
    await s.pace.wait(1)
    pace()
    hurried.value = false
    waiting.value = true
    s.closeEye()
    await kwDescend(s, midnight ? 'midnight' : 'deep', kwSceneAt(deep.startTumbles))
    s.lightAll()
    let left = deep.awarded
    let tumbles = deep.startTumbles
    let passed = KW_MARKS.filter(mark => tumbles >= mark.tumbles).length
    sound.setMood('deep', passed)
    const dive = new KwDive(s, tumbles, left)
    dive.lock(deep.startLocks)
    s.setMultiplier(tumbles + 1)
    await s.pace.wait(0.4)
    for (const spinResult of deep.spins) {
        waiting.value = false
        hurried.value = false
        pace()
        if (spinResult.finale) {
            waiting.value = true
            sound.setMood('trench', 4)
            await kwFaceToFace(s)
            waiting.value = false
        }
        dive.setSpins(Math.max(0, --left))
        s.startSpin(false)
        await s.pace.wait(0.4)
        tumbles = await reveal(s, spinResult, dive, tumbles)
        for (const index of spinResult.marks ?? []) {
            const mark = KW_MARKS[index]!
            waiting.value = true
            pace()
            passed = index + 1
            sound.play('mark', { step: index })
            sound.setMood('deep', passed)
            kwPlunge(s, 1.5)
            s.shake(9)
            void s.sea.show(kwSceneAt(mark.tumbles), 1.6)
            left += mark.spins
            dive.setSpins(left)
            const line = {
                twilight: `The Kraken wakes: a move on every spin. +${mark.spins} spins`,
                midnight: `A reel stays torn open. +${mark.spins} spins`,
                abyss: `A second reel stays torn open. +${mark.spins} spins`,
                trench: 'It is waiting at the end of your spins'
            }[mark.id]
            await kwBanner(s, mark.id, 1.7, `${formatNumber(mark.metres, false)} m\n${line}`)
        }
        if (spinResult.locks?.length) dive.lock(spinResult.locks)
        await s.pace.wait(0.3)
    }
    waiting.value = true
    pace()
    await s.pace.wait(0.5)
    dive.destroy()
    sound.play('end')
    sound.setMood('idle')
    await kwSurface(s)
    waiting.value = false
}

async function celebrate(s: KwStage, amount: number, capped: boolean) {
    if (kwTierOf(amount / bet.value) < 0) return
    celebrating.value = true
    s.view.alpha = 0
    bigWin.value = kwBigWin(s, amount, bet.value, capped, turbo.value)
    await bigWin.value.done
    bigWin.value = null
    s.view.alpha = 1
    celebrating.value = false
}

async function play(buy?: KrakenBuy) {
    const s = stage
    if (!s || playing.value || isSpinning.value) return
    if (nextTimer) clearTimeout(nextTimer)
    nextTimer = null
    const options = buy ? { buy } : {}
    const cost = krakenwaysStake(bet.value, options)
    if (balance.value < cost) {
        autoplay.stop()
        return
    }
    const before = balance.value
    const previous = s.board
    playing.value = true
    waiting.value = true
    hurried.value = false
    winMeter.value = 0
    pace()
    const started = performance.now()
    const data = await spin(cost, options, () => {
        setBalance(before - cost)
        s.startSpin(turbo.value)
        s.say(buy ? 'Cutting the chain' : 'Listening to the deep')
    })
    if (destroyed || !stage) return
    if (!data) {
        // Nothing was played: the reels come to rest where they were.
        setBalance(before)
        autoplay.stop()
        await s.land(previous, { turbo: true, tease: false })
        playing.value = waiting.value = false
        rest()
        return
    }
    const least = turbo.value ? 160 : 420
    await s.pace.wait(Math.max(0, least - (performance.now() - started)) / 1000)
    waiting.value = false

    const result = data.gameData
    try {
        await reveal(s, result.base, null, 0)
        if (result.deep) {
            autoplay.bonusHit()
            diving = true
            pace()
            await playDeep(s, result.deep, buy === 'midnight')
        }
        if (data.payout > 0) {
            winMeter.value = data.payout
            s.say(`You won ${formatNumber(data.payout)}`)
        } else {
            rest()
        }
        await celebrate(s, data.payout, result.capped)
        if (result.deep) s.setMultiplier(1, false)
    } catch (error) {
        console.error('[krakenways] reveal failed', error)
        celebrating.value = false
        s.view.alpha = 1
        s.setBoard(IDLE_BOARD)
    }
    diving = false
    setBalance(data.balance)
    winMeter.value = data.payout
    playing.value = waiting.value = hurried.value = false
    isSpinning.value = false
    pace()
    if (autoplay.finish({ payout: data.payout, bet: bet.value, bonus: !!result.deep }, balance.value, bet.value)) {
        nextTimer = setTimeout(() => void play(), turbo.value ? 120 : 420)
    }
}

function startAuto(settings: SlotAutoSettings) {
    if (playing.value) return
    autoplay.start(settings, balance.value)
    void play()
}

function stopAuto() {
    sound.play('click')
    autoplay.stop()
}

function openInfo() {
    sound.play('click')
    showInfo.value = true
}

</script>

<template>
  <div ref="root" class="kw-root" :style="{ minHeight: `${minHeight}px` }" @pointermove="onPointerMove">
    <div ref="host" class="kw-canvas" />
    <h1 class="sr-only">Kraken Ways</h1>

    <div v-show="ready" ref="deck" class="kw-deck">
      <KwConsole
        v-model:sound-on="soundEnabled" v-model:volume="soundVolume" v-model:music-volume="musicVolume"
        :design="placement.design" :balance="balance" :bet="bet" :ladder="LADDER" :bet-locked="playing || autoplay.active" :win="winMeter" :win-pulse="winPulse"
        :spin-mode="spinMode" :spin-disabled="!canSpin" :auto-left="autoplay.left" :turbo="turbo" :buys="buys" :busy="playing || !ready" :blocked="showInfo"
        :intercept-space="interceptSpace"
        @spin="pressSpin" @bet="setBet" @auto-start="startAuto" @auto-stop="stopAuto" @toggle-turbo="toggleTurbo" @buy="play($event as KrakenBuy)" @info="openInfo" @click="sound.play('click')"
      />
    </div>

    <button v-if="celebrating" type="button" class="kw-skip" aria-label="Skip the celebration" @click="bigWin?.skip()" />

    <Transition name="kw-load">
      <div v-if="!ready" class="kw-loading" role="status">
        <img :src="kwArt('logo')" alt="Kraken Ways" class="kw-loading__logo">
        <p v-if="failed">The bell could not be lowered. Reload the page to try again.</p>
        <template v-else>
          <div class="kw-loading__line"><i :style="{ transform: `scaleX(${progress})` }" /></div>
          <p>Lowering the bell, {{ Math.round(progress * 200) }} m</p>
        </template>
      </div>
    </Transition>

    <KwInfo v-model:open="showInfo" :bet="bet" />
  </div>
</template>

<style scoped>
.kw-root {
  position: relative;
  height: calc(100dvh - var(--topbar-h, 57px));
  overflow: hidden;
  background: #03141c;
  isolation: isolate;
  touch-action: manipulation;
}

.kw-canvas { position: absolute; inset: 0; }
.kw-deck { position: absolute; left: 0; top: 0; z-index: 2; width: 0; height: 0; transform-origin: 0 0; }
.kw-skip { position: absolute; inset: 0; z-index: 4; cursor: pointer; }

.kw-loading {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 24px;
  font: 900 14px 'Cinzel', Georgia, serif;
  letter-spacing: 0.06em;
  text-align: center;
  color: #ffdfae;
  background: radial-gradient(90% 70% at 50% 0, #0c5563, #042029 55%, #010a0f);
}

.kw-loading__logo { width: min(560px, 88vw); }
.kw-loading__line { width: min(300px, 70vw); height: 4px; border-radius: 4px; background: rgb(255 180 94 / 0.2); overflow: hidden; }
.kw-loading__line i { display: block; height: 100%; background: #ffb45e; transform-origin: left; transition: transform 0.25s; }
.kw-load-leave-active { transition: opacity 0.6s; }
.kw-load-leave-to { opacity: 0; }
</style>

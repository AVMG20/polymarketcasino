<script setup lang="ts">
// Trash Panda Heist: a 5×4, 1024-ways slot with sticky multiplier-wild free spins (Night Heist) and a pick game (Dumpster Dive).
// The server decides every outcome (shared/slots/trashpanda); this component only presents it: the reels, wins and features here,
// the inked street, the frame and the boss in ~/utils/slots/trashpanda-stage, every sound synthesized (~/composables/trashpanda-sound).
import { LoaderCircleIcon } from 'lucide-vue-next'
import type { Container, Graphics, Texture } from 'pixi.js'
import { findGame } from '#shared/games/registry'
import type { Cell, TphFreeSpin, TphStickyWild, TphSymbol, TphWayWin, TrashPandaResult } from '#shared/slots/trashpanda'
import {
    BASE_REEL_WEIGHTS,
    DIVE_BINS,
    DIVE_DOGS,
    DIVE_TRIGGER,
    FS_AWARD,
    FS_TRIGGER,
    TPH_COLS,
    TPH_ROWS,
    trashPandaStake
} from '#shared/slots/trashpanda'
import { initSlotPixiApp, safeDestroy } from '~/utils/slot-pixi'
import { suspenseStopDelays, teaseReelSpeed } from '~/utils/slots/reel-suspense'
import { TPH_SYMBOLS, TPH_WILD_COLORS, TPH_WILD_MULTS, tphCoinSprite, tphMotionBlur, tphSparkSprite, type TphWildMult } from '~/utils/slots/trashpanda-art'
import { makeTphSymbols, type TphReelId, type TphSymbolTextures } from '~/utils/slots/trashpanda-symbols'
import { TrashFx as XenoFx } from '~/utils/slots/trashpanda-fx'
import TphBigWin from '~/components/games/trashpanda/TphBigWin.vue'
import TphDive from '~/components/games/trashpanda/TphDive.vue'
import TphPaytable from '~/components/games/trashpanda/TphPaytable.vue'
import InkBuy from '~/components/games/ink/InkBuy.vue'
import InkConsole from '~/components/games/ink/InkConsole.vue'
import InkPic from '~/components/games/ink/InkPic.vue'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import { GAME_EMBED } from '~/utils/game-embed'
import type { InkArt } from '~/utils/slots/ink-art'
import type { SlotAutoSettings } from '~/utils/slots/slot-controls'
import { HEIST_BAR_THEME } from '~/utils/slots/slot-themes'
import type { HeistRoom, HeistStage } from '~/utils/slots/trashpanda-stage'

type Feature = 'buyFreeSpins' | 'buyDive'

const info = findGame('trashpanda')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<TrashPandaResult>('trashpanda')
const sound = useTrashPandaSound()
const { soundEnabled, soundVolume, musicVolume } = sound

const embed = inject(GAME_EMBED, null)
const topBar = useTopBar()
/** The scene fills what the page's header leaves. */
const headroom = computed(() => (embed ? '3.5rem' : topBar.height.value))

// --- bet --------------------------------------------------------------------
const betLocked = computed(() => phase.value !== 'idle' || autoplay.active)

function setBet(value: number) {
    if (betLocked.value) return
    const next = Math.max(info.minBet, Math.min(info.maxBet, Math.floor(value) || info.minBet))
    if (next === bet.value) return
    sound.play(next > bet.value ? 'bet-up' : 'bet-down')
    bet.value = next
}

const offers = computed(() => ([
    { id: 'buyFreeSpins', art: 'wild5', name: 'Night Heist', text: `${FS_AWARD[3]} free spins. Every wild sticks, with a multiplier.` },
    { id: 'buyDive', art: 'bin', name: 'Dumpster Dive', text: `${DIVE_BINS} trash cans full of cash, and ${DIVE_DOGS} guard dogs.` }
] as const).map(offer => ({ ...offer, price: trashPandaStake(bet.value, { feature: offer.id }) })))

// --- round / HUD state --------------------------------------------------------
type Phase = 'idle' | 'spinning' | 'presenting' | 'bonus'
const phase = ref<Phase>('idle')
const ready = ref(false)
const failed = ref(false)
const turbo = ref(false)
const showHelp = ref(false)
const showAuto = ref(false)
const showBuy = ref(false)
const poor = ref(0)
/** Where the board and what hangs next to it are, in CSS px. */
const room = ref<HeistRoom>()

const winMeter = ref(0)
const winPulse = ref(0)

const inFreeSpins = ref(false)
const fsSpin = ref(0)
const fsTotalSpins = ref(0)
const fsTotal = ref(0)
const stickyHud = ref<TphStickyWild[]>([])
/** Best multiplier a single way can reach now: the biggest sticky wild on each reel, added up. */
const topWayMult = computed(() => {
    const best = new Map<number, number>()
    for (const w of stickyHud.value) best.set(w.col, Math.max(best.get(w.col) ?? 0, w.mult))
    return [...best.values()].reduce((a, m) => a + m, 0)
})
const stickyChips = computed(() => {
    const counts = new Map<number, number>()
    for (const w of stickyHud.value) counts.set(w.mult, (counts.get(w.mult) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([mult, count]) => ({ mult, count, color: TPH_WILD_COLORS[mult as TphWildMult] }))
})

const card = reactive({ show: false, art: '', title: '', sub: '', amount: null as number | null })
const dive = reactive({ show: false, data: null as TrashPandaResult['dive'], bet: 0, payout: 0 })
const diveRef = ref<InstanceType<typeof TphDive> | null>(null)
let diveResolve: (() => void) | null = null

const bigWin = reactive({ show: false, title: '', tier: 0, amount: 0, multiple: 0 })

const autoplay = useSlotAutoplay()

const TONES = { idle: 0xffefcf, win: 0xffd257, bonus: 0x9dffb8, warn: 0xffa79a }
function say(text: string, tone: keyof typeof TONES = 'idle') {
    scene?.say(text, TONES[tone])
}
const TIPS = [
    'The same loot on 3 reels in a row pays',
    'Two of it on one reel doubles the ways',
    '3 safes start the Night Heist',
    '3 dumpsters open a Dumpster Dive',
    'At night every wild sticks',
    'Wild multipliers add up'
]
let tip = Math.floor(Math.random() * TIPS.length)
let tipTimer: ReturnType<typeof setInterval> | null = null
const idleTip = () => say(TIPS[tip++ % TIPS.length]!)

const BIG_TIERS = [
    { threshold: 15, title: 'big' },
    { threshold: 40, title: 'mega' },
    { threshold: 100, title: 'epic' },
    { threshold: 400, title: 'master' },
    { threshold: 1000, title: 'legend' }
] as const

function tierFor(multiple: number) {
    let t = -1
    BIG_TIERS.forEach((tier, i) => { if (multiple >= tier.threshold) t = i })
    return t
}

// --- geometry -----------------------------------------------------------------
const CELL = 120
const GAP = 8
const PAD_X = 4
const PAD_Y = 4
const REEL_W = TPH_COLS * CELL + (TPH_COLS - 1) * GAP
const REEL_H = TPH_ROWS * CELL + (TPH_ROWS - 1) * GAP
const APP_W = REEL_W + PAD_X * 2
const APP_H = REEL_H + PAD_Y * 2

function cellCenter(c: Cell) {
    return { x: PAD_X + c.col * (CELL + GAP) + CELL / 2, y: PAD_Y + c.row * (CELL + GAP) + CELL / 2 }
}

function hex(color: string) {
    return Number.parseInt(color.slice(1), 16)
}

const REEL_IDS: TphReelId[] = [
    ...(Object.keys(TPH_SYMBOLS) as TphSymbol[]),
    ...TPH_WILD_MULTS.map(m => `wild${m}` as TphReelId)
]

const INITIAL_GRID: TphSymbol[][] = [
    ['pizza', 'boss', 'can', 'bin'],
    ['donut', 'wild', 'gem', 'fish'],
    ['boss', 'apple', 'safe', 'banana'],
    ['cash', 'boss', 'bag', 'pizza'],
    ['gem', 'can', 'donut', 'boss']
]

// --- pixi (non-reactive on purpose; Vue proxies break PixiJS objects) ---------
type PixiModule = typeof import('pixi.js')
type ReelsModule = typeof import('pixi-reels')
type Gsap = typeof import('gsap').gsap

const canvasWrap = ref<HTMLElement>()
const deckEl = ref<{ $el: HTMLElement, closeMixer: () => void }>()
const quiet = import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches
let PIXI: PixiModule | null = null
let REELS: ReelsModule | null = null
let GSAP: Gsap | null = null
let app: import('pixi.js').Application | null = null
let art: InkArt | null = null
let scene: HeistStage | null = null
let reelSet: any = null
let fx: XenoFx | null = null
let symbolTex: TphSymbolTextures | null = null
let lineLayer: Container | null = null
let anticLayer: Container | null = null
let floatLayer: Container | null = null
let dimLayer: Graphics | null = null
const ownedTextures: Texture[] = []
let resizeObs: ResizeObserver | null = null
let reelsMoving = false
let destroyed = false

function texFrom(canvas: HTMLCanvasElement): Texture {
    const t = PIXI!.Texture.from(canvas)
    ownedTextures.push(t)
    return t
}

/** What the deck covers, with the top of the big button in the wide layout. */
const deckHeight = () => {
    const deck = deckEl.value?.$el
    return deck ? deck.offsetHeight + (deck.offsetWidth > 760 ? 20 : 0) : 120
}

function resize() {
    if (!app || !scene || !canvasWrap.value) return
    const { clientWidth: width, clientHeight: height } = canvasWrap.value
    if (!width || !height) return
    app.renderer.resize(width, height)
    scene.resize(width, height, deckHeight())
}

onMounted(async () => {
    window.addEventListener('pointerdown', onFirstGesture, { once: true })
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    try {
        turbo.value = localStorage.getItem('trashpanda-turbo') === 'true'
    } catch { /* storage blocked */ }
    try {
        const [pixi, reels, gsapMod, { InkArt }, { HeistStage }] = await Promise.all([
            import('pixi.js'),
            import('pixi-reels'),
            import('gsap'),
            import('~/utils/slots/ink-art'),
            import('~/utils/slots/trashpanda-stage'),
            document.fonts.load('24px "Lilita One"').catch(() => {})
        ])
        PIXI = pixi
        REELS = reels
        GSAP = gsapMod.gsap ?? gsapMod.default
        const drawn = await InkArt.load(PIXI, 'trashpanda')
        if (destroyed || !canvasWrap.value) return drawn.destroy()
        const size = { width: canvasWrap.value.clientWidth, height: canvasWrap.value.clientHeight }
        const made = await initSlotPixiApp(PIXI.Application, size, () => destroyed)
        if (!made) return drawn.destroy()
        app = made
        art = drawn
        const place = scene = new HeistStage(app, art, quiet, to => (room.value = to))
        await place.fetch('street', size.width, size.height - deckHeight())
        if (destroyed) return
        canvasWrap.value.appendChild(app.canvas)

        buildTextures()
        buildStage()

        resizeObs = new ResizeObserver(resize)
        resizeObs.observe(canvasWrap.value)
        if (deckEl.value) resizeObs.observe(deckEl.value.$el)
        resize()
        ready.value = true
        idleTip()
        tipTimer = setInterval(() => {
            if (phase.value === 'idle' && !autoplay.active && winMeter.value === 0) idleTip()
        }, 6000)
        // The night is ready before anyone needs it.
        void place.fetch('night').catch(() => {})
    } catch (error) {
        console.error(error)
        failed.value = true
    }
})

function buildTextures() {
    const sharp = {} as Record<TphReelId, Texture>
    const blur = {} as Record<TphReelId, Texture>
    for (const id of REEL_IDS) {
        sharp[id] = art!.get(id)
        blur[id] = texFrom(tphMotionBlur(sharp[id]))
    }
    symbolTex = { sharp, blur, glow: art!.get('soft') }
}

function buildStage() {
    const P = PIXI!
    const R = REELS!
    const tex = symbolTex!
    const { board, over } = scene!
    board.sortableChildren = true
    over.eventMode = 'none'

    const { TphReelSymbol } = makeTphSymbols({ PIXI: P, REELS: R, gsap: GSAP!, tex, reelsMoving: () => reelsMoving })

    // Filler weights while spinning: the base reel mix, without feature symbols
    // so blurred strips don't tease scatters that aren't there.
    const w = BASE_REEL_WEIGHTS[1]!
    const weights: Record<string, number> = {}
    for (const id of REEL_IDS) weights[id] = 0
    for (const id of Object.keys(w) as TphSymbol[]) weights[id] = id === 'safe' || id === 'bin' ? 0 : w[id]

    reelSet = new R.ReelSetBuilder()
        .reels(TPH_COLS).visibleRows(TPH_ROWS).symbolSize(CELL, CELL).symbolGap(GAP, GAP)
        .symbols((r: any) => {
            for (const id of REEL_IDS) r.register(id, TphReelSymbol, {})
        })
        .weights(weights)
        // Suspense is timed with stop delays (suspenseStopDelays), not the
        // library's anticipation phase, which runs every teased reel at once.
        .speed('normal', { ...R.SpeedPresets.NORMAL, spinSpeed: 34, stopDelay: 150, bounceDistance: 28, bounceDuration: 360, anticipationDelay: 0 })
        .speed('turbo', { ...R.SpeedPresets.TURBO, anticipationDelay: 0 })
        .initialFrame(INITIAL_GRID.map(col => ({ visible: col })))
        .ticker(app!.ticker)
        .build()
    reelSet.x = PAD_X
    reelSet.y = PAD_Y
    reelSet.zIndex = 10
    board.addChild(reelSet)
    reelSet.events.on('spin:reelLanded', onReelLanded)
    reelSet.events.on('skip:requested', onSlam)
    reelSet.events.on('pin:overlayCreated', (_pin: unknown, overlay: any) => overlay?.showSharp?.())

    anticLayer = new P.Container()
    anticLayer.zIndex = 15
    board.addChild(anticLayer)

    lineLayer = new P.Container()
    lineLayer.zIndex = 20
    lineLayer.eventMode = 'none'
    board.addChild(lineLayer)

    floatLayer = new P.Container()
    floatLayer.zIndex = 30
    floatLayer.eventMode = 'none'
    board.addChild(floatLayer)

    dimLayer = scene!.dim
    const coin = texFrom(tphCoinSprite())
    fx = new XenoFx(P, app!.ticker, over, { glow: tex.glow, spark: texFrom(tphSparkSprite(64)), coins: [coin, coin, art!.get('note')] }, APP_W, APP_H)
}

onUnmounted(() => {
    destroyed = true
    window.removeEventListener('pointerdown', onFirstGesture)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('keyup', onKey)
    if (tipTimer) clearInterval(tipTimer)
    resizeObs?.disconnect()
    stopAutoplay()
    requestSkip()
    diveResolve?.()
    sound.stopMusic()
    sound.stopEffects()
    meterTween?.kill()
    clearFrames()
    clearFloats()
    reelGlow(0, false)
    if (GSAP) {
        for (const target of [dimLayer, reelSet]) if (target) GSAP.killTweensOf(target)
    }
    safeDestroy(() => fx?.destroy())
    safeDestroy(() => reelSet?.destroy())
    safeDestroy(() => scene?.destroy())
    safeDestroy(() => app?.destroy({ removeView: true }, { children: true }))
    for (const t of ownedTextures.splice(0)) safeDestroy(() => t.destroy(true))
    safeDestroy(() => art?.destroy())
    fx = reelSet = scene = art = app = null
})

// --- sound helpers ---------------------------------------------------------
function onFirstGesture() {
    sound.unlock()
    sound.startMusic()
}

function click() {
    sound.unlock()
    sound.play('click')
}

function toggleTurbo() {
    turbo.value = !turbo.value
    sound.play('toggle', turbo.value ? 1 : 0)
    try {
        localStorage.setItem('trashpanda-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}

// --- timing -----------------------------------------------------------------
let skipping = false
const waiters = new Set<() => void>()

/** Turbo halves the waits, but a bonus is what a player waited for: there it only takes a quarter off. */
function speed() {
    return !turbo.value ? 1 : phase.value === 'bonus' ? 0.75 : 0.5
}

function delay(ms: number): Promise<void> {
    const t = ms * speed()
    if (skipping || t <= 0 || destroyed) return Promise.resolve()
    return new Promise<void>((resolve) => {
        const done = () => {
            clearTimeout(id)
            waiters.delete(done)
            resolve()
        }
        const id = setTimeout(done, t)
        waiters.add(done)
    })
}

function requestSkip() {
    skipping = true
    for (const w of [...waiters]) w()
}

function tween(target: object, vars: Record<string, unknown>): Promise<void> {
    if (!GSAP) return Promise.resolve()
    return new Promise<void>((resolve) => {
        GSAP!.to(target, { ...vars, onComplete: () => resolve() })
    })
}

let meterTween: ReturnType<Gsap['to']> | null = null
function countWin(to: number, seconds: number): Promise<void> {
    meterTween?.kill()
    winPulse.value++
    if (!GSAP || skipping || seconds <= 0) {
        winMeter.value = to
        return Promise.resolve()
    }
    const obj = { v: winMeter.value }
    return new Promise<void>((resolve) => {
        meterTween = GSAP!.to(obj, {
            v: to,
            duration: seconds * speed(),
            ease: 'power1.out',
            onUpdate: () => {
                winMeter.value = obj.v
                sound.play('tick')
            },
            onComplete: () => {
                winMeter.value = to
                resolve()
            }
        })
        const stop = () => {
            meterTween?.progress(1)
            waiters.delete(stop)
        }
        waiters.add(stop)
    })
}

// --- reel events -------------------------------------------------------------
let anticipation: number[] = []
let landedCount = 0
let safesSeen = 0
let binsSeen = 0
let roundGrid: TphSymbol[][] | null = null
/** The player slammed the reels: every reel lands now, so no more teasing. */
let slammed = false

function onSlam() {
    slammed = true
    reelGlow(0, false)
    for (let col = 0; col < TPH_COLS; col++) {
        const reel = reelSet?.getReel(col)
        if (reel) GSAP?.killTweensOf(reel)
    }
}

function reelGlow(col: number, on: boolean, color = 0xffc531) {
    if (!anticLayer || !PIXI || !GSAP) return
    for (const child of anticLayer.removeChildren()) {
        GSAP.killTweensOf(child)
        child.destroy()
    }
    if (!on) return
    const g = new PIXI.Graphics()
    const x = PAD_X + col * (CELL + GAP)
    g.roundRect(x - 8, PAD_Y - 8, CELL + 16, REEL_H + 16, 20).stroke({ color, width: 18, alpha: 0.22 })
    g.roundRect(x - 4, PAD_Y - 4, CELL + 8, REEL_H + 8, 17).stroke({ color, width: 6, alpha: 0.6 })
    g.roundRect(x - 2, PAD_Y - 2, CELL + 4, REEL_H + 4, 15).stroke({ color: 0xffffff, width: 2, alpha: 1 })
    g.roundRect(x, PAD_Y, CELL, REEL_H, 14).fill({ color, alpha: 0.16 })
    g.blendMode = 'add'
    anticLayer.addChild(g)
    GSAP.fromTo(g, { alpha: 0.4 }, { alpha: 1, duration: 0.22, yoyo: true, repeat: -1, ease: 'sine.inOut' })
    fx?.burst(x + CELL / 2, PAD_Y + REEL_H, { count: 18, kind: 'spark', speed: 380, cone: 0.6, colors: [color, 0xffffff], gravity: -80 })
}

/** Scatters that keep the tease going: another safe adds spins up to five, a third dumpster opens the dive. */
function teaseKind(safes: number, bins: number, diveAllowed: boolean): 'safe' | 'bin' | 'both' | null {
    const safe = safes >= FS_TRIGGER - 1 && safes < 5
    const bin = diveAllowed && bins === DIVE_TRIGGER - 1
    return safe && bin ? 'both' : safe ? 'safe' : bin ? 'bin' : null
}

const SAFE_WORDS = ['', '', 'Two safes', 'Three safes', 'Four safes']

function teaseLine(kind: 'safe' | 'bin' | 'both', safes: number): string {
    if (kind === 'both') return 'Safes and dumpsters... one more!'
    if (kind === 'bin') return 'Two dumpsters... one more!'
    return safes >= FS_TRIGGER ? `${SAFE_WORDS[safes]}! One more for extra spins...` : 'Two safes... one more!'
}

/** Keep the scatters that count lit and dim everything else that has landed. */
function teaseDim(on: boolean) {
    forEachView((view, col, row) => {
        const sym = roundGrid?.[col]?.[row]
        view.alpha = on && col < landedCount && sym !== 'safe' && sym !== 'bin' ? 0.45 : 1
    })
}

function onReelLanded(reelIndex: number) {
    landedCount++
    sound.play('reel-stop', reelIndex)
    sound.setWhir((TPH_COLS - landedCount) / TPH_COLS)
    const diveAllowed = !inFreeSpins.value
    const col = roundGrid?.[reelIndex]
    if (col) {
        col.forEach((sym, row) => {
            const p = cellCenter({ col: reelIndex, row })
            if (sym === 'safe') {
                safesSeen++
                sound.play('scatter-land', Math.min(4, safesSeen), 0.02)
                fx?.ring(p.x, p.y, 0xffc531, 80, 0.5, 5)
                fx?.burst(p.x, p.y, { count: 12, colors: [0xffd257, 0xffffff], speed: 240 })
                scene?.dust(p.x, p.y + 40)
                scene?.jolt(0.3)
                if (safesSeen >= FS_TRIGGER) scene?.raccoon.feel('joy', 1600, 0.8)
            } else if (sym === 'bin' && diveAllowed) {
                binsSeen++
                sound.play('bin-land', binsSeen)
                fx?.ring(p.x, p.y, 0x63d47f, 70, 0.45, 4)
                fx?.burst(p.x, p.y, { count: 10, colors: [0x9dffb8, 0xffffff], speed: 220 })
            }
        })
    }
    reelGlow(reelIndex, false)
    const next = reelIndex + 1
    if (anticipation.includes(next) && !slammed) {
        const kind = teaseKind(safesSeen, binsSeen, diveAllowed) ?? 'safe'
        const t = teaseTiming()
        reelGlow(next, true, kind === 'bin' ? 0x63d47f : 0xffc531)
        teaseReelSpeed(GSAP!, reelSet?.getReel(next), reelSet?.speed?.active?.spinSpeed ?? 34, t.tease)
        teaseDim(true)
        // Pulse the scatters that count toward the feature.
        for (let c = 0; c <= reelIndex; c++) {
            roundGrid?.[c]?.forEach((sym, row) => {
                if (sym !== 'safe' && !(sym === 'bin' && kind !== 'safe')) return
                const p = cellCenter({ col: c, row })
                fx?.ring(p.x, p.y, sym === 'bin' ? 0x63d47f : 0xffc531, 90, 0.6, 4)
            })
        }
        sound.play('anticipation', t.tease / 1000)
        scene?.raccoon.feel('oh', t.tease + 400, 0.3)
        say(teaseLine(kind, safesSeen), 'bonus')
    } else if (anticipation.length) {
        teaseDim(false)
    }
}

/** Reels that spin long: every reel after two safes (up to five) or two dumpsters. */
function anticipationReels(grid: TphSymbol[][], diveAllowed: boolean): number[] {
    const out: number[] = []
    let safes = 0
    let bins = 0
    for (let col = 0; col < grid.length; col++) {
        if (col > 0 && teaseKind(safes, bins, diveAllowed)) out.push(col)
        safes += grid[col]!.filter(s => s === 'safe').length
        bins += grid[col]!.filter(s => s === 'bin').length
    }
    return out
}

/** Stop-delay timing for the current speed; turbo is faster but still teases. */
function teaseTiming() {
    return turbo.value ? phase.value === 'bonus' ? { step: 75, tease: 1000 } : { step: 0, tease: 750 } : { step: 150, tease: 1300 }
}

/** Queue the landing order: plain reels together, each teased reel on its own beat. */
function armSuspense(grid: TphSymbol[][], diveAllowed: boolean) {
    slammed = false
    anticipation = anticipationReels(grid, diveAllowed)
    reelSet.setAnticipation([])
    reelSet.setStopDelays(suspenseStopDelays(TPH_COLS, anticipation, teaseTiming()))
}

// --- win presentation ---------------------------------------------------------
function clearFrames() {
    if (!lineLayer) return
    for (const child of lineLayer.removeChildren()) {
        GSAP?.killTweensOf(child)
        child.destroy()
    }
}

function clearFloats() {
    if (!floatLayer) return
    for (const child of floatLayer.removeChildren()) {
        GSAP?.killTweensOf(child)
        child.destroy()
    }
}

function forEachView(fn: (view: Container, col: number, row: number) => void) {
    for (let col = 0; col < TPH_COLS; col++) {
        for (let row = 0; row < TPH_ROWS; row++) {
            const view = reelSet?.getReel(col)?.getSymbolAt(row)?.view
            if (view) fn(view, col, row)
        }
    }
}

function spotlight(cells: Cell[]) {
    const keep = new Set(cells.map(c => `${c.col}:${c.row}`))
    reelSet.spotlight.hide()
    forEachView((view, col, row) => { view.alpha = keep.has(`${col}:${row}`) ? 1 : 0.3 })
    void reelSet.spotlight.show(cells.map(c => ({ reelIndex: c.col, rowIndex: c.row })), { dimAmount: 0 })
}

function unspotlight() {
    reelSet?.spotlight?.hide()
    forEachView((view) => { view.alpha = 1 })
}

function drawFrames(cells: Cell[], color: number) {
    if (!PIXI || !lineLayer || !GSAP) return
    const g = new PIXI.Graphics()
    for (const c of cells) {
        const x = PAD_X + c.col * (CELL + GAP)
        const y = PAD_Y + c.row * (CELL + GAP)
        g.roundRect(x + 2, y + 2, CELL - 4, CELL - 4, 16).stroke({ color, width: 10, alpha: 0.22 })
        g.roundRect(x + 3, y + 3, CELL - 6, CELL - 6, 15).stroke({ color: 0x1c1420, width: 6, alpha: 0.9 })
        g.roundRect(x + 3, y + 3, CELL - 6, CELL - 6, 15).stroke({ color, width: 3.5, alpha: 1 })
    }
    g.alpha = 0
    lineLayer.addChild(g)
    GSAP.to(g, { alpha: 1, duration: 0.18 })
}

function floatText(x: number, y: number, text: string, color = 0xffd257, size = 30) {
    if (!PIXI || !floatLayer || !GSAP) return
    const t = new PIXI.Text({
        text,
        style: {
            fontFamily: '"Lilita One", "Arial Black", sans-serif',
            fontSize: size,
            fill: color,
            stroke: { color: 0x1c1420, width: 7, join: 'round' },
            dropShadow: { color: 0x1c1420, alpha: 1, blur: 0, distance: 4, angle: Math.PI / 3 }
        }
    })
    t.anchor.set(0.5)
    t.position.set(x, y)
    floatLayer.addChild(t)
    GSAP.fromTo(t.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2.6)' })
    GSAP.to(t, { y: y - 26, duration: 1.4, ease: 'power1.out' })
    GSAP.to(t, { alpha: 0, duration: 0.4, delay: 1.1, onComplete: () => t.destroy() })
}

/**
  * The spin's total, stamped big over the winning cells. It pops in, counts up
  * alongside the meter and holds until the returned function sends it off.
  */
function winPop(cells: Cell[], amount: number, multiple: number, seconds: number): () => void {
    if (!PIXI || !floatLayer || !GSAP) return () => {}
    const pts = cells.map(cellCenter)
    const x = Math.min(APP_W - 150, Math.max(150, pts.reduce((s, p) => s + p.x, 0) / pts.length))
    const y = Math.min(APP_H - 60, Math.max(60, pts.reduce((s, p) => s + p.y, 0) / pts.length))
    const size = multiple >= 5 ? 84 : multiple >= 1.5 ? 70 : 58
    const t = new PIXI.Text({
        text: `+${formatNumber(0)}`,
        style: {
            fontFamily: '"Lilita One", "Arial Black", sans-serif',
            fontSize: size,
            fill: multiple >= 1.5 ? 0xffd257 : 0xffffff,
            stroke: { color: 0x1c1420, width: 12, join: 'round' },
            dropShadow: { color: 0x1c1420, alpha: 1, blur: 0, distance: 7, angle: Math.PI / 3 }
        }
    })
    t.anchor.set(0.5)
    t.position.set(x, y)
    t.rotation = -0.06
    floatLayer.addChild(t)
    GSAP.fromTo(t.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(3)' })
    fx?.ring(x, y, multiple >= 1.5 ? 0xffc531 : 0xffffff, size * 2.4, 0.5, 6)
    const obj = { v: 0 }
    const count = GSAP.to(obj, {
        v: amount,
        duration: skipping ? 0 : seconds * speed(),
        ease: 'power1.out',
        onUpdate: () => {
            if (!t.destroyed) t.text = `+${formatNumber(obj.v)}`
        },
        onComplete: () => {
            if (t.destroyed) return
            t.text = `+${formatNumber(amount)}`
            GSAP!.fromTo(t.scale, { x: 1.18, y: 1.18 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' })
        }
    })
    return () => {
        count.progress(1)
        if (t.destroyed) return
        GSAP!.to(t, { y: y - 40, alpha: 0, duration: 0.4, ease: 'power1.in', onComplete: () => t.destroy() })
    }
}

/** Sticky wild multipliers by "col:row" while a free spin is being shown. */
let wayMults: Map<string, number> | null = null

/**
  * Multiplier range over the ways of a win. A way's multiplier is the sum of
  * the wilds it runs through, so the best way takes the biggest wild on each
  * reel and the weakest way takes a plain symbol wherever it can.
  */
function wayMultRange(w: TphWayWin): { min: number, max: number } | null {
    if (!wayMults || w.weight === w.ways) return null
    let min = 0
    let max = 0
    for (let col = 0; col < w.length; col++) {
        const mults = w.cells.filter(c => c.col === col).map(c => wayMults!.get(`${c.col}:${c.row}`) ?? 0)
        const wilds = mults.filter(m => m > 0)
        if (!wilds.length) continue
        max += Math.max(...wilds)
        if (wilds.length === mults.length) min += Math.min(...wilds)
    }
    return { min: Math.max(1, min), max: Math.max(1, max) }
}

function wayLabel(w: TphWayWin) {
    const range = wayMultRange(w)
    const boost = range ? ` · wilds ${range.min === range.max ? '' : 'up to '}×${range.max}` : ''
    return `${TPH_SYMBOLS[w.symbol].name} × ${w.length} · ${w.ways} ${w.ways === 1 ? 'way' : 'ways'}${boost} · ${formatNumber(w.amount)}`
}

/**
  * Show a set of ways wins: frame every winning cell, count the meter up by
  * `total` from `base`, then walk through each symbol on its own.
  */
async function presentWays(wins: TphWayWin[], total: number, theBet: number, base = 0, allowBigWin = true) {
    if (!wins.length || !reelSet) return
    const multiple = total / theBet
    const cells = new Map<string, Cell>()
    for (const w of wins) for (const c of w.cells) cells.set(`${c.col}:${c.row}`, c)
    const cellList = [...cells.values()]

    const boss = scene!.raccoon
    boss.feel(multiple >= 5 ? 'rich' : 'joy', multiple >= 5 ? 1800 : 800, multiple >= 5 ? 0.9 : 0.35)
    if (multiple >= 5) boss.hop()
    spotlight(cellList)
    drawFrames(cellList, 0xffd257)
    for (const c of cellList) {
        const p = cellCenter(c)
        fx?.burst(p.x, p.y, { count: multiple >= 5 ? 12 : 6, colors: [0xffd257, 0xffffff, 0x9dffb8], speed: 220 })
    }
    say(wins.length > 1 ? `${wins.length} symbols win ${formatNumber(total)}` : wayLabel(wins[0]!), 'win')

    const tier = tierFor(multiple)
    if (allowBigWin && tier >= 0) {
        sound.play('win-big')
        await delay(600)
        await showBigWin(total, multiple, base)
    } else {
        sound.play(multiple >= 5 ? 'win-big' : multiple >= 1.5 ? 'win-medium' : 'win-small')
        if (multiple >= 5) scene!.jolt(0.6)
        const seconds = multiple >= 5 ? 1.4 : multiple >= 1.5 ? 0.9 : 0.5
        const dismiss = winPop(cellList, total, multiple, seconds)
        await countWin(base + total, seconds)
        await delay(inFreeSpins.value ? 650 : 900)
        dismiss()
    }
    await delay(inFreeSpins.value ? 450 : 650)

    if (wins.length > 1 && !turbo.value && !autoplay.active && !skipping) {
        for (const [i, w] of wins.entries()) {
            if (skipping || destroyed) break
            clearFrames()
            spotlight(w.cells)
            drawFrames(w.cells, hex(TPH_SYMBOLS[w.symbol].color))
            sound.play('way-show', i)
            const mid = w.cells.find(c => c.col === Math.floor((w.length - 1) / 2)) ?? w.cells[0]!
            const p = cellCenter(mid)
            floatText(p.x, p.y, `+${formatNumber(w.amount)}`)
            say(wayLabel(w), 'win')
            await delay(inFreeSpins.value ? 700 : 950)
        }
    }
    unspotlight()
    clearFrames()
}

/** Escalating big-win count-up: dims the reels, rains coins, climbs through the tiers. */
async function showBigWin(amount: number, multiple: number, base = 0) {
    const top = tierFor(multiple)
    if (top < 0 || !GSAP || !fx || !dimLayer || !scene) return
    skipping = false
    const theBet = amount / multiple
    bigWin.show = true
    bigWin.tier = 0
    bigWin.title = BIG_TIERS[0].title
    bigWin.amount = 0
    bigWin.multiple = 0
    GSAP.to(dimLayer, { alpha: 0.72, duration: 0.3 })
    scene.raccoon.feel('rich', 60_000, 1)
    fx.fountain(14)
    sound.play('tier-up', 0)
    fx.ring(APP_W / 2, APP_H / 2, 0xffc531, 380, 0.8, 10)

    const seconds = (2.2 + top * 1.4) * (turbo.value ? 0.75 : 1)
    // The meter may already show the feature's running total; never let the
    // count-up drag it back down.
    const meterFloor = winMeter.value
    const obj = { v: 0 }
    await new Promise<void>((resolve) => {
        const tw = GSAP!.to(obj, {
            v: amount,
            duration: seconds,
            ease: 'power1.inOut',
            onUpdate: () => {
                bigWin.amount = obj.v
                bigWin.multiple = obj.v / theBet
                winMeter.value = Math.max(meterFloor, base + obj.v)
                sound.play('tick')
                const t = tierFor(obj.v / theBet)
                if (t > bigWin.tier) {
                    bigWin.tier = t
                    bigWin.title = BIG_TIERS[t]!.title
                    sound.play('tier-up', t)
                    fx!.fountain(14 + t * 10)
                    fx!.ring(APP_W / 2, APP_H / 2, [0xffc531, 0x63d47f, 0x38bdf8, 0xe879f9, 0xfb7185][t]!, 420, 0.9, 12)
                    fx!.burst(APP_W / 2, APP_H / 2, { count: 40 + t * 18, kind: 'mix', speed: 520 + t * 80, colors: [0xffd257, 0xffffff, 0x63d47f] })
                    scene!.jolt(0.7 + t * 0.15)
                    scene!.raccoon.hop(50)
                }
            },
            onComplete: () => resolve()
        })
        const skip = () => {
            tw.progress(1)
            waiters.delete(skip)
        }
        waiters.add(skip)
    })
    bigWin.amount = amount
    bigWin.multiple = multiple
    winMeter.value = base + amount
    winPulse.value++
    sound.play('bigwin-end')
    fx.burst(APP_W / 2, APP_H / 2, { count: 70, kind: 'mix', speed: 640, colors: [0xffd257, 0xffffff] })
    skipping = false
    await delay(2000)
    fx.fountain(0)
    bigWin.show = false
    scene.raccoon.calm()
    GSAP.to(dimLayer, { alpha: 0, duration: 0.35 })
    await delay(250)
}

async function showCard(title: string, sub: string, ms: number, picture = '', amount: number | null = null) {
    skipping = false
    Object.assign(card, { title, sub, art: picture, amount, show: true })
    scene?.jolt(0.8)
    if (dimLayer) void tween(dimLayer, { alpha: 0.66, duration: 0.3 })
    await delay(ms)
    card.show = false
    if (dimLayer) void tween(dimLayer, { alpha: 0, duration: 0.3 })
    await delay(250)
    skipping = false
}

// --- spin flow -----------------------------------------------------------------
let reelSpin: Promise<unknown> | null = null
let resultSet = false

function resetRound() {
    winMeter.value = 0
    landedCount = 0
    safesSeen = 0
    binsSeen = 0
    anticipation = []
    roundGrid = null
    errorMsg.value = ''
    meterTween?.kill()
    clearFrames()
    clearFloats()
    unspotlight()
}

/** Spin the reels to `grid` locally (free spins: no server call). */
async function spinTo(grid: TphSymbol[][], display: string[][], diveAllowed: boolean) {
    landedCount = 0
    safesSeen = 0
    binsSeen = 0
    roundGrid = grid
    reelsMoving = true
    sound.startWhir()
    // Free spins turn at their own pace, turbo or not.
    reelSet.setSpeed('normal')
    reelSpin = reelSet.spin()
    armSuspense(grid, diveAllowed)
    await delay(120)
    reelSet.setResult(display.map(col => ({ visible: col })))
    resultSet = true
    await reelSpin
    resultSet = false
    reelsMoving = false
    sound.stopWhir()
    reelGlow(0, false)
    teaseDim(false)
}

async function spin(feature: Feature | null = null) {
    if (!ready.value || phase.value !== 'idle' || !reelSet) return
    sound.unlock()
    sound.startMusic()
    deckEl.value?.closeMixer()
    const cost = trashPandaStake(bet.value, feature ? { feature } : {})
    if (balance.value < cost) {
        say('Not enough coins and chips for this bet', 'warn')
        poor.value++
        scene!.raccoon.feel('oh', 1200)
        sound.play('error')
        stopAutoplay()
        return
    }
    const balanceBefore = balance.value
    let debited = false
    skipping = false

    const data = await requestSpin(cost, feature ? { feature } : undefined, () => {
        phase.value = 'spinning'
        debited = true
        setBalance(balanceBefore - cost)
        resetRound()
        sound.play(feature ? 'buy-bonus' : 'spin-start')
        sound.startWhir()
        say(feature === 'buyFreeSpins' ? 'Cracking the safe...' : feature === 'buyDive' ? 'Lifting the lid...' : 'Good luck!')
        reelsMoving = true
        reelSet.setSpeed(turbo.value ? 'turbo' : 'normal')
        reelSpin = reelSet.spin()
    })

    if (!data) {
        if (debited) {
            setBalance(balanceBefore)
            anticipation = []
            reelSet.setStopDelays(suspenseStopDelays(TPH_COLS, [], teaseTiming()))
            reelSet.setResult(reelSet.getVisibleGrid().map((col: string[]) => ({ visible: col })))
            await reelSpin
            reelsMoving = false
            sound.stopWhir()
            say(errorMsg.value || 'Spin failed', 'warn')
            phase.value = 'idle'
            stopAutoplay()
        }
        return
    }

    const result = data.gameData
    try {
        roundGrid = result.grid
        armSuspense(result.grid, true)
        reelSet.setResult(result.grid.map((col: TphSymbol[]) => ({ visible: col })))
        resultSet = true
        await reelSpin
        reelsMoving = false
        resultSet = false
        sound.stopWhir()
        reelGlow(0, false)
        teaseDim(false)
        if (destroyed) return
        phase.value = 'presenting'
        skipping = false

        const hasFeature = Boolean(result.dive || result.freeSpins)
        if (result.wins.length) {
            await presentWays(result.wins, result.basePayout, result.bet, 0, !hasFeature)
        } else if (!hasFeature) {
            say(autoplay.active ? `Autoplay · ${autoplay.left} left` : 'Nothing in the bins. Spin again')
        }

        if (hasFeature && !destroyed) {
            phase.value = 'bonus'
            autoplay.bonusHit()
            if (result.dive) await playDive(result)
            if (result.freeSpins && !destroyed) await playFreeSpins(result)
            // The big-win screen counts the meter up itself; setting the final
            // figure first would spoil the win before the count-up reveals it.
            const multiple = result.payout / result.bet
            if (tierFor(multiple) >= 0 && !destroyed) await showBigWin(result.payout, multiple)
        }

        winMeter.value = result.payout
        setBalance(data.balance)
        if (result.payout > 0) say(`You won ${formatNumber(result.payout)}`, 'win')
    } catch (e) {
        console.error(e)
        setBalance(data.balance)
        stopAutoplay()
    } finally {
        reelsMoving = false
        sound.stopWhir()
        isSpinning.value = false
        phase.value = 'idle'
            if (inFreeSpins.value) void scene?.go('street')
        inFreeSpins.value = false
        dive.show = false
        wayMults = null
    }

    if (destroyed) return
    continueAutoplay(result)
}

/** Space / spin button while busy: quick-stop the reels or hurry the presentation. */
function hurry() {
    if (dive.show) {
        diveRef.value?.hurry()
        return
    }
    if ((phase.value === 'spinning' || inFreeSpins.value) && resultSet && reelSet?.isSpinning) {
        reelSet.slamStop()
        return
    }
    if (phase.value !== 'idle') requestSkip()
}

function onSpinButton() {
    sound.unlock()
    if (autoplay.active) {
        click()
        stopAutoplay()
        return
    }
    if (phase.value !== 'idle') {
        hurry()
        return
    }
    void spin()
}

// --- Dumpster Dive -----------------------------------------------------------------
async function playDive(result: TrashPandaResult) {
    const d = result.dive!
    skipping = false
    say(`${result.bins.length} dumpsters. Time for a Dumpster Dive!`, 'bonus')
    sound.play('dive-trigger')
    spotlight(result.bins)
    for (const c of result.bins) {
        const p = cellCenter(c)
        fx?.ring(p.x, p.y, 0x63d47f, 140, 0.7, 7)
        fx?.burst(p.x, p.y, { count: 24, kind: 'mix', colors: [0x9dffb8, 0xffd257, 0xffffff], speed: 320 })
    }
    scene!.jolt(0.7)
    await delay(1300)
    unspotlight()
    await showCard('dive', 'Pick trash cans for cash. Two guard dogs are hiding in there.', 2200, 'bin')

    const before = winMeter.value
    diveBase = before
    dive.data = d
    dive.bet = result.bet
    dive.payout = result.divePayout
    dive.show = true
    await new Promise<void>((resolve) => { diveResolve = resolve })
    diveResolve = null
    dive.show = false
    if (destroyed) return
    skipping = false
    await countWin(before + result.divePayout, 0.8)
    say(result.divePayout > 0 ? `The dive paid ${formatNumber(result.divePayout)}` : 'The dog got you straight away', result.divePayout > 0 ? 'win' : 'idle')
    await delay(500)
}

let diveBase = 0

function onDivePot(pot: number) {
    winMeter.value = diveBase + Math.min(pot * dive.bet, dive.payout)
    winPulse.value++
}

function onDiveDone() {
    diveResolve?.()
}

function onDiveShake() {
    scene?.jolt(1)
    scene?.raccoon.feel('oh', 1800, 1)
    scene?.raccoon.hop(70)
}

// --- Night Heist free spins ---------------------------------------------------------
function displayGrid(spin: TphFreeSpin): string[][] {
    const mults = new Map(spin.sticky.map(w => [`${w.col}:${w.row}`, w.mult]))
    return spin.grid.map((col, c) => col.map((sym, r) => {
        const m = mults.get(`${c}:${r}`)
        return m ? `wild${m}` : sym
    }))
}

async function playFreeSpins(result: TrashPandaResult) {
    const fs = result.freeSpins!
    if (!reelSet) return
    skipping = false
    if (fs.source === 'key') {
        say('The golden key opens the vault!', 'bonus')
    } else {
        say(`${result.scatters.length} safes. Night Heist!`, 'bonus')
        sound.play('fs-trigger')
        spotlight(result.scatters)
        for (const c of result.scatters) {
            const p = cellCenter(c)
            fx?.ring(p.x, p.y, 0xffc531, 150, 0.8, 8)
            fx?.burst(p.x, p.y, { count: 28, kind: 'mix', colors: [0xffd257, 0xffffff], speed: 360 })
        }
        scene!.jolt(0.9)
        await delay(1500)
        unspotlight()
    }
    if (fs.source === 'key') sound.play('fs-trigger')

    inFreeSpins.value = true
    fsSpin.value = 0
    fsTotalSpins.value = fs.awarded
    fsTotal.value = 0
    stickyHud.value = []
    sound.setBonusMusic(true)
    void scene!.lights(1)
    void scene!.go('night')
    scene!.raccoon.feel('joy', 3000, 1)
    await showCard('night', `${fs.awarded} free spins. Every wild sticks with a multiplier, and multipliers add up.`, 2600, 'wild5')

    void scene!.lights(0, 900)
    const before = winMeter.value
    const pinned: TphStickyWild[] = []
    try {
        for (const spin of fs.spins) {
            if (destroyed) return
            skipping = false
            fsSpin.value = spin.index + 1
            say(`Free spin ${spin.index + 1} of ${fsTotalSpins.value}`, 'bonus')
            sound.play('fs-spin')
            await spinTo(spin.grid, displayGrid(spin), false)
            if (destroyed) return

            if (spin.newWilds.length) {
                for (const w of spin.newWilds) {
                    reelSet.pin(w.col, w.row, `wild${w.mult}`, { turns: 'permanent' })
                    pinned.push(w)
                    const sym = reelSet.getReel(w.col)?.getSymbolAt(w.row) as any
                    sym?.pop?.(0.4)
                    const p = cellCenter(w)
                    sound.play('wild-stick', w.mult)
                    fx?.ring(p.x, p.y, hex(TPH_WILD_COLORS[w.mult as TphWildMult]), 90, 0.5, 6)
                    fx?.burst(p.x, p.y, { count: 16, colors: [hex(TPH_WILD_COLORS[w.mult as TphWildMult]), 0xffffff], speed: 260 })
                    floatText(p.x, p.y - 30, `×${w.mult}`, hex(TPH_WILD_COLORS[w.mult as TphWildMult]), 34)
                    await delay(260)
                }
                stickyHud.value = spin.sticky.map(w => ({ ...w }))
                scene!.raccoon.feel('joy', 900, 0.8)
                scene!.raccoon.hop(34)
                say(`Wild sticks! Best way now ×${topWayMult.value}`, 'bonus')
                await delay(300)
            }

            if (spin.wins.length) {
                wayMults = new Map(spin.sticky.map(w => [`${w.col}:${w.row}`, w.mult]))
                await presentWays(spin.wins, spin.win, result.bet, before + fsTotal.value, false)
                wayMults = null
            }
            fsTotal.value = spin.runningTotal
            winMeter.value = before + fsTotal.value

            if (spin.retrigger > 0) {
                fsTotalSpins.value = spin.totalSpins
                sound.play('retrigger')
                spotlight(spin.scatters)
                await showCard('spins', `${spin.retrigger} more spins. The heist goes on.`, 1600, 'safe')
                unspotlight()
            }
            await delay(spin.wins.length ? 200 : 420)
        }
    } finally {
        for (const w of pinned) safeDestroy(() => reelSet?.unpin(w.col, w.row))
    }
    if (destroyed) return

    sound.setBonusMusic(false)
    sound.play('fs-end')
    if (fs.total > 0) fx?.burst(APP_W / 2, APP_H / 2, { count: 60, kind: 'mix', speed: 520, colors: [0xffd257, 0xffffff, 0x9dffb8] })
    await showCard(fs.capped ? 'max' : 'done', fs.total > 0 ? `${fsTotalSpins.value} spins, ${stickyHud.value.length} sticky wilds` : 'The vault was empty this time', 2600, '', fs.total)
    inFreeSpins.value = false
    stickyHud.value = []
    void scene!.go('street')
    say(fs.total > 0 ? `Night Heist paid ${formatNumber(fs.total)}` : 'The vault was empty', fs.total > 0 ? 'win' : 'idle')
}

// --- autoplay ----------------------------------------------------------------------
function startAutoplay(settings: SlotAutoSettings) {
    autoplay.start(settings, balance.value)
    sound.play('click')
    if (phase.value === 'idle') void spin()
}

function stopAutoplay() {
    autoplay.stop()
}

function continueAutoplay(result: TrashPandaResult) {
    if (!autoplay.active) return
    if (!autoplay.finish({ payout: result.payout, bet: result.bet, bonus: result.bonusTriggered }, balance.value, bet.value)) {
        if (balance.value < bet.value) say('Autoplay stopped: balance too low', 'warn')
        return
    }
    setTimeout(() => {
        if (!destroyed && autoplay.active) void spin()
    }, turbo.value ? 150 : 350)
}

function openAuto() {
    click()
    if (autoplay.active) stopAutoplay()
    else if (phase.value === 'idle' && ready.value) showAuto.value = true
}

function openBuy() {
    if (betLocked.value || !ready.value) return
    click()
    showBuy.value = true
}

function onKey(event: KeyboardEvent) {
    if (event.code !== 'Space' || showHelp.value || showAuto.value || showBuy.value) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return
    // A focused button would click as well.
    event.preventDefault()
    if (event.type === 'keydown' && !event.repeat) {
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        onSpinButton()
    }
}

function onScene(event: PointerEvent) {
    if (dive.show) return
    if (phase.value !== 'idle') return hurry()
    // Poke the boss.
    const rect = canvasWrap.value?.getBoundingClientRect()
    if (!rect || !scene) return
    const at = scene.raccoon.view.getBounds()
    if (event.clientX - rect.left < at.minX || event.clientX - rect.left > at.maxX || event.clientY - rect.top < at.minY || event.clientY - rect.top > at.maxY) return
    click()
    scene.raccoon.feel('joy', 1000, 1)
    scene.raccoon.hop(26)
}

/** He keeps an eye on you. */
function onMove(event: PointerEvent) {
    const rect = canvasWrap.value?.getBoundingClientRect()
    if (!rect || !scene) return
    const { view } = scene.raccoon
    scene.raccoon.glance((event.clientX - rect.left - view.getGlobalPosition().x) / rect.width * 2 * Math.sign(view.scale.x))
}

// --- template helpers ---------------------------------------------------------------
const mode = computed(() => {
    if (autoplay.active) return 'auto'
    return phase.value === 'spinning' ? 'stop' : phase.value === 'idle' ? 'spin' : 'skip'
})
const boardBox = computed(() => {
    const at = room.value?.board
    return at && { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` }
})
const hudBox = computed(() => {
    const at = room.value?.side
    return at && { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px` }
})
</script>

<template>
  <div class="heist" :style="{ '--headroom': headroom }">
    <h1 class="sr-only">Trash Panda Heist</h1>
    <div ref="canvasWrap" class="heist-scene" @pointerdown="onScene" @pointermove="onMove" />

    <div v-if="!ready" class="heist-loading" role="status">
      <p v-if="failed">The scene could not load. Reload the page to try again.</p>
      <template v-else><LoaderCircleIcon class="size-9 animate-spin" /><p>Getting the crew together…</p></template>
    </div>

    <Transition name="heist-hud">
      <div v-if="inFreeSpins && hudBox" class="heist-hud" :class="`is-${room?.cut}`" :style="hudBox">
        <p><span>Free spin</span><strong>{{ fsSpin }} <small>of {{ fsTotalSpins }}</small></strong></p>
        <p><span>Night Heist</span><strong class="is-gold">{{ formatNumber(fsTotal) }}</strong></p>
        <p class="heist-wilds">
          <span>{{ stickyChips.length ? `Best way ×${topWayMult}` : 'No sticky wilds yet' }}</span>
          <span v-if="stickyChips.length" class="heist-chips"><b v-for="c in stickyChips" :key="`${c.mult}-${c.count}`" :style="{ background: c.color }">×{{ c.mult }}<i v-if="c.count > 1">{{ c.count }}</i></b></span>
        </p>
      </div>
    </Transition>

    <Transition name="heist-pop">
      <div v-if="dive.show && dive.data" class="heist-board" :style="boardBox">
        <TphDive ref="diveRef" :dive="dive.data" :bet="dive.bet" :payout="dive.payout" :auto="autoplay.active" :turbo="turbo" :play="sound.play" @done="onDiveDone" @shake="onDiveShake" @pot="onDivePot" />
      </div>
    </Transition>

    <Transition name="heist-pop">
      <div v-if="card.show" class="heist-card" @click="requestSkip">
        <InkPic v-if="card.art" game="trashpanda" :name="card.art" size="min(34cqmin, 230px)" class="heist-card-art" />
        <InkPic game="trashpanda" sheet="letters" :name="`title-${card.title}`" size="min(94cqw, 820px, 150cqh)" />
        <p v-if="card.amount !== null" class="heist-card-sum">{{ formatNumber(card.amount) }}</p>
        <p>{{ card.sub }}</p>
      </div>
    </Transition>
    <Transition name="heist-pop">
      <TphBigWin v-if="bigWin.show" :title="bigWin.title" :tier="bigWin.tier" :amount="bigWin.amount" :multiple="bigWin.multiple" @skip="requestSkip" />
    </Transition>

    <InkConsole
      ref="deckEl" v-model:sound-on="soundEnabled" v-model:volume="soundVolume" v-model:music-volume="musicVolume" buy-label="Buy bonus"
      :bet="bet" :min-bet="info.minBet" :max-bet="info.maxBet" :balance="balance" :win="winMeter" :pop="winPulse" :poor="poor" :busy="betLocked" :loading="!ready" :mode="mode" :auto-left="autoplay.left" :turbo="turbo"
      @press="onSpinButton" @auto="openAuto" @turbo="toggleTurbo" @info="click(), showHelp = true" @buy="openBuy" @bet="setBet" @unlock="sound.unlock()"
    />

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="HEIST_BAR_THEME" :spin-cost="bet" :balance="balance" @start="startAutoplay" />
    <InkBuy v-model:open="showBuy" game="trashpanda" title="Buy a bonus" tone="teal" :bet="bet" :balance="balance" :offers="offers" @buy="spin" />
    <TphPaytable v-model:open="showHelp" :bet="bet" />
  </div>
</template>

<style scoped>
.heist {
  --ink: #1c1420;
  --loud: 'Lilita One', system-ui, sans-serif;
  --deck: #1f4452;
  --deck-lip: #ffc531;
  --well: #122c37;
  --soft: #a9c9cc;
  --tool: #3d7383;
  position: relative;
  height: calc(100dvh - var(--headroom));
  min-height: 300px;
  overflow: hidden;
  container-type: size;
  background: #1d4a5c;
  color: #fff1d6;
  font-family: 'Bricolage Grotesque', system-ui, sans-serif;
  user-select: none;
}
.heist-scene { position: absolute; inset: 0; touch-action: manipulation; }
.heist-scene :deep(canvas) { display: block; }
.heist-loading { position: absolute; inset: 0 0 25%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; font-size: 17px; font-weight: 700; text-align: center; }
.heist-board { position: absolute; container-type: size; }

.heist-hud { position: absolute; display: grid; gap: 10px; translate: 0 -50%; pointer-events: none; }
.heist-hud p { display: grid; min-width: 0; justify-items: center; padding: 8px 12px 10px; border: 5px solid var(--ink); border-radius: 15px; background: var(--deck); box-shadow: inset 0 0 0 3px #e8a63a, inset 6px 7px 0 rgb(255 255 255 / 0.08); text-align: center; }
.heist-hud span { font-size: 14px; font-weight: 600; line-height: 1.3; color: var(--soft); }
.heist-hud strong { font: 34px/1.1 var(--loud); paint-order: stroke; -webkit-text-stroke: 6px var(--ink); white-space: nowrap; }
.heist-hud small { font-size: 0.6em; }
.heist-hud .is-gold { color: #ffd257; }
.heist-hud.is-wide { justify-content: center; padding: 0 16px; grid-template-columns: minmax(0, 220px); }
.heist-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 7px 15px; margin-top: 6px; }
.heist-chips i { position: absolute; top: -9px; right: -14px; min-width: 20px; padding: 0 5px; border-radius: 99px; background: #fff1d6; font: 14px/19px var(--loud); color: var(--ink); -webkit-text-stroke: 0; box-shadow: 0 0 0 2.5px var(--ink); }
.heist-chips b { position: relative; padding: 1px 9px 2px; border: 3px solid var(--ink); border-radius: 99px; font: 17px/1.25 var(--loud); color: #fff; paint-order: stroke; -webkit-text-stroke: 3px var(--ink); animation: heist-chip 0.4s cubic-bezier(0.2, 1.8, 0.4, 1); }
.heist-hud.is-tall { grid-template-columns: 1fr 1.2fr; gap: 6px; }
.is-tall p { padding: 4px 6px 6px; border-width: 4px; border-radius: 12px; }
.is-tall span { font-size: 12px; }
.is-tall strong { font-size: 22px; -webkit-text-stroke-width: 5px; }
.is-tall .heist-wilds { grid-column: 1 / -1; }
.is-tall .heist-chips b { font-size: 14px; padding-inline: 8px; border-width: 2px; }
.is-tall .heist-chips i { min-width: 16px; padding: 0 3px; font: 12px/15px var(--loud); }

.heist-card { position: absolute; inset: 0 0 118px; display: grid; align-content: center; justify-items: center; padding: 0 3cqw; cursor: pointer; text-align: center; }
.heist-card p { max-width: 620px; font: clamp(18px, 2.4cqw, 27px)/1.25 var(--loud); text-wrap: balance; color: #ffefcf; paint-order: stroke; -webkit-text-stroke: 6px var(--ink); }
.heist-card .heist-card-sum { font-size: clamp(56px, 15cqmin, 128px); line-height: 1.1; color: #ffd257; -webkit-text-stroke-width: 14px; }
.heist-card-art { margin-bottom: calc(min(34cqmin, 230px) * -0.12); animation: heist-bob 2s ease-in-out infinite; }

.heist-hud-enter-active, .heist-hud-leave-active { transition: opacity 0.3s, transform 0.5s cubic-bezier(0.2, 1.4, 0.4, 1); }
.heist-hud-enter-from, .heist-hud-leave-to { opacity: 0; transform: translateY(-60px); }
.heist-pop-enter-active { transition: opacity 0.2s, transform 0.35s cubic-bezier(0.2, 1.5, 0.4, 1); }
.heist-pop-leave-active { transition: opacity 0.2s, transform 0.2s; }
.heist-pop-enter-from { opacity: 0; transform: scale(1.25) rotate(-2deg); }
.heist-pop-leave-to { opacity: 0; transform: translateY(-24px); }
@keyframes heist-chip { from { transform: scale(0.3); } }
@keyframes heist-bob { 0%, 100% { transform: rotate(-3deg); } 50% { transform: translateY(-8px) rotate(3deg); } }
@media (max-height: 480px) {
  .heist-card { inset-block-end: 64px; }
}
@media (prefers-reduced-motion: reduce) {
  .heist-card-art, .heist-chips b { animation: none; }
}
</style>

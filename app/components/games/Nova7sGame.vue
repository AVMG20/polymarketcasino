<script setup lang="ts">
// Supernova 7s: a one-armed bandit you stand in front of. The whole page is the
// machine: NovaStage draws the room, the drums, the lever and the wheel, NovaDeck
// is its console. The server's result is replayed step by step; nothing here decides.
import '@fontsource/audiowide/latin-400.css'
import '@fontsource/alfa-slab-one/latin-400.css'
import { findGame } from '#shared/games/registry'
import { formatCoins, payFor } from '#shared/money'
import {
    finalLine,
    NOVA_JACKPOT,
    NOVA_MAX_WIN,
    NOVA_MELTDOWN,
    NOVA_SPINS,
    NOVA_SPINS_COST,
    NOVA_STRIPS,
    NOVA_FEATURE_STRIPS,
    NOVA_WHEEL,
    NOVA_WHEEL_COST,
    novaMultiplier,
    stripAt,
    type Nova7sResult,
    type NovaBuy,
    type NovaFeature,
    type NovaLinePay,
    type NovaSpin,
    type NovaSymbol,
    type NovaWheel
} from '#shared/slots/nova7s'
import NovaBigWin from '~/components/games/nova7s/NovaBigWin.vue'
import NovaDeck from '~/components/games/nova7s/NovaDeck.vue'
import NovaInfo from '~/components/games/nova7s/NovaInfo.vue'
import { useNova7sSound } from '~/composables/nova7s-sound'
import type { NovaStage } from '~/utils/slots/nova7s-stage'
import { REEL_XS, WHEEL_Y } from '~/utils/slots/nova7s-geometry'
import type { SlotAutoSettings, SlotBuyOption, SlotSpinMode } from '~/utils/slots/slot-controls'
import { NOVA_BAR_THEME } from '~/utils/slots/slot-themes'

const info = findGame('nova7s')!
useHead({ title: info.name })
onMounted(() => useHubBridge().postTitle(info.name))

/** Wins from this many times the bet stop the show. */
const BIG_WIN = 15

const { bet, isSpinning, errorMsg, balance, setBalance, spin: requestSpin } = useSlotGame<Nova7sResult>('nova7s')
const autoplay = useSlotAutoplay()
const sound = useNova7sSound()
const { soundOn, volume, musicVolume } = sound

const root = ref<HTMLElement>()
const host = ref<HTMLElement>()
const deck = ref<HTMLElement>()
const bigWin = ref<InstanceType<typeof NovaBigWin>>()
const calm = usePreferredReducedMotion()

const ready = ref(false)
const failed = ref(false)
const turbo = ref(false)
const showInfo = ref(false)
const winShown = ref(0)
const shortfall = ref(0)
/** The reels run and can be stopped; or something plays that can be skipped. */
const phase = ref<'idle' | 'reels' | 'show' | 'pull'>('idle')
const status = ref('')

let stage: NovaStage | null = null
let gone = false
let resizer: ResizeObserver | null = null

// ── bets ───────────────────────────────────────────────────────────────────
const STEPS: number[] = []
for (let e = 0; e <= 6; e++) for (const m of [1, 2, 5]) if (m * 10 ** e >= info.minBet && m * 10 ** e <= info.maxBet) STEPS.push(m * 10 ** e)
const locked = computed(() => isSpinning.value || autoplay.active)

function setBet(value: number) {
    if (locked.value) return
    const next = Math.max(info.minBet, Math.min(info.maxBet, Math.floor(value)))
    if (next === bet.value) return
    bet.value = next
    sound.play('bet', { power: STEPS.filter(step => step <= next).length / STEPS.length })
}
const betUp = () => setBet(STEPS.find(step => step > bet.value) ?? info.maxBet)
const betDown = () => setBet(STEPS.findLast(step => step < bet.value) ?? info.minBet)
const betMax = () => setBet(STEPS.findLast(step => step <= balance.value) ?? info.minBet)

const buys = computed<SlotBuyOption[]>(() => [
    { id: 'wheel', title: 'Supernova wheel', description: 'Straight up to the three rings', cost: bet.value * NOVA_WHEEL_COST, image: '/slots/nova7s/buy-wheel.webp' },
    { id: 'nova', title: `${NOVA_SPINS} Nova Spins`, description: `Drums full of Novas; ${NOVA_MELTDOWN} of them melt the core`, cost: bet.value * NOVA_SPINS_COST, image: '/slots/nova7s/buy-nova.webp' }
])

// ── waiting, and hurrying ──────────────────────────────────────────────────
let hurry = false
/** The wheel and the Nova Spins: turbo only takes half of its hurry there, they are what a player waits for. */
let moment = false
/** A time or factor for now: `slow` normally, `fast` with turbo. */
const pick = (slow: number, fast: number) => (!turbo.value ? slow : moment ? (slow + fast) / 2 : fast)
const forever = new Promise<never>(() => {})
let waiters: (() => void)[] = []

function wait(ms: number): Promise<void> {
    if (gone) return forever
    const time = hurry ? Math.min(ms, 40) : ms * pick(1, 0.55)
    return new Promise((resolve) => {
        const timer = setTimeout(end, time)
        function end() {
            clearTimeout(timer)
            waiters = waiters.filter(waiter => waiter !== end)
            if (!gone) resolve()
        }
        waiters.push(end)
    })
}

function rush() {
    hurry = true
    for (const waiter of waiters.slice()) waiter()
    if (!stage) return
    for (const drum of stage.drums) drum.snap()
    stage.wheel.hurry()
}

// ── the meters ─────────────────────────────────────────────────────────────
let counting = 0
/** Count the win meter (and the sign) up; `scale` is what one × bet is worth. */
function count(to: number, ms: number, sign?: (value: number) => void): Promise<void> {
    cancelAnimationFrame(counting)
    const from = winShown.value
    const start = performance.now()
    const time = hurry ? Math.min(ms, 260) : pick(ms, Math.min(ms, 260))
    return new Promise((resolve) => {
        const step = (now: number) => {
            if (gone) return
            const p = Math.min(1, Math.max(0, (now - start) / time))
            const value = p < 1 ? Math.floor(from + (to - from) * (1 - (1 - p) ** 2)) : to
            winShown.value = value
            sign?.(value)
            if (p < 1) {
                sound.play('count', { power: p })
                counting = requestAnimationFrame(step)
            } else resolve()
        }
        counting = requestAnimationFrame(step)
    })
}

/** × bet in coins, as the server pays it, never above the cap. */
const worth = (multiple: number) => payFor(roundBet, Math.min(multiple, NOVA_MAX_WIN))
let roundBet = 0

// ── the lever ──────────────────────────────────────────────────────────────
let pulled: (() => void) | null = null
/** The pointer is on the lever. */
const onLever = ref(false)

function onLeverFire() {
    sound.play('fire')
    stage?.shake(5)
    if (pulled) {
        const go = pulled
        pulled = null
        go()
        return
    }
    if (!isSpinning.value && !autoplay.active && phase.value === 'idle') void play(undefined, true)
}

function grabLever(e: PointerEvent) {
    if (!stage || !ready.value || autoplay.active || !stage.overLever(e.clientX, e.clientY)) return
    e.preventDefault()
    sound.unlock()
    onLever.value = true
    stage.lever.grab(stage.leverPoint(e.clientY))
    window.addEventListener('pointermove', moveLever)
    window.addEventListener('pointerup', dropLever)
    window.addEventListener('pointercancel', dropLever)
}
function moveLever(e: PointerEvent) {
    stage?.lever.drag(stage.leverPoint(e.clientY))
}
function dropLever() {
    stage?.lever.release()
    window.removeEventListener('pointermove', moveLever)
    window.removeEventListener('pointerup', dropLever)
    window.removeEventListener('pointercancel', dropLever)
}

/** Wait for the player to pull (or for the machine to lose patience). */
async function awaitPull(patience: number) {
    if (!stage) return
    phase.value = 'pull'
    stage.beg(true)
    await new Promise<void>((resolve) => {
        const timer = setTimeout(() => void stage?.lever.pullItself(), autoplay.active || turbo.value ? 700 : patience)
        pulled = () => {
            clearTimeout(timer)
            resolve()
        }
    })
    stage.beg(false)
    phase.value = 'show'
}

// ── the reels ──────────────────────────────────────────────────────────────
let reelsAt = 0

function startReels() {
    if (!stage) return
    reelsAt = performance.now()
    stage.drums.forEach((drum, i) => setTimeout(() => !gone && drum.start(!turbo.value), turbo.value ? 0 : i * 45))
    sound.play('reel-start')
    sound.setReels(1)
}

/** Something big is still possible: two reels agree on a symbol that pays, or two Novas wait. */
function promising(line: readonly NovaSymbol[]): boolean {
    const [a, b] = line as [NovaSymbol, NovaSymbol]
    const novas = [a, b].filter(novaMultiplier).length
    const good = (symbol: NovaSymbol) => symbol === 'blaze' || symbol === 'seven' || symbol === 'bell' || symbol === 'bar3'
    if (novas === 2) return true
    if (novas === 1) return good(a) || good(b)
    return good(a) && (a === b || (a !== 'bell' && b !== 'bell' && a !== 'bar3' && b !== 'bar3' && good(b)))
}

/** Catch the drums one by one, then let the Novas next to the line step in. */
async function landReels(spin: NovaSpin, strips: readonly (readonly NovaSymbol[])[], welded = false) {
    const s = stage!
    phase.value = 'reels'
    await wait(Math.max(0, pick(820, 260) - (performance.now() - reelsAt)))
    const seen = spin.stops.map((stop, reel) => stripAt(strips[reel]!, stop, spin.nudges[reel]!))
    // The BONUS comes past the window just before the stop.
    const bonusNear = strips === NOVA_STRIPS && [0, 1, 2, 3, 4].some(k => stripAt(strips[2]!, spin.stops[2]!, k) === 'bonus')
    for (let reel = 0; reel < 3; reel++) {
        if (welded && reel === 1) continue
        const crawl = reel === 2 && !hurry && (promising(seen) || bonusNear) ? pick(2, 0.9) : 0
        if (crawl) {
            s.lean(1.12, crawl)
            s.setLights('dark')
            s.drums[2]!.lamp = [0.7, 1.1, 0.7]
            sound.play('crawl', { power: crawl })
            sound.duck(0.35)
        }
        await new Promise<void>((resolve) => {
            s.drums[reel]!.land(spin.stops[reel]!, crawl, () => {
                sound.play('reel-stop', { power: reel, pan: (reel - 1) * 0.35 })
                sound.setReels((2 - reel) / 3)
                s.shake(crawl ? 7 : 2.4)
                resolve()
            })
        })
        const landed = stripAt(strips[reel]!, spin.stops[reel]!)
        if (novaMultiplier(landed)) {
            sound.play('nova-land', { power: Math.min(2, reel), pan: (reel - 1) * 0.35 })
            s.spray(REEL_XS[reel]!, 0, 12, 420)
        }
        if (landed === 'bonus') sound.play('bonus-land')
        if (crawl) {
            s.lean(1, 0.45)
            s.setLights(strips === NOVA_STRIPS ? 'spin' : 'feature')
            sound.duck(1)
        }
        if (reel < 2) await wait(pick(reel === 1 && promising(seen) ? 420 : 250, 60))
    }
    sound.setReels(0)
    for (let reel = 0; reel < 3; reel++) if (spin.nudges[reel]) await nudge(reel, spin.stops[reel]! + spin.nudges[reel]!)
    phase.value = 'show'
}

async function nudge(reel: number, to: number) {
    const s = stage!
    await wait(120)
    sound.play('nudge-rattle', { pan: (reel - 1) * 0.35 })
    s.rumble(2.2)
    s.drums[reel]!.lamp = [0.9, 0.9, 0.9]
    await s.drums[reel]!.nudge(to, () => {
        s.rumble(0)
        s.shake(11)
        s.spray(REEL_XS[reel]!, 0, 26, 620)
        sound.play('nudge-step', { pan: (reel - 1) * 0.35 })
        sound.play('nova-land', { power: 2 })
    })
    s.drums[reel]!.lamp = [0.5, 0.8, 0.5]
    await wait(180)
}

// ── wins ───────────────────────────────────────────────────────────────────
/** Light a line up and pay it; `before` is what the round already won, in × bet. */
async function presentLine(line: readonly NovaSymbol[], pay: NovaLinePay, total: number, scale: number, strips: readonly (readonly NovaSymbol[])[], sign: (value: number) => void, last: boolean) {
    const s = stage!
    const novas = pay.reels.filter(reel => novaMultiplier(line[reel]!)).map(reel => ({ reel, mult: novaMultiplier(line[reel]!) }))
    s.clearReels()
    s.setLights('win')
    s.showPay(pay.kind)
    s.pop(line, pay.reels)
    const size = pay.total * scale
    if (novas.length) {
        for (const [i, nova] of novas.entries()) {
            sound.play('ignite', { power: i })
            s.ignite(nova.reel, nova.mult)
            await wait(230)
        }
        if (novas.length > 1 || pay.pay * scale >= 2) {
            sound.play('multiply', { power: novas.length - 1 })
            const slam = novas.length > 1
            if (slam) setTimeout(() => !gone && sound.play('slam'), hurry ? 200 : pick(660, 440))
            await s.fuse(novas, hurry ? 0.3 : pick(0.9, 0.6))
        }
    }
    sound.play(size >= 10 ? 'win-high' : size >= 3 ? 'win-mid' : 'win-low')
    // The big win does its own counting: don't give the amount away here.
    if (last && total >= BIG_WIN && strips === NOVA_STRIPS) {
        s.shake(10)
        s.flash(0xff9a4a, 0.3, 0.4)
        await wait(650)
        return
    }
    if (size >= 2) {
        s.payOut(Math.min(90, Math.round(6 + size * 2.4)), 55)
        sound.play('coins')
    }
    if (size >= 8) {
        s.shake(8)
        s.flash(0xff9a4a, 0.25, 0.4)
        s.flare(1, 1.4)
        for (let i = 0; i < Math.min(8, size / 3); i++) setTimeout(() => !gone && sound.play('bell'), i * 90)
    }
    await count(worth(total), Math.min(1500, 300 + size * 60), sign)
    await wait(autoplay.active ? 260 : 380)
}

/** Everything one pull does: stop, nudge, pay, aftershock. Returns the round's win so far, in × bet. */
async function presentSpin(spin: NovaSpin, before: number, scale: number, strips: readonly (readonly NovaSymbol[])[], sign: (value: number) => void, welded = false): Promise<number> {
    const s = stage!
    await landReels(spin, strips, welded)
    hurry = false
    let total = before
    if (spin.pay) {
        total += spin.pay.total * scale
        await presentLine(spin.line, spin.pay, total, scale, strips, sign, !spin.aftershock && spin.line[2] !== 'bonus')
    }
    const after = spin.aftershock
    if (!after) return total

    // Aftershock: two drums hold, the third goes again.
    const held = [0, 1, 2].filter(reel => reel !== after.reel)
    s.clearReels()
    s.setLights('alarm', 0xffc890)
    announce('Aftershock')
    sound.play('clamp')
    s.lock(held)
    setTimeout(() => !gone && s.shake(18), 150)
    s.rumble(1.6)
    for (const reel of held) s.drums[reel]!.lamp = [0.1, 1.25, 0.1]
    s.drums[after.reel]!.lamp = [0.8, 0.9, 0.8]
    await wait(520)
    sound.play('reel-start')
    sound.setReels(0.6)
    s.drums[after.reel]!.start(true)
    const arcs = setInterval(() => sound.play('arc', { gain: 0.6 }), 170)
    await wait(560)
    phase.value = 'reels'
    const crawl = hurry ? 0 : pick(1.35, 0.6)
    if (crawl) sound.play('crawl', { power: crawl })
    await new Promise<void>((resolve) => {
        s.drums[after.reel]!.land(after.stop, crawl, () => {
            sound.play('reel-stop', { power: 2, pan: (after.reel - 1) * 0.35 })
            sound.setReels(0)
            s.shake(9)
            resolve()
        })
    })
    if (after.nudge) await nudge(after.reel, after.stop + after.nudge)
    clearInterval(arcs)
    s.rumble(0)
    s.unlock()
    sound.play('unclamp')
    phase.value = 'show'
    if (after.line[2] === 'bonus') sound.play('bonus-land')
    if (after.gain > 0 && after.pay) {
        total += after.gain * scale
        await presentLine(after.line, after.pay, total, scale, strips, sign, true)
    } else {
        if (after.line[2] !== 'bonus') sound.play('miss')
        s.clearReels()
        await wait(260)
    }
    return total
}

function announce(text: string) {
    status.value = text
    stage?.setSign({ kind: 'text', text })
}
const signAmount = (value: number) => stage?.setSign({ kind: 'amount', text: formatCoins(value) })

async function celebrate(amount: number, options: { title?: string, note?: string } = {}) {
    if (!stage || !bigWin.value) return
    hurry = false
    stage.setLights('party')
    stage.cruise(2.4)
    sound.duck(0.25)
    await bigWin.value.show({ amount, bet: roundBet, ...options, auto: autoplay.active, fast: turbo.value })
    if (gone) return forever
    stage.coins.stop()
    stage.cruise(0)
    sound.duck(1)
}

function onTier(tier: number) {
    const s = stage
    if (!s) return
    sound.play('tier', { power: tier })
    s.shake(10 + tier * 5)
    s.flash(0xffa050, 0.35 + tier * 0.12, 0.6)
    s.flare(1 + tier * 0.5, 2.4)
    s.shock(0, tier > 1 ? 0 : -100, 24 + tier * 14, 0.9)
    s.payOut(60 + tier * 90, 40 + tier * 35, 'sky')
    if (tier >= 1) for (let i = 0; i < 10 + tier * 6; i++) setTimeout(() => !gone && bigWin.value?.open && sound.play('bell'), i * 95)
}

// ── the wheel ──────────────────────────────────────────────────────────────
async function playWheel(wheel: NovaWheel, before: number): Promise<number> {
    const s = stage!
    s.setLights('party')
    announce('Bonus')
    s.pop(['blank', 'blank', 'bonus'], [2])
    sound.play('feature')
    s.flash(0xffa050, 0.4, 0.6)
    s.shock(REEL_XS[2]!, 0, 40, 0.9)
    await wait(1100)
    // The lift.
    const ride = pick(2.3, 1.1)
    sound.play('lift', { power: ride })
    sound.setTrack('wheel')
    s.setLights('wheel')
    s.wheel.reset()
    await s.travel('wheel', ride)
    s.shake(9)
    s.clearReels()
    s.wheel.focus(0)
    let won = 0
    let mult = 1
    const tag = () => (mult > 1 ? `×${mult}` : 'Won')
    const show = (value: number) => s.setSign({ kind: 'amount', text: formatCoins(value), tag: tag() })
    announce('Pull the lever')
    for (const [i, spin] of wheel.spins.entries()) {
        await awaitPull(i ? 5000 : 9000)
        hurry = false
        sound.play('wheel-push')
        s.wheel.lean(0.05)
        s.lean(1.03, 2.4)
        if (won) show(worth(before + won))
        else announce(['Outer ring', 'Middle ring', 'Inner ring'][spin.ring]!)
        const wedges = NOVA_WHEEL[spin.ring]!
        const landed = wedges[spin.wedge]!
        await s.wheel.spin(spin.wedge, pick(spin.ring === 2 ? 7.6 : i ? 5.2 : 6.4, 2.6), Math.round(pick(spin.ring === 2 ? 5 : 4, 2)))
        sound.setWheel(0)
        s.lean(1, 0.6)
        s.wheel.showWin()
        mult = spin.mult
        if (typeof landed === 'number') {
            won = spin.bank
            if (landed === NOVA_JACKPOT && spin.ring === 2) await supernova()
            else {
                const size = landed * mult
                sound.play('wheel-win', { power: Math.min(1, size / 60) })
                s.setLights('win')
                s.shake(6 + Math.min(12, size / 8))
                s.payOut(Math.min(120, 14 + size), 70, 'wheel')
                s.flare(1, 1.6)
                s.spray(0, WHEEL_Y - 330, 40, 760)
            }
            // The jackpot is counted by the big win that follows it.
            if (landed === NOVA_JACKPOT && !spin.spinsLeft) continue
            show(winShown.value)
            await count(worth(before + won), 900, show)
            await wait(spin.spinsLeft ? 500 : 800)
        } else if (landed === 'x2') {
            sound.play('wheel-double')
            announce(`×${mult} on the wheel`)
            s.setLights('party')
            s.shock(0, WHEEL_Y - 330, 34)
            s.shake(9)
            await wait(1200)
        } else if (landed === 'plus') {
            sound.play('wheel-extra')
            announce('Extra spin')
            s.spray(0, WHEEL_Y - 330, 50, 700)
            await wait(1100)
        } else if (landed === 'nova') {
            sound.play('feature')
            announce(`${NOVA_SPINS} Nova Spins`)
            s.setLights('party')
            s.shock(0, WHEEL_Y, 40)
            s.flash(0xff8a30, 0.4, 0.7)
            await wait(1700)
        } else {
            // An arrow: this ring falls into the star and the next one opens.
            sound.play('wheel-arrow')
            announce(spin.ring ? 'Inner ring' : 'Middle ring')
            await wait(800)
            sound.play('collapse')
            s.rumble(3)
            const time = pick(1.6, 0.9)
            setTimeout(() => {
                if (gone) return
                sound.play('expand')
                s.rumble(0)
                s.shake(20)
                s.shock(0, WHEEL_Y, 60, 0.9)
                s.flash(0xffb060, 0.5, 0.6)
                s.spray(0, WHEEL_Y, 80, 1100)
                s.flare(1.3, 2)
            }, time * 640)
            await s.wheel.collapse(time)
            await wait(400)
        }
        s.setLights('wheel')
        if (i < wheel.spins.length - 1) {
            if (won) show(worth(before + won))
            else announce(mult > 1 ? `×${mult} · Pull` : 'Pull again')
        }
    }
    if (won >= BIG_WIN) await celebrate(worth(won), { title: 'Wheel win', note: mult > 1 ? `wheel ×${mult}` : '' })
    winShown.value = worth(before + won)
    return won
}

/** The inner ring's jackpot: the star collapses, goes, and takes the gravity with it. */
async function supernova() {
    const s = stage!
    sound.duck(0)
    sound.play('supernova')
    s.setLights('dark')
    s.rumble(5)
    s.haze(3)
    s.lean(1.25, 1.1)
    await new Promise(resolve => setTimeout(resolve, 1120))
    if (gone) return forever
    s.rumble(0)
    s.haze(0)
    s.setLights('party', 0xfff0dc)
    s.lean(1, 0.5)
    s.flash(0xffffff, 1, 2.4)
    s.shake(46)
    s.shock(0, WHEEL_Y, 120, 1.5)
    s.flare(3.2, 6, 1)
    s.fly(16, 4)
    s.spray(0, WHEEL_Y, 160, 1700)
    s.coins.gravity = calm.value === 'reduce' ? 1 : 0.02
    s.payOut(320, 260, 'wheel')
    announce('Supernova')
    await new Promise(resolve => setTimeout(resolve, 3600))
    if (gone) return forever
    // The gravity comes back: everything falls at once.
    s.coins.gravity = 1
    sound.play('coins')
    sound.duck(1)
}

// ── Nova Spins ─────────────────────────────────────────────────────────────
async function playNovaSpins(feature: NovaFeature, before: number, fromWheel: boolean): Promise<number> {
    const s = stage!
    const count = feature.spins.length
    let heat = 0
    let at = 0
    const sign = (value: number) => s.setSign({ kind: 'feature', text: formatCoins(value), spin: `${Math.min(at, count)}/${count}`, heat: Math.min(heat, NOVA_MELTDOWN), need: NOVA_MELTDOWN })
    if (fromWheel) {
        sound.play('lift', { power: 1.6 })
        await s.travel('reels', pick(1.7, 0.9))
    }
    s.clearReels()
    // The room goes dark, the drums run and come back as night.
    s.setLights('dark')
    announce('Nova Spins')
    sound.setTrack('nova')
    sound.play('feature')
    startReels()
    s.fly(14, 2.6)
    await wait(700)
    s.setFeatureDrums(true)
    s.deepen(1, 0.8)
    s.flash(0xff6a20, 0.55, 0.9)
    s.shock(0, 0, 60, 1)
    s.shake(16)
    s.setLights('feature', 0xffb090)
    s.cruise(0.7)
    await wait(1500)

    let total = 0
    for (const [i, spin] of feature.spins.entries()) {
        at = i + 1
        sign(worth(before + total))
        s.clearReels()
        s.coins.sweep()
        if (i) {
            await s.lever.pullItself()
            startReels()
        }
        s.setLights('feature', 0xffb090)
        total = await presentSpin(spin, before + total, feature.mult, NOVA_FEATURE_STRIPS, sign) - before
        const novas = finalLine(spin).filter(novaMultiplier).length
        for (let n = 0; n < novas; n++) {
            heat++
            sound.play('heat', { power: heat })
            s.setHeat(Math.min(1, heat / NOVA_MELTDOWN))
            sign(worth(before + total))
            if (heat <= NOVA_MELTDOWN) await wait(240)
        }
        await wait(spin.win ? 200 : 380)
    }

    if (feature.meltdown) {
        // Meltdown: the ×10 is welded in and the drums glow.
        s.clearReels()
        s.setLights('alarm', 0xff4a28)
        announce('Meltdown')
        sound.setTrack('melt')
        sound.play('alarm')
        sound.play('melt')
        s.rumble(3.4)
        s.haze(2.2)
        s.setHeat(1.6)
        s.cruise(5)
        startReels()
        await wait(1000)
        s.drums[1]!.land(feature.meltdown.stops[1]!, 0, () => {
            sound.play('reel-stop', { power: 1 })
            sound.play('clamp')
            sound.play('ignite', { power: 2 })
        })
        await wait(180)
        s.weld()
        s.shake(26)
        s.shock(0, 0, 70, 1)
        s.flash(0xffa040, 0.7, 0.7)
        s.spray(0, 0, 120, 1200)
        await wait(1100)
        sound.play('alarm')
        total = await presentSpin(feature.meltdown, before + total, feature.mult, NOVA_FEATURE_STRIPS, sign, true) - before
        s.rumble(0)
        s.haze(0)
        s.unlock()
        await wait(500)
    }
    await celebrate(worth(total), { title: 'Nova Spins', note: feature.mult > 1 ? `wheel ×${feature.mult}` : '' })
    s.cruise(0)
    s.setHeat(0)
    s.clearReels()
    startReels()
    await wait(260)
    s.setFeatureDrums(false)
    s.deepen(0, 0.5)
    await wait(420)
    // The day drums come back on a line that shows nothing.
    s.drums.forEach((drum, i) => drum.land([1, 5, 24][i]!, 0, () => sound.play('reel-stop', { power: i })))
    sound.setReels(0)
    winShown.value = worth(before + total)
    return total
}

// ── a round ────────────────────────────────────────────────────────────────
async function play(buy?: NovaBuy, byHand = false) {
    const s = stage
    if (!s || !ready.value || isSpinning.value || gone) return
    sound.unlock()
    const cost = buy === 'wheel' ? bet.value * NOVA_WHEEL_COST : buy === 'nova' ? bet.value * NOVA_SPINS_COST : bet.value
    if (balance.value < cost) {
        sound.play('error')
        shortfall.value++
        announce('Balance too low')
        setTimeout(() => !isSpinning.value && stage?.setSign({ kind: 'logo' }), 1600)
        autoplay.stop()
        return
    }
    const before = balance.value
    let started = false
    hurry = false
    roundBet = bet.value
    const response = requestSpin(cost, buy ? { buy } : undefined, () => {
        started = true
        setBalance(before - cost)
        winShown.value = 0
        status.value = ''
        phase.value = 'reels'
        s.clearReels()
        s.coins.gravity = 1
        s.coins.sweep()
        s.setSign({ kind: 'logo' })
        s.setLights('spin')
    })
    const pull = byHand ? Promise.resolve() : s.lever.pullItself()
    void pull.then(() => started && isSpinning.value && !gone && startReels())
    const data = await response
    await pull
    if (gone) return
    if (!data) {
        if (started) {
            setBalance(before)
            autoplay.stop()
            await wait(400)
            s.drums.forEach((drum, i) => drum.land([1, 5, 24][i]!, 0, () => sound.play('reel-stop', { power: i })))
            sound.setReels(0)
            s.setLights('idle')
        }
        phase.value = 'idle'
        return
    }

    const result = data.gameData
    try {
        let total = 0
        if (result.spin) total = await presentSpin(result.spin, 0, 1, NOVA_STRIPS, signAmount)
        if (result.wheel || result.nova) autoplay.bonusHit()
        if (!result.wheel && !result.nova && total >= BIG_WIN) {
            s.clearReels()
            await celebrate(data.payout)
        }
        moment = !!(result.wheel || result.nova)
        if (result.wheel) total += await playWheel(result.wheel, total)
        if (result.nova) total += await playNovaSpins(result.nova, total, !!result.wheel)
        else if (result.wheel) {
            sound.play('lift', { power: 1.5 })
            await s.travel('reels', pick(1.6, 0.9))
        }
        winShown.value = data.payout
        if (result.capped) announce('Maximum win')
        else if (data.payout > 0) signAmount(data.payout)
    } catch (error) {
        console.error('[nova7s]', error)
        autoplay.stop()
    } finally {
        moment = false
        if (!gone) {
            winShown.value = data.payout
            setBalance(data.balance)
            sound.setTrack('lounge')
            sound.setReels(0)
            s.setLights('idle')
            phase.value = 'idle'
            isSpinning.value = false
            hurry = false
        }
    }
    if (gone) return
    if (autoplay.finish({ payout: data.payout, bet: roundBet, bonus: !!(result.wheel || result.nova) }, balance.value, bet.value)) {
        setTimeout(() => autoplay.active && !gone && void play(), turbo.value ? 90 : 320)
    }
}

const spinMode = computed<SlotSpinMode>(() => {
    if (phase.value === 'reels') return 'stop'
    if (phase.value === 'pull') return 'spin'
    if (phase.value === 'show') return 'skip'
    return isSpinning.value ? 'wait' : 'spin'
})

function press() {
    sound.unlock()
    if (bigWin.value?.press()) return
    if (phase.value === 'pull') void stage?.lever.pullItself()
    else if (isSpinning.value) rush()
    else void play()
}

function startAuto(settings: SlotAutoSettings) {
    autoplay.start(settings, balance.value)
    if (!isSpinning.value) void play()
}

function toggleTurbo() {
    turbo.value = !turbo.value
    if (stage) stage.fast = turbo.value
    sound.play('click')
    try {
        localStorage.setItem('nova7s-turbo', String(turbo.value))
    } catch { /* storage blocked */ }
}

function openInfo() {
    sound.play('click')
    showInfo.value = true
}

function look(e: PointerEvent) {
    if (e.pointerType === 'mouse' && !stage?.lever.isHeld) onLever.value = e.target instanceof HTMLCanvasElement && !!stage?.overLever(e.clientX, e.clientY)
    if (e.pointerType !== 'mouse' || !root.value) return
    const rect = root.value.getBoundingClientRect()
    stage?.look((e.clientX - rect.left) / rect.width * 2 - 1, (e.clientY - rect.top) / rect.height * 2 - 1)
}

const screen = () => ({ width: root.value!.clientWidth, height: root.value!.clientHeight, deck: deck.value!.offsetHeight })

watch(calm, (value) => {
    if (stage) stage.calm = value === 'reduce'
})

onMounted(async () => {
    try {
        turbo.value = localStorage.getItem('nova7s-turbo') === 'true'
    } catch { /* storage blocked */ }
    sound.start()
    try {
        const [{ NovaStage }] = await Promise.all([
            import('~/utils/slots/nova7s-stage'),
            document.fonts.load('40px Audiowide'),
            document.fonts.load('40px "Alfa Slab One"')
        ])
        if (gone) return
        stage = new NovaStage()
        stage.calm = calm.value === 'reduce'
        stage.fast = turbo.value
        if (!await stage.init(host.value!, screen()) || gone) return
        const s = stage
        s.lever.onTooth = power => sound.play('ratchet', { power })
        s.lever.onFire = onLeverFire
        s.lever.onReturn = () => sound.play('lever-home')
        s.onFlip = () => sound.play('flip')
        s.wheel.onPeg = (speed) => {
            sound.play('peg', { power: speed })
            sound.setWheel(speed)
        }
        s.coins.onClink = hard => Math.random() < 0.4 && sound.play('coin', { power: hard, pan: Math.random() - 0.5 })
        resizer = new ResizeObserver(() => !gone && root.value && s.resize(screen()))
        resizer.observe(root.value!)
        resizer.observe(deck.value!)
        s.resize(screen())
        ready.value = true
    } catch (error) {
        console.error('[nova7s]', error)
        failed.value = true
    }
})

onBeforeUnmount(() => {
    gone = true
    cancelAnimationFrame(counting)
    dropLever()
    resizer?.disconnect()
    // Whatever was waiting stays waiting: nothing may touch the stage any more.
    waiters = []
    sound.stop()
    stage?.destroy()
    stage = null
})
</script>

<template>
  <div ref="root" class="nova" @pointermove="look">
    <div ref="host" class="nova-stage" :class="{ 'is-ready': ready, 'is-lever': onLever }" @pointerdown="grabLever" />
    <div v-if="!ready" class="nova-wait" role="status">
      <template v-if="failed">The machine would not start. Reload the page, or try a browser with WebGL.</template>
      <span v-else class="nova-wait__lamp">Warming up the tubes</span>
    </div>
    <NovaBigWin ref="bigWin" :calm="calm === 'reduce'" @tier="onTier" @count="p => sound.play('count', { power: p })" @finish="sound.play('win-end')" @tap="sound.play('click')" />
    <div ref="deck" class="nova-deck">
      <NovaDeck
        v-model:sound-on="soundOn"
        v-model:volume="volume"
        v-model:music-volume="musicVolume"
        :theme="NOVA_BAR_THEME"
        :balance="balance"
        :bet="bet"
        :bet-min="info.minBet"
        :bet-max="info.maxBet"
        :bet-locked="locked"
        :win="winShown"
        :spin-mode="spinMode"
        :spin-disabled="!ready"
        :auto-left="autoplay.left"
        :auto-disabled="!ready || isSpinning"
        :turbo="turbo"
        :buys="buys"
        :buy-disabled="!ready || locked"
        :space-blocked="showInfo"
        :shortfall="shortfall"
        :intercept-space="() => bigWin?.press() ?? false"
        @spin="press"
        @bet-down="betDown"
        @bet-up="betUp"
        @bet-max="betMax"
        @bet-set="setBet"
        @auto-start="startAuto"
        @auto-stop="autoplay.stop()"
        @toggle-turbo="toggleTurbo"
        @buy="id => play(id as NovaBuy)"
        @info="openInfo"
        @ui-click="sound.play('click')"
      />
    </div>
    <p class="sr-only" aria-live="polite">{{ errorMsg || status }}</p>
    <NovaInfo v-model:open="showInfo" :theme="NOVA_BAR_THEME" :rtp="info.rtp" :bet="bet" />
  </div>
</template>

<style scoped>
.nova {
  position: relative;
  height: calc(100dvh - var(--topbar-h, 0px));
  min-height: 540px;
  overflow: hidden;
  background: radial-gradient(60% 50% at 50% 45%, #5c0a10, #120305 75%);
  touch-action: manipulation;
  user-select: none;
}
.nova-stage { position: absolute; inset: 0; opacity: 0; transition: opacity 0.9s; }
.nova-stage.is-ready { opacity: 1; }
.nova-stage :deep(canvas) { display: block; touch-action: none; }
/* Our own cursor: pixi sets one on its canvas. */
.nova-stage.is-lever :deep(canvas) { cursor: grab !important; }
.nova-stage.is-lever:active :deep(canvas) { cursor: grabbing !important; }
.nova-deck { position: absolute; inset: auto 0 0; z-index: 25; }
.nova-wait {
  position: absolute;
  inset: 0 0 160px;
  display: grid;
  place-items: center;
  padding: 24px;
  font-family: Audiowide, sans-serif;
  text-align: center;
  color: #ffdcae;
}
.nova-wait__lamp { text-shadow: 0 0 14px #ff7a1c; animation: nova-lamp 1.1s steps(3) infinite alternate; }
@keyframes nova-lamp { from { opacity: 0.35; } to { opacity: 1; } }
</style>

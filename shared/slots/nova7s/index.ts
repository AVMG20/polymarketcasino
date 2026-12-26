import { costFor } from '../../money'
import type { Rng } from '../../rng'

/**
 * Supernova 7s: a three-reel mechanical stepper with one payline.
 *
 * The machine is honest the way real ones are not: every stop on a reel strip
 * is equally likely and so is every wedge on a wheel ring. What the drums and
 * the wheel show is the maths (no virtual reel, no weighted wedges).
 *
 * - Novas (×2, ×3, ×5, ×10) are wild, multiply the line and multiply each other.
 * - Nudge: a Nova that stops one off the payline may step onto it.
 * - Aftershock: two cherries, or a Nova with a partner, hold; the third reel
 *   spins once more and the line can only get better.
 * - BONUS on reel 3 spins the three-ring Supernova wheel.
 * - Nova Spins (a wedge on the wheel, or a buy) swap the drums for strips loaded
 *   with Novas, where every Nova next to the line steps in and heats the core.
 *   At NOVA_MELTDOWN Novas the core melts down: one more pull with the ×10
 *   Nova welded to the middle reel.
 *
 * Every amount here is in × bet.
 */
export type NovaSymbol = 'blank' | 'cherry' | 'bar1' | 'bar2' | 'bar3' | 'bell' | 'seven' | 'blaze'
    | 'nova2' | 'nova3' | 'nova5' | 'nova10' | 'bonus'

export type NovaPayKind = 'blaze3' | 'seven3' | 'sevens' | 'bell3' | 'bar33' | 'bar23' | 'bar13' | 'bars' | 'cherry3' | 'cherry2' | 'cherry1'

export type NovaBuy = 'wheel' | 'nova'

export interface Nova7sOptions {
    buy?: NovaBuy
}

export interface NovaLinePay {
    kind: NovaPayKind
    /** The paytable's pay, before the Novas multiply it. */
    pay: number
    /** The Novas on the line multiplied together (1 without any). */
    mult: number
    /** pay × mult */
    total: number
    /** The reels that make the win. */
    reels: number[]
}

export interface NovaAftershock {
    /** The reel that spins again; the other two hold. */
    reel: number
    stop: number
    nudge: number
    line: NovaSymbol[]
    pay: NovaLinePay | null
    /** What the line gained: it replaces the first win only when it pays more. */
    gain: number
}

/** One pull of the lever. */
export interface NovaSpin {
    /** The strip index on the payline when each reel stops. */
    stops: number[]
    /** Per reel: the Nova at `stop + nudge` steps onto the line (0 = no nudge). */
    nudges: number[]
    /** The payline after the nudges. */
    line: NovaSymbol[]
    pay: NovaLinePay | null
    aftershock: NovaAftershock | null
    win: number
}

export type NovaWedge = number | 'arrow' | 'x2' | 'plus' | 'nova'

export interface NovaWheelSpin {
    ring: number
    wedge: number
    /** After this spin. */
    mult: number
    spinsLeft: number
    /** Wheel prizes so far, multiplied. */
    bank: number
}

export interface NovaWheel {
    spins: NovaWheelSpin[]
    /** The wheel's multiplier at the end; Nova Spins won on it pay × this too. */
    mult: number
    prize: number
    /** Nova Spins won (a multiple of NOVA_SPINS). */
    novaSpins: number
}

export interface NovaFeature {
    spins: NovaSpin[]
    /** Novas on the line so far, after each spin. */
    heat: number[]
    /** The extra pull with ×10 on the middle reel, once the heat reached NOVA_MELTDOWN. */
    meltdown: NovaSpin | null
    /** Multiplies the feature's win (carried over from the wheel, else 1). */
    mult: number
    win: number
}

export interface Nova7sResult {
    bought: NovaBuy | null
    /** The pull that starts the round; null when Nova Spins were bought. */
    spin: NovaSpin | null
    wheel: NovaWheel | null
    nova: NovaFeature | null
    /** Total win in × bet, already capped. */
    win: number
    capped: boolean
}

export const NOVA_REELS = 3
export const NOVA_MAX_WIN = 10_000
/** Chance that a Nova next to the payline steps onto it (always in Nova Spins). */
export const NOVA_NUDGE_CHANCE = 0.2
export const NOVA_SPINS = 7
/** Novas on the line in one Nova Spins feature that set off the meltdown pull. */
export const NOVA_MELTDOWN = 5
export const NOVA_WHEEL_COST = 35
export const NOVA_SPINS_COST = 81

export const NOVA_PAYS: Readonly<Record<NovaPayKind, number>> = {
    blaze3: 40,
    seven3: 15,
    bell3: 10,
    sevens: 6,
    bar33: 6,
    cherry3: 5,
    bar23: 4,
    bar13: 2,
    bars: 1,
    cherry2: 1,
    cherry1: 0.5
}

const CODES: Readonly<Record<string, NovaSymbol>> = {
    '-': 'blank', 'c': 'cherry', '1': 'bar1', '2': 'bar2', '3': 'bar3', 'b': 'bell', '7': 'seven', 'z': 'blaze',
    'd': 'nova2', 't': 'nova3', 'f': 'nova5', 'x': 'nova10', '*': 'bonus'
}

function strip(codes: string): readonly NovaSymbol[] {
    return [...codes].map(code => CODES[code]!)
}

/** The three drums, stop by stop (they wrap round). A Nova and the BONUS always sit between blanks. */
export const NOVA_STRIPS: readonly (readonly NovaSymbol[])[] = [
    strip('2-2-2z-1-1-7-3-z-1-2-7-2-3-b-7-3-b-3-7-1-2-31-1-1-7-1-1-3-c-2c-c1-1-f-c2-c-c-c2-3-1-2-2-21-2-1-1-3-3b-b-1-1-c-b3-b-b-1-1-2-d-1c-'),
    strip('3-b-7-c3-1-3-3c-2-z2-c-2-b-2-1-1-1-3-c-1-1-2-2-c-17-d-2-2-2-2-1-3-31-b-3-c1-1-1-7c-1-2-2-2-b-c-3-x-b-7-2-1-1-13b-z-b-1-1-c-7-1-1'),
    strip('1-7-12-b7-1-t-2-2-z-c3-c-7-32-1-c-2c-12-3-c-c-b-1-3-c-*-1-1-1b-2-b-7-1-b-2-b1-b-z-13-12-d-1-2-7-2-2-c-1-3-3-31-c1-2-1-3-3-1-2-1-')
]

/** The Nova Spins drums: more Novas, more sevens, no BONUS. */
export const NOVA_FEATURE_STRIPS: readonly (readonly NovaSymbol[])[] = [
    strip('2-2-1-d-1-2-1-7c-7-2-1-32-1-d-1-7-2-z-3-3-31-1-c-t-7-1-1-2-3-c-7-2-32-2-d-b-32-b-2-3-b-1-2-f-3-1-b1-1-3-b-b-b-z-d-1z-2-1-7-1-7-b'),
    strip('-3-1-3-7-31-1-12-z-b-3-1-d-23-1-7-2-3-c-7-1-b-1-1b-1-d-c-1-3-b-7-1-2-x-2-b-2-1-b-1-7-c-1-z-b-2-32-7-2-d-7-1-3-2-3-1-z2-2-2-2-t-b'),
    strip('c-1-1-3-b-b3-2-b-3-d-1-7-27-3-1-2-12-d-1-2-1-1-3-12-7-b-z-2-z-1-d-1-2-7-3-z-b-7-b-1-1-1-1-2-t-2-2-2-3-3-3-2-1-37-c-b-7-b-d-c-1-2')
]

/** The wheel's rings from the outside in, clockwise from the pointer. Every wedge is as likely as it is wide. */
export const NOVA_WHEEL: readonly (readonly NovaWedge[])[] = [
    [4, 8, 'arrow', 5, 6, 'x2', 4, 7, 'arrow', 5, 4, 'nova', 6, 'arrow', 7, 'plus'],
    [10, 25, 'arrow', 15, 40, 'x2', 12, 20, 'arrow', 15, 30, 'plus'],
    [1000, 30, 75, 'x2', 25, 100, 40, 50]
]
/** The inner ring's jackpot. */
export const NOVA_JACKPOT = 1000

const MULTIPLIERS: Partial<Record<NovaSymbol, number>> = { nova2: 2, nova3: 3, nova5: 5, nova10: 10 }

/** A Nova's multiplier; 0 for every other symbol. */
export function novaMultiplier(symbol: NovaSymbol): number {
    return MULTIPLIERS[symbol] ?? 0
}

/** How many Novas a line holds. */
export function novaCount(line: readonly NovaSymbol[]): number {
    return line.filter(novaMultiplier).length
}

const BARS: readonly NovaSymbol[] = ['bar1', 'bar2', 'bar3']
/** Which symbol a Nova holds on to for an aftershock, best first. */
const PARTNERS: readonly NovaSymbol[] = ['blaze', 'seven', 'bell', 'bar3', 'bar2', 'bar1', 'cherry']
const THREE: readonly [NovaPayKind, readonly NovaSymbol[]][] = [
    ['blaze3', ['blaze']],
    ['seven3', ['seven']],
    ['bell3', ['bell']],
    ['sevens', ['seven', 'blaze']],
    ['bar33', ['bar3']],
    ['cherry3', ['cherry']],
    ['bar23', ['bar2']],
    ['bar13', ['bar1']],
    ['bars', BARS]
]

/** The best pay on a line. Novas stand in for anything but the BONUS, so a Nova alone still pays as a cherry. */
export function novaLinePay(line: readonly NovaSymbol[]): NovaLinePay | null {
    let mult = 1
    for (const symbol of line) mult *= novaMultiplier(symbol) || 1
    const make = (kind: NovaPayKind, reels: number[]): NovaLinePay => ({ kind, pay: NOVA_PAYS[kind], mult, total: NOVA_PAYS[kind] * mult, reels })
    for (const [kind, symbols] of THREE) {
        if (line.every(symbol => novaMultiplier(symbol) || symbols.includes(symbol))) return make(kind, [0, 1, 2])
    }
    const cherries = [0, 1, 2].filter(reel => line[reel] === 'cherry' || novaMultiplier(line[reel]!))
    if (cherries.length === 2) return make('cherry2', cherries)
    if (cherries.length === 1) return make('cherry1', cherries)
    return null
}

/** The reel an aftershock spins again, or -1. The BONUS never spins away. */
export function aftershockReel(line: readonly NovaSymbol[]): number {
    if (line.includes('bonus')) return -1
    const pay = novaLinePay(line)
    if (pay?.kind === 'cherry2') {
        const held = [0, 1, 2].filter(reel => novaMultiplier(line[reel]!))
        // Two cherries or two Novas hold as they are; a Nova with a cherry may prefer a better partner.
        if (held.length !== 1) return [0, 1, 2].find(reel => !pay.reels.includes(reel))!
    } else if (pay?.kind !== 'cherry1') return -1
    const nova = line.findIndex(symbol => novaMultiplier(symbol))
    if (nova < 0) return -1
    let partner = -1
    for (let reel = 0; reel < NOVA_REELS; reel++) {
        const rank = PARTNERS.indexOf(line[reel]!)
        if (rank >= 0 && (partner < 0 || rank < PARTNERS.indexOf(line[partner]!))) partner = reel
    }
    return partner < 0 ? -1 : 3 - nova - partner
}

/** The symbol `offset` stops past `stop` on a strip. */
export function stripAt(reel: readonly NovaSymbol[], stop: number, offset = 0): NovaSymbol {
    return reel[(((stop + offset) % reel.length) + reel.length) % reel.length]!
}

function drawReel(rng: Rng, reel: readonly NovaSymbol[], nudgeChance: number): { stop: number, nudge: number, symbol: NovaSymbol } {
    const stop = Math.floor(rng.next() * reel.length)
    let nudge = 0
    // Novas sit between blanks, so a nudge never takes a symbol off the line.
    if (reel[stop] === 'blank') {
        const side = novaMultiplier(stripAt(reel, stop, -1)) ? -1 : novaMultiplier(stripAt(reel, stop, 1)) ? 1 : 0
        if (side && rng.next() < nudgeChance) nudge = side
    }
    return { stop, nudge, symbol: stripAt(reel, stop, nudge) }
}

/** One pull on a set of drums, with its nudges and its aftershock. `welded` keeps the ×10 Nova on the middle reel. */
export function pullNova(rng: Rng, strips: readonly (readonly NovaSymbol[])[] = NOVA_STRIPS, nudgeChance = NOVA_NUDGE_CHANCE, welded = false): NovaSpin {
    const draws = strips.map((reel, index) => (welded && index === 1
        ? { stop: reel.indexOf('nova10'), nudge: 0, symbol: 'nova10' as const }
        : drawReel(rng, reel, nudgeChance)))
    const line = draws.map(draw => draw.symbol)
    const pay = novaLinePay(line)
    let win = pay?.total ?? 0
    let aftershock: NovaAftershock | null = null
    const reel = aftershockReel(line)
    if (reel >= 0) {
        const draw = drawReel(rng, strips[reel]!, nudgeChance)
        const after = line.slice()
        after[reel] = draw.symbol
        const afterPay = novaLinePay(after)
        const gain = Math.max(0, (afterPay?.total ?? 0) - win)
        aftershock = { reel, stop: draw.stop, nudge: draw.nudge, line: after, pay: afterPay, gain }
        win += gain
    }
    return { stops: draws.map(draw => draw.stop), nudges: draws.map(draw => draw.nudge), line, pay, aftershock, win }
}

/** The line a pull ends on, after its aftershock. */
export function finalLine(spin: NovaSpin): NovaSymbol[] {
    return spin.aftershock?.line ?? spin.line
}

/** The whole wheel bonus: spin the outer ring until the spins run out, arrows step a ring inwards. */
export function spinNovaWheel(rng: Rng): NovaWheel {
    const spins: NovaWheelSpin[] = []
    let ring = 0
    let mult = 1
    let spinsLeft = 1
    let bank = 0
    let novaSpins = 0
    // The bank stops at the round's cap: nothing past it could pay.
    while (spinsLeft > 0 && bank < NOVA_MAX_WIN) {
        const wedges = NOVA_WHEEL[ring]!
        const wedge = Math.floor(rng.next() * wedges.length)
        const landed = wedges[wedge]!
        const from = ring
        if (landed === 'arrow') ring++
        else if (landed === 'x2') mult *= 2
        else if (landed === 'plus') spinsLeft++
        else {
            spinsLeft--
            if (landed === 'nova') novaSpins += NOVA_SPINS
            else bank += landed * mult
        }
        spins.push({ ring: from, wedge, mult, spinsLeft, bank })
    }
    return { spins, mult, prize: bank, novaSpins }
}

export function playNovaSpins(rng: Rng, count: number, mult = 1): NovaFeature {
    const spins = Array.from({ length: count }, () => pullNova(rng, NOVA_FEATURE_STRIPS, 1))
    let total = 0
    const heat = spins.map(spin => (total += novaCount(finalLine(spin))))
    const meltdown = total >= NOVA_MELTDOWN ? pullNova(rng, NOVA_FEATURE_STRIPS, 1, true) : null
    const win = spins.reduce((sum, spin) => sum + spin.win, meltdown?.win ?? 0) * mult
    return { spins, heat, meltdown, mult, win }
}

export function capNovaWin(win: number): { win: number, capped: boolean } {
    return win >= NOVA_MAX_WIN ? { win: NOVA_MAX_WIN, capped: true } : { win, capped: false }
}

export function parseNova7sOptions(options: Record<string, unknown>): Nova7sOptions {
    for (const key of Object.keys(options)) if (key !== 'buy') throw new RangeError(`Unknown option ${key}`)
    const { buy } = options
    if (buy === undefined) return {}
    if (buy !== 'wheel' && buy !== 'nova') throw new RangeError('buy must be wheel or nova')
    return { buy }
}

export function nova7sStake(bet: number, options: Nova7sOptions): number {
    if (options.buy === 'wheel') return costFor(bet, NOVA_WHEEL_COST)
    if (options.buy === 'nova') return costFor(bet, NOVA_SPINS_COST)
    return bet
}

/** A bought wheel's pull: the BONUS on reel 3 and a line that pays nothing. */
function bonusPull(rng: Rng): NovaSpin {
    const [first, second, third] = NOVA_STRIPS as [readonly NovaSymbol[], readonly NovaSymbol[], readonly NovaSymbol[]]
    const dud = (reel: readonly NovaSymbol[]) => {
        for (;;) {
            const stop = Math.floor(rng.next() * reel.length)
            if (reel[stop] !== 'cherry' && !novaMultiplier(reel[stop]!)) return stop
        }
    }
    const stops = [dud(first), dud(second), third.indexOf('bonus')]
    return { stops, nudges: [0, 0, 0], line: stops.map((stop, reel) => NOVA_STRIPS[reel]![stop]!), pay: null, aftershock: null, win: 0 }
}

export function playNova7s(rng: Rng, options: Nova7sOptions = {}): Nova7sResult {
    const bought = options.buy ?? null
    const spin = bought === 'nova' ? null : bought === 'wheel' ? bonusPull(rng) : pullNova(rng)
    const wheel = spin && finalLine(spin)[2] === 'bonus' ? spinNovaWheel(rng) : null
    const count = bought === 'nova' ? NOVA_SPINS : wheel?.novaSpins ?? 0
    const nova = count > 0 ? playNovaSpins(rng, count, wheel?.mult ?? 1) : null
    return { bought, spin, wheel, nova, ...capNovaWin((spin?.win ?? 0) + (wheel?.prize ?? 0) + (nova?.win ?? 0)) }
}

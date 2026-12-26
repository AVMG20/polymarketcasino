// `bun scripts/nova7s-rtp.ts [rounds] [bet] [seed] [buys]`: Supernova 7s. Every stop and wedge is equally
// likely, so the RTP is worked out exactly first (reels, nudges, aftershocks, wheel); the simulation of the
// real module follows as the check, with the feature rates and the cap.
import { payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import {
    aftershockReel,
    NOVA_FEATURE_STRIPS,
    NOVA_MELTDOWN,
    NOVA_NUDGE_CHANCE,
    NOVA_SPINS,
    NOVA_SPINS_COST,
    NOVA_STRIPS,
    NOVA_WHEEL,
    NOVA_WHEEL_COST,
    nova7sStake,
    novaCount,
    novaLinePay,
    novaMultiplier,
    playNova7s,
    stripAt,
    type NovaSymbol
} from '../shared/slots/nova7s'
import { simArgs, Tally } from './lib/report'

const pct = (x: number) => `${(100 * x).toFixed(2)}%`

/** How often each symbol ends on the line of one reel, nudges included. */
function reelOdds(reel: readonly NovaSymbol[], nudge: number): [NovaSymbol, number][] {
    const odds = new Map<NovaSymbol, number>()
    const add = (symbol: NovaSymbol, p: number) => odds.set(symbol, (odds.get(symbol) ?? 0) + p / reel.length)
    reel.forEach((symbol, stop) => {
        const nova = symbol === 'blank' && [stripAt(reel, stop, -1), stripAt(reel, stop, 1)].find(novaMultiplier)
        if (nova) add(nova, nudge)
        add(symbol, nova ? 1 - nudge : 1)
    })
    return [...odds]
}

function exactPull(strips: readonly (readonly NovaSymbol[])[], nudge: number, welded = false) {
    const [first, second, third] = strips.map((reel, index) => (welded && index === 1 ? [['nova10', 1]] : reelOdds(reel, nudge))) as [[NovaSymbol, number][], [NovaSymbol, number][], [NovaSymbol, number][]]
    const reels = [first, second, third]
    let line = 0
    let shock = 0
    let hit = 0
    let shocks = 0
    let bonus = 0
    let nova = 0
    let square = 0
    const byKind: Record<string, number> = {}
    /** Chance of 0, 1, 2 or 3 Novas on the final line. */
    const novas = [0, 0, 0, 0]
    for (const [a, pa] of first) for (const [b, pb] of second) for (const [c, pc] of third) {
        const p = pa * pb * pc
        const symbols = [a, b, c]
        const pay = novaLinePay(symbols)
        const win = pay?.total ?? 0
        line += p * win
        if (pay) {
            hit += p
            byKind[pay.kind] = (byKind[pay.kind] ?? 0) + p * win
        }
        if (symbols.some(novaMultiplier)) nova += p
        if (c === 'bonus') bonus += p
        const reel = aftershockReel(symbols)
        if (reel < 0) {
            square += p * win * win
            novas[novaCount(symbols)]! += p
            continue
        }
        shocks += p
        for (const [symbol, q] of reels[reel]!) {
            const after = symbols.slice()
            after[reel] = symbol
            const total = Math.max(win, novaLinePay(after)?.total ?? 0)
            shock += p * q * (total - win)
            square += p * q * total * total
            novas[novaCount(after)]! += p * q
            if (after[2] === 'bonus') bonus += p * q
        }
    }
    const ev = line + shock
    return { line, shock, ev, hit, shocks, bonus, nova, sd: Math.sqrt(square - ev * ev), byKind, novas }
}

/** Chance that `pulls` pulls bring enough Novas for the meltdown. */
function meltdownOdds(novas: number[], pulls: number): number {
    let heat = [1]
    for (let pull = 0; pull < pulls; pull++) {
        const next = new Array<number>(heat.length + 3).fill(0)
        heat.forEach((p, have) => novas.forEach((q, more) => next[have + more]! += p * q))
        heat = next
    }
    return heat.slice(NOVA_MELTDOWN).reduce((sum, p) => sum + p, 0)
}

/** Expected wheel win per × 1, counting Nova Spins at `novaValue`. */
function exactWheel(novaValue: number): number {
    const deep = 12
    const value = NOVA_WHEEL.map(() => new Float64Array(deep + 2))
    for (let pass = 0; pass < 3000; pass++) {
        for (let ring = 0; ring < 3; ring++) for (let left = 1; left <= deep; left++) {
            let sum = 0
            for (const wedge of NOVA_WHEEL[ring]!) {
                if (wedge === 'arrow') sum += value[ring + 1]![left]!
                else if (wedge === 'x2') sum += 2 * value[ring]![left]!
                else if (wedge === 'plus') sum += value[ring]![Math.min(deep, left + 1)]!
                else sum += (wedge === 'nova' ? novaValue : wedge) + value[ring]![left - 1]!
            }
            value[ring]![left] = sum / NOVA_WHEEL[ring]!.length
        }
    }
    return value[0]![1]!
}

const base = exactPull(NOVA_STRIPS, NOVA_NUDGE_CHANCE)
const feature = exactPull(NOVA_FEATURE_STRIPS, 1)
const melt = exactPull(NOVA_FEATURE_STRIPS, 1, true)
const meltdown = meltdownOdds(feature.novas, NOVA_SPINS)
const novaValue = feature.ev * NOVA_SPINS + meltdown * melt.ev
const wheelValue = exactWheel(novaValue)
console.log('exact (before the cap; Nova Spins on a multiplied wheel count at × 1)')
console.log(`  paid spin  rtp ${pct(base.ev + base.bonus * wheelValue)}  line ${pct(base.line)}  aftershock ${pct(base.shock)}  wheel ${pct(base.bonus * wheelValue)}`)
console.log(`             hit ${pct(base.hit)}  Nova on the line 1 in ${(1 / base.nova).toFixed(1)}  aftershock 1 in ${(1 / base.shocks).toFixed(1)}  wheel 1 in ${(1 / base.bonus).toFixed(1)}  sd ${base.sd.toFixed(1)}`)
console.log(`             ${Object.entries(base.byKind).map(([kind, x]) => `${kind} ${pct(x)}`).join('  ')}`)
console.log(`  wheel      avg ${wheelValue.toFixed(2)}×  buy at ${NOVA_WHEEL_COST}× rtp ${pct(wheelValue / NOVA_WHEEL_COST)}`)
console.log(`  Nova Spins avg ${novaValue.toFixed(2)}× (${feature.ev.toFixed(2)}× a spin, hit ${pct(feature.hit)}, sd ${feature.sd.toFixed(0)}; meltdown 1 in ${(1 / meltdown).toFixed(1)}, avg ${melt.ev.toFixed(1)}×)  buy at ${NOVA_SPINS_COST}× rtp ${pct(novaValue / NOVA_SPINS_COST)}`)

if (import.meta.main) {
    const { rounds, bet, seed } = simArgs(20_000_000)
    const buys = Number(process.argv[5] ?? 1_000_000)
    const rng = seededRng(seed)
    for (const [label, options, count] of [['paid spins', {}, rounds], ['buy wheel', { buy: 'wheel' }, buys], ['buy Nova Spins', { buy: 'nova' }, buys]] as const) {
        const tally = new Tally()
        const stake = nova7sStake(bet, options)
        let wheels = 0
        let inner = 0
        let jackpots = 0
        let novas = 0
        let meltdowns = 0
        let capped = 0
        let big = 0
        let longest = 0
        for (let i = 0; i < count; i++) {
            const result = playNova7s(rng, options)
            tally.add(stake, payFor(bet, result.win))
            if (result.win * bet >= 100 * stake) big++
            if (result.wheel) {
                wheels++
                longest = Math.max(longest, result.wheel.spins.length)
                if (result.wheel.spins.some(spin => spin.ring === 2)) inner++
                if (result.wheel.spins.some(spin => spin.ring === 2 && NOVA_WHEEL[2]![spin.wedge] === 1000)) jackpots++
            }
            if (result.nova) novas++
            if (result.nova?.meltdown) meltdowns++
            if (result.capped) capped++
        }
        const every = (n: number) => (n ? `1 in ${Math.round(count / n)}` : 'never')
        console.log(tally.line(label))
        console.log(`${''.padEnd(18)} wheel ${every(wheels)}  inner ring ${every(inner)}  Supernova ${every(jackpots)}  Nova Spins ${every(novas)}  meltdown ${every(meltdowns)}  ≥100× ${every(big)}  capped ${every(capped)}  longest wheel ${longest}`)
    }
}

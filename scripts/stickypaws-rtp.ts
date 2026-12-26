// `bun scripts/stickypaws-rtp.ts [rounds] [bet] [seed] [buys]`: what a player of Sticky Paws gets back and how it feels: where
// the return comes from, how often a spin pays, the flashlight, both features and the three buys.
import { payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import { playStickyPaws, SP_BUY_COST, SP_MAX_WIN, type PawBuy, type PawFeatureKind, type PawSpin } from '../shared/slots/stickypaws'
import { simArgs, Tally } from './lib/report'

const { rounds, bet, seed } = simArgs(3_000_000)
const buyRounds = Number(process.argv[5] ?? 200_000)
const rng = seededRng(seed)
const percent = (part: number, whole: number, digits = 1) => `${(100 * part / Math.max(1, whole)).toFixed(digits)}%`
const oneIn = (count: number, of = rounds) => (count ? `1 in ${(of / count).toFixed(of / count < 20 ? 1 : 0)}` : 'never')
const row = (label: string, text: string) => console.log(`${label.padEnd(22)} ${text}`)
const percentiles = (values: number[], by = 1) => {
    const sorted = Float64Array.from(values).sort()
    return [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99].map(q => `p${q * 100} ${(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]! / by).toFixed(by === 1 ? 1 : 2)}`).join('  ')
}
const lit = (spin: PawSpin) => spin.steps.reduce((sum, s) => sum + (s.kind === 'light' ? s.pay : 0), 0)

const spins = new Tally()
let clusters = 0
let light = 0
let lights = 0
let steps = 0
let longest = 0
let capped = 0
let dust = 0
const feature: Record<PawFeatureKind, number[]> = { night: [], score: [] }
const LADDER = [0.5, 1, 2, 5, 10, 20, 50, 100, 500, 1000, 5000]
const reached = LADDER.map(() => 0)
const sessions: number[] = []
let purse = 100
for (let i = 0; i < rounds; i++) {
    const outcome = playStickyPaws(rng)
    spins.add(bet, payFor(bet, outcome.win))
    const shown = lit(outcome.spin)
    light += shown
    clusters += outcome.spin.pay - shown
    if (outcome.spin.steps.some(s => s.kind === 'light')) lights++
    steps += outcome.spin.steps.length
    longest = Math.max(longest, outcome.spin.steps.length)
    if (outcome.win > 0 && outcome.win < 0.3) dust++
    if (outcome.capped) capped++
    if (outcome.feature) feature[outcome.feature.kind].push(outcome.feature.pay)
    LADDER.forEach((x, k) => {
        if (outcome.win >= x) reached[k]!++
    })
    if (purse >= 1) purse += outcome.win - 1
    if (i % 100 === 99) {
        sessions.push(purse)
        purse = 100
    }
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

console.log(`stickypaws at bet ${bet}, seed ${seed}, max win ${SP_MAX_WIN}×`)
console.log(spins.line('paid spins'))
row('return', `clusters ${percent(clusters, rounds)}, flashlight ${percent(light, rounds)}, Night Shift ${percent(sum(feature.night), rounds)}, Big Score ${percent(sum(feature.score), rounds)}`)
row('hits', `${percent(spins.hits, rounds)} of spins; under 0.3×: ${percent(dust, spins.hits)} of hits; steps ${(steps / rounds).toFixed(2)}, longest ${longest}`)
row('win at least', LADDER.map((x, k) => `${x}× ${oneIn(reached[k]!)}`).join('  '))
row('100 bets, 100 spins', `${percentiles(sessions)}  (busted ${percent(sessions.filter(s => s < 1).length, sessions.length)})`)
row('flashlight', `${oneIn(lights)}, average ${(light / Math.max(1, lights)).toFixed(1)}×`)
for (const kind of ['night', 'score'] as const) row(kind, `${oneIn(feature[kind].length)}, average ${(sum(feature[kind]) / Math.max(1, feature[kind].length)).toFixed(1)}×  ${feature[kind].length ? percentiles(feature[kind]) : ''}`)
row('capped', oneIn(capped))

for (const buy of Object.keys(SP_BUY_COST) as PawBuy[]) {
    const cost = SP_BUY_COST[buy]
    const tally = new Tally()
    const wins: number[] = []
    for (let i = 0; i < buyRounds; i++) {
        const { win } = playStickyPaws(rng, { buy })
        tally.add(bet * cost, payFor(bet, win))
        wins.push(win)
    }
    console.log(tally.line(`buy ${buy} at ${cost}×`))
    row('', `average ${(sum(wins) / buyRounds).toFixed(2)}×, price back ${percent(wins.filter(w => w >= cost).length, buyRounds)}, × price ${percentiles(wins, cost)}`)
}

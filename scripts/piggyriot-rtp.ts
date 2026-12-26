// `bun scripts/piggyriot-rtp.ts [rounds] [bet] [seed] [buys]`: paid spin RTP (ways and
// features apart), hit rate, how often each pig combination bursts and what it pays,
// GRANDs, and the RTP of every buy.
import { payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import { PIG_BUY_COST, piggyriotStake, playPiggyRiot, type PigBuy, type PigFeature } from '../shared/slots/piggyriot'
import { simArgs, Tally } from './lib/report'

const { rounds, bet, seed } = simArgs(5_000_000)
const buyRounds = Number(process.argv[5] ?? 300_000)
const rng = seededRng(seed)
const pct = (x: number, n: number) => `${(100 * x / n).toFixed(2)}%`

interface FeatureTally { n: number, win: number, grands: number, respins: number, squares: number }
const FEATURES: PigFeature[] = ['red', 'blue', 'gold', 'red-blue', 'red-gold', 'blue-gold', 'riot']
const tally = () => Object.fromEntries(FEATURES.map(f => [f, { n: 0, win: 0, grands: 0, respins: 0, squares: 0 }])) as Record<PigFeature, FeatureTally>

function note(stats: Record<PigFeature, FeatureTally>, result: ReturnType<typeof playPiggyRiot>) {
    if (!result.bonus) return
    const s = stats[result.bonus.feature]
    s.n++
    s.win += result.bonus.total
    s.squares += result.bonus.total ** 2
    s.respins += result.bonus.steps.length - 1
    if (result.bonus.grand) s.grands++
}

function table(stats: Record<PigFeature, FeatureTally>, n: number) {
    for (const [name, s] of Object.entries(stats)) {
        if (!s.n) continue
        const avg = s.win / s.n
        console.log(`  ${name.padEnd(12)} 1 in ${String(Math.round(n / s.n)).padEnd(7)} avg ${avg.toFixed(1).padStart(6)}×  sd ${Math.sqrt(s.squares / s.n - avg * avg).toFixed(0).padStart(5)}  respins ${(s.respins / s.n).toFixed(1)}  GRAND 1 in ${s.grands ? Math.round(s.n / s.grands) : '∞'}`)
    }
}

console.log(`piggyriot at bet ${bet}, seed ${seed}`)
const spins = new Tally()
const stats = tally()
let base = 0
let features = 0
let featureWin = 0
let capped = 0
let coinSpins = 0
let encores = 0
const tantrums = { red: { n: 0, win: 0 }, blue: { n: 0, win: 0 }, gold: { n: 0, win: 0 } }
let big = 0
for (let i = 0; i < rounds; i++) {
    const result = playPiggyRiot(rng)
    spins.add(bet, payFor(bet, result.win))
    base += result.baseWin
    if (result.coins.length) coinSpins++
    if (result.win >= 15) big++
    if (result.capped) capped++
    if (result.tantrum) {
        tantrums[result.tantrum.pig].n++
        tantrums[result.tantrum.pig].win += result.baseWin
    }
    if (result.bonus) {
        if (result.bonus.encores.length) encores++
        features++
        featureWin += result.win - result.baseWin
    }
    note(stats, result)
}
console.log(spins.line('paid spins'))
console.log(`  ways ${pct(base, rounds)}  features ${pct(featureWin, rounds)} (1 in ${Math.round(rounds / features)}, avg ${(featureWin / features).toFixed(1)}×)  coins on ${pct(coinSpins, rounds)} of spins  15×+ 1 in ${Math.round(rounds / big)}  capped ${capped}`)
const tantrum = Object.values(tantrums).reduce((a, b) => ({ n: a.n + b.n, win: a.win + b.win }))
console.log(`  tantrums ${pct(tantrum.win, rounds)} of the ways, 1 in ${Math.round(rounds / tantrum.n)}: ${Object.entries(tantrums).map(([pig, t]) => `${pig} avg ${(t.win / t.n).toFixed(1)}×`).join('  ')}  encores in 1 of ${(features / encores).toFixed(1)} features`)
table(stats, rounds)

for (const buy of Object.keys(PIG_BUY_COST) as PigBuy[]) {
    const buys = new Tally()
    const bought = tally()
    let win = 0
    for (let i = 0; i < buyRounds; i++) {
        const result = playPiggyRiot(rng, { buy })
        buys.add(piggyriotStake(bet, { buy }), payFor(bet, result.win))
        win += result.win
        note(bought, result)
    }
    console.log(buys.line(`buy ${buy} at ${PIG_BUY_COST[buy]}×`), ` avg ${(win / buyRounds).toFixed(2)}×`)
    if (process.env.VERBOSE) table(bought, buyRounds)
}

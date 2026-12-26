// `bun scripts/krakenways-rtp.ts [rounds] [bet] [seed] [buys]`: paid spin RTP
// (base game and The Deep apart), hit rate, Kraken moves, feature rate, how
// deep the dives go, both buys and the max win.
import { payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import { krakenwaysStake, KW_BUY_COSTS, KW_MARKS, playKrakenWays, type KrakenBuy, type KrakenDeep } from '../shared/slots/krakenways'
import { simArgs, Tally } from './lib/report'

const { rounds, bet, seed } = simArgs(5_000_000)
const buyRounds = Number(process.argv[5] ?? 300_000)
const rng = seededRng(seed)
const pct = (x: number, n: number) => `${(100 * x / n).toFixed(2)}%`

class Dives {
    n = 0
    win = 0
    spins = 0
    tumbles = 0
    marks = KW_MARKS.map(() => 0)
    finale = 0

    add(deep: KrakenDeep) {
        this.n++
        this.win += deep.win
        this.spins += deep.spins.length
        this.tumbles += deep.tumbles - deep.startTumbles
        KW_MARKS.forEach((mark, i) => {
            if (deep.tumbles >= mark.tumbles) this.marks[i]!++
        })
        const last = deep.spins.at(-1)
        if (last?.finale) this.finale += last.win
    }

    line() {
        const n = Math.max(1, this.n)
        return `${''.padEnd(18)} avg ${(this.win / n).toFixed(1)}×  spins ${(this.spins / n).toFixed(1)}  tumbles ${(this.tumbles / n).toFixed(1)}  `
            + `${KW_MARKS.map((mark, i) => `${mark.id} ${pct(this.marks[i]!, n)}`).join('  ')}  finale ${(this.finale / n).toFixed(1)}×`
    }
}

const spins = new Tally()
const dives = new Dives()
let base = 0
let capped = 0
let tumbles = 0
const moves = { slam: 0, ink: 0, grab: 0 }
const buckets = [0, 0, 0, 0, 0, 0]
for (let i = 0; i < rounds; i++) {
    const result = playKrakenWays(rng)
    spins.add(bet, payFor(bet, result.win))
    base += result.base.win
    tumbles += result.base.steps.length
    for (const move of result.base.moves) moves[move.kind]++
    if (result.deep) dives.add(result.deep)
    if (result.capped) capped++
    if (result.win > 0) buckets[result.win < 1 ? 0 : result.win < 5 ? 1 : result.win < 20 ? 2 : result.win < 100 ? 3 : result.win < 1000 ? 4 : 5]!++
}
console.log(`krakenways at bet ${bet}, seed ${seed}`)
console.log(spins.line('paid spins'))
console.log(`${''.padEnd(18)} base ${pct(base, rounds)}  the deep ${pct(dives.win, rounds)} (1 in ${dives.n ? Math.round(rounds / dives.n) : '∞'})  tumbles/spin ${(tumbles / rounds).toFixed(2)}  `
    + `slam 1 in ${Math.round(rounds / moves.slam)}  ink 1 in ${Math.round(rounds / moves.ink)}  grab 1 in ${Math.round(rounds / moves.grab)}  capped ${capped}`)
console.log(`${''.padEnd(18)} <1× ${pct(buckets[0]!, rounds)}  1-5× ${pct(buckets[1]!, rounds)}  5-20× ${pct(buckets[2]!, rounds)}  20-100× ${pct(buckets[3]!, rounds)}  100-1000× ${pct(buckets[4]!, rounds)}  1000×+ ${pct(buckets[5]!, rounds)}`)
console.log(dives.line())

for (const buy of Object.keys(KW_BUY_COSTS) as KrakenBuy[]) {
    const tally = new Tally()
    const bought = new Dives()
    let hitCap = 0
    let win = 0
    for (let i = 0; i < buyRounds; i++) {
        const result = playKrakenWays(rng, { buy })
        tally.add(krakenwaysStake(bet, { buy }), payFor(bet, result.win))
        win += result.win
        if (result.deep) bought.add(result.deep)
        if (result.capped) hitCap++
    }
    console.log(tally.line(`buy ${buy} at ${KW_BUY_COSTS[buy]}×`))
    console.log(`${''.padEnd(18)} avg round ${(win / buyRounds).toFixed(2)}× bet  capped 1 in ${hitCap ? Math.round(buyRounds / hitCap) : '∞'}`)
    console.log(bought.line())
}

// `bun scripts/fireinthehole-rtp.ts [rounds] [bet] [seed] [buys]`: what a player of Fire in the Hole gets back and how it
// feels: where the return comes from, how often a spin pays, dry runs, a hundred spins, the bonus and both buys.
import { payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import { FITH_BUY_COST, FITH_MAX_WIN, FITH_ROWS, FITH_START_ROWS, playFireInTheHole, type FireBuy } from '../shared/slots/fireinthehole'
import { simArgs, Tally } from './lib/report'

const { rounds, bet, seed } = simArgs(3_000_000)
const buyRounds = Number(process.argv[5] ?? 300_000)
const rng = seededRng(seed)
const percent = (part: number, whole: number, digits = 1) => `${(100 * part / Math.max(1, whole)).toFixed(digits)}%`
const oneIn = (count: number, of = rounds) => (count ? `1 in ${(of / count).toFixed(of / count < 20 ? 1 : 0)}` : 'never')
const at = (sorted: ArrayLike<number>, q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]!
const row = (label: string, text: string) => console.log(`${label.padEnd(22)} ${text}`)
const percentiles = (values: number[], by = 1) => {
    const sorted = Float64Array.from(values).sort()
    return [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99].map(q => `p${q * 100} ${(at(sorted, q) / by).toFixed(by === 1 ? 1 : 2)}`).join('  ')
}

const spins = new Tally()
let base = 0
let gems = 0
let gold = 0
let baseHits = 0
let dust = 0
let steps = 0
let longest = 0
let thrown = 0
let thrownWin = 0
let capped = 0
let dryAny = 0
let dryBet = 0
let worstAny = 0
let worstBet = 0
const LADDER = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 500, 1000]
const reached = LADDER.map(() => 0)
const baseReached = LADDER.map(() => 0)
const dug = Array(FITH_ROWS + 1).fill(0) as number[]
const dugWin = Array(FITH_ROWS + 1).fill(0) as number[]
const bonusWins: number[] = []
const dry: number[] = []
/** What is left of 100 bets after 100 spins, stopping when they are gone. */
const sessions: number[] = []
let purse = 100
for (let i = 0; i < rounds; i++) {
    const outcome = playFireInTheHole(rng)
    const { win, baseWin } = outcome
    spins.add(bet, payFor(bet, win))
    base += baseWin
    if (baseWin > 0) baseHits++
    if (win > 0 && win < 0.2) dust++
    for (const step of outcome.steps) {
        for (const cluster of step.clusters) gems += cluster.pay
        for (const open of step.opened) for (const coin of open.coins) gold += coin.value
    }
    steps += outcome.steps.length
    longest = Math.max(longest, outcome.steps.length)
    if (outcome.thrown) {
        thrown++
        thrownWin += baseWin
    }
    if (outcome.capped) capped++
    LADDER.forEach((x, k) => {
        if (win >= x) reached[k]!++
        if (baseWin >= x) baseReached[k]!++
    })
    for (let r = FITH_START_ROWS + 1; r <= outcome.rows; r++) dug[r]!++
    dugWin[outcome.rows]! += baseWin
    if (outcome.bonus) bonusWins.push(outcome.bonus.win)
    dryAny = win > 0 ? 0 : dryAny + 1
    worstAny = Math.max(worstAny, dryAny)
    if (win >= 1) {
        dry.push(dryBet)
        dryBet = 0
    } else dryBet++
    worstBet = Math.max(worstBet, dryBet)
    if (purse >= 1) purse += win - 1
    if (i % 100 === 99) {
        sessions.push(purse)
        purse = 100
    }
}
const bonusTotal = bonusWins.reduce((sum, w) => sum + w, 0)

console.log(`fireinthehole at bet ${bet}, seed ${seed}, max win ${FITH_MAX_WIN}×`)
console.log(spins.line('paid spins'))
row('return', `normal spins ${percent(base, rounds)} (gems ${percent(gems, rounds)}, gold in the rock ${percent(gold, rounds)}), bonus ${percent(bonusTotal, rounds)}; normal spins carry ${percent(base, base + bonusTotal)} of it`)
row('hits', `${percent(spins.hits, rounds)} of spins, average ${(base / baseHits).toFixed(2)}× without the bonus; under 0.2×: ${percent(dust, spins.hits)} of hits`)
row('win at least', LADDER.map((x, k) => `${x}× ${oneIn(reached[k]!)}`).join('  '))
row('without the bonus', LADDER.map((x, k) => `${x}× ${oneIn(baseReached[k]!)}`).join('  '))
row('dry runs', `no win at all: longest ${worstAny}; under the bet: median ${at(dry.toSorted((a, b) => a - b), 0.5)}, p95 ${at(dry.toSorted((a, b) => a - b), 0.95)}, longest ${worstBet}`)
row('100 bets, 100 spins', `${percentiles(sessions)}  (busted ${percent(sessions.filter(s => s < 1).length, sessions.length)})`)
for (let r = FITH_START_ROWS; r <= FITH_ROWS; r++) row(r === FITH_START_ROWS ? 'digging' : '', `${r} rows ${r === FITH_START_ROWS ? '' : `${oneIn(dug[r]!)}, `}average ${(dugWin[r]! / Math.max(1, (r === FITH_START_ROWS ? rounds : dug[r]!) - (dug[r + 1] ?? 0))).toFixed(1)}×`)
row('steps', `average ${(steps / rounds).toFixed(2)}, longest ${longest}`)
row('dynamite thrown in', `${oneIn(thrown)}, average ${(thrownWin / Math.max(1, thrown)).toFixed(1)}×`)
row('bonus', `${oneIn(bonusWins.length)}, average ${(bonusTotal / Math.max(1, bonusWins.length)).toFixed(1)}×  ${percentiles(bonusWins)}  capped ${capped}`)

for (const buy of Object.keys(FITH_BUY_COST) as FireBuy[]) {
    const cost = FITH_BUY_COST[buy]
    const tally = new Tally()
    const wins: number[] = []
    for (let i = 0; i < buyRounds; i++) {
        const { win } = playFireInTheHole(rng, { buy })
        tally.add(bet * cost, payFor(bet, win))
        wins.push(win)
    }
    console.log(tally.line(`buy ${buy} at ${cost}×`))
    row('', `average ${(wins.reduce((a, b) => a + b, 0) / buyRounds).toFixed(2)}×, price back ${percent(wins.filter(w => w >= cost).length, buyRounds)}, under a fifth ${percent(wins.filter(w => w < cost / 5).length, buyRounds)}, × price ${percentiles(wins, cost)}`)
}

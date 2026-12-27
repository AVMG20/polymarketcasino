import { costFor, formatCoins, isCoinAmount, normalizeCoins, payFor, roundCoins, sumCoins, toUnits } from '../../shared/money'
import { randomInt, randomSample, seededRng, weightedPick } from '../../shared/rng'
import { write } from './lib'

const rng = seededRng(7)
const values = [0, 0.1, 0.1 + 0.2, 0.7 * 3, 2.5, 9.999, 9.99999, 10, 12.34567, 1234.5678, 999.9999, 1_000_000, 900719925473.9, 900719925474.1, -3.5, -0.07, 1e-5, 0.0001, 0.00005]
for (let i = 0; i < 400; i++) values.push(rng.next() * 10 ** randomInt(rng, 0, 11), Math.round(rng.next() * 1e8) / 1e4)
const multiples = [0, 0.05, 0.1, 1.96, 21.75, 305, 1e6, 0.3333]

const draws = seededRng(123456789)
write('money.json', {
    values: values.map(v => ({ v, units: toUnits(v), round: roundCoins(v), normal: normalizeCoins(v), ok: isCoinAmount(v), format: formatCoins(v), pay: multiples.map(m => payFor(v, m)), cost: multiples.map(m => costFor(v, m)) })),
    multiples,
    sum: sumCoins(values.filter(v => v < 1e6)),
    rng: {
        floats: Array.from({ length: 50 }, () => draws.next()),
        ints: Array.from({ length: 50 }, () => randomInt(draws, -3, 9)),
        picks: Array.from({ length: 50 }, () => weightedPick(draws, { a: 1.5, b: 0, c: 3, d: 0.25 })),
        samples: Array.from({ length: 20 }, () => randomSample(draws, [1, 2, 3, 4, 5, 6, 7], 4))
    }
})

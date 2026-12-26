import { describe, expect, it } from 'vitest'
import { findGame } from '../shared/games/registry'
import { costFor, isCoinAmount, payFor } from '../shared/money'
import { seededRng } from '../shared/rng'
import {
    capPiggyWin,
    evaluateWays,
    parsePiggyRiotOptions,
    PIG_BUY_COST,
    PIG_COLORS,
    PIG_COLS,
    PIG_JACKPOTS,
    PIG_MAX_ROWS,
    PIG_MAX_WIN,
    PIG_PAYS,
    PIG_REELS,
    PIG_RESPINS,
    PIG_ROWS,
    PIG_START_COINS,
    pigCoinWorth,
    pigFeatureOf,
    piggyriotStake,
    playHold,
    playPiggyRiot,
    throwTantrum,
    type PigBuy,
    type PigCoin,
    type PigColor,
    type PigHoldResult,
    type PigSymbol,
    type PiggyRiotResult
} from '../shared/slots/piggyriot'
import { serverGame } from '../server/utils/games'
import { playRound } from '../server/utils/rounds'
import { coinsOf, seedPlayer } from './setup/players'

const NAMES: Record<string, PigSymbol> = { W: 'wild', M: 'mallet', V: 'vault', S: 'sack', C: 'apple', A: 'ace', K: 'king', Q: 'queen', J: 'jack', r: 'red', b: 'blue', g: 'gold' }
/** A grid from rows as written on screen, top row first. */
const grid = (...rows: string[]): PigSymbol[][] => Array.from({ length: PIG_COLS }, (_, col) => rows.map(row => NAMES[row[col]!]!))
const key = (coin: { col: number, row: number }) => `${coin.col}:${coin.row}`

describe('piggy riot ways', () => {
    it('pays every way from the left, wilds included', () => {
        const wins = evaluateWays(grid('MAMKQ', 'MWJQJ', 'JKQAK'))
        // Mallets: two on reel 1, the wild on reel 2, one on reel 3, none on reel 4.
        expect(wins).toEqual([
            expect.objectContaining({ symbol: 'mallet', count: 3, ways: 2, pay: 2 * PIG_PAYS.mallet[0] }),
            // Jacks: reel 1, the wild, reel 3; reel 4 has none.
            expect.objectContaining({ symbol: 'jack', count: 3, ways: 1, pay: PIG_PAYS.jack[0] })
        ])
        expect(wins[0]!.cells).toHaveLength(4)
    })

    it('needs three reels from the first one and never pays coins', () => {
        expect(evaluateWays(grid('AAKKK', 'QQJJJ', 'rrrrr'))).toEqual([])
        expect(evaluateWays(grid('JKKKK', 'QVVVV', 'ACCCC'))).toEqual([])
    })

    it('pays a full board on all 243 ways', () => {
        expect(evaluateWays(grid('KKKKK', 'KKKKK', 'KKKKK'))).toMatchObject([{ symbol: 'king', count: 5, ways: 243, pay: 243 * PIG_PAYS.king[2] }])
    })

    it('keeps wilds on the middle reels and each colour on three reels', () => {
        expect(PIG_REELS.map(strip => strip.includes('wild'))).toEqual([false, true, true, true, false])
        for (const color of PIG_COLORS) expect(PIG_REELS.flat().filter(symbol => symbol === color)).toHaveLength(3)
    })
})

/** Replays a hold & spin from its events and checks every step against its totals. */
function replay(bonus: PigHoldResult) {
    const board = new Map<string, PigCoin>()
    let rows = PIG_ROWS
    const set = (coin: PigCoin, fresh: boolean) => {
        expect(board.has(key(coin))).toBe(!fresh)
        expect(coin.row).toBeLessThan(rows)
        expect(coin.col).toBeLessThan(PIG_COLS)
        board.set(key(coin), { ...coin })
    }
    for (const coin of bonus.start) set(coin, true)
    let left = PIG_RESPINS
    bonus.steps.forEach((step, index) => {
        for (const coin of step.drops) set(coin, true)
        let encore = false
        for (const event of step.events) {
            if (event.type === 'row') {
                expect(event.row).toBe(rows)
                rows++
                set(event.gift, true)
            } else if (event.type === 'encore') {
                encore = true
                for (const coin of event.coins) set(coin, true)
            } else if (event.type === 'collect') {
                const sum = [...board.values()].reduce((total, coin) => coin.kind === 'piglet' ? total : total + coin.value * coin.mult, 0)
                expect(event.gain).toBeCloseTo(sum, 6)
                set(event.piglet, false)
            } else {
                for (const coin of event.hits) {
                    const before = board.get(key(coin))!
                    if (event.type === 'blast') {
                        expect(coin.mult).toBe(before.mult * event.mult)
                        if (!event.mega) expect(Math.max(Math.abs(coin.col - event.at.col), Math.abs(coin.row - event.at.row))).toBe(1)
                    } else {
                        expect(coin.value).toBeGreaterThan(before.value)
                        expect(coin.mult).toBe(before.mult)
                    }
                    set(coin, false)
                }
                if (event.type === 'blast') {
                    const own = board.get(key(event.at))!
                    if (own.kind !== 'piglet') board.set(key(event.at), { ...own, kind: 'money', blast: undefined })
                }
            }
        }
        expect(step.rows).toBe(rows)
        expect(step.total).toBeCloseTo([...board.values()].reduce((total, coin) => total + pigCoinWorth(coin), 0), 5)
        if (index > 0) {
            left = step.drops.length || encore ? PIG_RESPINS : left - 1
            expect(step.left).toBe(left)
        }
    })
    expect(bonus.board).toHaveLength(board.size)
    expect(bonus.grand).toBe(board.size === rows * PIG_COLS)
    expect(bonus.total).toBeCloseTo(bonus.steps.at(-1)!.total + (bonus.grand ? PIG_JACKPOTS.grand : 0), 5)
    if (!bonus.grand && bonus.total < PIG_MAX_WIN) expect(bonus.steps.at(-1)!.left).toBe(0)
    return rows
}

describe('piggy riot hold & spin', () => {
    const SETS: PigColor[][] = [['red'], ['blue'], ['gold'], ['red', 'blue'], ['red', 'gold'], ['blue', 'gold'], ['red', 'blue', 'gold']]

    it.each(SETS.map(pigs => [pigFeatureOf(pigs), pigs] as const))('replays %s from its events', (feature, pigs) => {
        const rng = seededRng(pigs.length * 100 + pigs[0]!.length)
        const kinds = new Set<string>()
        const seen = new Set<string>()
        for (let i = 0; i < 400; i++) {
            const bonus = playHold(rng, pigs, [{ col: 2, row: 1 }])
            expect(bonus.feature).toBe(feature)
            expect(bonus.start[0]).toMatchObject({ col: 2, row: 1 })
            expect(bonus.start).toHaveLength(PIG_START_COINS[pigs.length as 1 | 2 | 3])
            const rows = replay(bonus)
            if (bonus.encores.length) continue
            // Without an encore only the pigs' own powers show up.
            for (const coin of [...bonus.start, ...bonus.steps.flatMap(step => step.drops)]) kinds.add(coin.kind)
            for (const step of bonus.steps) for (const event of step.events) seen.add(event.type)
            expect(rows > PIG_ROWS).toBe(pigs.includes('blue'))
            expect(rows).toBeLessThanOrEqual(PIG_MAX_ROWS)
        }
        expect(kinds.has('bomb')).toBe(pigs.includes('red'))
        expect(kinds.has('mega')).toBe(pigs.includes('red'))
        expect(kinds.has('piglet')).toBe(pigs.includes('gold'))
        expect(seen.has('gild')).toBe(pigs.includes('gold'))
        expect(seen.has('row')).toBe(pigs.includes('blue'))
        expect(seen.has('blast')).toBe(pigs.includes('red'))
    })

    it('fuses the piglets when red and gold play together', () => {
        const bonus = playHold(seededRng(4), ['red', 'gold'])
        const types = bonus.steps[0]!.events.map(event => event.type)
        // The bomb, the piglet's own blast, then the collect.
        expect(types).toEqual(['blast', 'blast', 'collect'])
    })

    it('lets a pig that is still whole save the round, once each', () => {
        const rng = seededRng(12)
        let saved = 0
        for (let i = 0; i < 2000; i++) {
            const bonus = playHold(rng, ['red'])
            saved += bonus.encores.length
            expect(new Set(bonus.encores).size).toBe(bonus.encores.length)
            expect(bonus.encores).not.toContain('red')
        }
        expect(saved).toBeGreaterThan(0)
    })
})

describe('piggy riot tantrums', () => {
    it('always end in a win, on a spin that had none', () => {
        const rng = seededRng(8)
        const dead = grid('MVSCA', 'VMCSA', 'SCJJJ').map(cells => [...cells])
        dead[1] = ['ace', 'king', 'queen']
        expect(evaluateWays(dead)).toEqual([])
        const pigs = new Set<string>()
        for (let i = 0; i < 300; i++) {
            const { grid: after, tantrum } = throwTantrum(rng, dead)
            pigs.add(tantrum.pig)
            expect(tantrum.before).toEqual(dead)
            expect(evaluateWays(after).length).toBeGreaterThan(0)
            if (tantrum.giant) for (let col = 0; col < tantrum.giant.reels; col++) expect(new Set(after[col])).toEqual(new Set([tantrum.giant.symbol]))
            if (tantrum.pig === 'gold') for (const cell of tantrum.cells!) expect(after[cell.col]![cell.row]).toBe('wild')
        }
        expect([...pigs].sort()).toEqual(['blue', 'gold', 'red'])
    })
})

describe('piggy riot rounds', () => {
    it('adds up, and only bursts pigs that were fed or panicked', () => {
        const rng = seededRng(21)
        const features = new Set<string>()
        let tantrums = 0
        for (let i = 0; i < 40_000; i++) {
            const result = playPiggyRiot(rng)
            expect(result.baseWin).toBeCloseTo(result.wins.reduce((sum, win) => sum + win.pay, 0), 6)
            expect(result.win).toBeCloseTo(Math.min(PIG_MAX_WIN, result.baseWin + (result.bonus?.total ?? 0)), 5)
            const burst = result.coins.filter(coin => coin.burst).map(coin => coin.color)
            expect(new Set(burst).size).toBe(burst.length)
            if (result.panic.length) expect(burst.length).toBeGreaterThan(0)
            expect(result.bonus?.pigs ?? []).toEqual(PIG_COLORS.filter(color => burst.includes(color) || result.panic.includes(color)))
            if (result.feature) features.add(result.feature)
            if (result.tantrum) {
                tantrums++
                expect(result.coins).toEqual([])
                expect(result.bonus).toBeNull()
                expect(result.baseWin).toBeGreaterThan(0)
            }
            if (result.bonus) {
                // The triggering coins lock where they landed (the board counts rows from the bottom).
                for (const coin of result.coins) expect(result.bonus.start.some(c => c.col === coin.col && c.row === PIG_ROWS - 1 - coin.row)).toBe(true)
                replay(result.bonus)
            }
        }
        expect(tantrums).toBeGreaterThan(100)
        expect(features.size).toBeGreaterThanOrEqual(6)
    })

    it('a buy bursts its pig for sure, all three for the riot', () => {
        const rng = seededRng(3)
        for (let i = 0; i < 400; i++) {
            for (const buy of ['red', 'blue', 'gold'] as const) {
                const result = playPiggyRiot(rng, { buy })
                expect(result.coins.some(coin => coin.color === buy && coin.burst)).toBe(true)
                expect(result.bonus!.pigs).toContain(buy)
                expect(result.tantrum).toBeNull()
            }
            expect(playPiggyRiot(rng, { buy: 'riot' })).toMatchObject({ buy: 'riot', feature: 'riot', panic: [] })
        }
    })

    it('caps the round at the max win', () => {
        expect(capPiggyWin(PIG_MAX_WIN * 3)).toEqual({ win: PIG_MAX_WIN, capped: true })
        expect(capPiggyWin(12.5)).toEqual({ win: 12.5, capped: false })
    })

    it('keeps results small enough to send', () => {
        const rng = seededRng(5)
        for (let i = 0; i < 1500; i++) expect(JSON.stringify(playPiggyRiot(rng, { buy: 'riot' })).length).toBeLessThan(40_000)
    })
})

describe('piggy riot on the server', () => {
    const game = serverGame('piggyriot')!

    it('refuses anything but a known buy', () => {
        expect(parsePiggyRiotOptions({})).toEqual({})
        expect(parsePiggyRiotOptions({ buy: 'riot' })).toEqual({ buy: 'riot' })
        for (const options of [{ buy: true }, { buy: 'pink' }, { buy: null }, { bet: 5 }, { pigs: ['red'] }]) {
            expect(() => parsePiggyRiotOptions(options)).toThrow(RangeError)
            expect(() => game.play({ bet: 100, options, rng: seededRng(1) })).toThrow(RangeError)
        }
    })

    it('stakes the bet or the feature price and pays rounded down to 0.0001 coin', () => {
        const options = [{}, ...(Object.keys(PIG_BUY_COST) as PigBuy[]).map(buy => ({ buy }))]
        for (const option of options) {
            const outcome = game.play({ bet: 12.5, options: option, rng: seededRng(9) })
            const result = outcome.result as PiggyRiotResult
            expect(outcome.stake).toBe('buy' in option ? costFor(12.5, PIG_BUY_COST[option.buy as PigBuy]) : 12.5)
            expect(outcome.stake).toBe(piggyriotStake(12.5, option))
            expect(outcome.payout).toBe(payFor(12.5, result.win))
            expect(isCoinAmount(outcome.payout)).toBe(true)
            expect(outcome.summary).toMatchObject({ bet: 12.5, win: result.win, feature: result.feature })
        }
        for (const cost of Object.values(PIG_BUY_COST)) expect(Number.isInteger(cost)).toBe(true)
    })

    it('settles a buy through playRound and refuses one the player cannot cover', async () => {
        const id = seedPlayer(100 * PIG_BUY_COST.red)
        const round = await playRound(id, 'piggyriot', { bet: 100, options: { buy: 'red' } })
        expect(round.stake).toBe(100 * PIG_BUY_COST.red)
        expect(round.balance).toBe(0)
        expect(round.chips).toBe(round.payout)
        const poor = seedPlayer(100 * PIG_BUY_COST.riot - 1)
        await expect(playRound(poor, 'piggyriot', { bet: 100, options: { buy: 'riot' } })).rejects.toMatchObject({ statusCode: 400 })
        expect(coinsOf(poor).coins).toBe(100 * PIG_BUY_COST.riot - 1)
        await expect(playRound(id, 'piggyriot', { bet: 9.99 })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('lists the measured return, inside the house band', () => {
        const { rtp } = findGame('piggyriot')!
        expect(rtp).toBeGreaterThanOrEqual(0.97)
        expect(rtp).toBeLessThanOrEqual(0.985)
    })
})

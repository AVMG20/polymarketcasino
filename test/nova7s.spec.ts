import { describe, expect, it } from 'vitest'
import { isCoinAmount, normalizeCoins, payFor } from '../shared/money'
import { seededRng, type Rng } from '../shared/rng'
import {
    aftershockReel,
    capNovaWin,
    finalLine,
    NOVA_FEATURE_STRIPS,
    NOVA_MAX_WIN,
    NOVA_MELTDOWN,
    NOVA_NUDGE_CHANCE,
    NOVA_PAYS,
    NOVA_SPINS,
    NOVA_SPINS_COST,
    NOVA_STRIPS,
    NOVA_WHEEL,
    NOVA_WHEEL_COST,
    nova7sStake,
    novaCount,
    novaLinePay,
    novaMultiplier,
    parseNova7sOptions,
    playNova7s,
    playNovaSpins,
    pullNova,
    spinNovaWheel,
    stripAt,
    type Nova7sResult,
    type NovaSpin,
    type NovaSymbol
} from '../shared/slots/nova7s'
import { serverGame } from '../server/utils/games'
import { playRound } from '../server/utils/rounds'
import { chipsOf, coinsOf, ledgerSum, seedPlayer } from './setup/players'

/** An Rng that hands out these numbers in turn. */
function script(...values: number[]): Rng {
    let at = 0
    return {
        next() {
            if (at >= values.length) throw new Error('script ran out')
            return values[at++]!
        }
    }
}
/** The draw that stops a reel on `stop`. */
const on = (stop: number, reel = NOVA_STRIPS[0]!) => (stop + 0.5) / reel.length
const pays = (...line: NovaSymbol[]) => novaLinePay(line)?.total ?? 0

describe('supernova 7s drums', () => {
    it('sets a Nova and the BONUS between blanks, so a nudge never costs a symbol', () => {
        for (const strip of [...NOVA_STRIPS, ...NOVA_FEATURE_STRIPS]) {
            expect(strip).toHaveLength(128)
            strip.forEach((symbol, stop) => {
                if (!novaMultiplier(symbol) && symbol !== 'bonus') return
                expect([stripAt(strip, stop, -1), stripAt(strip, stop, 1)]).toEqual(['blank', 'blank'])
                expect([stripAt(strip, stop, -2), stripAt(strip, stop, 2)].some(novaMultiplier)).toBe(false)
            })
        }
    })

    it('has one BONUS, on reel 3 of the base drums only', () => {
        const count = (strip: readonly NovaSymbol[]) => strip.filter(symbol => symbol === 'bonus').length
        expect(NOVA_STRIPS.map(count)).toEqual([0, 0, 1])
        expect(NOVA_FEATURE_STRIPS.map(count)).toEqual([0, 0, 0])
    })

    it('loads the Nova Spins drums with more Novas', () => {
        for (let reel = 0; reel < 3; reel++) expect(novaCount(NOVA_FEATURE_STRIPS[reel]!)).toBeGreaterThan(novaCount(NOVA_STRIPS[reel]!))
    })
})

describe('supernova 7s line', () => {
    it('pays three of a kind, any sevens, any bars and cherries in any place', () => {
        expect(pays('blaze', 'blaze', 'blaze')).toBe(NOVA_PAYS.blaze3)
        expect(pays('seven', 'seven', 'seven')).toBe(NOVA_PAYS.seven3)
        expect(pays('seven', 'blaze', 'seven')).toBe(NOVA_PAYS.sevens)
        expect(pays('bell', 'bell', 'bell')).toBe(NOVA_PAYS.bell3)
        expect(pays('bar1', 'bar1', 'bar1')).toBe(NOVA_PAYS.bar13)
        expect(pays('bar1', 'bar3', 'bar2')).toBe(NOVA_PAYS.bars)
        expect(pays('blank', 'cherry', 'bell')).toBe(NOVA_PAYS.cherry1)
        expect(pays('cherry', 'blank', 'cherry')).toBe(NOVA_PAYS.cherry2)
        expect(pays('cherry', 'cherry', 'cherry')).toBe(NOVA_PAYS.cherry3)
        expect(novaLinePay(['seven', 'seven', 'blank'])).toBeNull()
        expect(novaLinePay(['blank', 'bell', 'bonus'])).toBeNull()
    })

    it('lets Novas stand in and multiply each other', () => {
        expect(pays('seven', 'nova3', 'seven')).toBe(NOVA_PAYS.seven3 * 3)
        expect(pays('nova5', 'nova10', 'bell')).toBe(NOVA_PAYS.bell3 * 50)
        expect(pays('nova5', 'nova10', 'nova3')).toBe(NOVA_PAYS.blaze3 * 150)
        expect(pays('nova2', 'bar1', 'bar2')).toBe(NOVA_PAYS.bars * 2)
        // Alone it is a cherry, and it never stands in for the BONUS.
        expect(pays('blank', 'nova10', 'bell')).toBe(NOVA_PAYS.cherry1 * 10)
        expect(novaLinePay(['nova5', 'nova10', 'bonus'])).toMatchObject({ kind: 'cherry2', mult: 50, reels: [0, 1] })
    })

    it('never pays more than the paytable can: three Novas are the best line', () => {
        expect(NOVA_PAYS.blaze3 * 150).toBeLessThanOrEqual(NOVA_MAX_WIN)
        for (const pay of Object.values(NOVA_PAYS)) expect(pay).toBeLessThanOrEqual(NOVA_PAYS.blaze3)
    })
})

describe('supernova 7s nudge', () => {
    const nova = NOVA_STRIPS[0]!.findIndex(novaMultiplier)
    const seven = NOVA_STRIPS[1]!.indexOf('seven')
    const dud = NOVA_STRIPS[2]!.findIndex((symbol, stop) => symbol === 'blank' && ![-1, 1].some(k => novaMultiplier(stripAt(NOVA_STRIPS[2]!, stop, k))))

    it('steps a Nova next to the line onto it, from above and from below', () => {
        for (const side of [-1, 1]) {
            // Draws: reel 1, its nudge, reel 2, reel 3, then the aftershock on reel 3.
            const spin = pullNova(script(on(nova + side), NOVA_NUDGE_CHANCE - 0.01, on(seven), on(dud), on(dud)))
            expect(spin.stops[0]).toBe(nova + side)
            expect(spin.nudges).toEqual([-side, 0, 0])
            expect(novaMultiplier(spin.line[0]!)).toBeGreaterThan(0)
        }
    })

    it('leaves it where it is otherwise', () => {
        const spin = pullNova(script(on(nova + 1), NOVA_NUDGE_CHANCE, on(seven), on(dud)))
        expect(spin.nudges).toEqual([0, 0, 0])
        expect(spin.line[0]).toBe('blank')
        expect(spin.win).toBe(0)
    })

    it('always nudges in Nova Spins', () => {
        const rng = seededRng(3)
        for (let i = 0; i < 3000; i++) {
            const spin = pullNova(rng, NOVA_FEATURE_STRIPS, 1)
            spin.stops.forEach((stop, reel) => {
                const strip = NOVA_FEATURE_STRIPS[reel]!
                if ([-1, 0, 1].some(k => novaMultiplier(stripAt(strip, stop, k)))) expect(novaMultiplier(spin.line[reel]!)).toBeGreaterThan(0)
            })
        }
    })
})

describe('supernova 7s aftershock', () => {
    it('spins the reel that does not belong', () => {
        expect(aftershockReel(['cherry', 'cherry', 'bell'])).toBe(2)
        expect(aftershockReel(['cherry', 'blank', 'cherry'])).toBe(1)
        expect(aftershockReel(['seven', 'nova5', 'blank'])).toBe(2)
        expect(aftershockReel(['blank', 'nova5', 'bar1'])).toBe(0)
        // The Nova keeps its best partner, even over a cherry.
        expect(aftershockReel(['bar1', 'nova2', 'blaze'])).toBe(0)
        expect(aftershockReel(['cherry', 'nova2', 'seven'])).toBe(0)
        expect(aftershockReel(['nova2', 'nova10', 'blank'])).toBe(2)
    })

    it('leaves finished lines, lone symbols and the BONUS alone', () => {
        expect(aftershockReel(['seven', 'nova5', 'seven'])).toBe(-1)
        expect(aftershockReel(['nova2', 'bar1', 'bar2'])).toBe(-1)
        expect(aftershockReel(['blank', 'nova5', 'blank'])).toBe(-1)
        expect(aftershockReel(['blank', 'cherry', 'bell'])).toBe(-1)
        expect(aftershockReel(['cherry', 'cherry', 'bonus'])).toBe(-1)
        expect(aftershockReel(['seven', 'seven', 'blank'])).toBe(-1)
    })

    it('only ever improves the line, and holds the other two reels', () => {
        const rng = seededRng(11)
        let seen = 0
        for (let i = 0; i < 40_000; i++) {
            const spin = pullNova(rng)
            const first = spin.pay?.total ?? 0
            if (!spin.aftershock) {
                expect(spin.win).toBe(first)
                continue
            }
            seen++
            const { reel, line, pay, gain } = spin.aftershock
            expect(line.filter((symbol, i) => i === reel || symbol === spin.line[i])).toHaveLength(3)
            expect(gain).toBeCloseTo(Math.max(0, (pay?.total ?? 0) - first), 9)
            expect(spin.win).toBeCloseTo(Math.max(first, pay?.total ?? 0), 9)
        }
        expect(seen).toBeGreaterThan(1000)
    })
})

describe('supernova 7s wheel', () => {
    it('replays: arrows step inwards, ×2 doubles what follows, +1 spins again, prizes add up', () => {
        const rng = seededRng(5)
        const landed = new Set<string>()
        for (let run = 0; run < 4000; run++) {
            const wheel = spinNovaWheel(rng)
            let ring = 0
            let mult = 1
            let left = 1
            let bank = 0
            let nova = 0
            for (const spin of wheel.spins) {
                expect(left).toBeGreaterThan(0)
                expect(spin.ring).toBe(ring)
                const wedge = NOVA_WHEEL[ring]![spin.wedge]!
                landed.add(typeof wedge === 'number' ? 'prize' : wedge)
                if (wedge === 'arrow') ring++
                else if (wedge === 'x2') mult *= 2
                else if (wedge === 'plus') left++
                else {
                    left--
                    if (wedge === 'nova') nova += NOVA_SPINS
                    else bank += wedge * mult
                }
                expect(spin).toMatchObject({ mult, spinsLeft: left, bank })
            }
            expect(left === 0 || bank >= NOVA_MAX_WIN).toBe(true)
            expect(wheel).toMatchObject({ prize: bank, mult, novaSpins: nova })
        }
        expect([...landed].sort()).toEqual(['arrow', 'nova', 'plus', 'prize', 'x2'])
    })

    it('has no arrow on the inner ring', () => {
        expect(NOVA_WHEEL[2]).not.toContain('arrow')
        expect(NOVA_WHEEL.map(ring => ring.length)).toEqual([16, 12, 8])
    })
})

describe('supernova 7s Nova Spins', () => {
    const total = (spins: NovaSpin[]) => spins.reduce((sum, spin) => sum + spin.win, 0)

    it('heats the core with every Nova on the line and melts down at five', () => {
        const rng = seededRng(8)
        let melted = 0
        for (let run = 0; run < 1500; run++) {
            const feature = playNovaSpins(rng, NOVA_SPINS, 2)
            expect(feature.spins).toHaveLength(NOVA_SPINS)
            const novas = feature.spins.map(spin => novaCount(finalLine(spin)))
            expect(feature.heat.at(-1)).toBe(novas.reduce((sum, n) => sum + n, 0))
            expect(feature.meltdown !== null).toBe(feature.heat.at(-1)! >= NOVA_MELTDOWN)
            if (feature.meltdown) {
                melted++
                expect(finalLine(feature.meltdown)[1]).toBe('nova10')
                // The welded ×10 always pays something.
                expect(feature.meltdown.win).toBeGreaterThanOrEqual(NOVA_PAYS.cherry1 * 10)
            }
            expect(feature.win).toBeCloseTo((total(feature.spins) + (feature.meltdown?.win ?? 0)) * 2, 6)
        }
        expect(melted).toBeGreaterThan(50)
    })
})

describe('supernova 7s rounds', () => {
    it('adds the pull, the wheel and Nova Spins up, and only the BONUS starts the wheel', () => {
        const rng = seededRng(21)
        let wheels = 0
        for (let i = 0; i < 30_000; i++) {
            const round = playNova7s(rng)
            expect(round.bought).toBeNull()
            expect(round.wheel !== null).toBe(finalLine(round.spin!)[2] === 'bonus')
            expect(round.nova !== null).toBe((round.wheel?.novaSpins ?? 0) > 0)
            if (round.wheel) wheels++
            const sum = round.spin!.win + (round.wheel?.prize ?? 0) + (round.nova?.win ?? 0)
            expect(round.win).toBeCloseTo(Math.min(NOVA_MAX_WIN, sum), 6)
        }
        expect(wheels).toBeGreaterThan(100)
    })

    it('buys go straight to their feature', () => {
        const rng = seededRng(2)
        for (let i = 0; i < 400; i++) {
            const wheel = playNova7s(rng, { buy: 'wheel' })
            expect(wheel.spin).toMatchObject({ win: 0, pay: null, aftershock: null })
            expect(wheel.spin!.line[2]).toBe('bonus')
            expect(wheel.wheel).not.toBeNull()
            const nova = playNova7s(rng, { buy: 'nova' })
            expect(nova).toMatchObject({ bought: 'nova', spin: null, wheel: null })
            expect(nova.nova!.mult).toBe(1)
        }
    })

    it('caps the round and keeps its result small', () => {
        expect(capNovaWin(NOVA_MAX_WIN * 2)).toEqual({ win: NOVA_MAX_WIN, capped: true })
        expect(capNovaWin(12.5)).toEqual({ win: 12.5, capped: false })
        const rng = seededRng(4)
        let longest = 0
        for (let i = 0; i < 5000; i++) longest = Math.max(longest, JSON.stringify(playNova7s(rng, { buy: i % 2 ? 'wheel' : 'nova' })).length)
        expect(longest).toBeLessThan(16_000)
    })
})

describe('supernova 7s on the server', () => {
    const game = serverGame('nova7s')!

    it('stakes the bet or the feature price, and pays rounded down to 0.0001 coin', () => {
        for (const [options, stake] of [[{}, 12.5], [{ buy: 'wheel' }, 12.5 * NOVA_WHEEL_COST], [{ buy: 'nova' }, 12.5 * NOVA_SPINS_COST]] as const) {
            const outcome = game.play({ bet: 12.5, options: { ...options }, rng: seededRng(1) })
            expect(outcome.stake).toBe(stake)
            expect(outcome.payout).toBe(payFor(12.5, (outcome.result as { win: number }).win))
            expect(isCoinAmount(outcome.payout)).toBe(true)
        }
        expect(Number.isInteger(NOVA_WHEEL_COST) && Number.isInteger(NOVA_SPINS_COST)).toBe(true)
        expect(nova7sStake(10, {})).toBe(10)
    })

    it('refuses anything but a known feature', () => {
        expect(parseNova7sOptions({ buy: 'wheel' })).toEqual({ buy: 'wheel' })
        for (const options of [{ buy: true }, { buy: 'ring' }, { buy: null }, { lines: 3 }]) {
            expect(() => game.play({ bet: 100, options, rng: seededRng(1) })).toThrow(RangeError)
        }
    })

    it('names a feature in the summary', () => {
        expect(game.play({ bet: 10, options: { buy: 'wheel' }, rng: seededRng(1) }).summary).toMatchObject({ buy: 'wheel', wheel: true })
        expect(game.play({ bet: 10, options: { buy: 'nova' }, rng: seededRng(1) }).summary).toMatchObject({ buy: 'nova', freeSpins: NOVA_SPINS })
    })

    it('settles pulls and bought features through playRound', async () => {
        const id = seedPlayer(1_000_000)
        let coins = 1_000_000
        let chips = 0
        for (const options of [...Array.from({ length: 30 }, () => ({})), { buy: 'wheel' }, { buy: 'nova' }]) {
            const round = await playRound(id, 'nova7s', { bet: 100, options })
            expect(round.payout).toBe(payFor(100, (round.result as Nova7sResult).win))
            coins = normalizeCoins(coins - round.stake)
            chips = normalizeCoins(chips + round.payout)
            expect(round.balance).toBe(coins)
        }
        expect(coinsOf(id).coins).toBe(1_000_000 - 100 * (30 + NOVA_WHEEL_COST + NOVA_SPINS_COST))
        expect(ledgerSum(id)).toBe(normalizeCoins(coins - 1_000_000))
        expect(chipsOf(id)).toBe(chips)
    })

    it('rejects bad bets and options without charging', async () => {
        const id = seedPlayer(3_000)
        for (const body of [{ bet: 9 }, { bet: '100' }, { bet: 100, options: { buy: 'jackpot' } }, { bet: 100, options: { buy: 'nova' } }]) {
            await expect(playRound(id, 'nova7s', body as never)).rejects.toMatchObject({ statusCode: 400 })
        }
        expect(coinsOf(id).coins).toBe(3_000)
    })
})

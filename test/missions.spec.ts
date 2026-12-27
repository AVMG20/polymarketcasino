import { describe, expect, it } from 'vitest'
import { serverGame } from '../shared/games/play'
import {
    bestMultiple,
    findMission,
    HARD_MISSIONS,
    MISSION_FLOOR_PER_HOUR,
    MISSIONS,
    missionReward,
    pickMissions,
    roundMissionEvents,
    type MissionId
} from '../shared/missions'
import { seededRng } from '../shared/rng'
import { TYCOON_GAMES } from '../shared/tycoon'

describe('mission rules', () => {
    it('draws one to play, one for the casino and one more, all different and eligible', () => {
        const all = MISSIONS.map(m => m.id)
        for (let seed = 1; seed <= 200; seed++) {
            const picked = pickMissions(seededRng(seed), all)
            expect(picked).toHaveLength(3)
            expect(new Set(picked).size).toBe(3)
            expect(MISSIONS.find(m => m.id === picked[0])!.group).toBe('play')
            expect(MISSIONS.find(m => m.id === picked[1])!.group).toBe('casino')
        }
        const narrow: MissionId[] = ['rounds', 'collects', 'campaign']
        for (let seed = 1; seed <= 50; seed++) expect(pickMissions(seededRng(seed), narrow).sort()).toEqual([...narrow].sort())
    })

    it('counts a round toward rounds, slot wins, 5× wins, live hands and visits', () => {
        expect(roundMissionEvents({ playerId: 'a', game: 'dice', stake: 10, payout: 0 })).toEqual(['rounds'])
        expect(roundMissionEvents({ playerId: 'a', game: 'spinata', stake: 10, payout: 12 })).toEqual(['rounds', 'slot-wins'])
        expect(roundMissionEvents({ playerId: 'a', game: 'spinata', stake: 10, payout: 10 })).toEqual(['rounds'])
        expect(roundMissionEvents({ playerId: 'a', game: 'limbo', stake: 10, payout: 50 })).toEqual(['rounds', 'big-win'])
        expect(roundMissionEvents({ playerId: 'a', game: 'limbo', stake: 10, payout: 70 })).toEqual(['rounds', 'big-win'])
        expect(roundMissionEvents({ playerId: 'a', game: 'limbo', stake: 10, payout: 49.9 })).toEqual(['rounds'])
        // One 7× ball in a three-ball Pegfall drop: 7.6× of one ball back on 3× staked.
        expect(roundMissionEvents({ playerId: 'a', game: 'plinko', stake: 30, payout: 76, multiple: 7 })).toEqual(['rounds', 'big-win'])
        expect(roundMissionEvents({ playerId: 'a', game: 'plinko', stake: 30, payout: 28, multiple: 1.4 })).toEqual(['rounds'])
        expect(roundMissionEvents({ playerId: 'a', game: 'blackjack', stake: 100, payout: 200 })).toEqual(['rounds', 'table-hands'])
        expect(roundMissionEvents({ playerId: 'a', game: 'dice', stake: 10, payout: 0, host: 'b' })).toEqual(['rounds', 'visit'])
        expect(roundMissionEvents({ playerId: 'a', game: 'dice', stake: 10, payout: 0, host: 'a' })).toEqual(['rounds'])
    })

    it('counts one 5× Pegfall ball in a drop of ten', () => {
        const plinko = serverGame('plinko')!
        let checked = 0
        for (let seed = 1; seed <= 400 && checked < 3; seed++) {
            const outcome = plinko.play({ bet: 10, options: { rows: 8, risk: 'low', balls: 10 }, rng: seededRng(seed) })
            const hit = (outcome.result as { balls: { multiplier: number }[] }).balls.some(ball => ball.multiplier >= 5)
            if (!hit || outcome.payout >= outcome.stake * 5) continue
            checked++
            expect(roundMissionEvents({ playerId: 'a', game: 'plinko', stake: outcome.stake, payout: outcome.payout, multiple: outcome.multiple })).toContain('big-win')
        }
        expect(checked).toBe(3)
    })

    it('counts the hard 25-100× missions against what the bet cost', () => {
        expect(roundMissionEvents({ playerId: 'a', game: 'limbo', stake: 10, payout: 250 })).toEqual(['rounds', 'big-win', 'win-25x'])
        expect(roundMissionEvents({ playerId: 'a', game: 'limbo', stake: 10, payout: 1000 })).toEqual(['rounds', 'big-win', 'win-25x', 'win-50x', 'win-75x', 'win-100x'])
        expect(roundMissionEvents({ playerId: 'a', game: 'plinko', stake: 100, payout: 400, multiple: 290 })).toContain('win-100x')
        // A bought bonus: 100× the bet back on a 100× buy is 1× what it cost.
        expect(roundMissionEvents({ playerId: 'a', game: 'trashpanda', stake: 1_000, payout: 1_000 })).toEqual(['rounds'])
    })

    it('draws at most one hard mission a day, and the hard ones only now and then', () => {
        const all = MISSIONS.map(m => m.id)
        let days = 0
        let withHard = 0
        for (let seed = 1; seed <= 2_000; seed++) {
            const picked = pickMissions(seededRng(seed), all)
            const hard = picked.filter(id => HARD_MISSIONS.includes(id)).length
            expect(hard).toBeLessThanOrEqual(1)
            expect(new Set(picked).size).toBe(picked.length)
            days++
            if (hard) withHard++
        }
        expect(withHard / days).toBeGreaterThan(0.05)
        expect(withHard / days).toBeLessThan(0.25)
        // Harder pays more.
        const hours = HARD_MISSIONS.map(id => findMission(id)!.hours)
        expect([...hours].sort((a, b) => a - b)).toEqual(hours)
        expect(hours[0]!).toBeGreaterThan(findMission('big-win')!.hours)
    })

    it('takes the best single bet of a round', () => {
        expect(bestMultiple([{ stake: 10, payout: 0 }, { stake: 10, payout: 360 }, { stake: 20, payout: 40 }])).toBe(36)
        expect(bestMultiple([{ stake: 0, payout: 0 }])).toBe(0)
        expect(bestMultiple([])).toBe(0)
    })

    it('sizes rewards from the full guest income, with a floor for young casinos', () => {
        const young = { games: { plinko: 1, spinata: 1 } }
        expect(missionReward(young, 0.5)).toBe(MISSION_FLOOR_PER_HOUR * 0.5)
        const big = { games: Object.fromEntries(TYCOON_GAMES.map(game => [game.slug, 5])), upgrades: { hospitality: 8 } }
        expect(missionReward(big, 1)).toBeGreaterThan(MISSION_FLOOR_PER_HOUR)
        expect(missionReward(big, 1) % 10).toBe(0)
    })
})

// Golden rounds on loaded dice: bun scripts/golden/loaded.ts [slug…]
// A fair generator practically never reaches some branches (the max win, the last
// possible retrigger). This one leans on a random part of [0, 1) for a while, then
// on another, so whole boards fill with one symbol and features run on. Same
// variants as games.ts, hashed only; read by playtest.RunLoaded.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serverGame } from '../../shared/games/play'
import { seededRng } from '../../shared/rng'
import { hash, write } from './lib'
import type { Variants } from './games'

const SLUGS = ['spinata', 'trashpanda', 'stickypaws', 'bookofshadows', 'fireinthehole', 'aethergates']
const BETS = [10, 12.5, 0.3 + 10, 100, 1000, 2137.4242]
const BLOCK = 250
const VOLUME = 5_000

/** playtest.Loaded in Go. */
export function loadedRng(seed: number) {
    const base = seededRng(seed)
    let left = 0
    let at = 0
    let share = 0
    return {
        get state() {
            return base.state
        },
        next() {
            if (!left) {
                left = 1 << Math.floor(base.next() * 12)
                at = base.next()
                share = base.next()
            }
            left--
            const leans = base.next() < share
            const roll = base.next()
            if (!leans) return roll
            const value = at + roll * 0.05
            return value < 1 ? value : value - 1
        }
    }
}

if (import.meta.main) {
    const only = process.argv.slice(2)
    for (const slug of only.length ? only : SLUGS) {
        const file = resolve(import.meta.dirname, 'variants', `${slug}.ts`)
        if (!existsSync(file)) throw new Error(`no variants for ${slug}`)
        const { variants } = await import(file) as Variants
        const game = serverGame(slug)!
        const play = (options: Record<string, unknown>, seed: number) => {
            const rng = loadedRng(seed)
            return { outcome: game.play({ bet: BETS[seed % BETS.length]!, options, rng }), state: rng.state }
        }
        const blocks = variants.flatMap((options, v) => Array.from({ length: VOLUME / BLOCK }, (_, b) => {
            const from = 1_000_000 * (v + 1) + b * BLOCK
            return { options, from, count: BLOCK, hash: hash(Array.from({ length: BLOCK }, (_, i) => play(options, from + i))) }
        }))
        write(`loaded-${slug}.json.gz`, { bets: BETS, blocks })
    }
}

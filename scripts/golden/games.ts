// Golden rounds of every game: bun scripts/golden/games.ts [slug…]
// `rounds` hold whole outcomes; `blocks` hash many more, 250 rounds each, with
// the generator's state after every round (so a draw too many or too few shows).
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { serverGame } from '../../shared/games/play'
import { GAMES } from '../../shared/games/registry'
import { seededRng } from '../../shared/rng'
import { hash, write } from './lib'

export interface Variants {
    /** Option objects the game accepts: every mode and buy, and the edges. */
    variants: Record<string, unknown>[]
    /** Option objects it refuses. */
    bad: Record<string, unknown>[]
    /** Rounds hashed per variant (default 5,000). */
    volume?: number
    /** Whole rounds kept per variant (default 3). */
    samples?: number
}

const BETS = [10, 12.5, 0.3 + 10, 100, 1000, 2137.4242]
const BLOCK = 250

const only = process.argv.slice(2)
for (const { slug, live, steps } of GAMES) {
    if (live || steps || (only.length && !only.includes(slug))) continue
    const file = resolve(import.meta.dirname, 'variants', `${slug}.ts`)
    if (!existsSync(file)) {
        console.warn(`no variants for ${slug}`)
        continue
    }
    const { variants, bad, volume = 5_000, samples = 3 } = await import(file) as Variants
    const game = serverGame(slug)!
    const play = (options: Record<string, unknown>, seed: number) => {
        const rng = seededRng(seed)
        const bet = BETS[seed % BETS.length]!
        return { outcome: game.play({ bet, options, rng }), state: rng.state }
    }
    const rounds = variants.flatMap((options, v) => Array.from({ length: samples }, (_, i) => {
        const seed = 1 + i + v * 1000
        return { seed, bet: BETS[seed % BETS.length], options, ...play(options, seed) }
    }))
    const blocks = variants.flatMap((options, v) => Array.from({ length: Math.ceil(volume / BLOCK) }, (_, b) => {
        const from = 1_000_000 * (v + 1) + b * BLOCK
        return { options, from, count: BLOCK, hash: hash(Array.from({ length: BLOCK }, (_, i) => play(options, from + i))) }
    }))
    const refused = bad.map((options) => {
        try {
            play(options, 1)
        } catch (error) {
            if (error instanceof RangeError) return { options, message: error.message }
            throw error
        }
        throw new Error(`${slug} accepts ${JSON.stringify(options)}`)
    })
    write(`game-${slug}.json.gz`, { bets: BETS, rounds, blocks, bad: refused })
}

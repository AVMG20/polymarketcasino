// Golden rounds of the multi-step games (mines, hilo): bun scripts/golden/steps.ts
// Every round is played from its seed: the options and actions are drawn from a second generator (some
// refused on purpose), and everything the server reads is recorded after each. `rounds` hold whole
// rounds, `blocks` hash 100 more each.
import { drawCard, hilo, hiloOptions, hiloWins } from '../../shared/games/hilo'
import { mines } from '../../shared/games/mines'
import type { StepGame, StepState } from '../../shared/games/steps'
import { randomPick, seededRng, type Rng } from '../../shared/rng'
import { hash, write } from './lib'

type Options = Record<string, unknown>
type AnyGame = StepGame<StepState, unknown>

const attempt = <T>(work: () => T): { value?: T, error?: string } => {
    try {
        return { value: work() }
    } catch (error) {
        if (error instanceof RangeError) return { error: error.message }
        throw error
    }
}

const look = (game: AnyGame, state: StepState) => ({
    state,
    json: JSON.stringify(state),
    status: state.status,
    multiplier: game.multiplier(state),
    canCashOut: game.canCashOut(state),
    view: game.view(state),
    summary: game.summary(state),
    cashOut: attempt(() => game.cashOut(state))
})

function minesOptions(rng: Rng): Options {
    const n = Math.floor(rng.next() * 26)
    return n === 0 ? {} : n === 25 ? { mines: null } : { mines: n }
}

/** A tile, now and then a refused move; `peek` avoids the bombs, so rounds also run to the end. */
function minesAction(rng: Rng, state: StepState, peek: boolean): Options {
    const roll = rng.next()
    if (roll < 0.03) return randomPick(rng, [{}, { type: 'guess', tile: 1 }, { type: 'reveal' }, { type: 'reveal', tile: 25 }, { type: 'reveal', tile: -1 }, { type: 'reveal', tile: 1.5 }, { type: 'reveal', tile: '3' }, { type: 'reveal', tile: null }, { type: null }])
    const { bombs, revealed } = state as unknown as { bombs: number[], revealed: number[] }
    const tiles = Array.from({ length: 25 }, (_, i) => i).filter(i => roll < 0.06 || !revealed.includes(i)).filter(i => !peek || !bombs.includes(i))
    return { type: 'reveal', tile: tiles.length ? randomPick(rng, tiles) : 0 }
}

/** `lucky` knows the next card and never loses, so some rounds reach the cap. */
function hiloAction(rng: Rng, state: StepState, peek: boolean, lucky: Rng | null): Options {
    const roll = rng.next()
    if (roll < 0.03) return randomPick(rng, [{}, { type: 'reveal' }, { type: 'guess' }, { type: 'guess', guess: 'up' }, { type: 'guess', guess: 1 }, { type: 'guess', guess: null }, { type: null, guess: 'higher' }])
    if (roll < 0.12) return { type: 'skip' }
    const { card } = state as unknown as { card: { rank: number } }
    if (lucky) {
        const next = drawCard(lucky).rank
        const right = hiloOptions(card.rank).filter(o => hiloWins(card.rank, o.guess, next)).sort((a, b) => a.wins - b.wins)[0]!
        return { type: 'guess', guess: right.guess }
    }
    // The likelier side when peeking (long rounds), else any of the three (one of them refused).
    return { type: 'guess', guess: peek ? (card.rank <= 7 ? 'higher' : 'lower') : randomPick(rng, ['higher', 'lower', 'same']) }
}

const GAMES: { game: AnyGame, options: (rng: Rng) => Options, action: (rng: Rng, state: StepState, peek: boolean, lucky: Rng | null) => Options, bad: Options[] }[] = [
    {
        game: mines as unknown as AnyGame, options: minesOptions, action: minesAction,
        bad: [{ mines: 0 }, { mines: 25 }, { mines: 2.5 }, { mines: '3' }, { mines: true }, { mines: -1 }, { mines: [3] }]
    },
    { game: hilo as unknown as AnyGame, options: () => ({}), action: hiloAction, bad: [] }
]

const BLOCK = 100
for (const { game, options, action, bad } of GAMES) {
    const seen = { lost: 0, cashed: 0, moves: 0, refused: 0 }
    const play = (seed: number) => {
        const rng = seededRng(seed)
        const choices = seededRng(seed + 0x5eed)
        const chosen = options(choices)
        let state = game.start(rng, chosen)
        const start = look(game, state)
        const moves: { action: Options, error?: string, after?: ReturnType<typeof look>, rng: number }[] = []
        // A few moves past the end: refused.
        for (let after = 0, i = 0; after < 2 && i < 60; i++) {
            const move = action(choices, state, seed % 4 !== 0, seed % 4 === 1 ? seededRng(rng.state) : null)
            const { value, error } = attempt(() => game.act(state, move, rng))
            if (value) state = value
            moves.push({ action: move, error, after: value && look(game, value), rng: rng.state })
            seen.moves++
            if (error) seen.refused++
            if (state.status !== 'open') after++
        }
        if (state.status !== 'open') seen[state.status]++
        return { seed, options: chosen, start, moves }
    }
    // What a block hashes (Go replays the actions, so they are written out next to the hash).
    const strip = ({ start, moves }: ReturnType<typeof play>) => ({ start, moves: moves.map(({ error, after, rng }) => ({ error, after, rng })) })
    const rounds = Array.from({ length: 24 }, (_, i) => play(1 + i))
    const blocks = Array.from({ length: 10 }, (_, b) => {
        const played = Array.from({ length: BLOCK }, (_, i) => play(10_000 + b * BLOCK + i))
        return { rounds: played.map(({ seed, options, moves }) => ({ seed, options, actions: moves.map(m => m.action) })), hash: hash(played.map(strip)) }
    })
    const refused = bad.map(options => ({ options, message: attempt(() => game.start(seededRng(1), options)).error }))
    console.log(game.slug, seen)
    write(`steps-${game.slug}.json.gz`, { rounds, blocks, bad: refused })
}

// One round as the TypeScript rules play it, in canonical JSON, to compare with Go:
// bun scripts/golden/round.ts <slug> <seed> <bet> ['<options json>']
import { serverGame } from '../../shared/games/play'
import { seededRng } from '../../shared/rng'
import { canon } from './lib'

const [slug, seed, bet, options] = process.argv.slice(2)
const rng = seededRng(Number(seed))
const outcome = serverGame(slug!)!.play({ bet: Number(bet), options: JSON.parse(options ?? '{}'), rng })
console.log(canon({ outcome, state: rng.state }))

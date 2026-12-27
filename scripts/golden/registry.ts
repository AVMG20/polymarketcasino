// The game registry for the Go backend, which embeds it: bun scripts/golden/registry.ts
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { GAMES } from '../../shared/games/registry'

writeFileSync(resolve(import.meta.dirname, '../../backend/internal/games/registry.json'), JSON.stringify(GAMES, null, 2) + '\n')

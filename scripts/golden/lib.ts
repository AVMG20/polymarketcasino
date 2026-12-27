// Golden vectors: what the TypeScript rules (shared/) answer, for the Go backend's
// tests (backend/internal/golden). Run every generator with `bun run golden`.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const DIR = resolve(import.meta.dirname, '../../backend/testdata/golden')

/** JSON with sorted keys: the form both sides compare. */
export function canon(value: unknown): string {
    return JSON.stringify(sorted(JSON.parse(JSON.stringify(value) ?? 'null')))
}

function sorted(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sorted)
    if (!value || typeof value !== 'object') return value
    // A Map-like rebuild keeps integer-looking keys in JS's own order; Go sorts them as text, so spell them out.
    const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    return new Proxy(Object.fromEntries(keys.map(key => [key, sorted((value as Record<string, unknown>)[key])])), { ownKeys: () => keys })
}

/** sha256 over the canonical form of each value, newline after each (golden.Hash in Go). */
export function hash(values: Iterable<unknown>): string {
    const h = createHash('sha256')
    for (const value of values) h.update(canon(value) + '\n')
    return h.digest('hex')
}

/** Write testdata/golden/<name> (gzipped when it ends in .gz). */
export function write(name: string, value: unknown) {
    mkdirSync(DIR, { recursive: true })
    const text = JSON.stringify(value)
    writeFileSync(resolve(DIR, name), name.endsWith('.gz') ? gzipSync(text, { level: 9 }) : text + '\n')
    console.log(`${name}: ${text.length} bytes`)
}

import type { Painter } from '../iso'
import cities from './sprites/cities.json'
import decor from './sprites/decor.json'
import machines from './sprites/machines.json'
import rooms from './sprites/rooms.json'

/**
 * The floor's rendered art: 3D models built and rendered by art/blender (see
 * its README), saved under public/floor/<set>/<name>.webp with a manifest per set.
 * A sprite is drawn into a baked texture like any other art (`drawSprite`), so
 * shadows, lettering and lights still come from the painter around it.
 *
 * Images load once and stay decoded; baking is synchronous, so whoever bakes
 * first awaits `loadSprites` (the floor loads what its scene needs, icons
 * their own piece).
 */

export type SpriteSet = 'cities' | 'decor' | 'machines' | 'rooms'

export interface SpriteMeta {
    /** Size and origin (the footprint's back corner) in world px. */
    w: number
    h: number
    ox: number
    oy: number
    /** Content hash, for the browser cache. */
    v: string
}

/** `<set>/<name>`. */
export type SpriteKey = `${SpriteSet}/${string}`

const SETS = { cities, decor, machines, rooms } as Record<SpriteSet, Record<string, SpriteMeta>>

const loaded = new Map<string, HTMLImageElement>()
const loading = new Map<string, Promise<void>>()

export function spriteMeta(key: string): SpriteMeta | null {
    const cut = key.indexOf('/')
    return SETS[key.slice(0, cut) as SpriteSet]?.[key.slice(cut + 1)] ?? null
}

/** Every sprite of a set. */
export function spriteKeys(set: SpriteSet): SpriteKey[] {
    return Object.keys(SETS[set]).map(name => `${set}/${name}` as SpriteKey)
}

export function spriteReady(key: string): boolean {
    return loaded.has(key)
}

/** Where a sprite lives, for an `<img>` (null when there is none). */
export function spriteUrl(key: string): string | null {
    const meta = spriteMeta(key)
    return meta ? `/floor/${key}.webp?v=${meta.v}` : null
}

/** A loaded sprite's picture, for art that is not drawn upright at its origin (a wheel's face, a sheet's cell). */
export function spriteImage(key: string): HTMLImageElement | null {
    return loaded.get(key) ?? null
}

function load(key: string, tries = 3): Promise<void> {
    const url = spriteUrl(key)
    if (!url || loaded.has(key)) return Promise.resolve()
    let job = loading.get(key)
    if (!job) {
        job = new Promise<void>((resolve) => {
            const attempt = (left: number) => {
                const image = new Image()
                image.decoding = 'async'
                image.src = url
                image.decode().then(() => {
                    loaded.set(key, image)
                    resolve()
                }, () => {
                    if (left > 1) return void setTimeout(attempt, 400, left - 1)
                    console.warn(`[floor] could not load ${key}`)
                    resolve()
                })
            }
            attempt(tries)
        }).finally(() => loading.delete(key))
        loading.set(key, job)
    }
    return job
}

/** Let go of a decoded image (it loads again from the browser's cache when needed). */
export function forgetSprite(key: string) {
    loaded.delete(key)
}

/** Load these (unknown names are skipped; a failed one resolves too and draws nothing). */
export async function loadSprites(keys: Iterable<string>): Promise<void> {
    await Promise.all([...new Set(keys)].map(key => load(key)))
}

/** Draw a loaded sprite with its origin at grid (gx, gy, z) of the painter. False when it isn't there. */
export function drawSprite(p: Painter, key: string, gx = 0, gy = 0, z = 0): boolean {
    const meta = spriteMeta(key)
    const image = loaded.get(key)
    if (!meta || !image) return false
    const [x, y] = p.pt(gx, gy, z)
    p.reset()
    p.ctx.imageSmoothingQuality = 'high'
    p.ctx.drawImage(image, x - meta.ox, y - meta.oy, meta.w, meta.h)
    return true
}

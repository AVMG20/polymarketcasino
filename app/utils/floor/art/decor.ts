import { findDecor, isSpecial, type DecorType } from '#shared/decor'
import { Painter, circlePoly, footprintCanvas, project, roundRectPoly } from '../iso'
import { drawSprite, loadSprites, spriteMeta } from './sprites'

/**
 * Decorations a casino places on its floor (shared/decor.ts): 3D models
 * rendered to sprites (art/blender/decor_*.py, public/floor/decor/). This
 * file knows what the floor adds to them: the shadow underneath, the lights
 * they give off and the living parts (DecorView moves those). Every number
 * here is a point on the model: grid units from the footprint's back corner
 * and height in px, the same coordinates the models are written in.
 */

/** Footprint in tiles. */
export function decorSize(type: DecorType): { w: number, h: number } {
    const def = findDecor(type)
    return { w: def?.w ?? 1, h: def?.h ?? 1 }
}

/** Flat things (a rug) lie under everything and guests walk over them. */
export function decorFlat(type: DecorType): boolean {
    return findDecor(type)?.blocks === false
}

/** Empty px round every sprite (MARGIN in art/blender/lib.py). */
const SPRITE_MARGIN = 14

/** Height above the floor in px (depth sorting and the canvas size): the height it was rendered at. */
export function decorHeight(type: DecorType): number {
    const meta = spriteMeta(`decor/${type}`)
    return meta ? meta.oy - SPRITE_MARGIN : 40
}

/** A glow (additive sprite) on a decoration, local px from its origin. */
export interface DecorLight {
    x: number
    y: number
    scale: number
    alpha: number
    tint: number
    /** Twinkles (bulbs) rather than breathing slowly. */
    twinkle?: boolean
}

const light = (gx: number, gy: number, z: number, scale: number, alpha: number, tint: number, twinkle?: boolean): DecorLight => ({ ...project(gx, gy, z), scale, alpha, tint, twinkle })
const bulb = (gx: number, gy: number, z: number, scale = 0.12, tint = 0xffe39a) => light(gx, gy, z, scale, 0.9, tint, true)

/** Bulbs round a circle lying on the floor. */
function bulbCircle(cx: number, cy: number, z: number, r: number, n: number): DecorLight[] {
    return Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2
        return bulb(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z, 0.1)
    })
}

/** The jackpot sign's marquee: the model puts its bulbs on the same spots. */
function marquee(): DecorLight[] {
    const at = (u: number, v: number) => bulb(0.05 + u / 32, 0.58, 96 - v, 0.14)
    const out: DecorLight[] = []
    for (let u = 3; u <= 57.8; u += 9) out.push(at(u, 3), at(u, 55))
    for (let v = 12; v < 55; v += 9) out.push(at(3, v), at(57.8, v))
    return out
}

/** The lights a decoration gives off. */
export function decorLights(type: DecorType): DecorLight[] {
    switch (type) {
        case 'lamp': return [light(0.5, 0.5, 53, 1.1, 0.5, 0xffc76b)]
        case 'neon': return [light(0.5, 0.6, 37, 1.1, 0.5, 0xff4fd8), light(0.5, 0.6, 21, 0.8, 0.4, 0x35e6ff)]
        case 'firepit': return [light(0.5, 0.5, 26, 1.25, 0.6, 0xff9a3d)]
        case 'pool': return [light(1.5, 1, 9, 2.4, 0.3, 0x45d0ff)]
        case 'telescope': return [bulb(0.14, 0.04, 61, 0.16, 0xbfeaff)]
        case 'trophy-polynux': return [light(0.6, 0.6, 69, 0.5, 0.45, 0xb46bff)]
        case 'trophy-neon': return [light(0.5, 0.6, 54, 1.3, 0.5, 0x35e6ff), light(0.6, 0.5, 44, 0.8, 0.4, 0xff4fd8)]
        case 'trophy-dunes': return [light(0.5, 0.6, 50, 0.8, 0.35, 0xffd23f)]
        case 'trophy-alps': return [light(0.5, 0.5, 46, 1.1, 0.45, 0x8fdcff), bulb(0.5, 0.47, 78, 0.16, 0xffffff)]
        case 'trophy-orbit': return [light(0.5, 0.5, 60, 1.2, 0.4, 0xc58bff)]
        case 'jackpot-sign': return [light(1, 0.56, 66, 1.5, 0.3, 0xff6b5a), ...marquee()]
        case 'aquarium': return [light(1, 0.9, 44, 1.5, 0.4, 0x45b6e6)]
        case 'diamond-display': return [light(0.5, 0.5, 45, 0.8, 0.5, 0x9fe8ff), bulb(0.44, 0.44, 49, 0.18, 0xffffff)]
        case 'vip-booth': return [light(1.12, 0.76, 31, 0.6, 0.55, 0xffb84a)]
        case 'gold-slot': return [light(0.5, 0.6, 46, 1, 0.35, 0xffd25a), bulb(0.3, 0.9, 50), bulb(0.7, 0.9, 30), bulb(0.5, 0.5, 78)]
        case 'ice-sculpture': return [light(0.5, 0.5, 40, 1.1, 0.45, 0x8fdcff), light(0.5, 0.5, 20, 0.8, 0.3, 0x45b6e6)]
        case 'showcase-car': return [light(1, 1, 26, 1.3, 0.26, 0xffd25a), ...bulbCircle(1, 1, 4, 0.985, 14)]
        case 'champagne-bar': return [light(1.5, 0.3, 52, 1.7, 0.38, 0xffe39a), light(1.5, 0.2, 80, 0.8, 0.35, 0xffe39a)]
        case 'grand-piano': return bulbCircle(1, 1, 4, 0.985, 24)
        case 'grand-fountain': return [light(1, 1, 80, 0.8, 0.4, 0xffd25a), light(1, 1, 16, 1.7, 0.3, 0x45d0ff)]
        case 'golden-statue': return [light(0.5, 0.5, 46, 1, 0.35, 0xffd23f)]
        case 'dj-booth': return [
            light(1, 0.9, 16, 1.3, 0.4, 0x8a5bff),
            ...[0xff4fd8, 0x35e6ff, 0xffe14a, 0x8a5bff].map((tint, i) => light(0.42 + i * 0.387, 0.4, 75, 0.4, 0.8, tint, true))
        ]
        case 'ferris-wheel': return [light(1, 1, 66, 2.6, 0.22, 0xffc76b)]
        default: return []
    }
}

/** A pool of light on the floor under it (lamps, specials), in grid units from its origin. */
export function decorPool(type: DecorType): { gx: number, gy: number, scale: number, alpha: number, tint: number } | null {
    const { w, h } = decorSize(type)
    switch (type) {
        case 'lamp': return { gx: 0.5, gy: 0.5, scale: 1.4, alpha: 0.32, tint: 0xffc76b }
        case 'neon': return { gx: 0.5, gy: 0.9, scale: 1.3, alpha: 0.3, tint: 0xff4fd8 }
        case 'firepit': return { gx: 0.5, gy: 0.5, scale: 1.7, alpha: 0.42, tint: 0xff9a3d }
        case 'pool': return { gx: 1.5, gy: 1, scale: 2.6, alpha: 0.24, tint: 0x45d0ff }
        case 'aquarium': return { gx: 1, gy: 1, scale: 1.8, alpha: 0.3, tint: 0x45b6e6 }
        case 'dj-booth': return { gx: 1, gy: 1.1, scale: 2, alpha: 0.34, tint: 0xb44fff }
        case 'trophy-neon': return { gx: 0.6, gy: 0.6, scale: 1.2, alpha: 0.3, tint: 0x35e6ff }
    }
    if (isSpecial(type)) return { gx: w / 2, gy: h / 2, scale: 0.9 + (w + h) * 0.4, alpha: 0.24, tint: 0xffc93a }
    if (findDecor(type)?.trophy) return { gx: 0.5, gy: 0.5, scale: 1.1, alpha: 0.2, tint: 0xffc93a }
    return null
}

/** Round things: the radius of their foot (the rest stands on its whole footprint). */
const ROUND: Partial<Record<DecorType, number>> = {
    'plant': 0.26, 'flowers': 0.2, 'palm': 0.27, 'lamp': 0.19, 'firepit': 0.45, 'telescope': 0.34, 'fountain': 0.95,
    'grand-fountain': 0.98, 'grand-piano': 0.97, 'showcase-car': 0.97, 'ice-sculpture': 0.33
}

/** The rendered sprites a decoration needs (await `loadSprites` on them before drawing). */
export function decorSprites(type: DecorType): string[] {
    return spriteMeta(`decor/${type}`) ? [`decor/${type}`] : []
}

/** Its shadow on the floor, then `sprites` (by default the whole model) with the grid origin at the painter's origin. */
export function drawDecor(p: Painter, type: DecorType, sprites = decorSprites(type)) {
    const { w, h } = decorSize(type)
    if (!decorFlat(type)) {
        const r = ROUND[type]
        // A tight dark contact under the foot, then the soft drop shadow.
        const foot = r ? circlePoly(w / 2, h / 2, r, 20) : roundRectPoly(0.06, type === 'rope' ? 0.4 : 0.08, w - 0.12, type === 'rope' ? 0.2 : h - 0.14, 0.08)
        p.shadow(foot, 7, 0.34)
        p.shadow(foot, 2.5, 0.3, -0.02)
        p.reset()
    }
    for (const key of sprites) drawSprite(p, key)
}

/** Canvas size and origin for a decoration's baked texture (world px). */
export function decorCanvas(type: DecorType): { width: number, height: number, ox: number, oy: number } {
    const { w, h } = decorSize(type)
    return footprintCanvas(w, h, decorHeight(type), SPRITE_MARGIN + 4)
}

// ── icons for the menus ────────────────────────────────────────────────────

const icons = new Map<string, Promise<string>>()

/**
 * A decoration drawn as the floor draws it, as a PNG data URL: `size` px
 * square (the art centred, fitted with a little air), transparent around it.
 * Cached per type and size. Shop cards and the storage tray use it as
 * `<img :src>`; specials get no frame here (the card adds its own).
 */
export function decorIcon(type: DecorType, size = 128): Promise<string> {
    const key = `${type}:${size}`
    let icon = icons.get(key)
    if (!icon) {
        icon = renderIcon(type, size)
        icons.set(key, icon)
        icon.catch(() => icons.delete(key))
    }
    return icon
}

async function renderIcon(type: DecorType, size: number): Promise<string> {
    await loadSprites(decorSprites(type))
    const res = 2
    const c = decorCanvas(type)
    const art = document.createElement('canvas')
    art.width = Math.ceil(c.width * res)
    art.height = Math.ceil(c.height * res)
    const ctx = art.getContext('2d')
    if (!ctx) throw new Error('decorIcon: no 2d canvas')
    drawDecor(new Painter(ctx, c.ox, c.oy, res), type)
    // Trim to the solid pixels (not the soft floor shadow), then fit into the square.
    const box = opaqueBox(ctx, art.width, art.height)
    const out = document.createElement('canvas')
    out.width = size
    out.height = size
    const octx = out.getContext('2d')
    if (!octx) throw new Error('decorIcon: no 2d canvas')
    if (box) {
        const pad = size * 0.07
        const avail = size - pad * 2
        const short = Math.min(box.w, box.h)
        const long = Math.max(box.w, box.h)
        let k = avail / long
        // Tall thin things (a lamp) and long flat ones (a bar) would end up slivers: zoom in
        // until the short side fills about half, cropping a little of the long side.
        if (short * k < size * 0.5) k = Math.min((size * 0.5) / short, (avail * (box.h > box.w ? 1.12 : 1.05)) / long)
        const w = box.w * k
        const h = box.h * k
        const x = (size - w) / 2
        // Tall ones keep their top (the shade, the leaves) and lose a bit of the foot.
        const y = h > avail ? pad : (size - h) / 2
        octx.imageSmoothingQuality = 'high'
        // A light rim first, so dark things (the piano, the neon board) stand off a dark card.
        octx.shadowColor = 'rgba(255, 240, 222, 0.75)'
        octx.shadowBlur = Math.max(2, size * 0.028)
        octx.drawImage(art, box.x, box.y, box.w, box.h, x, y, w, h)
        octx.shadowBlur = 0
        octx.shadowColor = 'transparent'
        octx.drawImage(art, box.x, box.y, box.w, box.h, x, y, w, h)
    }
    return out.toDataURL('image/png')
}

function opaqueBox(ctx: CanvasRenderingContext2D, w: number, h: number): { x: number, y: number, w: number, h: number } | null {
    const data = ctx.getImageData(0, 0, w, h).data
    let minX = w
    let minY = h
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3]! < 110) continue
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
        }
    }
    return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

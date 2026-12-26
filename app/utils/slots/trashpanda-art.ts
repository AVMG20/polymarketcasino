// Trash Panda Heist's symbols by name and colour, and the few textures the inked sheet (art/ink, ink-art.ts) doesn't have.
import type { Texture } from 'pixi.js'
import type { TphSymbol } from '#shared/slots/trashpanda'

export type TphWildMult = 2 | 3 | 5 | 10
export const TPH_WILD_MULTS: TphWildMult[] = [2, 3, 5, 10]

/** Player-facing names and accent colours. */
export const TPH_SYMBOLS: Record<TphSymbol, { name: string, color: string }> = {
    fish: { name: 'Fish Bones', color: '#cfe8ee' },
    banana: { name: 'Banana Peel', color: '#ffd23f' },
    can: { name: 'Soda Can', color: '#ff7a55' },
    apple: { name: 'Apple Core', color: '#ff6a5e' },
    pizza: { name: 'Pizza Slice', color: '#ffad42' },
    donut: { name: 'Donut', color: '#ff9cc4' },
    cash: { name: 'Cash Stack', color: '#63d47f' },
    bag: { name: 'Loot Bag', color: '#ffc531' },
    gem: { name: 'Diamond', color: '#6fdcf2' },
    boss: { name: 'The Boss', color: '#b98cff' },
    wild: { name: 'Mask Wild', color: '#ffc531' },
    safe: { name: 'Safe', color: '#b98cff' },
    bin: { name: 'Dumpster', color: '#7fe8a4' }
}

/** Badge colours of the sticky multiplier wilds. */
export const TPH_WILD_COLORS: Record<TphWildMult, string> = {
    2: '#55cf6f',
    3: '#3fa9f5',
    5: '#d071ff',
    10: '#ff5648'
}

const INK = '#1c1420'

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas')
    c.width = Math.round(w)
    c.height = Math.round(h)
    return [c, c.getContext('2d')!]
}

/** A symbol smeared up and down, for while the reels spin. */
export function tphMotionBlur(texture: Texture): HTMLCanvasElement {
    const { x, y, width, height } = texture.frame
    const [c, ctx] = canvas(width, height)
    const taps = 7
    ctx.globalAlpha = 0.26
    for (let i = 0; i < taps; i++) ctx.drawImage(texture.source.resource as CanvasImageSource, x, y, width, height, 0, (i / (taps - 1) - 0.5) * 0.2 * height, width, height)
    return c
}

/** White four-point star for sparks. */
export function tphSparkSprite(px = 64): HTMLCanvasElement {
    const [c, ctx] = canvas(px)
    const h = px / 2
    ctx.fillStyle = '#fff'
    ctx.moveTo(h, 0)
    for (const [x, y] of [[px, h], [h, px], [0, h], [h, 0]] as const) ctx.quadraticCurveTo(h, h, x, y)
    ctx.fill()
    return c
}

/** A gold coin with a paw on it, for the fountain. */
export function tphCoinSprite(px = 160): HTMLCanvasElement {
    const [c, ctx] = canvas(px)
    ctx.scale(px / 100, px / 100)
    const disc = (x: number, y: number, rx: number, ry: number, fill: string) => {
        ctx.beginPath()
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
        ctx.fillStyle = fill
        ctx.fill()
    }
    disc(50, 50, 49, 49, INK)
    disc(50, 50, 41, 41, '#d08318')
    disc(47, 46, 37, 37, '#ffc531')
    disc(50, 60, 15, 12, '#8a4a0e')
    for (const [x, y] of [[31, 47], [43, 35], [57, 35], [69, 47]] as const) disc(x, y, 5.5, 7.5, '#8a4a0e')
    return c
}

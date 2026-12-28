import { INK, darken, lighten, roundRect } from '../iso'
import type { Baked, TextureBank } from './bank'
import { PAL } from './palette'

/**
 * Small screen-space textures: particles, glows, markers, emote bubbles,
 * reel symbols and dice faces. Baked once per engine.
 */

export type Emote = 'heart' | 'coin' | 'bang' | 'note' | 'star' | 'what' | 'smile'

export const EMOTES: Emote[] = ['heart', 'coin', 'bang', 'note', 'star', 'what', 'smile']

export interface FxTextures {
    glow: Baked
    pool: Baked
    coin: Baked
    chip: Baked
    confetti: Baked
    sparkle: Baked
    dust: Baked
    cloud: Baked
    shadow: Baked
    ring: Baked
    cross: Baked
    emotes: Record<Emote, Baked>
    /** Reel symbols by slot. */
    symbols: Record<string, Baked[]>
    flame: Baked
    chipStacks: Baked[]
    /** Gold coin stacks 1-6 high (the cage pays coins). */
    coinStacks: Baked[]
    arrow: Baked
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
}

function bubble(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.fillStyle = INK
    roundRect(ctx, 1, 1, w - 2, h - 8, 9)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(w / 2 - 6, h - 9)
    ctx.lineTo(w / 2, h - 1)
    ctx.lineTo(w / 2 + 6, h - 9)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    roundRect(ctx, 2.6, 2.6, w - 5.2, h - 11.2, 7.5)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(w / 2 - 4, h - 9.5)
    ctx.lineTo(w / 2, h - 4)
    ctx.lineTo(w / 2 + 4, h - 9.5)
    ctx.closePath()
    ctx.fill()
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, fill: string) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.moveTo(x, y + s * 0.9)
    ctx.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.6, y - s * 1.1, x, y - s * 0.35)
    ctx.bezierCurveTo(x + s * 0.6, y - s * 1.1, x + s * 1.4, y - s * 0.1, x, y + s * 0.9)
    ctx.fill()
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, points = 5, inner = 0.45) {
    ctx.fillStyle = fill
    ctx.beginPath()
    for (let i = 0; i < points * 2; i++) {
        const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2
        const rr = i % 2 ? r * inner : r
        if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
        else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
}

// ── reel symbols ───────────────────────────────────────────────────────────

type Draw = (ctx: CanvasRenderingContext2D) => void

/** Fill a path with a dark line round it, so a symbol reads at seven px. */
function shape(ctx: CanvasRenderingContext2D, fill: string, path: () => void, line = 0.9) {
    ctx.beginPath()
    path()
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = INK
    ctx.lineWidth = line * 2
    ctx.stroke()
    ctx.fillStyle = fill
    ctx.fill()
}

const poly = (points: readonly (readonly [number, number])[]) => (ctx: CanvasRenderingContext2D) => points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
const ball = (fill: string, r = 4.4, x = 6, y = 6): Draw => ctx => shape(ctx, fill, () => ctx.arc(x, y, r, 0, Math.PI * 2))
const cut = (fill: string, points: readonly (readonly [number, number])[]): Draw => ctx => shape(ctx, fill, () => poly(points)(ctx))
const dot = (fill: string, x: number, y: number, r: number): Draw => ctx => circle(ctx, x, y, r, fill)
const over = (...draws: Draw[]): Draw => ctx => draws.forEach(draw => draw(ctx))
const line = (color: string, width: number, points: readonly (readonly [number, number])[]): Draw => (ctx) => {
    ctx.beginPath()
    poly(points)(ctx)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
}
const letter = (text: string, fill: string, size = 12): Draw => (ctx) => {
    ctx.font = `${size}px "Lilita One", "Fredoka", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.8
    ctx.strokeText(text, 6, 6.6)
    ctx.fillStyle = fill
    ctx.fillText(text, 6, 6.6)
}
const gem = (fill: string): Draw => over(cut(fill, [[1.4, 4.6], [3.6, 1.8], [8.4, 1.8], [10.6, 4.6], [6, 10.8]]), line('rgba(255,255,255,0.85)', 0.9, [[3.6, 4.6], [6, 4.6], [6, 8]]))
const starry = (fill: string, points = 5, inner = 0.48): Draw => cut(fill, Array.from({ length: points * 2 }, (_, i) => {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 ? 5 * inner : 5
    return [6 + Math.cos(a) * r, 6.3 + Math.sin(a) * r] as const
}))
const hearty = (fill: string): Draw => ctx => shape(ctx, fill, () => {
    ctx.moveTo(6, 10.6)
    ctx.bezierCurveTo(-1.4, 5.4, 3, -0.4, 6, 3.6)
    ctx.bezierCurveTo(9, -0.4, 13.4, 5.4, 6, 10.6)
})
const flamy = (fill: string, core: string): Draw => over(cut(fill, [[6, 0.8], [8, 3.8], [9, 3], [10.4, 7], [8.8, 10.4], [6, 11.2], [3.2, 10.4], [1.6, 7], [3.4, 4.4], [4.4, 5]]), dot(core, 6, 8.2, 2.1))
const coined = (mark: string): Draw => over(ball(PAL.coin), dot(PAL.goldLight, 6, 6, 2.9), dot(mark, 6, 6, 1.5))
const eyed = (body: string, eyes: string): Draw => over(ball(body, 4.6), dot(eyes, 4.2, 5.6, 1.3), dot(eyes, 7.8, 5.6, 1.3))
const candy = (fill: string, wrap: string): Draw => over(cut(wrap, [[0.6, 3.4], [4, 6], [0.6, 8.6]]), cut(wrap, [[11.4, 3.4], [8, 6], [11.4, 8.6]]), ball(fill, 3.1), dot('rgba(255,255,255,0.8)', 5, 5, 0.9))
const piglet = (skin: string, snout: string): Draw => over(cut(skin, [[2, 1.4], [5, 2.8], [2.4, 5]]), cut(skin, [[10, 1.4], [7, 2.8], [9.6, 5]]), ball(skin, 4.3, 6, 6.6), dot(snout, 6, 7.8, 2), dot(INK, 4.2, 5.6, 0.7), dot(INK, 7.8, 5.6, 0.7), dot(INK, 5.3, 7.8, 0.45), dot(INK, 6.7, 7.8, 0.45))
/** The raccoon of the two Trash Panda games, without the hat. */
const coon: Draw = over(dot(INK, 2.2, 3.4, 1.8), dot(INK, 9.8, 3.4, 1.8), dot('#8d8079', 2.2, 3.4, 1), dot('#8d8079', 9.8, 3.4, 1), ball('#8d8079', 4.5, 6, 6.4), line('#2b2530', 2.8, [[3.4, 6], [8.6, 6]]), dot('#ffffff', 4.2, 6, 0.9), dot('#ffffff', 7.8, 6, 0.9), dot('#f1e6d6', 6, 8.9, 1.6), dot('#2b2530', 6, 8.2, 0.7))
const print = (fill: string): Draw => {
    const pads = [[6, 8.2, 2.6], [2, 5.4, 1.1], [4.4, 3, 1.25], [7.6, 3, 1.25], [10, 5.4, 1.1]] as const
    return over(...pads.map(([x, y, r]) => dot(INK, x, y, r + 0.9)), ...pads.map(([x, y, r]) => dot(fill, x, y, r)))
}

/** Every slot's own reels, in the order they roll. */
const REELS: Record<string, readonly Draw[]> = {
    spinata: [
        starry('#ffd23f'),
        over(line(INK, 3.4, [[6.4, 6.4], [9.6, 10.4]]), line('#ffd9a0', 1.7, [[6.4, 6.4], [9.6, 10.4]]), ball('#ff3d8b', 3.2, 4.6, 4.2), dot('#ffd23f', 4.6, 4.2, 1.2)),
        over(cut('#e5252f', [[2, 2.6], [5, 3], [9, 6.4], [10.6, 10.6], [6, 9.4], [2.6, 6]]), line('#22a745', 1.6, [[2.6, 2.4], [3.4, 1]])),
        candy('#22c6c0', '#ffd23f'),
        over(cut('#8b5cf6', [[0.8, 8], [3.6, 7], [4.6, 2.6], [7.4, 2.6], [8.4, 7], [11.2, 8], [9, 10], [3, 10]]), line('#ffd23f', 1.1, [[3.8, 6.8], [8.2, 6.8]]))
    ],
    trashpanda: [
        over(coon, line('#3d3650', 1.6, [[1.2, 3.4], [10.8, 3.4]]), cut('#3d3650', [[3.2, 3], [3.8, 0.8], [8.2, 0.8], [8.8, 3]]), line('#e02f3a', 0.9, [[3.4, 2.7], [8.6, 2.7]])),
        gem('#22d3ee'),
        over(ball('#ff7ab8', 4.6), dot('#fff6fb', 6, 6, 1.7), dot('#ffd23f', 3.4, 4.4, 0.6), dot('#22c6c0', 8.6, 7.4, 0.6), dot('#ffffff', 7.6, 3.2, 0.6)),
        over(cut('#ffc04a', [[1.4, 2.6], [10.6, 2.6], [6, 11]]), dot('#e5252f', 4.8, 4.8, 1.1), dot('#e5252f', 7.4, 5.4, 1)),
        over(cut('#7bc67e', [[1, 3.4], [11, 3.4], [11, 8.8], [1, 8.8]]), dot('#ffffff', 6, 6.1, 1.6))
    ],
    fireinthehole: [
        over(cut('#e5252f', [[3, 3.6], [5.8, 3.6], [5.8, 10.8], [3, 10.8]]), cut('#e5252f', [[6.4, 3.6], [9.2, 3.6], [9.2, 10.8], [6.4, 10.8]]), line('#ffd9a0', 1.4, [[3.2, 7.2], [9, 7.2]]), dot('#ffb020', 7.6, 1.6, 1.4)),
        cut('#ffc42e', [[1.4, 7], [3.6, 3], [7.4, 2.2], [10.6, 5.6], [9, 9.8], [4, 10.4]]),
        over(ball('#3b3547', 4, 5.4, 7), line('#d8a05c', 1.2, [[8, 4], [9.6, 2]]), dot('#ffb020', 10, 1.6, 1.3)),
        gem('#22c55e'),
        over(line(INK, 3.2, [[6, 3], [6, 11]]), line('#c98f52', 1.6, [[6, 3], [6, 11]]), cut('#c9cbd6', [[0.8, 5], [6, 1], [11.2, 5], [6, 3.6]]))
    ],
    candymadness: [
        over(ball('#ff3f9a', 4.6), line('#ffffff', 1.3, [[6, 1.8], [6, 10.2]]), line('#ffffff', 1.3, [[1.8, 6], [10.2, 6]])),
        candy('#22c55e', '#bbf7d0'),
        hearty('#ef3e4a'),
        starry('#3b82f6'),
        over(ball('#a855f7', 4.4), dot('rgba(255,255,255,0.8)', 4.5, 4.3, 1.2))
    ],
    bookofshadows: [
        over(cut('#7c1fe0', [[0.8, 2.6], [6, 3.6], [11.2, 2.6], [11.2, 9.6], [6, 10.8], [0.8, 9.6]]), cut('#fff2d0', [[2, 3.4], [5.8, 4.4], [5.8, 9.4], [2, 8.4]]), cut('#fff2d0', [[10, 3.4], [6.2, 4.4], [6.2, 9.4], [10, 8.4]])),
        letter('A', '#ff5a5f'),
        over(cut('#ffe7a8', [[0.8, 6], [6, 2], [11.2, 6], [6, 10]]), dot('#7c1fe0', 6, 6, 2.1), dot('#120626', 6, 6, 0.9)),
        gem('#c084fc'),
        letter('K', '#3b82f6')
    ],
    xenoslot: [
        over(ctx => shape(ctx, '#7ee04a', () => ctx.ellipse(6, 5.8, 4.4, 5, 0, 0, Math.PI * 2)), dot(INK, 4.1, 6, 1.5), dot(INK, 7.9, 6, 1.5)),
        over(ball('#f5760f', 4.8), dot('#ffffff', 6, 5.6, 2.2), dot(INK, 6, 5.6, 1.1)),
        over(ball('#e3261b', 4.6), dot('#ffffff', 6, 6, 2.1), dot(INK, 6, 6, 1)),
        over(ball('#ffffff', 4.6), dot(INK, 8.2, 4.4, 1.8), dot('#ff9fa6', 6, 8.2, 2.2)),
        over(ball('#7ee04a', 2.6, 6, 4.4), cut('#c5281f', [[0.6, 6.4], [6, 4.8], [11.4, 6.4], [6, 9.2]]))
    ],
    emberportals: [
        flamy('#ff6a1a', '#ffe066'),
        over(ball('#7c3aed', 4.8), dot('#ff8a1e', 6, 6, 3.1), dot('#ffe08a', 6, 6, 1.4)),
        over(cut('#34d399', [[4.6, 1.4], [7.4, 1.4], [7.4, 4.4], [10.4, 9.4], [8.8, 11], [3.2, 11], [1.6, 9.4], [4.6, 4.4]]), dot('#d1fae5', 5, 8.4, 1)),
        gem('#38bdf8'),
        cut('#f472b6', [[6, 0.8], [8.4, 5], [8, 11], [4, 11], [3.6, 5]])
    ],
    stickypaws: [
        over(coon, cut('#1b5a62', [[2.2, 3.4], [3, 1.4], [6, 0.6], [9, 1.4], [9.8, 3.4]]), line('#2f8d95', 1.5, [[2.2, 3.4], [9.8, 3.4]])),
        print('#ffc62e'),
        over(cut('#c8603a', [[2.4, 4], [9.6, 4], [10.8, 7.4], [8.6, 11], [3.4, 11], [1.2, 7.4]]), line('#ffab12', 2, [[2.6, 3.6], [9.4, 3.6]]), line('#ffab12', 1.6, [[4, 4], [4, 7]]), line('#ffab12', 1.6, [[7.4, 4], [7.4, 8.2]])),
        print('#dfe6ee'),
        over(cut('#e0b878', [[4.4, 4], [7.6, 4], [10.8, 8], [9.4, 11], [2.6, 11], [1.2, 8]]), cut('#e0b878', [[3.4, 0.8], [8.6, 0.8], [7.4, 3.4], [4.6, 3.4]]), line('#ffc62e', 1.2, [[4.6, 3.8], [7.4, 3.8]]), dot('#1f4c55', 6, 8, 1.5)),
        over(cut('#3b3547', [[1.6, 9], [10.4, 9], [10.4, 11], [1.6, 11]]), cut('#ef3340', [[2.8, 8.6], [3.2, 4], [6, 1.6], [8.8, 4], [9.2, 8.6]]), line('#ffd0c8', 1.1, [[4.8, 4.6], [4.6, 7.4]]))
    ],
    aethergates: [
        cut('#ffcb3a', [[1.2, 2.6], [3.8, 5.8], [6, 1.4], [8.2, 5.8], [10.8, 2.6], [9.8, 10.4], [2.2, 10.4]]),
        over(cut('#0f78ff', [[6, 0.6], [9.6, 6], [9.4, 9], [6, 11.4], [2.6, 9], [2.4, 6]]), line('#bfe4ff', 1, [[4.2, 7.4], [6, 4], [7.8, 7.4]])),
        over(cut('#ff1c30', [[4, 1.2], [8, 1.2], [10.8, 4], [10.8, 8], [8, 10.8], [4, 10.8], [1.2, 8], [1.2, 4]]), line('#ffc4bd', 1, [[4.2, 4.2], [7.8, 4.2]])),
        over(cut('#12c843', [[3.8, 1], [8.2, 1], [10.2, 3], [10.2, 9], [8.2, 11], [3.8, 11], [1.8, 9], [1.8, 3]]), line('#c8ffd0', 1, [[4.4, 8], [4.4, 4], [7.6, 4]])),
        over(cut('#c050ff', [[2, 11], [2, 5], [3.4, 2.2], [6, 1], [8.6, 2.2], [10, 5], [10, 11]]), line('#ffffff', 1.4, [[6.8, 3], [4.8, 6.6], [7.2, 6.6], [5.2, 10]]))
    ],
    piggyriot: [
        piglet('#ff8fa8', '#ff4d78'),
        piglet('#59b8ff', '#2d7fe0'),
        piglet('#ffd166', '#f59e0b'),
        coined('#c98a1e'),
        over(line(INK, 3, [[6, 5], [6, 11]]), line('#c98f52', 1.5, [[6, 5], [6, 11]]), cut('#9aa3c2', [[2, 1.6], [10, 1.6], [10, 5.4], [2, 5.4]]))
    ],
    nova7s: [
        letter('7', '#ff2036', 13),
        over(line('#16a34a', 1.2, [[3.8, 7], [7, 1.6], [8.4, 7]]), ball('#e11d48', 2.5, 3.6, 8.2), ball('#e11d48', 2.5, 8.4, 8.4)),
        over(cut('#fff6e4', [[0.6, 3.6], [11.4, 3.6], [11.4, 8.6], [0.6, 8.6]]), line('#1d1a26', 1.6, [[2.6, 6.1], [9.4, 6.1]])),
        starry('#ffc42e', 8, 0.55),
        over(cut('#ffc42e', [[6, 1.2], [9, 4], [9.4, 8], [10.8, 9.6], [1.2, 9.6], [2.6, 8], [3, 4]]), dot('#c98a1e', 6, 10.4, 1.2))
    ],
    krakenways: [
        over(line(INK, 3.2, [[3, 7], [1.6, 10.6]]), line(INK, 3.2, [[9, 7], [10.4, 10.6]]), line('#ff5d4d', 1.7, [[3, 7], [1.6, 10.6]]), line('#ff5d4d', 1.7, [[9, 7], [10.4, 10.6]]), line('#ff5d4d', 1.9, [[5, 8], [4.6, 11]]), line('#ff5d4d', 1.9, [[7, 8], [7.4, 11]]), ball('#ff5d4d', 4, 6, 5), dot('#ffffff', 4.5, 5.4, 1), dot('#ffffff', 7.5, 5.4, 1)),
        over(ball('#e0a24a', 4.6), dot('#0c3947', 6, 6, 2.6), dot('#fff27a', 6, 6, 1)),
        over(cut('#fbcfe8', [[1, 6.6], [3, 2.4], [6, 1.2], [9, 2.4], [11, 6.6], [6, 10.8]]), dot('#ffffff', 6, 6.6, 1.9)),
        over(line(INK, 3.2, [[6, 2], [6, 10.4]]), line(INK, 3.2, [[2, 7.4], [6, 10.6], [10, 7.4]]), line('#ffd23f', 1.7, [[6, 2], [6, 10.4]]), line('#ffd23f', 1.7, [[2, 7.4], [6, 10.6], [10, 7.4]]), dot('#ffd23f', 6, 1.8, 1.5)),
        gem('#22d3ee')
    ]
}

/** How many symbols roll on a slot's reels. */
export function symbolCount(slug: string): number {
    return (REELS[slug] ?? REELS.nova7s!).length
}

/** Reel symbol `i` of a slot, in a 12 × 12 px box at the origin. */
export function drawSymbol(ctx: CanvasRenderingContext2D, slug: string, i: number) {
    ;(REELS[slug] ?? REELS.nova7s!)[i]?.(ctx)
}

export function bakeFx(bank: TextureBank): FxTextures {
    const flat = (key: string, w: number, h: number, ox: number, oy: number, draw: (ctx: CanvasRenderingContext2D) => void) =>
        bank.get(`fx:${key}`, () => bank.bake(w, h, ox, oy, (_p, ctx) => draw(ctx)))

    const glow = flat('glow', 64, 64, 32, 32, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        g.addColorStop(0, 'rgba(255,255,255,1)')
        g.addColorStop(0.35, 'rgba(255,255,255,0.45)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        circle(ctx, 32, 32, 32, g)
    })
    const pool = flat('pool', 128, 64, 64, 32, (ctx) => {
        ctx.save()
        ctx.scale(1, 0.5)
        const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
        g.addColorStop(0, 'rgba(255,255,255,0.9)')
        g.addColorStop(0.5, 'rgba(255,255,255,0.3)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        circle(ctx, 64, 64, 64, g)
        ctx.restore()
    })
    const coin = flat('coin', 18, 18, 9, 9, (ctx) => {
        circle(ctx, 9, 9, 8, INK)
        const g = ctx.createLinearGradient(2, 2, 16, 16)
        g.addColorStop(0, PAL.goldLight)
        g.addColorStop(0.5, PAL.coin)
        g.addColorStop(1, PAL.goldDark)
        circle(ctx, 9, 9, 6.6, g)
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(9, 9, 4.2, Math.PI * 1.1, Math.PI * 1.8)
        ctx.stroke()
    })
    const chip = flat('chip', 18, 18, 9, 9, (ctx) => {
        circle(ctx, 9, 9, 8, INK)
        circle(ctx, 9, 9, 6.8, PAL.chip)
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2
        ctx.setLineDash([2.4, 2.6])
        ctx.beginPath()
        ctx.arc(9, 9, 5.6, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
        circle(ctx, 9, 9, 3.4, PAL.chipDark)
        circle(ctx, 9, 9, 1.4, 'rgba(255,255,255,0.85)')
    })
    const confetti = flat('confetti', 6, 10, 3, 5, (ctx) => {
        ctx.fillStyle = '#ffffff'
        roundRect(ctx, 0.5, 0.5, 5, 9, 1.5)
        ctx.fill()
    })
    const sparkle = flat('sparkle', 20, 20, 10, 10, (ctx) => {
        star(ctx, 10, 10, 9, '#ffffff', 4, 0.22)
    })
    const dust = flat('dust', 32, 32, 16, 16, (ctx) => {
        const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
        g.addColorStop(0, 'rgba(255, 248, 235, 0.95)')
        g.addColorStop(1, 'rgba(255, 248, 235, 0)')
        circle(ctx, 16, 16, 16, g)
    })
    const cloud = flat('cloud', 200, 100, 100, 50, (ctx) => {
        ctx.save()
        ctx.scale(1, 0.5)
        for (const [x, y, r] of [[100, 100, 70], [60, 110, 45], [140, 95, 50], [100, 70, 40]] as const) {
            const g = ctx.createRadialGradient(x, y, 0, x, y, r)
            g.addColorStop(0, 'rgba(230, 220, 255, 0.5)')
            g.addColorStop(1, 'rgba(230, 220, 255, 0)')
            circle(ctx, x, y, r, g)
        }
        ctx.restore()
    })
    const shadow = flat('shadow', 40, 20, 20, 10, (ctx) => {
        ctx.save()
        ctx.scale(1, 0.5)
        const g = ctx.createRadialGradient(20, 20, 0, 20, 20, 20)
        g.addColorStop(0, 'rgba(20, 8, 30, 0.55)')
        g.addColorStop(0.6, 'rgba(20, 8, 30, 0.35)')
        g.addColorStop(1, 'rgba(20, 8, 30, 0)')
        circle(ctx, 20, 20, 20, g)
        ctx.restore()
    })
    const ring = flat('ring', 52, 28, 26, 14, (ctx) => {
        ctx.strokeStyle = 'rgba(255,255,255,1)'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.ellipse(26, 14, 22, 11, 0, 0, Math.PI * 2)
        ctx.stroke()
    })
    const cross = flat('cross', 24, 16, 12, 8, (ctx) => {
        ctx.lineCap = 'round'
        for (const [w, c] of [[5, INK], [2.6, '#ffffff']] as const) {
            ctx.strokeStyle = c
            ctx.lineWidth = w
            ctx.beginPath()
            ctx.moveTo(5, 3)
            ctx.lineTo(19, 13)
            ctx.moveTo(19, 3)
            ctx.lineTo(5, 13)
            ctx.stroke()
        }
    })
    const emote = (kind: Emote) => flat(`emote:${kind}`, 30, 32, 15, 31, (ctx) => {
        bubble(ctx, 30, 32)
        const cx = 15
        const cy = 13
        if (kind === 'heart') heart(ctx, cx, cy, 6, '#f43f5e')
        else if (kind === 'star') star(ctx, cx, cy, 7.5, '#f5b82e')
        else if (kind === 'coin') {
            circle(ctx, cx, cy, 7, INK)
            circle(ctx, cx, cy, 5.8, PAL.coin)
            ctx.font = '9px "Lilita One", system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillStyle = PAL.goldDark
            ctx.fillText('$', cx, cy + 0.5)
        } else if (kind === 'note') {
            ctx.fillStyle = '#8b5cf6'
            ctx.beginPath()
            ctx.ellipse(cx - 3, cy + 4, 3.4, 2.6, -0.4, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillRect(cx - 0.2, cy - 7, 2, 11)
            ctx.beginPath()
            ctx.moveTo(cx + 1.8, cy - 7)
            ctx.quadraticCurveTo(cx + 7, cy - 4, cx + 5, cy)
            ctx.quadraticCurveTo(cx + 5, cy - 4, cx + 1.8, cy - 4)
            ctx.fill()
        } else if (kind === 'smile') {
            circle(ctx, cx, cy, 7, '#facc15')
            ctx.fillStyle = INK
            circle(ctx, cx - 2.4, cy - 1.5, 1.1, INK)
            circle(ctx, cx + 2.4, cy - 1.5, 1.1, INK)
            ctx.strokeStyle = INK
            ctx.lineWidth = 1.2
            ctx.beginPath()
            ctx.arc(cx, cy + 0.5, 3.4, 0.15 * Math.PI, 0.85 * Math.PI)
            ctx.stroke()
        } else {
            ctx.font = '17px "Lilita One", system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillStyle = kind === 'bang' ? '#f97316' : '#3b82f6'
            ctx.fillText(kind === 'bang' ? '!' : '?', cx, cy + 1)
        }
    })
    const emotes = Object.fromEntries((['heart', 'coin', 'bang', 'note', 'star', 'what', 'smile'] as Emote[]).map(k => [k, emote(k)])) as Record<Emote, Baked>

    const symbols = Object.fromEntries(Object.entries(REELS).map(([slug, set]) => [slug, set.map((_, i) => flat(`sym:${slug}:${i}`, 12, 12, 6, 6, ctx => drawSymbol(ctx, slug, i)))]))

    const flame = flat('flame', 16, 26, 8, 2, (ctx) => {
        const g = ctx.createLinearGradient(0, 2, 0, 24)
        g.addColorStop(0, '#fff7c2')
        g.addColorStop(0.4, '#ffb020')
        g.addColorStop(1, 'rgba(255, 80, 40, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(3, 2)
        ctx.quadraticCurveTo(8, 34, 13, 2)
        ctx.closePath()
        ctx.fill()
    })
    const stacks = (key: string, face: string, edge: string, spots: boolean) => [1, 2, 3, 4, 5, 6].map(n => flat(`${key}:${n}`, 16, 10 + n * 3, 8, 6 + n * 3, (ctx) => {
        const base = 6 + n * 3
        for (let i = 0; i < n; i++) {
            const y = base - i * 3
            ctx.fillStyle = INK
            ctx.beginPath()
            ctx.ellipse(8, y, 6.6, 3.4, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = i % 2 ? edge : face
            ctx.fillRect(2, y - 2.5, 12, 2.5)
            ctx.beginPath()
            ctx.ellipse(8, y - 0.2, 5.6, 2.4, 0, 0, Math.PI)
            ctx.fill()
            ctx.fillStyle = lighten(face, 0.15)
            ctx.beginPath()
            ctx.ellipse(8, y - 2.6, 5.6, 2.4, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.strokeStyle = spots ? 'rgba(255,255,255,0.85)' : 'rgba(255,246,194,0.9)'
            ctx.lineWidth = 0.9
            if (spots) ctx.setLineDash([1.6, 1.8])
            ctx.beginPath()
            ctx.ellipse(8, y - 2.6, 4.4, 1.8, 0, 0, Math.PI * 2)
            ctx.stroke()
            ctx.setLineDash([])
        }
    }))
    const chipStacks = stacks('stack', PAL.chip, PAL.chipDark, true)
    const coinStacks = stacks('coinstack', PAL.coin, PAL.goldDark, false)
    const arrow = flat('arrow', 18, 16, 9, 15, (ctx) => {
        ctx.fillStyle = INK
        ctx.beginPath()
        ctx.moveTo(1, 1)
        ctx.lineTo(17, 1)
        ctx.lineTo(9, 15)
        ctx.closePath()
        ctx.fill()
        const g = ctx.createLinearGradient(0, 2, 0, 12)
        g.addColorStop(0, PAL.goldLight)
        g.addColorStop(1, darken(PAL.gold, 0.1))
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(3.6, 2.6)
        ctx.lineTo(14.4, 2.6)
        ctx.lineTo(9, 12)
        ctx.closePath()
        ctx.fill()
    })
    return { glow, pool, coin, chip, confetti, sparkle, dust, cloud, shadow, ring, cross, emotes, symbols, flame, chipStacks, coinStacks, arrow }
}

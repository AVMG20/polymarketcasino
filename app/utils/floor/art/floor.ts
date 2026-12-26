import type { ZoneId } from '#shared/tycoon'
import { HH, HW, INK, Painter, artRng, darken, desaturate, faceColors, hashString, lighten, mix, rgba, roundRect } from '../iso'
import { EMBLEMS, ZONE_RECTS, areaAt, type Rect } from '#shared/floor/layout'
import type { SkinId } from '#shared/cosmetics'
import { drawSprite } from './sprites'
import { PAL, ZONE_STYLE, skinStyle, type Motif, type SkinStyle, type ZoneStyle } from './palette'

/**
 * Floors. Each zone's floor is one texture (re-baked when the zone is bought,
 * decor changes or it wears another skin), painted in the skin's colours.
 * The walls are in walls.ts.
 */

export const SLAB = 16

export type ZoneLook = 'owned' | 'available' | 'building' | 'locked'

/** World-space bounding box of a grid rect's floor, plus the slab below. */
export function rectBounds(rect: Rect, below = SLAB): { minX: number, minY: number, maxX: number, maxY: number } {
    return {
        minX: (rect.x - rect.y - rect.h) * HW,
        maxX: (rect.x + rect.w - rect.y) * HW,
        minY: (rect.x + rect.y) * HH,
        maxY: (rect.x + rect.w + rect.y + rect.h) * HH + below
    }
}

/** The building's foundation where a zone has nothing in front of it: stone courses under a gold lip, with cellar windows. */
function slabSides(p: Painter, rect: Rect, tint = PAL.slab) {
    const { ctx } = p
    const side = (axis: 'x' | 'y', i: number, color: string) => {
        // One tile of wall below the floor, in face px.
        if (axis === 'y') p.faceY(i, rect.y + rect.h, 0)
        else p.faceX(rect.x + rect.w, i + 1, 0)
        const g = ctx.createLinearGradient(0, 0, 0, SLAB)
        g.addColorStop(0, lighten(color, 0.14))
        g.addColorStop(1, darken(color, 0.3))
        ctx.fillStyle = g
        ctx.fillRect(-0.3, 0, 32.6, SLAB)
        ctx.strokeStyle = rgba(INK, 0.4)
        ctx.lineWidth = 0.8
        ctx.beginPath()
        ctx.moveTo(0, 9.5)
        ctx.lineTo(32, 9.5)
        for (const u of [8, 24]) {
            ctx.moveTo(u, 3)
            ctx.lineTo(u, 9.5)
        }
        for (const u of [0, 16]) {
            ctx.moveTo(u, 9.5)
            ctx.lineTo(u, SLAB)
        }
        ctx.stroke()
        if (i % 4 === 2) {
            ctx.fillStyle = INK
            ctx.fillRect(10.4, 4.2, 11.2, 6.6)
            ctx.fillStyle = '#ffcf7a'
            ctx.fillRect(11.4, 5.2, 9.2, 4.6)
            ctx.fillStyle = INK
            for (const u of [14, 17.2]) ctx.fillRect(u, 5, 0.8, 5)
        }
        ctx.fillStyle = PAL.gold
        ctx.fillRect(-0.3, 0, 32.6, 2.4)
        ctx.fillStyle = PAL.goldLight
        ctx.fillRect(-0.3, 0, 32.6, 0.8)
        ctx.fillStyle = rgba(INK, 0.55)
        ctx.fillRect(-0.3, 2.4, 32.6, 0.9)
        ctx.fillRect(-0.3, SLAB - 1, 32.6, 1)
        p.reset()
    }
    const x2 = rect.x + rect.w
    const y2 = rect.y + rect.h
    for (let j = rect.y; j < y2; j++) if (!areaAt(x2, j)) side('x', j, darken(tint, 0.24))
    for (let i = rect.x; i < x2; i++) if (!areaAt(i, y2)) side('y', i, tint)
}

/** Fine grey noise laid over cloth as its pile (built once). */
let grain: HTMLCanvasElement | null = null

function pile(ctx: CanvasRenderingContext2D, W: number, H: number, alpha: number, scale = 0.5) {
    if (!grain) {
        grain = document.createElement('canvas')
        grain.width = grain.height = 160
        const g = grain.getContext('2d')!
        const data = g.createImageData(160, 160)
        const rng = artRng(77)
        for (let i = 0; i < data.data.length; i += 4) {
            const v = 128 + (rng() - 0.5) * 190
            data.data[i] = data.data[i + 1] = data.data[i + 2] = v
            data.data[i + 3] = 255
        }
        g.putImageData(data, 0, 0)
    }
    const pattern = ctx.createPattern(grain, 'repeat')
    if (!pattern) return
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    ctx.globalAlpha = alpha
    ctx.scale(scale, scale)
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, W / scale, H / scale)
    ctx.restore()
}

/** Light from the windows on a polished floor: soft streaks running in from the two back walls. */
function polish(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number) {
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    const streak = (x: number, y: number, dx: number, dy: number) => {
        // A streak falls straight down the screen: equal steps along gx and gy.
        const g = ctx.createLinearGradient(x, y, x + 74, y + 74)
        g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`)
        g.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + dx, y + dy)
        ctx.lineTo(x + dx + 74, y + dy + 74)
        ctx.lineTo(x + 74, y + 74)
        ctx.closePath()
        ctx.fill()
    }
    for (let i = 0; i < w; i += 2) streak(i * 32 + 8, 0, 15, 0)
    for (let j = 1; j < h; j += 2) streak(0, j * 32 + 8, 0, 15)
    ctx.restore()
}

/** One plank with its grain, a lit edge and a dark joint. */
function plank(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, width: number, color: string, rng: () => number, along = true) {
    ctx.save()
    ctx.translate(x, y)
    if (!along) ctx.transform(0, 1, 1, 0, 0, 0)
    const g = ctx.createLinearGradient(0, 0, 0, width)
    g.addColorStop(0, lighten(color, 0.09))
    g.addColorStop(0.3, color)
    g.addColorStop(1, darken(color, 0.09))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, len, width)
    ctx.strokeStyle = rgba(darken(color, 0.5), 0.2)
    ctx.lineWidth = 0.5
    ctx.beginPath()
    for (let k = 0; k < 2; k++) {
        const v = width * (0.2 + rng() * 0.6)
        ctx.moveTo(1.5, v)
        ctx.bezierCurveTo(len * 0.3, v + (rng() - 0.5) * 3, len * 0.6, v + (rng() - 0.5) * 3, len - 1.5, v)
    }
    ctx.stroke()
    ctx.strokeStyle = rgba(darken(color, 0.62), 0.6)
    ctx.lineWidth = 0.7
    ctx.strokeRect(0, 0, len, width)
    ctx.restore()
}

function woodFloor(ctx: CanvasRenderingContext2D, w: number, h: number, style: ZoneStyle, seed: number, decor: number) {
    const rng = artRng(seed)
    const W = w * 32
    const H = h * 32
    const shade = () => mix(style.floor, style.floorAlt, rng() * 1.25)
    if (decor < 3) {
        const rowH = 32 / 3
        for (let r = 0; r < h * 3; r++) {
            let u = -rng() * 60
            while (u < W) {
                const len = 50 + rng() * 60
                plank(ctx, u, r * rowH, len, rowH, shade(), rng)
                u += len
            }
        }
        polish(ctx, w, h, 0.2)
        return
    }
    // Herringbone parquet inside a dark border: every row steps one plank's width,
    // three widths long lying, three standing.
    const k = 32 / 3
    for (let row = -3; row * k < H; row++) {
        for (let x = (((row % 6) + 6) % 6) - 6; x * k < W; x += 6) {
            plank(ctx, x * k, row * k, k * 3, k, shade(), rng)
            plank(ctx, (x + 5) * k, row * k, k * 3, k, shade(), rng, false)
        }
    }
    const border = darken(style.floorAlt, 0.32)
    for (const [x, y, bw, bh, along] of [[0, 0, W, 9, true], [0, H - 9, W, 9, true], [0, 0, 9, H, false], [W - 9, 0, 9, H, false]] as const) {
        for (let u = 0; u < (along ? bw : bh); u += 64) plank(ctx, along ? u : x, along ? y : u, 64, 9, mix(border, darken(border, 0.12), rng()), rng, along)
    }
    ctx.strokeStyle = rgba(style.pattern, 0.85)
    ctx.lineWidth = 1.3
    ctx.strokeRect(10.4, 10.4, W - 20.8, H - 20.8)
    polish(ctx, w, h, 0.28)
}

function carpet(ctx: CanvasRenderingContext2D, w: number, h: number, style: ZoneStyle, decor: number) {
    const W = w * 32
    const H = h * 32
    ctx.fillStyle = style.floor
    ctx.fillRect(0, 0, W, H)
    // Soft alternating tiles even at decor 0, so walkable tiles read.
    for (let i = 0; i < w; i++) {
        for (let j = 0; j < h; j++) {
            if ((i + j) % 2) continue
            ctx.fillStyle = rgba(style.floorAlt, decor >= 2 ? 0.35 : 0.6)
            ctx.fillRect(i * 32, j * 32, 32, 32)
        }
    }
    const pat = style.pattern
    if (decor >= 2) {
        // A diamond lattice.
        ctx.strokeStyle = rgba(pat, decor >= 4 ? 0.5 : 0.38)
        ctx.lineWidth = 1.1
        for (let k = -h; k < w + h; k++) {
            ctx.beginPath()
            ctx.moveTo(k * 32, 0)
            ctx.lineTo((k + h) * 32, H)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(k * 32, H)
            ctx.lineTo((k + h) * 32, 0)
            ctx.stroke()
        }
        ctx.fillStyle = rgba(pat, 0.65)
        for (let i = 0; i <= w; i++) {
            for (let j = 0; j <= h; j++) {
                ctx.beginPath()
                ctx.arc(i * 32, j * 32, decor >= 3 ? 2.6 : 1.8, 0, Math.PI * 2)
                ctx.fill()
            }
        }
    }
    if (decor >= 3) {
        // Four-point stars in the lattice cells.
        ctx.fillStyle = rgba(pat, 0.55)
        for (let i = 0; i < w; i++) {
            for (let j = 0; j < h; j++) {
                const cx = i * 32 + 16
                const cy = j * 32 + 16
                ctx.beginPath()
                ctx.moveTo(cx, cy - 6)
                ctx.quadraticCurveTo(cx, cy, cx + 6, cy)
                ctx.quadraticCurveTo(cx, cy, cx, cy + 6)
                ctx.quadraticCurveTo(cx, cy, cx - 6, cy)
                ctx.quadraticCurveTo(cx, cy, cx, cy - 6)
                ctx.fill()
            }
        }
    }
    if (decor >= 4) {
        // Medallions every other tile.
        for (let i = 1; i < w; i += 2) {
            for (let j = 1; j < h; j += 2) {
                const cx = i * 32
                const cy = j * 32
                ctx.fillStyle = rgba(darken(style.floor, 0.25), 0.85)
                ctx.beginPath()
                ctx.arc(cx, cy, 13, 0, Math.PI * 2)
                ctx.fill()
                ctx.strokeStyle = rgba(pat, 0.85)
                ctx.lineWidth = 1.4
                ctx.stroke()
                ctx.beginPath()
                for (let k = 0; k < 8; k++) {
                    const a = (k / 8) * Math.PI * 2
                    ctx.moveTo(cx, cy)
                    ctx.lineTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10)
                }
                ctx.stroke()
                ctx.fillStyle = rgba(pat, 0.9)
                ctx.beginPath()
                ctx.arc(cx, cy, 3, 0, Math.PI * 2)
                ctx.fill()
            }
        }
    }
    if (decor >= 1) carpetBorder(ctx, W, H, style, decor)
    pile(ctx, W, H, 0.55)
}

/** A woven border inside the walls: a dark band between two lines, a running pattern on it and corner fans. */
function carpetBorder(ctx: CanvasRenderingContext2D, W: number, H: number, style: ZoneStyle, decor: number) {
    const pat = style.pattern
    const inset = 11
    const band = decor >= 3 ? 11 : 7
    ctx.strokeStyle = rgba(darken(style.floor, 0.34), 0.95)
    ctx.lineWidth = band
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2)
    ctx.strokeStyle = rgba(pat, decor >= 3 ? 0.95 : 0.6)
    ctx.lineWidth = decor >= 3 ? 1.5 : 1
    for (const d of [-band / 2, band / 2]) ctx.strokeRect(inset + d, inset + d, W - (inset + d) * 2, H - (inset + d) * 2)
    if (decor < 3) return
    // Diamonds and dots along the band.
    ctx.fillStyle = rgba(pat, 0.9)
    const stitch = (x: number, y: number, big: boolean) => {
        ctx.beginPath()
        if (big) {
            ctx.moveTo(x, y - 3)
            ctx.lineTo(x + 3, y)
            ctx.lineTo(x, y + 3)
            ctx.lineTo(x - 3, y)
        } else {
            ctx.arc(x, y, 1, 0, Math.PI * 2)
        }
        ctx.fill()
    }
    let k = 0
    for (let u = inset + 8; u <= W - inset - 8 + 0.01; u += 8, k++) for (const v of [inset, H - inset]) stitch(u, v, k % 2 === 1)
    k = 0
    for (let v = inset + 8; v <= H - inset - 8 + 0.01; v += 8, k++) for (const u of [inset, W - inset]) stitch(u, v, k % 2 === 1)
    // A fan in each corner.
    const edge = inset + band / 2
    for (const [cx, cy, a] of [[edge, edge, 0], [W - edge, edge, 90], [W - edge, H - edge, 180], [edge, H - edge, 270]] as const) {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate((a * Math.PI) / 180)
        ctx.fillStyle = rgba(darken(style.floor, 0.28), 0.9)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, 21, 0, Math.PI / 2)
        ctx.fill()
        ctx.strokeStyle = rgba(pat, 0.9)
        ctx.lineWidth = 1.3
        for (const rr of [21, 17.5, 8]) {
            ctx.beginPath()
            ctx.arc(0, 0, rr, 0, Math.PI / 2)
            ctx.stroke()
        }
        ctx.lineWidth = 0.9
        ctx.beginPath()
        for (let i = 1; i < 6; i++) {
            const t = (i / 6) * (Math.PI / 2)
            ctx.moveTo(Math.cos(t) * 8, Math.sin(t) * 8)
            ctx.lineTo(Math.cos(t) * 17.5, Math.sin(t) * 17.5)
        }
        ctx.stroke()
        ctx.restore()
    }
}

function marble(ctx: CanvasRenderingContext2D, w: number, h: number, style: ZoneStyle, decor: number, seed: number) {
    const rng = artRng(seed)
    const W = w * 32
    const H = h * 32
    for (let i = 0; i < w; i++) {
        for (let j = 0; j < h; j++) {
            const base = (i + j) % 2 ? style.floor : style.floorAlt
            const g = ctx.createLinearGradient(i * 32, j * 32, i * 32 + 32, j * 32 + 32)
            g.addColorStop(0, base)
            g.addColorStop(1, darken(base, 0.1))
            ctx.fillStyle = g
            ctx.fillRect(i * 32, j * 32, 32, 32)
            // Each slab has its own veins and a soft cloud.
            ctx.save()
            ctx.beginPath()
            ctx.rect(i * 32, j * 32, 32, 32)
            ctx.clip()
            const cx = i * 32 + rng() * 32
            const cy = j * 32 + rng() * 32
            const cloud = ctx.createRadialGradient(cx, cy, 0, cx, cy, 20)
            cloud.addColorStop(0, rgba(darken(base, 0.4), 0.13))
            cloud.addColorStop(1, rgba(darken(base, 0.4), 0))
            ctx.fillStyle = cloud
            ctx.fillRect(i * 32, j * 32, 32, 32)
            ctx.lineCap = 'round'
            for (let k = 0; k < 2; k++) {
                ctx.strokeStyle = rgba(darken(base, 0.5), k ? 0.14 : 0.26)
                ctx.lineWidth = k ? 0.6 : 0.9
                const x = i * 32 + rng() * 32
                ctx.beginPath()
                ctx.moveTo(x, j * 32)
                ctx.bezierCurveTo(x + rng() * 30 - 15, j * 32 + 10, x + rng() * 30 - 15, j * 32 + 22, i * 32 + rng() * 32, j * 32 + 32)
                ctx.stroke()
            }
            ctx.restore()
        }
    }
    // Joints: a dark line and a lit edge beside it, gold inlay from decor 3.
    const gilt = decor >= 3
    const joints = (color: string, width: number, d: number) => {
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.beginPath()
        for (let i = 0; i <= w; i++) {
            ctx.moveTo(i * 32 + d, 0)
            ctx.lineTo(i * 32 + d, H)
        }
        for (let j = 0; j <= h; j++) {
            ctx.moveTo(0, j * 32 + d)
            ctx.lineTo(W, j * 32 + d)
        }
        ctx.stroke()
    }
    joints('rgba(255, 255, 255, 0.55)', 0.9, 1)
    joints(gilt ? rgba(darken(PAL.gold, 0.12), 0.95) : 'rgba(120, 100, 90, 0.45)', gilt ? 1.3 : 0.8, 0)
    if (gilt) {
        // A small dark stone where four slabs meet.
        for (let i = 1; i < w; i++) {
            for (let j = 1; j < h; j++) {
                ctx.fillStyle = PAL.gold
                diamondPath(ctx, i * 32, j * 32, 5.6)
                ctx.fill()
                ctx.fillStyle = darken(style.pattern, 0.55)
                diamondPath(ctx, i * 32, j * 32, 4)
                ctx.fill()
            }
        }
    }
    polish(ctx, w, h, 0.42)
}

function diamondPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.beginPath()
    ctx.moveTo(x, y - r)
    ctx.lineTo(x + r, y)
    ctx.lineTo(x, y + r)
    ctx.lineTo(x - r, y)
    ctx.closePath()
}

/** The Rooftop's own edge round whatever floor it wears: pool-side stone with a gutter, and drain slots. */
function terraceEdge(ctx: CanvasRenderingContext2D, W: number, H: number, style: SkinStyle, seed: number) {
    const rng = artRng(seed + 5)
    const stone = mix(style.finish ? lighten(style.floor, 0.35) : '#efe4d2', style.floor, 0.12)
    const T = 32
    const tile = (x: number, y: number) => {
        const c = mix(stone, darken(stone, 0.16), rng() * 0.7)
        const g = ctx.createLinearGradient(x, y, x + 16, y + 16)
        g.addColorStop(0, lighten(c, 0.12))
        g.addColorStop(1, darken(c, 0.04))
        ctx.fillStyle = g
        ctx.fillRect(x, y, 16, 16)
        ctx.strokeStyle = 'rgba(90, 70, 80, 0.35)'
        ctx.lineWidth = 0.8
        ctx.strokeRect(x, y, 16, 16)
    }
    for (let x = 0; x < W; x += 16) for (const y of [0, 16]) tile(x, y)
    for (let y = T; y < H; y += 16) for (const x of [W - 32, W - 16]) tile(x, y)
    // The gutter along the deck.
    ctx.strokeStyle = 'rgba(40, 24, 50, 0.75)'
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(0, T)
    ctx.lineTo(W - T, T)
    ctx.lineTo(W - T, H)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(0, T - 1.6)
    ctx.lineTo(W - T + 1.6, T - 1.6)
    ctx.lineTo(W - T + 1.6, H)
    ctx.stroke()
}

/** Outdoor decking: narrow grooved boards with a gap and two screws at every joist. */
function decking(ctx: CanvasRenderingContext2D, w: number, h: number, style: ZoneStyle, seed: number) {
    const rng = artRng(seed)
    const W = w * 32
    const row = 8
    ctx.fillStyle = darken(style.floorAlt, 0.65)
    ctx.fillRect(0, 0, W, h * 32)
    for (let r = 0; r < h * 4; r++) {
        let u = -rng() * 80
        while (u < W) {
            const len = 70 + Math.round(rng() * 3) * 32
            const c = mix(style.floor, style.floorAlt, rng() * 1.3)
            const g = ctx.createLinearGradient(0, r * row, 0, (r + 1) * row)
            g.addColorStop(0, lighten(c, 0.16))
            g.addColorStop(0.35, c)
            g.addColorStop(1, darken(c, 0.12))
            ctx.fillStyle = g
            ctx.fillRect(u + 0.5, r * row + 0.6, len - 1, row - 1.2)
            ctx.strokeStyle = rgba(darken(c, 0.5), 0.25)
            ctx.lineWidth = 0.5
            ctx.beginPath()
            for (const v of [2.6, 4.2, 5.8]) {
                ctx.moveTo(u + 1, r * row + v)
                ctx.lineTo(u + len - 1, r * row + v)
            }
            ctx.stroke()
            ctx.fillStyle = rgba(darken(c, 0.7), 0.7)
            for (const x of [u + 2.4, u + len - 2.8]) for (const v of [2.4, 5]) ctx.fillRect(x, r * row + v, 0.9, 0.9)
            u += len
        }
    }
}

/** A tiny six-armed frost crystal, stroked. */
export function crystal(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.beginPath()
    for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3 + Math.PI / 6
        ctx.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s)
        ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s)
    }
    ctx.stroke()
}

/** A glint with a soft glow round it (baked; nothing twinkles per frame). */
export function glint(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, alpha: number) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, s * 1.6)
    glow.addColorStop(0, rgba(color, alpha * 0.45))
    glow.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = glow
    ctx.fillRect(x - s * 1.6, y - s * 1.6, s * 3.2, s * 3.2)
    ctx.fillStyle = rgba('#ffffff', alpha)
    ctx.beginPath()
    sparkle(ctx, x, y, s)
    ctx.fill()
}

/** A long marble vein wandering across the floor. */
function vein(ctx: CanvasRenderingContext2D, rng: () => number, W: number, H: number) {
    const fromLeft = rng() < 0.5
    let x = fromLeft ? -10 : rng() * W
    let y = fromLeft ? rng() * H : -10
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
        const nx = x + 20 + rng() * 40
        const ny = y + 20 + rng() * 40
        ctx.quadraticCurveTo(x + (rng() - 0.3) * 50, y + (rng() - 0.3) * 50, nx, ny)
        x = nx
        y = ny
    }
    ctx.stroke()
}

/** A double band inside the walls (decor 1+), in the pattern colour. */
function band(ctx: CanvasRenderingContext2D, W: number, H: number, color: string, under: string, decor: number) {
    const inset = 9
    ctx.strokeStyle = rgba(under, 0.85)
    ctx.lineWidth = 7
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2)
    ctx.strokeStyle = rgba(color, 0.9)
    ctx.lineWidth = 1.4
    ctx.strokeRect(inset - 4.5, inset - 4.5, W - inset * 2 + 9, H - inset * 2 + 9)
    ctx.strokeRect(inset + 4.5, inset + 4.5, W - inset * 2 - 9, H - inset * 2 - 9)
    if (decor < 3) return
    // Studs along the band.
    ctx.fillStyle = rgba(color, 0.95)
    for (let u = inset + 16; u < W - inset - 8; u += 32) {
        for (const v of [inset, H - inset]) {
            ctx.beginPath()
            ctx.arc(u, v, 1.8, 0, Math.PI * 2)
            ctx.fill()
        }
    }
    for (let v = inset + 16; v < H - inset - 8; v += 32) {
        for (const u of [inset, W - inset]) {
            ctx.beginPath()
            ctx.arc(u, v, 1.8, 0, Math.PI * 2)
            ctx.fill()
        }
    }
}

/** A premium skin's own floor (palette Finish): stone or stars instead of carpet or marble. */
function finishFloor(ctx: CanvasRenderingContext2D, w: number, h: number, style: SkinStyle, decor: number, seed: number) {
    const rng = artRng(seed)
    const W = w * 32
    const H = h * 32
    const veinColor = style.vein ?? '#ffffff'
    const pat = style.pattern
    if (style.finish === 'ice') {
        // Frosted slabs two tiles wide, lit from their top corner, with a bevel.
        for (let i = 0; i < w; i += 2) {
            for (let j = 0; j < h; j += 2) {
                const x = i * 32
                const y = j * 32
                const sw = Math.min(2, w - i) * 32
                const sh = Math.min(2, h - j) * 32
                const base = ((i + j) / 2) % 2 ? style.floorAlt : style.floor
                const g = ctx.createLinearGradient(x, y, x + sw, y + sh)
                g.addColorStop(0, lighten(base, 0.3))
                g.addColorStop(0.55, base)
                g.addColorStop(1, darken(base, 0.04))
                ctx.fillStyle = g
                ctx.fillRect(x, y, sw, sh)
            }
        }
        ctx.lineCap = 'round'
        for (let k = 0; k < (w + h) * 1.2; k++) {
            ctx.strokeStyle = k % 3 ? rgba(veinColor, 0.6) : rgba(pat, 0.22)
            ctx.lineWidth = k % 3 ? 0.9 : 1.4
            vein(ctx, rng, W, H)
        }
        // Frost crystals.
        ctx.strokeStyle = rgba('#ffffff', 0.75)
        ctx.lineWidth = 0.7
        for (let k = 0; k < w * h * 0.6; k++) crystal(ctx, rng() * W, rng() * H, 1.6 + rng() * 2.4)
        // Slab bevels: lit top-left edges, shaded bottom-right ones.
        for (let i = 0; i <= w; i += 2) {
            for (let j = 0; j <= h; j += 2) {
                ctx.strokeStyle = rgba('#ffffff', 0.85)
                ctx.lineWidth = 1
                ctx.beginPath()
                ctx.moveTo(i * 32 + 0.5, Math.min(H, (j + 2) * 32))
                ctx.lineTo(i * 32 + 0.5, j * 32 + 0.5)
                ctx.lineTo(Math.min(W, (i + 2) * 32), j * 32 + 0.5)
                ctx.stroke()
                ctx.strokeStyle = rgba(pat, 0.4)
                ctx.beginPath()
                ctx.moveTo(i * 32 - 0.5, (j - 2) * 32)
                ctx.lineTo(i * 32 - 0.5, j * 32 - 0.5)
                ctx.lineTo((i - 2) * 32, j * 32 - 0.5)
                ctx.stroke()
            }
        }
        for (let k = 0; k < w * h * 0.12; k++) glint(ctx, rng() * W, rng() * H, 2.4 + rng() * 2, '#e8f7ff', 0.9)
        if (decor >= 2) {
            // Ice-blue diamonds where four slabs meet.
            ctx.fillStyle = rgba(pat, 0.75)
            for (let i = 2; i < w; i += 2) {
                for (let j = 2; j < h; j += 2) {
                    ctx.beginPath()
                    ctx.moveTo(i * 32, j * 32 - 5)
                    ctx.lineTo(i * 32 + 5, j * 32)
                    ctx.lineTo(i * 32, j * 32 + 5)
                    ctx.lineTo(i * 32 - 5, j * 32)
                    ctx.closePath()
                    ctx.fill()
                }
            }
        }
        if (decor >= 1) band(ctx, W, H, pat, lighten(style.floorAlt, 0.2), decor)
        return
    }
    if (style.finish === 'gold') {
        // Black marble: a checker of two stones, each tile a little lit.
        for (let i = 0; i < w; i++) {
            for (let j = 0; j < h; j++) {
                const base = (i + j) % 2 ? style.floor : style.floorAlt
                const g = ctx.createLinearGradient(i * 32, j * 32, i * 32 + 32, j * 32 + 32)
                g.addColorStop(0, lighten(base, 0.07))
                g.addColorStop(1, darken(base, 0.1))
                ctx.fillStyle = g
                ctx.fillRect(i * 32, j * 32, 32, 32)
            }
        }
        // Veins: gold ones and faint white ones, running across the tiles.
        ctx.lineCap = 'round'
        for (let k = 0; k < (w + h) * 1.4; k++) {
            ctx.strokeStyle = k % 2 ? rgba(veinColor, 0.42) : rgba('#ffffff', 0.12)
            ctx.lineWidth = k % 2 ? 0.9 : 0.7
            vein(ctx, rng, W, H)
        }
        // Gold inlay between the tiles.
        ctx.strokeStyle = rgba(pat, 0.7)
        ctx.lineWidth = 1.2
        for (let i = 1; i < w; i++) {
            ctx.beginPath()
            ctx.moveTo(i * 32, 0)
            ctx.lineTo(i * 32, H)
            ctx.stroke()
        }
        for (let j = 1; j < h; j++) {
            ctx.beginPath()
            ctx.moveTo(0, j * 32)
            ctx.lineTo(W, j * 32)
            ctx.stroke()
        }
        // Little gold diamonds where the inlay crosses.
        for (let i = 1; i < w; i++) {
            for (let j = 1; j < h; j++) {
                const s = decor >= 2 ? 4.2 : 3.2
                ctx.fillStyle = pat
                ctx.beginPath()
                ctx.moveTo(i * 32, j * 32 - s)
                ctx.lineTo(i * 32 + s, j * 32)
                ctx.lineTo(i * 32, j * 32 + s)
                ctx.lineTo(i * 32 - s, j * 32)
                ctx.closePath()
                ctx.fill()
                ctx.fillStyle = rgba(PAL.goldLight, 0.9)
                ctx.beginPath()
                ctx.arc(i * 32 - s * 0.2, j * 32 - s * 0.2, s * 0.32, 0, Math.PI * 2)
                ctx.fill()
            }
        }
        if (decor >= 3) {
            // A gold star inlaid in every other tile.
            ctx.fillStyle = rgba(pat, 0.55)
            for (let i = 0; i < w; i++) {
                for (let j = 0; j < h; j++) {
                    if ((i + j) % 2) continue
                    ctx.beginPath()
                    sparkle(ctx, i * 32 + 16, j * 32 + 16, 6)
                    ctx.fill()
                }
            }
        }
        for (let k = 0; k < w * h * 0.22; k++) glint(ctx, rng() * W, rng() * H, 2 + rng() * 2.4, PAL.goldLight, 0.85)
        if (decor >= 1) band(ctx, W, H, pat, darken(style.floorAlt, 0.35), decor)
        return
    }
    if (style.finish === 'jade') {
        // Polished green stone: each tile mottled, cloudy and veined.
        for (let i = 0; i < w; i++) {
            for (let j = 0; j < h; j++) {
                ctx.fillStyle = mix(style.floor, style.floorAlt, rng())
                ctx.fillRect(i * 32, j * 32, 32, 32)
                for (let k = 0; k < 2; k++) {
                    const x = i * 32 + rng() * 32
                    const y = j * 32 + rng() * 32
                    const r = 8 + rng() * 12
                    const cloud = ctx.createRadialGradient(x, y, 0, x, y, r)
                    cloud.addColorStop(0, rgba(veinColor, 0.16 + rng() * 0.1))
                    cloud.addColorStop(1, rgba(veinColor, 0))
                    ctx.fillStyle = cloud
                    ctx.fillRect(i * 32, j * 32, 32, 32)
                }
                const lit = ctx.createLinearGradient(i * 32, j * 32, i * 32 + 32, j * 32 + 32)
                lit.addColorStop(0, 'rgba(255, 255, 255, 0.12)')
                lit.addColorStop(1, 'rgba(0, 30, 15, 0.08)')
                ctx.fillStyle = lit
                ctx.fillRect(i * 32, j * 32, 32, 32)
            }
        }
        ctx.lineCap = 'round'
        ctx.strokeStyle = rgba(veinColor, 0.32)
        ctx.lineWidth = 0.7
        for (let k = 0; k < w + h; k++) vein(ctx, rng, W, H)
        // Grout, then gold studs where the tiles meet.
        ctx.strokeStyle = rgba(darken(style.floorAlt, 0.45), 0.55)
        ctx.lineWidth = 1
        for (let i = 1; i < w; i++) {
            ctx.beginPath()
            ctx.moveTo(i * 32, 0)
            ctx.lineTo(i * 32, H)
            ctx.stroke()
        }
        for (let j = 1; j < h; j++) {
            ctx.beginPath()
            ctx.moveTo(0, j * 32)
            ctx.lineTo(W, j * 32)
            ctx.stroke()
        }
        for (let i = 1; i < w; i++) {
            for (let j = 1; j < h; j++) {
                ctx.fillStyle = rgba(darken(pat, 0.4), 0.6)
                ctx.fillRect(i * 32 - 2.6, j * 32 - 2, 5.2, 5.2)
                ctx.fillStyle = pat
                ctx.fillRect(i * 32 - 2.6, j * 32 - 2.6, 5.2, 5.2)
            }
        }
        if (decor >= 3) {
            // Gold rings inlaid in every other tile.
            ctx.strokeStyle = rgba(pat, 0.6)
            ctx.lineWidth = 1.2
            for (let i = 0; i < w; i++) {
                for (let j = 0; j < h; j++) {
                    if ((i + j) % 2) continue
                    ctx.beginPath()
                    ctx.arc(i * 32 + 16, j * 32 + 16, 6, 0, Math.PI * 2)
                    ctx.stroke()
                }
            }
        }
        if (decor >= 1) {
            band(ctx, W, H, pat, darken(style.floorAlt, 0.4), decor)
            // A gold key pattern along the band.
            ctx.strokeStyle = rgba(pat, 0.85)
            ctx.lineWidth = 1
            const inset = 9
            const key = (x: number, y: number, dx: number, dy: number) => {
                // One hook of the fret, 8 px long along (dx, dy), pointing inward.
                const px = -dy
                const py = dx
                ctx.moveTo(x, y)
                ctx.lineTo(x + px * 2.5, y + py * 2.5)
                ctx.lineTo(x + dx * 5 + px * 2.5, y + dy * 5 + py * 2.5)
                ctx.lineTo(x + dx * 5 - px * 1, y + dy * 5 - py * 1)
                ctx.lineTo(x + dx * 2.5 - px * 1, y + dy * 2.5 - py * 1)
            }
            ctx.beginPath()
            for (let u = inset + 4; u < W - inset - 8; u += 8) {
                key(u, inset + 1, 1, 0)
                key(u, H - inset - 1, 1, 0)
            }
            for (let v = inset + 4; v < H - inset - 8; v += 8) {
                key(inset + 1, v, 0, 1)
                key(W - inset - 1, v, 0, 1)
            }
            ctx.stroke()
        }
        return
    }
    // Space: a deep starfield with soft nebula clouds.
    const sky = ctx.createLinearGradient(0, 0, W, H)
    sky.addColorStop(0, lighten(style.floor, 0.06))
    sky.addColorStop(1, style.floorAlt)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, W, H)
    const nebulae = ['#b04ad8', '#3f8fe0', '#e0569e', '#6c5cf0', '#36c2d0']
    for (let k = 0; k < Math.max(4, (w * h) / 6); k++) {
        const x = rng() * W
        const y = rng() * H
        const r = 50 + rng() * 80
        const cloud = ctx.createRadialGradient(x, y, 0, x, y, r)
        const c = nebulae[k % nebulae.length]!
        cloud.addColorStop(0, rgba(c, 0.3 + rng() * 0.12))
        cloud.addColorStop(0.6, rgba(c, 0.1))
        cloud.addColorStop(1, rgba(c, 0))
        ctx.fillStyle = cloud
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // Tile edges, faint, so the walkable grid still reads.
    ctx.strokeStyle = rgba(veinColor, 0.16)
    ctx.lineWidth = 0.8
    for (let i = 1; i < w; i++) {
        ctx.beginPath()
        ctx.moveTo(i * 32, 0)
        ctx.lineTo(i * 32, H)
        ctx.stroke()
    }
    for (let j = 1; j < h; j++) {
        ctx.beginPath()
        ctx.moveTo(0, j * 32)
        ctx.lineTo(W, j * 32)
        ctx.stroke()
    }
    const tints = ['#ffffff', '#ffffff', '#ffffff', '#ffe7b0', '#cfe3ff', '#e7cfff']
    for (let k = 0; k < w * h * 7; k++) {
        ctx.fillStyle = rgba(tints[Math.floor(rng() * tints.length)]!, 0.3 + rng() * 0.6)
        ctx.beginPath()
        ctx.arc(rng() * W, rng() * H, 0.4 + rng() * rng() * 1.2, 0, Math.PI * 2)
        ctx.fill()
    }
    // A few constellations: bright stars joined by faint lines.
    const stars = decor >= 3 ? 0.3 : 0.2
    for (let k = 0; k < Math.max(2, (w * h) / 14); k++) {
        let x = rng() * W
        let y = rng() * H
        ctx.strokeStyle = 'rgba(220, 210, 255, 0.22)'
        ctx.lineWidth = 0.6
        ctx.beginPath()
        ctx.moveTo(x, y)
        const pts: [number, number][] = [[x, y]]
        for (let n = 0; n < 3; n++) {
            x += (rng() - 0.5) * 50
            y += (rng() - 0.5) * 50
            ctx.lineTo(x, y)
            pts.push([x, y])
        }
        ctx.stroke()
        for (const [px, py] of pts) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
            ctx.beginPath()
            ctx.arc(px, py, 1.1, 0, Math.PI * 2)
            ctx.fill()
        }
    }
    for (let k = 0; k < w * h * stars; k++) glint(ctx, rng() * W, rng() * H, 2.2 + rng() * 2.6, k % 3 ? '#cfe0ff' : '#ffd7a0', 0.9)
    if (decor >= 1) band(ctx, W, H, style.trim, darken(style.floorAlt, 0.4), decor)
}

function rug(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, style: ZoneStyle, decor: number) {
    ctx.fillStyle = rgba(INK, 0.25)
    roundRect(ctx, x + 2, y + 3, w, h, 6)
    ctx.fill()
    ctx.fillStyle = style.rug
    roundRect(ctx, x, y, w, h, 6)
    ctx.fill()
    ctx.strokeStyle = rgba(PAL.gold, 0.9)
    ctx.lineWidth = 1.6
    roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 4)
    ctx.stroke()
    if (decor >= 3) {
        ctx.fillStyle = rgba(PAL.gold, 0.7)
        const cx = x + w / 2
        const cy = y + h / 2
        ctx.beginPath()
        ctx.moveTo(cx, cy - h * 0.3)
        ctx.lineTo(cx + w * 0.3, cy)
        ctx.lineTo(cx, cy + h * 0.3)
        ctx.lineTo(cx - w * 0.3, cy)
        ctx.closePath()
        ctx.fill()
    }
    // Fringe.
    ctx.strokeStyle = rgba(PAL.cream, 0.8)
    ctx.lineWidth = 0.8
    for (let i = 3; i < w - 2; i += 3) {
        ctx.beginPath()
        ctx.moveTo(x + i, y)
        ctx.lineTo(x + i, y - 3)
        ctx.moveTo(x + i, y + h)
        ctx.lineTo(x + i, y + h + 3)
        ctx.stroke()
    }
}

/** One motif centred at (cx, cy), about r tall, in the current fill/stroke. */
export function motifPath(ctx: CanvasRenderingContext2D, motif: Motif, cx: number, cy: number, r: number) {
    ctx.beginPath()
    switch (motif) {
        case 'fan': {
            // An art deco sunburst: a half disc of rays over a base line.
            for (let k = 0; k < 7; k++) {
                const a0 = Math.PI + (k / 7) * Math.PI
                const a1 = Math.PI + ((k + 0.55) / 7) * Math.PI
                ctx.moveTo(cx, cy + r * 0.4)
                ctx.arc(cx, cy + r * 0.4, r * 1.1, a0, a1)
                ctx.closePath()
            }
            ctx.moveTo(cx + r * 0.3, cy + r * 0.4)
            ctx.arc(cx, cy + r * 0.4, r * 0.3, 0, Math.PI, true)
            ctx.closePath()
            return
        }
        case 'palm':
            ctx.moveTo(cx - r * 0.1, cy + r)
            ctx.quadraticCurveTo(cx + r * 0.25, cy + r * 0.2, cx, cy - r * 0.2)
            ctx.lineTo(cx + r * 0.12, cy - r * 0.2)
            ctx.quadraticCurveTo(cx + r * 0.4, cy + r * 0.2, cx + r * 0.1, cy + r)
            ctx.closePath()
            for (let k = 0; k < 5; k++) {
                const a = -Math.PI * 0.95 + (k / 4) * Math.PI * 0.9
                const lx = cx + Math.cos(a) * r * 0.55
                const ly = cy - r * 0.25 + Math.sin(a) * r * 0.45
                ctx.moveTo(lx + r * 0.42, ly)
                ctx.ellipse(lx, ly, r * 0.42, r * 0.13, a, 0, Math.PI * 2)
            }
            return
        case 'horseshoe':
            ctx.arc(cx, cy, r * 0.8, Math.PI * 0.8, Math.PI * 0.2)
            ctx.arc(cx, cy, r * 0.45, Math.PI * 0.2, Math.PI * 0.8, true)
            ctx.closePath()
            return
        case 'crown':
            ctx.moveTo(cx - r * 0.8, cy + r * 0.5)
            ctx.lineTo(cx - r * 0.9, cy - r * 0.5)
            ctx.lineTo(cx - r * 0.4, cy - r * 0.05)
            ctx.lineTo(cx, cy - r * 0.7)
            ctx.lineTo(cx + r * 0.4, cy - r * 0.05)
            ctx.lineTo(cx + r * 0.9, cy - r * 0.5)
            ctx.lineTo(cx + r * 0.8, cy + r * 0.5)
            ctx.closePath()
            return
        case 'moon':
            ctx.arc(cx, cy, r * 0.75, Math.PI * 0.3, Math.PI * 1.7)
            ctx.arc(cx + r * 0.35, cy - r * 0.1, r * 0.6, Math.PI * 1.55, Math.PI * 0.45, true)
            ctx.closePath()
            // A little star beside it.
            for (let k = 0; k < 10; k++) {
                const rr = k % 2 ? r * 0.1 : r * 0.26
                const a = -Math.PI / 2 + (k * Math.PI) / 5
                const px = cx + r * 0.75 + Math.cos(a) * rr
                const py = cy - r * 0.45 + Math.sin(a) * rr
                if (k === 0) ctx.moveTo(px, py)
                else ctx.lineTo(px, py)
            }
            ctx.closePath()
            return
        case 'snowflake':
            // Six arms with a pair of twigs each, round a hub.
            ctx.moveTo(cx + r * 0.24, cy)
            ctx.arc(cx, cy, r * 0.24, Math.PI * 2, 0, true)
            for (let k = 0; k < 6; k++) {
                const a = -Math.PI / 2 + (k * Math.PI) / 3
                const ax = Math.cos(a)
                const ay = Math.sin(a)
                bar(ctx, cx, cy, cx + ax * r, cy + ay * r, r * 0.08)
                for (const at of [0.42, 0.7]) {
                    const bx = cx + ax * r * at
                    const by = cy + ay * r * at
                    const len = at < 0.5 ? r * 0.34 : r * 0.24
                    for (const side of [-1, 1]) bar(ctx, bx, by, bx + Math.cos(a + side * 0.85) * len, by + Math.sin(a + side * 0.85) * len, r * 0.06)
                }
            }
            return
        case 'diamond':
            // A cut gem (its facets cut out of it) with a glint beside it.
            ctx.moveTo(cx - r * 0.9, cy - r * 0.2)
            ctx.lineTo(cx - r * 0.5, cy - r * 0.65)
            ctx.lineTo(cx + r * 0.5, cy - r * 0.65)
            ctx.lineTo(cx + r * 0.9, cy - r * 0.2)
            ctx.lineTo(cx, cy + r * 0.85)
            ctx.closePath()
            bar(ctx, cx - r * 0.74, cy - r * 0.2, cx + r * 0.74, cy - r * 0.2, r * 0.05)
            for (const side of [-1, 1]) {
                bar(ctx, cx + side * r * 0.3, cy - r * 0.08, cx + side * r * 0.04, cy + r * 0.62, r * 0.045)
                bar(ctx, cx + side * r * 0.2, cy - r * 0.56, cx + side * r * 0.3, cy - r * 0.31, r * 0.045)
            }
            sparkle(ctx, cx + r * 0.86, cy - r * 0.8, r * 0.3)
            return
        case 'lotus': {
            // Five petals over a lily pad.
            const by = cy + r * 0.45
            ctx.moveTo(cx + r * 0.8, by + r * 0.12)
            ctx.ellipse(cx, by + r * 0.12, r * 0.8, r * 0.17, 0, 0, Math.PI * 2)
            for (const [a, len, wd] of [[-1.3, 0.72, 0.32], [1.3, 0.72, 0.32], [-0.66, 0.95, 0.38], [0.66, 0.95, 0.38], [0, 1.12, 0.42]] as const) {
                const c = Math.cos(a)
                const sn = Math.sin(a)
                // Petal points pointing up from the base, turned by a.
                const pt = (x: number, y: number) => [cx + (x * c - y * sn) * r, by + (x * sn + y * c) * r] as const
                const [tx, ty] = pt(0, -len)
                const [lx, ly] = pt(-wd, -len * 0.45)
                const [rx, ry] = pt(wd, -len * 0.45)
                ctx.moveTo(cx, by)
                ctx.quadraticCurveTo(lx, ly, tx, ty)
                ctx.quadraticCurveTo(rx, ry, cx, by)
                ctx.closePath()
            }
            return
        }
        case 'planet': {
            // A ringed planet (the ring clear of it inside) and two stars.
            const tilt = -0.32
            ctx.moveTo(cx + r * 0.5, cy)
            ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2)
            ctx.moveTo(cx + Math.cos(tilt) * r * 1.02, cy + Math.sin(tilt) * r * 1.02)
            ctx.ellipse(cx, cy, r * 1.02, r * 0.32, tilt, 0, Math.PI * 2)
            ctx.moveTo(cx + Math.cos(tilt) * r * 0.74, cy + Math.sin(tilt) * r * 0.74)
            ctx.ellipse(cx, cy, r * 0.74, r * 0.17, tilt, Math.PI * 2, 0, true)
            sparkle(ctx, cx - r * 0.78, cy - r * 0.72, r * 0.26)
            sparkle(ctx, cx + r * 0.72, cy + r * 0.66, r * 0.18)
            return
        }
        case 'none':
    }
}

/** A bar from (x0, y0) to (x1, y1), half as thick as `w`, wound anticlockwise (a hole in a clockwise shape). */
function bar(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1
    const nx = (-(y1 - y0) / len) * w
    const ny = ((x1 - x0) / len) * w
    ctx.moveTo(x0 + nx, y0 + ny)
    ctx.lineTo(x1 + nx, y1 + ny)
    ctx.lineTo(x1 - nx, y1 - ny)
    ctx.lineTo(x0 - nx, y0 - ny)
    ctx.closePath()
}

/** A four-point glint at (x, y), s from the middle to a tip. */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.moveTo(x, y - s)
    ctx.quadraticCurveTo(x, y, x + s, y)
    ctx.quadraticCurveTo(x, y, x, y + s)
    ctx.quadraticCurveTo(x, y, x - s, y)
    ctx.quadraticCurveTo(x, y, x, y - s)
    ctx.closePath()
}

/**
 * A motif at (cx, cy) on a floor texture (local u/v, see Painter.top), drawn
 * upright on screen as a decal lying on the floor: the iso map is undone
 * around its centre, then squashed a little so it still reads as flat.
 */
function uprightMotif(ctx: CanvasRenderingContext2D, motif: Motif, cx: number, cy: number, r: number) {
    ctx.save()
    ctx.translate(cx, cy)
    // Inverse of the top face's (u - v, (u + v) / 2): screen x/y in local units.
    ctx.transform(0.5, -0.5, 1, 1, 0, 0)
    ctx.scale(1.15, 0.78)
    motifPath(ctx, motif, 0, 0, r)
    ctx.restore()
}

/** A skin's motif on the floor: a big emblem (in the middle, or where EMBLEMS puts it) and small ones strewn across the tiles. */
function motifs(ctx: CanvasRenderingContext2D, w: number, h: number, style: SkinStyle, motif: Motif, place?: { x: number, y: number, r: number }) {
    const W = w * 32
    const H = h * 32
    ctx.fillStyle = rgba(style.pattern, style.kind === 'wood' ? 0.16 : 0.2)
    for (let i = 0; i < w; i++) {
        for (let j = 0; j < h; j++) {
            if ((i * 2 + j) % 5) continue
            uprightMotif(ctx, motif, i * 32 + 16, j * 32 + 16, 8)
            ctx.fill()
        }
    }
    // The emblem's spot: the middle, unless the zone's furniture covers it there (layout EMBLEMS).
    const r = place ? place.r * 32 : Math.min(W, H) * 0.2
    const cx = place ? place.x * 32 : W / 2
    const cy = place ? place.y * 32 : H / 2
    const rich = !!style.finish
    if (rich) {
        // The dear skins' medallion: a soft halo, a ring of studs and a fine inner ring.
        const halo = ctx.createRadialGradient(cx, cy, r * 1.3, cx, cy, r * 2.1)
        halo.addColorStop(0, rgba(style.pattern, 0.3))
        halo.addColorStop(1, rgba(style.pattern, 0))
        ctx.fillStyle = halo
        ctx.fillRect(cx - r * 2.1, cy - r * 2.1, r * 4.2, r * 4.2)
    }
    ctx.fillStyle = rgba(style.medal ?? darken(style.floor, 0.3), rich ? 0.92 : 0.55)
    ctx.beginPath()
    ctx.arc(cx, cy, r * 1.35, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = rgba(style.pattern, rich ? 1 : 0.8)
    ctx.lineWidth = rich ? 2.6 : 2
    ctx.stroke()
    if (rich) {
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(cx, cy, r * 1.62, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = rgba(lighten(style.pattern, 0.3), 0.5)
        ctx.beginPath()
        ctx.arc(cx, cy, r * 1.16, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = style.pattern
        for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2
            ctx.beginPath()
            ctx.arc(cx + Math.cos(a) * r * 1.49, cy + Math.sin(a) * r * 1.49, k % 2 ? 1.3 : 2, 0, Math.PI * 2)
            ctx.fill()
        }
    }
    // The emblem: a soft drop shadow, the motif in the skin's colour, a lit top edge.
    ctx.save()
    ctx.translate(1.5, 1.5)
    ctx.fillStyle = rgba(darken(style.medal ?? style.floor, 0.5), 0.45)
    uprightMotif(ctx, motif, cx, cy, r)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = rgba(style.emblem ?? style.pattern, rich ? 0.96 : 0.8)
    uprightMotif(ctx, motif, cx, cy, r)
    ctx.fill()
    ctx.strokeStyle = rgba(lighten(style.emblem ?? style.pattern, 0.35), 0.55)
    ctx.lineWidth = 1
    ctx.stroke()
}

/** A zone's floor: pattern by style (its skin) and decor, fogged when not owned. */
export function drawZoneFloor(p: Painter, zone: ZoneId, look: ZoneLook, decor: number, name: string, skin: SkinId = 'classic') {
    const { ctx } = p
    const rect = ZONE_RECTS[zone]
    // A skin only shows on an owned zone; the blueprint of one for sale stays the zone's own.
    const style = look === 'owned' ? skinStyle(zone, skin) : skinStyle(zone)
    const owned = look === 'owned'
    const W = rect.w * 32
    const H = rect.h * 32
    if (owned) slabSides(p, rect)
    p.top(rect.x, rect.y, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, H)
    ctx.clip()
    if (owned) {
        if (style.finish) {
            finishFloor(ctx, rect.w, rect.h, style, decor, hashString(zone))
        } else if (style.kind === 'wood' && zone === 'rooftop') {
            decking(ctx, rect.w, rect.h, style, hashString(zone))
        } else if (style.kind === 'wood') {
            woodFloor(ctx, rect.w, rect.h, style, hashString(zone), decor)
            if (decor >= 2 && decor < 5) rug(ctx, 3 * 32 + 4, 1.2 * 32, 2 * 32 - 8, 4.6 * 32, style, decor)
        } else if (style.kind === 'marble') {
            marble(ctx, rect.w, rect.h, style, decor, hashString(zone))
        } else {
            carpet(ctx, rect.w, rect.h, style, decor)
        }
        if (zone === 'rooftop') terraceEdge(ctx, W, H, style, hashString(zone))
        if (style.motif !== 'none') motifs(ctx, rect.w, rect.h, style, style.motif, EMBLEMS[zone])
        // Faint tile grid for click-to-walk.
        ctx.strokeStyle = 'rgba(30, 10, 40, 0.07)'
        ctx.lineWidth = 0.8
        for (let i = 1; i < rect.w; i++) {
            ctx.beginPath()
            ctx.moveTo(i * 32, 0)
            ctx.lineTo(i * 32, H)
            ctx.stroke()
        }
        for (let j = 1; j < rect.h; j++) {
            ctx.beginPath()
            ctx.moveTo(0, j * 32)
            ctx.lineTo(W, j * 32)
            ctx.stroke()
        }
        // A soft sheen toward the middle.
        const sheen = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.7)
        sheen.addColorStop(0, 'rgba(255, 236, 200, 0.2)')
        sheen.addColorStop(1, 'rgba(255, 240, 210, 0)')
        ctx.fillStyle = sheen
        ctx.fillRect(0, 0, W, H)
    } else {
        // A zone for sale: a soft, dusky floor that fades out away from the doorway side.
        ctx.globalAlpha = 0.85
        ctx.fillStyle = look === 'locked' ? PAL.fogAlt : PAL.fog
        ctx.fillRect(0, 0, W, H)
        // The zone's own checkered tiles, dimmed: a blueprint of what's to come.
        for (let i = 0; i < rect.w; i++) {
            for (let j = 0; j < rect.h; j++) {
                ctx.fillStyle = rgba(desaturate((i + j) % 2 ? style.floor : style.floorAlt, 0.45), (i + j) % 2 ? 0.2 : 0.3)
                ctx.fillRect(i * 32, j * 32, 32, 32)
            }
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
        ctx.lineWidth = 0.8
        for (let i = 1; i < rect.w; i++) {
            ctx.beginPath()
            ctx.moveTo(i * 32, 0)
            ctx.lineTo(i * 32, H)
            ctx.stroke()
        }
        for (let j = 1; j < rect.h; j++) {
            ctx.beginPath()
            ctx.moveTo(0, j * 32)
            ctx.lineTo(W, j * 32)
            ctx.stroke()
        }
        if (look === 'locked') {
            ctx.setLineDash([8, 7])
            ctx.strokeStyle = 'rgba(255, 240, 220, 0.22)'
            ctx.lineWidth = 1.8
            ctx.strokeRect(7, 7, W - 14, H - 14)
            ctx.setLineDash([])
        }
        if (look === 'available') {
            ctx.setLineDash([10, 7])
            ctx.strokeStyle = rgba(PAL.gold, 0.6)
            ctx.lineWidth = 2.2
            ctx.strokeRect(7, 7, W - 14, H - 14)
            ctx.setLineDash([])
        }
        if (look === 'building') {
            ctx.lineWidth = 6
            for (let k = 0; k < (W + H) / 8; k++) {
                ctx.strokeStyle = k % 2 ? 'rgba(255, 210, 63, 0.55)' : 'rgba(42, 27, 48, 0.55)'
                ctx.beginPath()
                ctx.moveTo(k * 8, 0)
                ctx.lineTo(k * 8, 6)
                ctx.stroke()
            }
            ctx.strokeStyle = 'rgba(255, 210, 63, 0.45)'
            ctx.lineWidth = 2
            ctx.setLineDash([12, 8])
            ctx.strokeRect(7, 7, W - 14, H - 14)
            ctx.setLineDash([])
        }
        // The zone's name painted on the floor.
        const size = Math.min(26, (Math.min(W, H) / 4.2))
        ctx.font = `${size}px "Lilita One", system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = look === 'locked' ? 'rgba(255, 240, 220, 0.16)' : 'rgba(255, 233, 166, 0.28)'
        ctx.fillText(name.toUpperCase(), W / 2, H / 2, W - 24)
    }
    ctx.restore()
    if (!owned) {
        p.reset()
        return
    }
    // The walls' soft shadow on the floor, and a tight dark line where they meet it (a balustrade casts less).
    for (const [reach, dark] of zone === 'rooftop' ? [[14, 0.22], [5, 0.25]] as const : [[34, 0.34], [9, 0.36]] as const) {
        for (const along of [true, false]) {
            const g = along ? ctx.createLinearGradient(0, 0, 0, reach) : ctx.createLinearGradient(0, 0, reach, 0)
            g.addColorStop(0, `rgba(25, 10, 35, ${dark})`)
            g.addColorStop(0.4, `rgba(25, 10, 35, ${dark * 0.42})`)
            g.addColorStop(1, 'rgba(25, 10, 35, 0)')
            ctx.fillStyle = g
            ctx.fillRect(0, 0, along ? W : reach, along ? reach : H)
        }
    }
    p.reset()
}

/** The entrance porch: a landing level with the floor and two steps down to the street, under a red carpet. */
export function drawPorch(p: Painter, tiles: { x: number, y: number }[]) {
    const x = Math.min(...tiles.map(t => t.x))
    const y = tiles[0]!.y
    // The model's street is z = 0, the casino's floor SLAB above it.
    drawSprite(p, 'rooms/porch', x, y, -SLAB)
}

/** The soft shadow under every visible zone, on the backdrop. */
export function drawBuildingShadow(p: Painter, rects: Rect[], owned: ReadonlySet<ZoneId>) {
    const { ctx } = p
    ctx.save()
    p.reset()
    const off = 6000
    // Shadow settings are in canvas pixels (not scaled by the transform).
    ctx.shadowBlur = 20 * p.res
    ctx.shadowOffsetX = off * p.res
    ctx.shadowOffsetY = 18 * p.res
    for (const pass of [true, false]) {
        ctx.shadowColor = pass ? 'rgba(5, 2, 12, 0.7)' : 'rgba(5, 2, 12, 0.3)'
        ctx.beginPath()
        for (const id of Object.keys(ZONE_RECTS) as ZoneId[]) {
            const r = ZONE_RECTS[id]
            if (!rects.includes(r) || owned.has(id) !== pass) continue
            const pts: [number, number][] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]
            pts.forEach(([gx, gy], i) => {
                const [x, y] = p.pt(gx, gy, -SLAB)
                if (i === 0) ctx.moveTo(x - off, y)
                else ctx.lineTo(x - off, y)
            })
            ctx.closePath()
        }
        ctx.fillStyle = '#000'
        ctx.fill()
    }
    ctx.restore()
}

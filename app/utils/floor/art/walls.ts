import type { SkinId } from '#shared/cosmetics'
import type { ZoneId } from '#shared/tycoon'
import { INK, Painter, artRng, darken, lighten, project, rgba } from '../iso'
import { crystal, glint, motifPath } from './floor'
import { PAL, skinStyle, type SkinStyle } from './palette'
import { drawRail, railBulbs } from './props'
import { drawSprite, spriteReady } from './sprites'

/**
 * Walls, one texture per kind of tile-long segment so they depth-sort with
 * the characters walking past. A segment is painted flat in the skin's
 * colours and paper, then a rendered clay wall (art/blender/rooms_walls.py)
 * is laid over it: panels, mouldings, cornice and their shadows in any
 * colour. Windows, sconces and pictures are rendered pieces hung on top.
 * The Rooftop has a glass balustrade with string lights instead.
 */

export const WALL_TALL = 82
export const WALL_LOW = 18
export const WALL_T = 0.16
/** Gilded mouldings: a deeper gold than PAL.gold, whose broad light faces read as butter. */
const GILT = '#e3a93d'
/** The cap on top of every wall. */
const CAP = 4

export type WallVariant = 'plain' | 'art' | 'window' | 'sconce'

/** Pictures there are to hang (rooms_walls.py picture()). */
const PICTURES = 6

export interface WallLook {
    zone: ZoneId
    tall: boolean
    decor: number
    variant: WallVariant
    /** Which picture hangs there (variant 'art'). */
    picture?: number
    /** An open-air edge: a balustrade; its place under the string lights (0-3), or -1 for one without them. */
    rail?: number
    /** The zone's skin. */
    skin?: SkinId
}

export function wallKey(axis: 'x' | 'y', look: WallLook): string {
    const skin = look.skin && look.skin !== 'classic' ? `:${look.skin}` : ''
    if (look.rail !== undefined) return `wall:${axis}:rail:${look.rail}:${look.variant === 'art' ? 1 : 0}`
    return `wall:${axis}:${look.zone}:${look.tall ? 1 : 0}:${look.decor}:${look.variant}${look.variant === 'art' ? (look.picture ?? 0) % PICTURES : ''}${skin}`
}

export function wallHeight(tall: boolean): number {
    return tall ? WALL_TALL + 6 : WALL_LOW + 6
}

function wallColors(look: WallLook): { base: string, trim: string, style: SkinStyle } {
    const style = skinStyle(look.zone, look.skin)
    // Decor 3 gilds the trim, except on the premium skins (theirs is part of the theme).
    return { base: style.wall, trim: look.decor >= 3 && !style.finish ? GILT : style.trim, style }
}

/** Where a sconce's light sits on a wall segment (local px). */
export function sconceLight(axis: 'x' | 'y'): { x: number, y: number } {
    return axis === 'y' ? project(0.5, 0.1, 55) : project(0.1, 0.5, 55)
}

/** The string lights over a stretch of balustrade (local px). */
export function wallBulbs(axis: 'x' | 'y', look: WallLook): { x: number, y: number }[] {
    return look.rail === undefined || look.rail < 0 ? [] : railBulbs(axis, look.rail)
}

/** A skin's echo on a tall wall: its motif above the wainscot, plus a pattern of its own. */
function wallMotif(ctx: CanvasRenderingContext2D, style: SkinStyle, base: string, trim: string, H: number, plain: boolean, seed: number) {
    const motif = style.motif
    if (style.finish) {
        wallFinish(ctx, style, base, trim, H, plain, seed)
        return
    }
    if (motif === 'fan' || motif === 'crown') {
        // Pinstripes (deco) or damask dots (royal).
        ctx.fillStyle = rgba(trim, 0.28)
        if (motif === 'fan') for (let u = 3; u < 32; u += 6) ctx.fillRect(u, 5, 0.9, H - 36)
        else for (let u = 4; u < 32; u += 8) for (let v = 12; v < H - 34; v += 10) ctx.fillRect(u + ((v / 10) % 2) * 4 - 1, v - 1, 2, 2)
    } else if (motif === 'horseshoe') {
        // Planks.
        ctx.strokeStyle = rgba(darken(base, 0.35), 0.45)
        ctx.lineWidth = 0.8
        for (let u = 8; u < 32; u += 8) {
            ctx.beginPath()
            ctx.moveTo(u, 3)
            ctx.lineTo(u, H - 6)
            ctx.stroke()
        }
    } else if (motif === 'moon') {
        ctx.fillStyle = rgba('#ffffff', 0.5)
        for (const [u, v] of [[5, 12], [22, 18], [13, 30], [27, 40], [8, 46]] as const) if (v < H - 32) ctx.fillRect(u, v, 1.2, 1.2)
    } else if (motif === 'palm') {
        ctx.fillStyle = rgba(lighten(base, 0.3), 0.3)
        for (let u = 0; u < 32; u += 10) {
            ctx.beginPath()
            ctx.ellipse(u + 5, 14, 5, 1.6, -0.5, 0, Math.PI * 2)
            ctx.ellipse(u + 5, 26, 5, 1.6, 0.5, 0, Math.PI * 2)
            ctx.fill()
        }
    }
}

/**
 * The premium skins' walls: ice (a frosted glow, crystals and icicles), gold
 * (a harlequin of gold lines under a row of marquee bulbs), jade (gold panels
 * under a fret border) and space (nebula and stars). A plain segment (no
 * picture, window or sconce) also carries the skin's emblem.
 */
function wallFinish(ctx: CanvasRenderingContext2D, style: SkinStyle, base: string, trim: string, H: number, plain: boolean, seed: number) {
    const rng = artRng(seed)
    const top = 5
    const bottom = H - 34
    const emblem = (color: string, alpha: number) => {
        if (!plain) return
        ctx.fillStyle = rgba(darken(base, 0.5), 0.5)
        motifPath(ctx, style.motif, 16.6, 29.6, 8)
        ctx.fill()
        ctx.fillStyle = rgba(color, alpha)
        motifPath(ctx, style.motif, 16, 29, 8)
        ctx.fill()
    }
    if (style.finish === 'ice') {
        const frost = ctx.createLinearGradient(0, 0, 0, H)
        frost.addColorStop(0, 'rgba(255, 255, 255, 0.4)')
        frost.addColorStop(0.55, 'rgba(255, 255, 255, 0.05)')
        frost.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = frost
        ctx.fillRect(0, 0, 32, H)
        ctx.strokeStyle = rgba('#ffffff', 0.55)
        ctx.lineWidth = 0.7
        for (let k = 0; k < 4; k++) crystal(ctx, 3 + rng() * 26, top + 10 + rng() * (bottom - top - 10), 1.8 + rng() * 2.2)
        emblem('#f4fbff', 0.85)
        // Icicles under the crown.
        ctx.fillStyle = rgba(trim, 0.92)
        ctx.beginPath()
        for (let u = 0; u < 32; u += 4) {
            const len = 3 + rng() * 7
            ctx.moveTo(u, 3)
            ctx.lineTo(u + 4, 3)
            ctx.lineTo(u + 1.6 + rng() * 0.8, 3 + len)
            ctx.closePath()
        }
        ctx.fill()
        return
    }
    if (style.finish === 'gold') {
        // Harlequin: gold diagonals with studs where they cross.
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, 12, 32, bottom - 12)
        ctx.clip()
        ctx.strokeStyle = rgba(trim, 0.32)
        ctx.lineWidth = 0.8
        ctx.beginPath()
        for (let k = -6; k < 6; k++) {
            ctx.moveTo(k * 16, 12)
            ctx.lineTo(k * 16 + H, 12 + H * 2)
            ctx.moveTo(32 - k * 16, 12)
            ctx.lineTo(32 - k * 16 - H, 12 + H * 2)
        }
        ctx.stroke()
        ctx.fillStyle = rgba(trim, 0.75)
        for (let v = 12; v < bottom + 16; v += 16) {
            for (const u of [0, 16, 32]) ctx.fillRect(u - 1, v - 1, 2, 2)
            for (const u of [8, 24]) ctx.fillRect(u - 1, v + 7, 2, 2)
        }
        ctx.restore()
        emblem(PAL.goldLight, 0.9)
        // A gold rule and a row of marquee bulbs under the crown.
        ctx.fillStyle = trim
        ctx.fillRect(0, 11, 32, 1.2)
        for (const u of [4, 12, 20, 28]) {
            const glow = ctx.createRadialGradient(u, 7, 0, u, 7, 4.5)
            glow.addColorStop(0, 'rgba(255, 236, 160, 0.7)')
            glow.addColorStop(1, 'rgba(255, 236, 160, 0)')
            ctx.fillStyle = glow
            ctx.fillRect(u - 4.5, 2.5, 9, 9)
            ctx.fillStyle = '#fff3c4'
            ctx.beginPath()
            ctx.arc(u, 7, 1.6, 0, Math.PI * 2)
            ctx.fill()
        }
        return
    }
    if (style.finish === 'jade') {
        // Gold-framed panels under a fret border.
        ctx.strokeStyle = rgba(trim, 0.6)
        ctx.lineWidth = 1
        ctx.strokeRect(3.5, 14.5, 25, bottom - 14)
        ctx.strokeStyle = rgba(trim, 0.25)
        ctx.strokeRect(6, 17, 20, bottom - 19)
        ctx.strokeStyle = rgba(trim, 0.85)
        ctx.lineWidth = 0.9
        ctx.beginPath()
        for (let u = 0; u < 32; u += 8) {
            ctx.moveTo(u, 11)
            ctx.lineTo(u, 6)
            ctx.lineTo(u + 6, 6)
            ctx.lineTo(u + 6, 9)
            ctx.lineTo(u + 3, 9)
            ctx.lineTo(u + 3, 11)
            ctx.lineTo(u + 8, 11)
        }
        ctx.stroke()
        emblem(PAL.gold, 0.85)
        return
    }
    // Space.
    const cloud = ctx.createRadialGradient(6 + rng() * 20, 16 + rng() * 20, 0, 16, 26, 30)
    cloud.addColorStop(0, rgba(rng() < 0.5 ? '#b04ad8' : '#3f8fe0', 0.35))
    cloud.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = cloud
    ctx.fillRect(0, 0, 32, bottom)
    for (let k = 0; k < 16; k++) {
        ctx.fillStyle = rgba('#ffffff', 0.35 + rng() * 0.6)
        ctx.beginPath()
        ctx.arc(rng() * 32, top + rng() * (bottom - top), 0.4 + rng() * 0.7, 0, Math.PI * 2)
        ctx.fill()
    }
    emblem(style.emblem ?? style.pattern, 0.85)
    for (let k = 0; k < 2; k++) glint(ctx, 3 + rng() * 26, top + 4 + rng() * (bottom - top - 8), 1.8 + rng() * 1.6, '#cfe0ff', 0.9)
}

/** The flat colours of a tall wall's face, in face px (u along the wall, v down from the top). */
function tallFace(ctx: CanvasRenderingContext2D, look: WallLook, seed: number) {
    const { base, trim, style } = wallColors(look)
    const H = WALL_TALL
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, darken(base, 0.1))
    g.addColorStop(0.35, base)
    g.addColorStop(1, darken(base, 0.08))
    ctx.fillStyle = g
    ctx.fillRect(-3, -14, 38, H + 20)
    if (look.decor >= 2) {
        // Wallpaper: a woven stripe.
        for (let u = 0; u < 32; u += 8) {
            ctx.fillStyle = rgba(lighten(base, 0.25), 0.2)
            ctx.fillRect(u, 6, 4, H - 36)
            ctx.fillStyle = rgba(trim, 0.16)
            ctx.fillRect(u + 5.6, 6, 0.8, H - 36)
        }
    }
    if (look.decor >= 4) {
        // Little gold lozenges between the stripes.
        ctx.fillStyle = rgba(trim, 0.5)
        for (let u = 2; u < 32; u += 8) {
            for (let v = 14; v < H - 34; v += 10) {
                const y = v + ((u - 2) / 8 % 2) * 5
                ctx.beginPath()
                ctx.moveTo(u, y - 2)
                ctx.lineTo(u + 1.3, y)
                ctx.lineTo(u, y + 2)
                ctx.lineTo(u - 1.3, y)
                ctx.fill()
            }
        }
    }
    if (style.motif !== 'none') wallMotif(ctx, style, base, trim, H, look.variant === 'plain', seed)
    if (look.decor >= 1) {
        // Wainscot, its rail and the picture rail.
        const wood = ctx.createLinearGradient(0, H - 30, 0, H)
        wood.addColorStop(0, darken(base, 0.24))
        wood.addColorStop(1, darken(base, 0.36))
        ctx.fillStyle = wood
        ctx.fillRect(-3, H - 30.4, 38, 34)
        ctx.fillStyle = trim
        ctx.fillRect(-3, H - 32.6, 38, 3.8)
        ctx.fillStyle = rgba(trim, 0.75)
        ctx.fillRect(-3, H - 69.6, 38, 1.7)
    }
    // Skirting board.
    ctx.fillStyle = look.decor >= 3 ? darken(trim, 0.42) : darken(base, 0.46)
    ctx.fillRect(-3, H - 6.8, 38, 14)
    // Cornice and cap.
    ctx.fillStyle = trim
    ctx.fillRect(-3, -14, 38, 22.4)
    if (look.variant === 'sconce') {
        // Its light on the wall.
        const l = ctx.createRadialGradient(16, H - 57, 2, 16, H - 54, 26)
        l.addColorStop(0, 'rgba(255, 226, 150, 0.75)')
        l.addColorStop(0.45, 'rgba(255, 206, 120, 0.3)')
        l.addColorStop(1, 'rgba(255, 200, 110, 0)')
        ctx.globalCompositeOperation = 'screen'
        ctx.fillStyle = l
        ctx.fillRect(-3, 6, 38, H)
        ctx.globalCompositeOperation = 'source-over'
    }
}

function lowFace(ctx: CanvasRenderingContext2D, look: WallLook) {
    const { base } = wallColors(look)
    const H = WALL_LOW
    ctx.fillStyle = darken(base, 0.05)
    ctx.fillRect(-3, -14, 38, H + 20)
    ctx.fillStyle = darken(base, 0.4)
    ctx.fillRect(-3, H - 3.4, 38, 10)
    ctx.fillStyle = look.decor >= 3 ? GILT : PAL.woodLight
    ctx.fillRect(-3, -14, 38, 16.4)
}

/** One line along the segment at (offset across it, height), in ink. */
function line(p: Painter, axis: 'x' | 'y', off: number, z: number, width: number, alpha: number) {
    const { ctx } = p
    const [x0, y0] = axis === 'y' ? p.pt(0, off, z) : p.pt(off, 0, z)
    const [x1, y1] = axis === 'y' ? p.pt(1, off, z) : p.pt(off, 1, z)
    ctx.strokeStyle = rgba(INK, alpha)
    ctx.lineWidth = width
    ctx.lineCap = 'butt'
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
}

/**
 * Clip to this segment: from its start to its end, cut along the same line
 * at both ends so neighbours join without a seam.
 */
function clipSegment(p: Painter, axis: 'x' | 'y', top: number) {
    const { ctx } = p
    const end = (t: number, grow: number): [number, number][] => {
        const at = (off: number, z: number) => axis === 'y' ? p.pt(t, off, z) : p.pt(off, t, z)
        const pts = [at(0, -12), at(0, top), at(-0.4, top + 1), at(-0.4, top + 30)] as [number, number][]
        return pts.map(([x, y]) => [x + grow, y])
    }
    const dir = axis === 'y' ? 1 : -1
    const a = end(0, 0)
    const b = end(1, 1.2 * dir).reverse()
    ctx.beginPath()
    ;[...a, ...b].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.clip()
}

/** Paint with `paint`, lay the clay sprite over it, keep its silhouette, and put the result on `p`. */
function modelled(p: Painter, key: string, gx: number, gy: number, paint: (lp: Painter) => void) {
    if (!spriteReady(key)) return
    const layer = document.createElement('canvas')
    layer.width = p.ctx.canvas.width
    layer.height = p.ctx.canvas.height
    const ctx = layer.getContext('2d')
    if (!ctx) return
    const lp = new Painter(ctx, p.ox, p.oy, p.res)
    paint(lp)
    ctx.globalCompositeOperation = 'hard-light'
    drawSprite(lp, key, gx, gy)
    ctx.globalCompositeOperation = 'destination-in'
    drawSprite(lp, key, gx, gy)
    p.ctx.save()
    p.ctx.setTransform(1, 0, 0, 1, 0, 0)
    p.ctx.drawImage(layer, 0, 0)
    p.ctx.restore()
    p.reset()
}

/**
 * One wall segment. Axis 'y': along gx on the line gy = 0, from gx 0 to 1,
 * thickness behind (gy < 0). Axis 'x': along gy on gx = 0, from gy 0 to 1.
 */
export function drawWall(p: Painter, axis: 'x' | 'y', look: WallLook, seed: number) {
    const { ctx } = p
    if (look.rail !== undefined) {
        drawRail(p, axis, look.rail, look.variant === 'art' ? PAL.cream : null)
        return
    }
    const H = look.tall ? WALL_TALL : WALL_LOW
    const [gx, gy] = axis === 'y' ? [0, -0.5] : [-0.5, 0]
    ctx.save()
    p.reset()
    clipSegment(p, axis, H + CAP)
    modelled(p, look.tall ? `rooms/wall-${axis}-${look.decor >= 1 ? 'panels' : 'plain'}` : `rooms/low-${axis}`, gx, gy, (lp) => {
        if (axis === 'y') lp.faceY(0, 0, H)
        else lp.faceX(0, 1, H)
        if (look.tall) tallFace(lp.ctx, look, seed)
        else lowFace(lp.ctx, look)
        lp.reset()
    })
    // Ink where the wall meets the sky and the floor, thin under the cap.
    line(p, axis, -WALL_T - 0.03, H + CAP, 1.7, 1)
    line(p, axis, look.tall ? 0.1 : 0.05, H, 0.8, 0.55)
    line(p, axis, 0.045, 0, 1.2, 0.85)
    ctx.restore()
    if (!look.tall) return
    if (look.variant === 'window') drawSprite(p, `rooms/window-${axis}`, gx, gy)
    else if (look.variant === 'sconce') drawSprite(p, `rooms/sconce-${axis}`, gx, gy)
    else if (look.variant === 'art') drawSprite(p, `rooms/art-${axis}-${(look.picture ?? 0) % PICTURES}`, gx, gy)
}

/** A pillar where walls meet or end. Centred on the vertex. */
export function drawPillar(p: Painter, look: WallLook) {
    if (look.rail !== undefined) {
        drawSprite(p, 'rooms/rail-post', -0.5, -0.5)
        return
    }
    const { base, trim } = wallColors(look)
    const H = (look.tall ? WALL_TALL : WALL_LOW) + 6
    const cap = look.tall ? trim : look.decor >= 3 ? GILT : PAL.woodLight
    modelled(p, look.tall ? 'rooms/pillar-tall' : 'rooms/pillar-low', -0.5, -0.5, (lp) => {
        const { ctx } = lp
        const [, foot] = lp.pt(0, 0, 0)
        ctx.fillStyle = darken(base, 0.08)
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
        ctx.fillStyle = cap
        ctx.fillRect(0, 0, ctx.canvas.width, foot - H + 2.4)
        // The shaded side.
        ctx.fillStyle = 'rgba(25, 10, 35, 0.14)'
        const [mid] = lp.pt(0, 0, 0)
        ctx.fillRect(mid, foot - H + 2, ctx.canvas.width, ctx.canvas.height)
    })
    // A clean outline round shaft and capital.
    const a = -0.16
    p.outlineHull([[a, a], [a + 0.18, a], [a + 0.18, a + 0.18], [a, a + 0.18]], 0, H, 1.1, rgba(INK, 0.8))
    p.outlineHull([[a - 0.045, a - 0.045], [a + 0.225, a - 0.045], [a + 0.225, a + 0.225], [a - 0.045, a + 0.225]], H, 4, 1.4)
    if (look.tall) return
    // A ball finial on the low ones.
    const [x, y] = p.pt(-0.07, -0.07, H + 7.4)
    const { ctx } = p
    const g = ctx.createRadialGradient(x - 1.4, y - 1.6, 0.4, x, y, 4.4)
    g.addColorStop(0, lighten(cap, 0.75))
    g.addColorStop(0.45, cap)
    g.addColorStop(1, darken(cap, 0.45))
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(x, y, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, 3.9, 0, Math.PI * 2)
    ctx.fill()
}

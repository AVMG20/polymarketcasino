import { INK, Painter, circlePoly, project, rgba, roundRect, roundRectPoly, type Pt } from '../iso'
import { ARCHITECT_LOOK, CASHIER_LOOK, drawFigure } from './characters'
import { drawSprite, spriteMeta } from './sprites'

/**
 * The room fixtures: the cashier cage, the architect's desk, signs,
 * scaffolding, lamps and ropes. They are rendered models (art/blender/rooms.py,
 * public/floor/rooms/); this file adds shadows, the figures that stand
 * inside them, lettering and tints, and says where their lights and moving
 * parts sit. Points are in the models' own coordinates (tiles and px).
 */

/** Draw a sprite in a colour: the model is white, the colour multiplies it. */
function drawTinted(p: Painter, key: string, color: string, gx = 0, gy = 0, z = 0) {
    const layer = document.createElement('canvas')
    layer.width = p.ctx.canvas.width
    layer.height = p.ctx.canvas.height
    const ctx = layer.getContext('2d')
    if (!ctx) return
    const lp = new Painter(ctx, p.ox, p.oy, p.res)
    if (!drawSprite(lp, key, gx, gy, z)) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, layer.width, layer.height)
    ctx.globalCompositeOperation = 'destination-in'
    drawSprite(lp, key, gx, gy, z)
    p.ctx.setTransform(1, 0, 0, 1, 0, 0)
    p.ctx.drawImage(layer, 0, 0)
    p.reset()
}

/** A painter on a plain canvas (the engine scaled it already), its grid origin at (ox, oy). */
function painterOn(ctx: CanvasRenderingContext2D, ox: number, oy: number): Painter {
    return new Painter(ctx, ox, oy, ctx.getTransform().a || 1)
}

// ── cashier cage (2×2) ─────────────────────────────────────────────────────

/** Where the coin pile sits on the counter (local px), and the label anchor. */
export const CAGE_PILE = project(1.0, 1.62, 30)
export const CAGE_TOP = project(1.0, 1.0, 98)

/** What the cage's art lights up: bulbs that twinkle, gems and a neon sign that glow (local px from the cage's origin). */
export interface CageLights {
    bulbs: Pt[]
    gems: Pt[]
    /** The neon sign's centre (top level), or null. */
    neon: Pt | null
}

/** The bulbs the model carries (cage_bulbs in art/blender/rooms.py). */
function cageLights(level: number): CageLights {
    const bulbs: Pt[] = []
    if (level >= 2) {
        const n = level >= 3 ? 9 : 7
        for (let i = 0; i < n; i++) bulbs.push(project(0.24 + (i * 1.52) / (n - 1), 1.46, 96))
    }
    if (level >= 4) {
        for (const gx of [0.22, 1.78]) for (const z of [82, 89]) bulbs.push(project(gx, 1.46, z))
        for (let i = 0; i < 9; i++) bulbs.push(project(0.1 + i * 0.225, 1.52, 73))
        for (let i = 1; i < 6; i++) bulbs.push(project(2.01, 1.5 - i * 0.25, 73))
    }
    return {
        bulbs,
        gems: level >= 4 ? [project(0.14, 1.36, level >= 5 ? 88 : 86), project(1.86, 1.36, level >= 5 ? 88 : 86)] : [],
        neon: level >= 5 ? project(1, 1.47, 87) : null
    }
}

/**
 * The cashier cage, richer with each Cashier Cage level (0-5): a plank booth
 * under a striped awning; a polished one with a red sign and a banker's
 * lamp; burgundy walls, brass and marquee bulbs; a marble counter, velvet
 * drapes, gold bars and a vault door; an emerald room with rubies; then
 * black lacquer and gold, a neon sign and two diamonds. The cashier stands
 * between the booth and its counter. The footprint never changes.
 */
export function drawCage(p: Painter, level: number): CageLights {
    const lv = Math.max(0, Math.min(5, Math.floor(level)))
    p.shadow([[0, 0], [2, 0], [2, 2], [0, 2]], 8, 0.4)
    drawSprite(p, `rooms/cage-${lv}-back`)
    const [cx, cy] = p.pt(0.66, 1.02, 1)
    p.reset()
    drawFigure(p.ctx, cx, cy, CASHIER_LOOK, 'front', 0, 0)
    drawSprite(p, `rooms/cage-${lv}`)
    return cageLights(lv)
}

// ── architect's desk (2×1) ─────────────────────────────────────────────────

export const DESK_TOP = project(1.0, 0.5, 74)

export function drawDesk(p: Painter) {
    p.shadow([[0.05, 0.3], [1.95, 0.3], [1.95, 0.96], [0.05, 0.96]], 7, 0.36)
    const [ax, ay] = p.pt(0.95, 0.12, 0)
    p.reset()
    drawFigure(p.ctx, ax, ay, ARCHITECT_LOOK, 'front', 0, 0)
    drawSprite(p, 'rooms/desk')
}

// ── lights ─────────────────────────────────────────────────────────────────

/** Entrance lamp post (stands outside the building by the door). */
export function drawLampPost(p: Painter) {
    p.shadow(circlePoly(0.5, 0.5, 0.18, 12), 5, 0.4, 0)
    drawSprite(p, 'rooms/lamppost')
}

export const LAMP_POST_LIGHT = project(0.5, 0.5, 63)

/** A rope across a doorway to a zone not yet owned: along the doorway, just behind its line. */
export function drawDoorRope(p: Painter, axis: 'x' | 'y') {
    const [gx, gy] = axis === 'y' ? [0, -0.55] : [-0.55, 0]
    const foot: [number, number][] = axis === 'y' ? [[0.05, -0.12], [1.95, -0.12], [1.95, 0], [0.05, 0]] : [[-0.12, 0.05], [0, 0.05], [0, 1.95], [-0.12, 1.95]]
    p.shadow(foot, 4, 0.3, 0)
    drawSprite(p, `rooms/door-rope-${axis}`, gx, gy)
}

// ── signs (boards that face the camera, lettered here) ─────────────────────

function lettering(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, maxWidth: number, font = '"Lilita One"') {
    ctx.font = `${size}px ${font}, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = fill
    ctx.fillText(text, x, y, maxWidth)
}

/** "Build here" sign for an empty plot: a board in the game's colour with a hammer and a plus. */
export const BUILD_SIGN = { width: 60, height: 76, ox: 30, oy: 64 }

function signShadow(p: Painter, r: number) {
    p.shadow(circlePoly(0, 0, r, 14), 5, 0.36, 0)
}

export function drawBuildSign(ctx: CanvasRenderingContext2D, accent: string) {
    const p = painterOn(ctx, BUILD_SIGN.ox, BUILD_SIGN.oy)
    signShadow(p, 0.2)
    drawTinted(p, 'rooms/sign-build-board', accent, -0.5, -0.5)
    drawSprite(p, 'rooms/sign-build', -0.5, -0.5)
}

/** A padlock on a post for a plot that can't be built yet. */
export function drawLockSign(ctx: CanvasRenderingContext2D) {
    const p = painterOn(ctx, BUILD_SIGN.ox, BUILD_SIGN.oy)
    signShadow(p, 0.16)
    drawSprite(p, 'rooms/sign-lock', -0.5, -0.5)
}

/** FOR SALE sign for the next zone: a big board on two posts. */
export const SALE_SIGN = { width: 100, height: 108, ox: 50, oy: 92 }

export function drawSaleSign(ctx: CanvasRenderingContext2D, zoneName: string, building: boolean) {
    const { ox, oy } = SALE_SIGN
    const p = painterOn(ctx, ox, oy)
    p.shadow([[-0.42, 0.34], [0.34, -0.42], [0.46, -0.3], [-0.3, 0.46]], 5, 0.4, 0)
    drawSprite(p, building ? 'rooms/sign-soon' : 'rooms/sign-sale', -0.5, -0.5)
    p.reset()
    if (building) {
        lettering(ctx, 'OPENING SOON', ox, oy - 47, 12, INK, 66)
        lettering(ctx, zoneName, ox - 8, oy - 33, 10, INK, 48, '"Fredoka"')
        return
    }
    lettering(ctx, 'FOR SALE', ox, oy - 54, 15, '#ffffff', 62)
    lettering(ctx, zoneName, ox, oy - 35, 11.5, INK, 66, '"Fredoka"')
}

/** The architect's floating "build" badge over the desk. */
export const BADGE = { width: 44, height: 44, ox: 22, oy: 22 }

export function drawBuildBadge(ctx: CanvasRenderingContext2D) {
    // The model floats with its middle at z = 24 over the tile's middle.
    const p = painterOn(ctx, BADGE.ox, BADGE.oy)
    drawSprite(p, 'rooms/badge-build', -0.5, -0.5, -24)
}

// ── construction ───────────────────────────────────────────────────────────

/** Height of the scaffold frame, and of the crane's arm over it (art/blender/rooms.py). */
export const SCAFFOLD_H = 66
const CRANE_ARM = 44

/** Scaffolding round a w×h footprint with a tarp in the game's colour (the model of that size, else the nearest). */
export function drawScaffold(p: Painter, w: number, h: number, accent: string) {
    p.shadow([[0, 0], [w, 0], [w, h], [0, h]], 6, 0.25)
    const size = spriteMeta(`rooms/scaffold-${w}x${h}`) ? `${w}x${h}` : w * h >= 4 ? '2x2' : '2x1'
    drawSprite(p, `rooms/scaffold-${size}`)
    drawTinted(p, `rooms/tarp-${size}`, accent)
}

/** Where a crane's hook hangs from (local px). */
export function craneHook(w: number): Pt {
    return project(w * 0.75, 0.17, SCAFFOLD_H + CRANE_ARM)
}

/** Dashed outline of a plot on the floor. */
export function drawPlotOutline(p: Painter, w: number, h: number, color: string, alpha: number) {
    const { ctx } = p
    p.top(0, 0, 0)
    roundRect(ctx, 3, 3, w * 32 - 6, h * 32 - 6, 8)
    ctx.fillStyle = rgba(color, alpha * 0.28)
    ctx.fill()
    ctx.setLineDash([6, 5])
    ctx.lineWidth = 2
    ctx.strokeStyle = rgba(color, alpha)
    ctx.stroke()
    ctx.setLineDash([])
    p.reset()
}

// ── the Rooftop's balustrade ───────────────────────────────────────────────

/** Tiles between two poles of the string lights along the balustrade. */
export const RAIL_RUN = 4

/** One tile of the balustrade: glass under a gold rail, with its stretch of the string lights (`run` 0 has the pole). */
export function drawRail(p: Painter, axis: 'x' | 'y', run: number, planter: string | null) {
    const [gx, gy] = axis === 'y' ? [0, -0.5] : [-0.5, 0]
    if (run < 0) drawSprite(p, `rooms/rail-low-${axis}`, gx, gy)
    else drawSprite(p, `rooms/rail-${axis}-${((run % RAIL_RUN) + RAIL_RUN) % RAIL_RUN}`, gx, gy)
    if (planter) {
        p.shadow(axis === 'y' ? roundRectPoly(0.08, 0.02, 0.84, 0.22, 0.02) : roundRectPoly(0.02, 0.08, 0.22, 0.84, 0.02), 4, 0.35, 0)
        drawSprite(p, `rooms/planter-${axis}`, gx, gy)
    }
}

/** The bulbs on one stretch of the string lights, local px from the edge's origin. */
export function railBulbs(axis: 'x' | 'y', run: number): Pt[] {
    return [0, 1, 2].map((i) => {
        const t = (i + 0.5) / 3
        const k = (run + t) / RAIL_RUN
        const z = 82 - 21 * (1 - (2 * k - 1) ** 2) - 3.6
        return axis === 'y' ? project(t, -0.08, z) : project(-0.08, t, z)
    })
}

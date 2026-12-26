import { TYCOON_GAMES, type Archetype } from '#shared/tycoon'
import { ARCH_SIZE } from '#shared/floor/layout'
import { INK, type Painter, lighten, project, roundRect, type Pt } from '../iso'
import { DEALER_LOOK, DEALER_LOOK_2, drawFigure, type Look } from './characters'
import { drawSymbol, symbolCount } from './fx'
import { PAL } from './palette'
import { drawSprite, spriteImage, spriteMeta, type SpriteMeta } from './sprites'

/**
 * The machines on the floor: one rendered model per game, level and skin
 * (art/blender/machines). This file puts them on a painter with what is drawn
 * at bake time (the dealer behind the table, the lettering on the sign, the
 * reels' resting symbols) and tells the overlays in views.ts where the moving
 * parts sit. The bulbs, reel windows and signs come from the model itself,
 * through the sprite manifest; the other numbers repeat the models' own
 * (boards.py, tables.py): change both.
 */

export interface MachineOpts {
    /** The game: which rendered sprite it wears. */
    slug: string
    accent: string
    level: number
    golden: boolean
    name: string
    /** Draw the moving parts too, at rest: previews and ghosts have no overlays. */
    idle?: boolean
}

export interface MachineInfo {
    /** Bulb positions (local px) for twinkle overlays, in the order they run round the machine. */
    lights: Pt[]
    /** How tall the machine stands, px above the floor. */
    height: number
}

const HEIGHTS: Record<Archetype, readonly [number, number, number, number, number]> = {
    slot: [82, 98, 114, 116, 140],
    dice: [36, 36, 96, 104, 104],
    rocket: [68, 72, 94, 98, 100],
    wheel: [86, 86, 108, 108, 126],
    flight: [56, 56, 56, 58, 98],
    hands: [48, 48, 86, 96, 138],
    roulette: [48, 48, 86, 94, 112],
    cards: [50, 50, 86, 94, 118],
    plinko: [76, 90, 110, 110, 126],
    mines: [48, 48, 90, 100, 118],
    hilo: [82, 82, 82, 102, 126]
}

const step = (level: number) => Math.max(1, Math.min(5, Math.floor(level)))

/** Px above the floor a machine of this archetype and level reaches (for canvas size and labels). */
export function machineHeight(arch: Archetype, level: number): number {
    return HEIGHTS[arch][step(level) - 1]!
}

const local = (gx: number, gy: number, z = 0): Pt => project(gx, gy, z)

// ── what the models say (the sprite manifest) ──────────────────────────────

interface MachineMeta extends SpriteMeta {
    /** Bulbs: `x,y …`, px from the footprint's back corner. */
    lights?: string
    /** Reel windows: `x,y,cx,cy,w,h …`; (cx, cy) is one px down the leaning glass. */
    screens?: string
    /** The blank name sign: `gx,gy,z,w,h` (w in tiles, z its lower edge). */
    sign?: string
}

const machineMeta = (slug: string, level: number) => spriteMeta(`machines/${slug}-${step(level)}`) as MachineMeta | null
const numbers = (text: string | undefined): number[][] => (text ? text.split(' ').map(part => part.split(',').map(Number)) : [])

/** A slot's reel window: a matrix `(1, 0.5, cx, cy, x, y)` and the glass, w × h px in it. */
export interface SlotScreen {
    x: number
    y: number
    cx: number
    cy: number
    w: number
    h: number
}

export function slotScreens(slug: string, level: number): SlotScreen[] {
    return numbers(machineMeta(slug, level)?.screens).map(([x, y, cx, cy, w, h]) => ({ x: x!, y: y!, cx: cx!, cy: cy!, w: w!, h: h! }))
}

/** A reel symbol's scale on the glass (the art is 12 px square; the glass is foreshortened, so it is stretched to look square). */
export function reelScale(screen: SlotScreen): Pt {
    const k = (screen.w / 3 / 12) * 0.98
    return { x: k, y: k * 1.2 }
}

// ── where the moving parts sit ─────────────────────────────────────────────

export const DICE_SPOTS: Pt[] = [local(0.86, 1.2, 22), local(1.16, 1.12, 22)]
export const ROCKET_BASE = local(1, 1, 16)
/** The money wheel: its hub, and the height of a tile on its upright plane against a tile's 32 px (a circle stays round). */
export const WHEEL_CENTER = local(1, 0.6, 52)
export const UPRIGHT = 1.2247
export const WHEEL_RIM = 0.78 * 32
/** The planes circle the island: the middle of their orbit, its radius (tiles) and the ground under it. */
export const FLIGHT = { gx: 0.98, gy: 0.98, z: 46, r: 0.66, sea: 15 }
/** One piece of a sheet: cell size, the piece's origin inside it, cells to a row. */
export interface SheetCell {
    w: number
    h: number
    ox: number
    oy: number
    columns: number
}
export const DICE_CELL: SheetCell = { w: 20, h: 24, ox: 10, oy: 12, columns: 6 }
/** The plane's sheet: heading k points k/16 turn from +gx to +gy. */
export const PLANE_CELL: SheetCell = { w: 56, h: 48, ox: 28, oy: 26, columns: 8 }
export const PLANE_HEADINGS = 16
export const HANDS_GRID = { origin: local(0.3, 0.5, 18.6), cellW: 0.35 * 32, cellH: 0.3 * 32, n: 4 }
export const HANDS_GLOVES: Pt[] = [local(0.62, 1.0, 34), local(1.36, 1.2, 34)]
export const ROULETTE_CENTER = local(0.74, 1.16, 23)
export const ROULETTE_RADIUS = 0.4 * 32
/** The five by five dig, on the crate. */
export const MINES_GRID = { origin: local(0.32, 0.6, 19), cellW: 0.272 * 32, cellH: 0.22 * 32, n: 5 }
/** The giant card in its frame: face-plane origin (its top-left) and size. */
export const HILO_CARD = { origin: local(0.22 + 4 / 32, 0.34, 76), w: 17, h: 27 }
/** HIGHER and LOWER on the frame. */
export const HILO_CALLS: Pt[] = [local(0.22 + 31.5 / 32, 0.33, 71), local(0.22 + 31.5 / 32, 0.33, 53)]

/** Grid cell (i, j) of the hands table, in the top-plane matrix's local units. */
export function handsCell(i: number, j: number): Pt {
    return { x: (i + 0.5) * HANDS_GRID.cellW, y: (j + 0.5) * HANDS_GRID.cellH }
}

/** Field cell (i, j) of the mines table, in the top-plane matrix's local units. */
export function minesCell(i: number, j: number): Pt {
    return { x: (i + 0.5) * MINES_GRID.cellW, y: (j + 0.5) * MINES_GRID.cellH }
}

/** Pegfall's face: origin (top-left, face plane), size in px, rows of pegs and the way between them. */
export function plinkoBoard(level: number): { origin: Pt, w: number, h: number, rows: number, top: number, gap: number, dx: number } {
    const h = level >= 3 ? 72 : 58
    const rows = level >= 3 ? 7 : 6
    return { origin: local(0.12, 0.53, 15 + h), w: 56, h, rows, top: 9, gap: (h - 24) / rows, dx: 56 / (rows + 3) }
}

/** Stools at a live card table (every table seats five). */
export const CARD_SEATS = 5
export const STOOL_Z = 13

/** Where stool i stands (grid coords inside the footprint). Seat 0 sits on the player's right, like a real first base. */
export function cardSeat(i: number): { gx: number, gy: number } {
    const a = 0.3 + (i / (CARD_SEATS - 1)) * (Math.PI - 0.6)
    return { gx: 1.5 + Math.cos(a) * 1.42, gy: 0.42 + Math.sin(a) * 1.22 }
}

/** Dealers stand behind their table: drawn before the sprite, which hides what the table hides. */
const DEALERS: Partial<Record<Archetype, { gx: number, gy: number, from: number, look: Look }>> = {
    cards: { gx: 1.5, gy: 0.24, from: 1, look: DEALER_LOOK },
    roulette: { gx: 1.2, gy: 0.32, from: 2, look: DEALER_LOOK_2 },
    dice: { gx: 1.0, gy: 0.34, from: 2, look: DEALER_LOOK },
    mines: { gx: 0.98, gy: 0.26, from: 2, look: DEALER_LOOK_2 },
    hilo: { gx: 1.36, gy: 0.42, from: 1, look: DEALER_LOOK }
}

// ── sprites ────────────────────────────────────────────────────────────────

/** The parts views.ts animates on an archetype. */
const PARTS: Partial<Record<Archetype, readonly string[]>> = {
    rocket: ['rocket'],
    wheel: ['wheel', 'pointer'],
    flight: ['planes'],
    roulette: ['rotor'],
    dice: ['dice'],
    hands: ['glove-left', 'glove-right'],
    mines: ['gem']
}
/** An animated part's sprite, in gold when there is one. */
export function partSprite(part: string, golden: boolean): string {
    const gold = `machines/part-${part}-gold`
    return golden && spriteMeta(gold) ? gold : `machines/part-${part}`
}

const ARCH_OF = new Map(TYCOON_GAMES.map(game => [game.slug, game.archetype]))

/** The rendered sprites a machine needs at this level (await `loadSprites` on them before drawing). */
export function machineSprites(slug: string, level: number, golden: boolean): string[] {
    const arch = ARCH_OF.get(slug)
    if (!arch) return []
    return [machineSprite(slug, level, golden), ...(PARTS[arch] ?? []).map(part => partSprite(part, golden))]
}

const machineSprite = (slug: string, level: number, golden: boolean) => `machines/${slug}-${step(level)}${golden ? '-gold' : ''}`

export function drawMachine(p: Painter, arch: Archetype, o: MachineOpts): MachineInfo {
    const size = ARCH_SIZE[arch]
    const meta = machineMeta(o.slug, o.level)
    p.shadow([[0.1, 0.1], [size.w - 0.1, 0.1], [size.w - 0.1, size.h - 0.1], [0.1, size.h - 0.1]], 8, 0.4)
    const dealer = DEALERS[arch]
    if (dealer && o.level >= dealer.from) {
        const [x, y] = p.pt(dealer.gx, dealer.gy, 3)
        p.reset()
        drawFigure(p.ctx, x, y, dealer.look, 'front', 0, 0)
    }
    drawSprite(p, machineSprite(o.slug, o.level, o.golden))
    drawSignName(p, meta, arch === 'rocket' ? '100.00×' : o.name.toUpperCase(), arch === 'rocket' ? lighten(o.accent, 0.45) : PAL.goldLight, o.accent)
    if (arch === 'slot') drawRestingReels(p, o)
    if (o.idle) drawIdleParts(p, arch, o)
    return { lights: numbers(meta?.lights).map(([x, y]) => ({ x: x!, y: y! })), height: machineHeight(arch, o.level) }
}

/** Lit lettering on the model's blank sign, sized to fit it. */
function drawSignName(p: Painter, meta: MachineMeta | null, text: string, color: string, glow: string) {
    const sign = numbers(meta?.sign)[0]
    if (!sign) return
    const [gx, gy, z, w, h] = sign as [number, number, number, number, number]
    const { ctx } = p
    const room = w * 32 - 11
    const font = '"Lilita One", "Fredoka", system-ui, sans-serif'
    let size = h - 5.5
    ctx.font = `${size}px ${font}`
    size = Math.min(size, (size * room) / Math.max(1, ctx.measureText(text).width))
    p.faceY(gx, gy + 0.015, z + h)
    const x = w * 16
    const y = h / 2 + size * 0.06
    ctx.save()
    ctx.shadowColor = lighten(glow, 0.25)
    ctx.shadowBlur = 5 * p.res
    p.text(text, x, y, size, color)
    ctx.restore()
    p.text(text, x, y, size, color, { stroke: INK, strokeWidth: 2 })
    p.reset()
}

/** The symbols above and below the line, dimmed by the reel's curve; the line itself is the overlay's. */
function drawRestingReels(p: Painter, o: MachineOpts) {
    const { ctx, res } = p
    const count = symbolCount(o.slug)
    slotScreens(o.slug, o.level).forEach((sc, cabinet) => {
        const k = reelScale(sc)
        const rw = sc.w / 3
        ctx.save()
        ctx.setTransform(res, res * 0.5, res * sc.cx, res * sc.cy, res * (p.ox + sc.x), res * (p.oy + sc.y))
        for (let reel = 0; reel < 3; reel++) {
            ctx.save()
            roundRect(ctx, reel * rw + 0.3, 0, rw - 0.6, sc.h, 1.1)
            ctx.clip()
            for (const row of o.idle ? [-1, 0, 1] : [-1, 1]) {
                ctx.save()
                ctx.translate((reel + 0.5) * rw, sc.h / 2 + row * rw * 1.22)
                ctx.scale(k.x, k.y)
                ctx.translate(-6, -6)
                ctx.globalAlpha = row ? 0.8 : 1
                drawSymbol(ctx, o.slug, (cabinet * 2 + reel * 3 + row + 1) % count)
                ctx.restore()
            }
            const shade = ctx.createLinearGradient(0, 0, 0, sc.h)
            shade.addColorStop(0, 'rgba(30, 14, 44, 0.62)')
            shade.addColorStop(0.3, 'rgba(30, 14, 44, 0)')
            shade.addColorStop(0.7, 'rgba(30, 14, 44, 0)')
            shade.addColorStop(1, 'rgba(30, 14, 44, 0.62)')
            ctx.fillStyle = shade
            ctx.fillRect(reel * rw, 0, rw, sc.h)
            ctx.restore()
        }
        ctx.restore()
    })
    p.reset()
}

/** A part's picture with its origin at a point of the machine: `up` leans it on an upright face, `flat` lays it on a table. */
function drawPart(p: Painter, key: string, at: Pt, plane: 'screen' | 'up' | 'flat' = 'screen') {
    const meta = spriteMeta(key)
    const image = spriteImage(key)
    if (!meta || !image) return
    const { ctx, res } = p
    const [a, b, c, d] = plane === 'up' ? [1, 0.5, 0, UPRIGHT] : plane === 'flat' ? [1, 0.5, -1, 0.5] : [1, 0, 0, 1]
    ctx.setTransform(res * a!, res * b!, res * c!, res * d!, res * (p.ox + at.x), res * (p.oy + at.y))
    // Upright pieces are modelled in the middle of a tile: their feet are a tile's half height below its back corner.
    ctx.drawImage(image, -meta.ox, -meta.oy - (plane === 'screen' ? 16 : 0), meta.w, meta.h)
    p.reset()
}

/** The moving parts where they come to rest. */
function drawIdleParts(p: Painter, arch: Archetype, o: MachineOpts) {
    const { ctx } = p
    const part = (name: string) => partSprite(name, o.golden)
    if (arch === 'rocket') drawPart(p, part('rocket'), ROCKET_BASE)
    if (arch === 'roulette') drawPart(p, part('rotor'), ROULETTE_CENTER, 'flat')
    if (arch === 'hands') ['glove-left', 'glove-right'].forEach((name, i) => drawPart(p, part(name), HANDS_GLOVES[i]!))
    if (arch === 'wheel') {
        drawPart(p, part('wheel'), WHEEL_CENTER, 'up')
        drawPart(p, part('pointer'), { x: WHEEL_CENTER.x, y: WHEEL_CENTER.y - WHEEL_RIM * UPRIGHT })
    }
    if (arch === 'hilo') {
        ctx.setTransform(p.res, p.res * 0.5, 0, p.res, p.res * (p.ox + HILO_CARD.origin.x), p.res * (p.oy + HILO_CARD.origin.y))
        drawCardFace(ctx, 0, 0, HILO_CARD.w, HILO_CARD.h, 'A', true)
        p.reset()
    }
    if (arch === 'dice') DICE_SPOTS.forEach((at, i) => drawCell(p, part('dice'), at, DICE_CELL, i * 4))
    if (arch === 'flight') {
        const at = project(FLIGHT.gx + FLIGHT.r * 0.7, FLIGHT.gy + FLIGHT.r * 0.7, FLIGHT.z)
        drawCell(p, part('planes'), at, PLANE_CELL, 6)
    }
}

/** Piece `n` of a sheet with its origin at `at` (painter-local px). */
export function drawCell(p: Painter, key: string, at: Pt, cell: SheetCell, n: number) {
    const image = spriteImage(key)
    const meta = spriteMeta(key)
    if (!image || !meta) return
    const k = image.naturalWidth / meta.w
    const col = n % cell.columns
    const row = Math.floor(n / cell.columns)
    p.reset()
    p.ctx.imageSmoothingQuality = 'high'
    p.ctx.drawImage(image, col * cell.w * k, row * cell.h * k, cell.w * k, cell.h * k, p.ox + at.x - cell.ox, p.oy + at.y - cell.oy, cell.w, cell.h)
}

/** A playing card face (rank and suit), w × h with its top-left at (x, y). */
export function drawCardFace(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rank: string, red: boolean) {
    ctx.lineJoin = 'round'
    roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.16)
    const paper = ctx.createLinearGradient(x, y, x + w, y + h)
    paper.addColorStop(0, '#ffffff')
    paper.addColorStop(1, '#ece4f2')
    ctx.fillStyle = paper
    ctx.fill()
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.fillStyle = red ? '#e11d48' : '#2a1b30'
    ctx.font = `${Math.round(h * 0.46)}px "Lilita One", "Fredoka", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(rank, x + w / 2, y + h * 0.36)
    // A suit pip under the rank: a heart or a spade.
    const cx = x + w / 2
    const cy = y + h * 0.75
    const r = h * 0.15
    ctx.beginPath()
    if (red) {
        ctx.moveTo(cx, cy + r)
        ctx.bezierCurveTo(cx - r * 1.6, cy - r * 0.2, cx - r * 0.7, cy - r * 1.4, cx, cy - r * 0.5)
        ctx.bezierCurveTo(cx + r * 0.7, cy - r * 1.4, cx + r * 1.6, cy - r * 0.2, cx, cy + r)
    } else {
        ctx.moveTo(cx, cy - r * 1.1)
        ctx.bezierCurveTo(cx - r * 1.6, cy, cx - r * 0.8, cy + r, cx, cy + r * 0.3)
        ctx.bezierCurveTo(cx + r * 0.8, cy + r, cx + r * 1.6, cy, cx, cy - r * 1.1)
        ctx.rect(cx - r * 0.18, cy, r * 0.36, r * 1.1)
    }
    ctx.fill()
}

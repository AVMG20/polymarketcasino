import type { Container, Sprite } from 'pixi.js'
import type { DecorType } from '#shared/decor'
import type { Baked } from './art/bank'
import { decorCanvas, drawDecor } from './art/decor'
import { drawSprite, spriteMeta, spriteReady } from './art/sprites'
import { INK, footprintCanvas, project } from './iso'
import type { ViewContext } from './views'

/**
 * The moving parts of a decoration, over its rendered model: water that
 * glints, a fire that flickers, fish, a turning ferris wheel. All of them
 * are a handful of sprites moved by their view's `update` (nothing here
 * allocates per frame), and none of them runs under reduced motion: the
 * plain render then shows everything standing still.
 */
export interface Living {
    update: (dt: number, t: number) => void
}

/** Pieces with moving parts of their own are drawn from their still parts instead of the whole render. */
const STILL: Partial<Record<DecorType, string[]>> = {
    'pool': ['decor/pool-water'],
    'ferris-wheel': ['decor/ferris-back']
}

/** The art under the moving parts, or null when the whole render serves. */
export function stillTexture(ctx: ViewContext, type: DecorType): Baked | null {
    const parts = STILL[type]
    if (!parts || !parts.every(spriteReady)) return null
    return ctx.bank.get(`decor:still:${type}`, () => {
        const c = decorCanvas(type)
        return ctx.bank.bake(c.width, c.height, c.ox, c.oy, p => drawDecor(p, type, parts), true)
    })
}

/** A part's own sprite, its grid origin at (0, 0). */
function part(ctx: ViewContext, name: string, w: number, h: number): Sprite {
    const meta = spriteMeta(`decor/${name}`)
    const baked = ctx.bank.get(`decor:part:${name}`, () => {
        const c = footprintCanvas(w, h, (meta?.oy ?? 40) - 14, 14)
        return ctx.bank.bake(c.width, c.height, c.ox, c.oy, p => void drawSprite(p, `decor/${name}`), true)
    })
    const s = new ctx.PIXI.Sprite(baked.texture)
    s.anchor.set(baked.ox / baked.width, baked.oy / baked.height)
    return s
}

function glow(ctx: ViewContext, tint: number, sx: number, sy = sx): Sprite {
    const s = new ctx.PIXI.Sprite(ctx.fx.glow.texture)
    s.anchor.set(0.5)
    s.blendMode = 'add'
    s.tint = tint
    s.scale.set(sx, sy)
    s.alpha = 0
    return s
}

/** Water surfaces: centre, half size (tiles), height (px), and whether they are round. */
type Water = { x: number, y: number, rx: number, ry: number, z: number, round?: boolean, clear?: number }

/** Glints that come and go on the water. */
function shimmer(ctx: ViewContext, box: Container, waters: Water[], count: number): Living {
    const glints = Array.from({ length: count }, (_, i) => {
        const sprite = glow(ctx, i % 3 ? 0xd8f8ff : 0xffffff, 0.3, 0.07)
        box.addChild(sprite)
        return { sprite, water: waters[i % waters.length]!, t: Math.random(), speed: 0.35 + Math.random() * 0.4, drift: 0 }
    })
    const place = (g: typeof glints[number]) => {
        const w = g.water
        let x = 0
        let y = 0
        do {
            x = Math.random() * 2 - 1
            y = Math.random() * 2 - 1
        } while (w.round && (Math.hypot(x, y) > 1 || Math.hypot(x, y) < (w.clear ?? 0)))
        const p = project(w.x + x * w.rx, w.y + y * w.ry, w.z)
        g.sprite.position.set(p.x, p.y)
        g.drift = (Math.random() - 0.5) * 5
    }
    glints.forEach(place)
    return {
        update(dt) {
            for (const g of glints) {
                g.t += dt * g.speed
                if (g.t >= 1) {
                    g.t = 0
                    place(g)
                }
                g.sprite.x += g.drift * dt
                g.sprite.alpha = Math.sin(g.t * Math.PI) * 0.75
            }
        }
    }
}

/** Embers off a fire and a flame that licks up and down. */
function fire(ctx: ViewContext, box: Container): Living {
    const at = project(0.52, 0.56, 12)
    const flames = [0, 1].map((i) => {
        const s = new ctx.PIXI.Sprite(ctx.fx.flame.texture)
        s.anchor.set(0.5, 1)
        s.position.set(at.x + (i ? 5 : -4), at.y)
        // The rocket's flame points down: turned over it is a fire.
        s.anchor.set(ctx.fx.flame.ox / ctx.fx.flame.width, ctx.fx.flame.oy / ctx.fx.flame.height)
        s.blendMode = 'add'
        s.alpha = 0.55
        box.addChild(s)
        return s
    })
    const embers = Array.from({ length: 6 }, (_, i) => {
        const s = glow(ctx, i % 2 ? 0xffb347 : 0xff7a2f, 0.07)
        box.addChild(s)
        return { s, k: i / 6, x: 0 }
    })
    return {
        update(dt, t) {
            flames.forEach((s, i) => {
                const lick = 0.5 + 0.5 * Math.sin(t * 9 + i * 2.1) * Math.sin(t * 5.3 + i)
                s.scale.set(0.85 + lick * 0.15, -(0.9 + lick * 0.5))
                s.alpha = 0.3 + lick * 0.35
            })
            for (const e of embers) {
                e.k += dt * 0.55
                if (e.k >= 1) {
                    e.k = 0
                    e.x = (Math.random() - 0.5) * 16
                }
                e.s.position.set(at.x + e.x + Math.sin(t * 3 + e.x) * 3, at.y - 14 - e.k * 42)
                e.s.alpha = (1 - e.k) * 0.95
            }
        }
    }
}

function drawFish(c: CanvasRenderingContext2D, x: number, y: number, body: string, fin: string) {
    c.lineJoin = 'round'
    c.strokeStyle = INK
    c.lineWidth = 0.9
    c.fillStyle = fin
    c.beginPath()
    c.moveTo(x - 3, y)
    c.lineTo(x - 7, y - 3)
    c.lineTo(x - 6, y)
    c.lineTo(x - 7, y + 3)
    c.closePath()
    c.fill()
    c.stroke()
    c.fillStyle = body
    c.beginPath()
    c.ellipse(x, y, 4.4, 2.7, 0, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    c.fillStyle = INK
    c.fillRect(x + 1.8, y - 1.1, 1.1, 1.1)
}

/** A small school crossing the tank (on the plane just behind the glass) and bubbles. */
function fish(ctx: ViewContext, box: Container): Living {
    const { PIXI, bank } = ctx
    const o = project(0, 0.84, 0)
    const holder = new PIXI.Container()
    holder.setFromMatrix(new PIXI.Matrix(1, 0.5, 0, 1, o.x, o.y))
    box.addChild(holder)
    const school = ([['#ffd23f', '#ff8a3d', 34, 9, 0], ['#7df0c8', '#2bb58f', 44, -7, 1], ['#ffd23f', '#ff8a3d', 38, 9, 5.4]] as const).map(([body, fin, z, speed, lag]) => {
        const baked = bank.get(`fish:${body}`, () => bank.bake(18, 12, 9, 6, (_p, c) => drawFish(c, 10, 6, body, fin)))
        const s = new PIXI.Sprite(baked.texture)
        s.anchor.set(0.5)
        holder.addChild(s)
        return { s, z, speed, lag }
    })
    const bubbles = Array.from({ length: 5 }, (_, i) => {
        const s = glow(ctx, 0xe6fbff, 0.07)
        holder.addChild(s)
        return { s, k: i / 5, u: 14 }
    })
    const LEFT = 9
    const SPAN = 44
    return {
        update(dt, t) {
            for (const f of school) {
                // There and back again: a triangle wave, facing the way it swims.
                const run = (((t + f.lag * 3) * Math.abs(f.speed)) / SPAN + (f.speed < 0 ? 1 : 0)) % 2
                const back = run > 1
                f.s.position.set(LEFT + (back ? 2 - run : run) * SPAN, -f.z - Math.sin(t * 1.7 + f.lag) * 2.4)
                f.s.scale.x = back ? -1 : 1
            }
            for (const b of bubbles) {
                b.k += dt * 0.3
                if (b.k >= 1) {
                    b.k = 0
                    b.u = Math.random() < 0.5 ? 13 : 50
                }
                b.s.position.set(b.u + Math.sin(t * 4 + b.k * 9) * 1.4, -29 - b.k * 29)
                b.s.alpha = b.k > 0.9 ? (1 - b.k) * 7 : 0.7
            }
        }
    }
}

/** The booth's equalizer jumps (dark covers over the lit bars), the records turn. */
function deck(ctx: ViewContext, box: Container): Living {
    const { PIXI } = ctx
    const front = project(0, 0.88, 0)
    const holder = new PIXI.Container()
    holder.setFromMatrix(new PIXI.Matrix(1, 0.5, 0, 1, front.x, front.y))
    box.addChild(holder)
    /** Lit segments per bar, as modelled (decor_specials.py dj_booth). */
    const lit = [5, 7, 8, 8, 7, 8, 8, 8, 7, 6, 5]
    const STEP = 2.4
    const bars = lit.map((n, i) => {
        const cover = new PIXI.Sprite(PIXI.Texture.WHITE)
        cover.anchor.set(0, 0)
        cover.tint = 0x171029
        cover.position.set((0.49 + i * 0.094) * 32 - 0.1, -(5.6 + n * STEP) - 0.2)
        cover.width = 2.5
        holder.addChild(cover)
        return { cover, n, level: 1, next: i * 0.03 }
    })
    const discs = [0.63, 1.37].map((gx, i) => {
        const c = project(gx, 0.59, 36)
        const plate = new PIXI.Container()
        plate.setFromMatrix(new PIXI.Matrix(1, 0.5, -1, 0.5, c.x, c.y))
        const spin = new PIXI.Container()
        for (const side of [-1, 1]) {
            const shine = glow(ctx, i ? 0xff9ae6 : 0x9af2ff, 0.12, 0.035)
            shine.alpha = 0.55
            shine.x = side * 3.6
            spin.addChild(shine)
        }
        plate.addChild(spin)
        box.addChild(plate)
        return spin
    })
    return {
        update(dt, t) {
            const beat = Math.max(0, Math.sin(t * Math.PI * 4)) ** 2
            for (const b of bars) {
                b.next -= dt
                if (b.next <= 0) {
                    b.next = 0.09 + Math.random() * 0.06
                    b.level = 1 + Math.round((b.n - 1) * Math.min(1, Math.random() * 0.75 + beat * 0.45))
                }
                b.cover.height = (b.n - b.level) * STEP + 0.01
            }
            for (const d of discs) d.rotation = t * 3.4
        }
    }
}

/** Where the ferris wheel turns: the model's hub and rim (decor_specials.py WHEEL_Z, WHEEL_R). */
const WHEEL_Z = 66
const WHEEL_R = 1.24
/** px of height per tile of length in the renders (lib.py PX). */
const RISE = 45.2548 * Math.cos(Math.PI / 6)
const CABINS = 8

function drawRim(c: CanvasRenderingContext2D, mid: number, r: number, bulbs: boolean) {
    const ring = (radius: number, w: number) => {
        for (const [color, width] of [[INK, w + 2], ['#d79a2c', w], ['#ffe08a', w * 0.35]] as const) {
            c.strokeStyle = color
            c.lineWidth = width
            c.beginPath()
            c.arc(mid, mid, radius, 0, Math.PI * 2)
            c.stroke()
        }
    }
    for (const [color, width] of [[INK, 2.6], ['#fff1dc', 1.2]] as const) {
        c.strokeStyle = color
        c.lineWidth = width
        c.beginPath()
        for (let i = 0; i < CABINS; i++) {
            const a = (i / CABINS) * Math.PI * 2
            c.moveTo(mid, mid)
            c.lineTo(mid + Math.cos(a) * r, mid + Math.sin(a) * r)
        }
        c.stroke()
    }
    ring(r * 0.82, 1.2)
    ring(r, 2.3)
    if (!bulbs) return
    for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2
        c.fillStyle = '#fff7da'
        c.beginPath()
        c.arc(mid + Math.cos(a) * r, mid + Math.sin(a) * r, 1.35, 0, Math.PI * 2)
        c.fill()
    }
}

/** The ferris wheel turns: two rims in their upright planes, cabins that stay level between them. */
function ferris(ctx: ViewContext, box: Container): Living {
    const { PIXI, bank } = ctx
    const r = WHEEL_R * RISE
    const size = Math.ceil(r * 2 + 10)
    const rim = (gy: number, bulbs: boolean) => {
        const baked = bank.get(`ferris:rim:${bulbs ? 1 : 0}`, () => bank.bake(size, size, size / 2, size / 2, (_p, c) => drawRim(c, size / 2, r, bulbs), true))
        const hub = project(1, gy, WHEEL_Z)
        const holder = new PIXI.Container()
        // One tile along gx is 32 px across and 16 down on screen, and RISE px in the wheel's own plane.
        holder.setFromMatrix(new PIXI.Matrix(32 / RISE, 16 / RISE, 0, 1, hub.x, hub.y))
        const s = new PIXI.Sprite(baked.texture)
        s.anchor.set(0.5)
        const spin = new PIXI.Container()
        spin.addChild(s)
        holder.addChild(spin)
        box.addChild(holder)
        return spin
    }
    const back = rim(0.82, false)
    const cabins = Array.from({ length: CABINS }, (_, i) => {
        const s = part(ctx, `ferris-cabin-${i % 4}`, 1, 1)
        box.addChild(s)
        return s
    })
    const front = rim(1.18, true)
    const lamps = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2
        const s = glow(ctx, 0xffe39a, 0.13)
        s.position.set(Math.cos(a) * r, Math.sin(a) * r)
        front.addChild(s)
        return s
    })
    box.addChild(part(ctx, 'ferris-front', 2, 2))
    return {
        update(_dt, t) {
            const turn = t * 0.16
            back.rotation = turn
            front.rotation = turn
            cabins.forEach((s, i) => {
                const a = turn + (i / CABINS) * Math.PI * 2
                const sway = Math.sin(t * 1.4 + i) * 0.04
                const p = project(1 + Math.cos(a) * WHEEL_R - 0.5, 0.5, WHEEL_Z - Math.sin(a) * r - 24)
                s.position.set(p.x + sway * 20, p.y)
            })
            // A light runs round the rim.
            lamps.forEach((s, i) => {
                s.alpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 3 - (i / 12) * Math.PI * 4))
            })
        }
    }
}

function drawNote(c: CanvasRenderingContext2D) {
    for (const [color, grow] of [[INK, 2], ['#ffd864', 0]] as const) {
        c.fillStyle = color
        c.strokeStyle = color
        c.lineWidth = 1.5 + grow
        c.lineJoin = 'round'
        c.beginPath()
        c.ellipse(5, 13, 2.8 + grow / 2, 2.1 + grow / 2, -0.4, 0, Math.PI * 2)
        c.fill()
        c.beginPath()
        c.moveTo(7.4, 12.6)
        c.lineTo(7.4, 4)
        c.lineTo(11.4, 6.4)
        c.stroke()
    }
}

/** Notes drift up out of the open piano. */
function music(ctx: ViewContext, box: Container): Living {
    const baked = ctx.bank.get('decor:note', () => ctx.bank.bake(16, 18, 8, 9, (_p, c) => drawNote(c)))
    const from = project(1.2, 0.9, 52)
    const notes = [0, 1, 2].map((i) => {
        const s = new ctx.PIXI.Sprite(baked.texture)
        s.anchor.set(0.5)
        box.addChild(s)
        return { s, k: i / 3 }
    })
    return {
        update(dt, t) {
            notes.forEach((n, i) => {
                n.k = (n.k + dt * 0.26) % 1
                n.s.position.set(from.x + (i - 1) * 9 + Math.sin(t * 1.6 + i * 2) * 5, from.y - n.k * 40)
                n.s.rotation = Math.sin(t * 2 + i) * 0.2
                n.s.alpha = Math.min(1, n.k * 6, (1 - n.k) * 3)
            })
        }
    }
}

/** The flamingo drifts round the pool. */
function float(ctx: ViewContext, box: Container): Living {
    const s = part(ctx, 'pool-float', 1, 1)
    box.addChild(s)
    return {
        update(_dt, t) {
            const p = project(0.5 + Math.sin(t * 0.21) * 0.2, 0.42 + Math.sin(t * 0.33 + 1) * 0.12, 8.2 + Math.sin(t * 1.3) * 0.8)
            s.position.set(p.x, p.y)
            s.rotation = Math.sin(t * 0.9) * 0.025
        }
    }
}

/** What moves on a decoration, added to its container (nothing for most, or under reduced motion). */
export function livingParts(ctx: ViewContext, type: DecorType, box: Container): Living[] {
    if (ctx.reduced) return []
    switch (type) {
        case 'fountain': return [shimmer(ctx, box, [{ x: 1, y: 1, rx: 0.74, ry: 0.74, z: 12, round: true, clear: 0.55 }], 7)]
        case 'grand-fountain': return [shimmer(ctx, box, [{ x: 1, y: 1, rx: 0.78, ry: 0.78, z: 14.5, round: true, clear: 0.62 }], 9)]
        case 'pool': return stillTexture(ctx, type)
            ? [shimmer(ctx, box, [{ x: 1.5, y: 1, rx: 1.15, ry: 0.66, z: 9.4 }], 14), float(ctx, box)]
            : [shimmer(ctx, box, [{ x: 1.5, y: 1, rx: 1.15, ry: 0.66, z: 9.4 }], 14)]
        case 'firepit': return [fire(ctx, box)]
        case 'aquarium': return [fish(ctx, box)]
        case 'dj-booth': return [deck(ctx, box)]
        case 'grand-piano': return [music(ctx, box)]
        case 'ferris-wheel': return stillTexture(ctx, type) ? [ferris(ctx, box)] : []
        default: return []
    }
}

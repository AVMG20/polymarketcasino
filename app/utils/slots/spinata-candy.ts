// The candy: what falls out of a burro. Round little bodies with weight that bounce, roll and
// pile up on the table in front of the box until the table is cleared.
import type { Container, Sprite } from 'pixi.js'
import { CANDIES, type SpinataArt } from './spinata-art'
import { rand } from './spinata-clock'

interface Piece {
    s: Sprite
    x: number
    y: number
    vx: number
    vy: number
    r: number
    turn: number
    spin: number
    still: number
}

const LIMIT = 230
/** Fixed step: the pile behaves the same at every frame rate. */
const STEP = 1 / 120

export class SpinataCandy {
    private readonly pieces: Piece[] = []
    private floor = 600
    private left = 0
    private right = 800
    private open = false
    private rest = 0
    /** Radius of one piece, px. */
    size = 18

    constructor(private readonly art: SpinataArt, private readonly layer: Container, private readonly landed: (speed: number, x: number) => void) {}

    get count() {
        return this.pieces.length
    }

    /** Where the pile may lie. */
    bounds(left: number, right: number, floor: number, size: number) {
        const moved = floor - this.floor
        this.left = left
        this.right = right
        this.floor = floor
        this.size = size
        if (Math.abs(moved) > 1) for (const p of this.pieces) p.y += moved
    }

    /** Throw `count` pieces out from (x, y). */
    burst(x: number, y: number, count: number, power: number, up = 0.75) {
        this.open = false
        for (let i = 0; i < count && this.pieces.length < LIMIT; i++) {
            const s = new this.art.P.Sprite(this.art.get(CANDIES[Math.floor(Math.random() * CANDIES.length)]!))
            s.anchor.set(0.5)
            const r = this.size * rand(0.82, 1.15)
            s.scale.set(r / 33)
            this.layer.addChild(s)
            const a = rand(-Math.PI, 0) * up + (1 - up) * rand(-Math.PI, Math.PI)
            const v = power * rand(0.25, 1)
            this.pieces.push({ s, x: x + rand(-1, 1) * r * 2.5, y: y + rand(-1, 1) * r * 2.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r, turn: rand(0, 6), spin: rand(-9, 9), still: 0 })
        }
    }

    /** Pull the table away: everything drops out of the picture. */
    clear() {
        this.open = true
        for (const p of this.pieces) {
            p.still = 0
            p.vy = Math.min(p.vy, -rand(60, 260))
            p.vx += rand(-60, 60)
        }
    }

    tick(ms: number) {
        if (!this.pieces.length) return
        this.rest = Math.min(this.rest + ms / 1000, STEP * 7)
        while (this.rest >= STEP) {
            this.rest -= STEP
            this.step()
        }
        for (const p of this.pieces) {
            p.s.position.set(p.x, p.y)
            p.s.rotation = p.turn
        }
    }

    private step() {
        const { pieces } = this
        for (let i = pieces.length - 1; i >= 0; i--) {
            const p = pieces[i]!
            p.vy += 1900 * STEP
            p.vx *= 0.9992
            p.x += p.vx * STEP
            p.y += p.vy * STEP
            p.turn += p.spin * STEP
            if (this.open) {
                if (p.y > this.floor + 700) {
                    p.s.destroy()
                    pieces.splice(i, 1)
                }
                continue
            }
            if (p.x < this.left + p.r) {
                p.x = this.left + p.r
                p.vx = Math.abs(p.vx) * 0.4
            } else if (p.x > this.right - p.r) {
                p.x = this.right - p.r
                p.vx = -Math.abs(p.vx) * 0.4
            }
            const floor = this.floor - p.r * 0.8
            if (p.y > floor) {
                if (p.vy > 320 && p.still === 0) this.landed(p.vy, p.x)
                p.y = floor
                p.vy = p.vy > 90 ? -p.vy * 0.34 : 0
                p.vx *= 0.93
                p.spin = p.vx / p.r
                p.still++
            }
        }
        if (this.open) return
        // Pairs, by columns two radii wide.
        const wide = this.size * 2.4
        const bins = new Map<number, Piece[]>()
        for (const p of pieces) {
            const key = Math.floor(p.x / wide)
            const bin = bins.get(key)
            if (bin) bin.push(p)
            else bins.set(key, [p])
        }
        for (const [key, bin] of bins) {
            const next = bins.get(key + 1)
            for (let i = 0; i < bin.length; i++) {
                const a = bin[i]!
                for (let j = i + 1; j < bin.length; j++) this.touch(a, bin[j]!)
                if (next) for (const b of next) this.touch(a, b)
            }
        }
    }

    private touch(a: Piece, b: Piece) {
        const dx = b.x - a.x
        const dy = b.y - a.y
        const reach = (a.r + b.r) * 0.9
        const d2 = dx * dx + dy * dy
        if (d2 >= reach * reach || d2 === 0) return
        const d = Math.sqrt(d2)
        const nx = dx / d
        const ny = dy / d
        const push = (reach - d) * 0.42
        a.x -= nx * push
        a.y -= ny * push
        b.x += nx * push
        b.y += ny * push
        const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
        if (closing < 0) {
            const j = -closing * 0.56
            a.vx -= nx * j
            a.vy -= ny * j
            b.vx += nx * j
            b.vy += ny * j
        }
        a.spin *= 0.985
        b.spin *= 0.985
    }

    destroy() {
        for (const p of this.pieces) p.s.destroy()
        this.pieces.length = 0
    }
}

// Lightning for Aether Gates: jagged paths that jump about for a moment and fade, all drawn into one Graphics.
import type { Graphics } from 'pixi.js'
import { rand } from './piggyriot-clock'

export interface Spot { x: number, y: number }

interface Bolt {
    points: Spot[]
    color: number
    width: number
    age: number
    life: number
    /** How far it strays, × the distance. */
    wild: number
    branches: number
    path: Spot[][]
    redraw: number
}

/** A straight line broken in the middle, again and again. */
function jag(a: Spot, b: Spot, wild: number): Spot[] {
    let line = [a, b]
    let off = Math.hypot(b.x - a.x, b.y - a.y) * wild
    const rounds = off > 60 ? 5 : off > 18 ? 4 : 3
    for (let r = 0; r < rounds; r++) {
        const next: Spot[] = [line[0]!]
        for (let i = 1; i < line.length; i++) {
            const [p, q] = [line[i - 1]!, line[i]!]
            const far = Math.hypot(q.x - p.x, q.y - p.y) || 1
            const d = rand(-off, off)
            next.push({ x: (p.x + q.x) / 2 - (q.y - p.y) / far * d, y: (p.y + q.y) / 2 + (q.x - p.x) / far * d }, q)
        }
        line = next
        off *= 0.52
    }
    return line
}

export class AgBolts {
    private bolts: Bolt[] = []

    constructor(private readonly g: Graphics, private readonly quiet: boolean) {
        g.blendMode = 'add'
    }

    /** From point to point; `life` in ms. */
    strike(points: Spot[], color: number, { width = 5, life = 320, wild = 0.16, branches = 0 } = {}) {
        if (points.length < 2) return
        this.bolts.push({ points, color, width, age: 0, life, wild, branches, path: [], redraw: 0 })
    }

    private shape(b: Bolt) {
        b.path = [b.points.slice(1).flatMap((p, i) => jag(b.points[i]!, p, b.wild))]
        const main = b.path[0]!
        for (let i = 0; i < b.branches; i++) {
            const from = main[Math.floor(rand(0.1, 0.8) * main.length)]!
            const end = main.at(-1)!
            const far = Math.hypot(end.x - from.x, end.y - from.y) * rand(0.25, 0.5)
            const a = Math.atan2(end.y - from.y, end.x - from.x) + rand(0.35, 0.9) * (i % 2 ? 1 : -1)
            b.path.push(jag(from, { x: from.x + Math.cos(a) * far, y: from.y + Math.sin(a) * far }, b.wild))
        }
    }

    tick(ms: number) {
        if (!this.bolts.length) return
        const { g } = this
        g.clear()
        this.bolts = this.bolts.filter(b => (b.age += ms) < b.life)
        for (const b of this.bolts) {
            // It holds one shape for a couple of frames: every frame a new one is noise, not lightning.
            if ((b.redraw -= ms) <= 0 && (!this.quiet || !b.path.length)) {
                this.shape(b)
                b.redraw = 46
            }
            const k = b.age / b.life
            const alpha = (this.quiet ? 0.5 : 1) * (1 - k * k)
            b.path.forEach((path, i) => {
                const w = b.width * (i ? 0.5 : 1)
                for (const [size, a, color] of [[5, 0.13, b.color], [2.2, 0.5, b.color], [0.8, 1, 0xffffff]] as const) {
                    g.moveTo(path[0]!.x, path[0]!.y)
                    for (const p of path) g.lineTo(p.x, p.y)
                    g.stroke({ width: w * size, color, alpha: a * alpha, cap: 'round', join: 'round' })
                }
            })
        }
    }

    clear() {
        this.bolts = []
        this.g.clear()
    }
}

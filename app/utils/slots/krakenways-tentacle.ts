// A tentacle: the rendered arm bent along a spine as a ribbon mesh. Two ways
// to move one: `reach`, a chain of joints that sways, bends and curls at the
// tip (free arms), and `follow`, which slithers it along a path (arms that
// creep in from the frame and wrap around something).
import { Container, MeshSimple, type Texture } from 'pixi.js'

const JOINTS = 56

export interface KwReach {
    x: number
    y: number
    /** Direction it leaves in, radians. */
    angle: number
    length: number
    /** Total turn over the whole arm. */
    bend: number
    /** Extra turn, gathered in the tip. */
    curl: number
    /** Where along the arm the curl starts, 0..1. */
    from?: number
    /** Sideways sway, radians at the tip. */
    sway: number
    /** Sway speed and offset. */
    rate: number
    phase: number
}

export interface KwPoint { x: number, y: number }

export class KwTentacle extends Container {
    readonly mesh: MeshSimple
    private readonly xs = new Float32Array(JOINTS)
    private readonly ys = new Float32Array(JOINTS)
    private readonly points: Float32Array
    /** Width of the ribbon at the base (the art's own taper does the rest). */
    thickness: number
    /** Suckers on the other side. */
    flipped = false
    reach: KwReach = { x: 0, y: 0, angle: -Math.PI / 2, length: 300, bend: 0, curl: 0, sway: 0.4, rate: 1, phase: 0 }
    private path: { x: Float32Array, y: Float32Array, at: Float32Array, total: number } | null = null
    /** How far along the path the tip is, 0..1. */
    progress = 0
    /** Sideways ripple while following a path, px. */
    ripple = 2

    constructor(texture: Texture, thickness: number) {
        super()
        this.thickness = thickness
        const vertices = new Float32Array(JOINTS * 4)
        const uvs = new Float32Array(JOINTS * 4)
        const indices = new Uint32Array((JOINTS - 1) * 6)
        for (let i = 0; i < JOINTS; i++) {
            const u = i / (JOINTS - 1)
            uvs.set([u, 0, u, 1], i * 4)
            if (i < JOINTS - 1) indices.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6)
        }
        this.points = vertices
        this.mesh = new MeshSimple({ texture, vertices, uvs, indices })
        this.mesh.autoUpdate = false
        this.addChild(this.mesh)
    }

    /** Slither along these points from now on; `progress` 0 is just out of sight, 1 fully in. */
    follow(points: KwPoint[]) {
        const n = points.length
        const x = new Float32Array(n)
        const y = new Float32Array(n)
        const at = new Float32Array(n)
        let total = 0
        for (let i = 0; i < n; i++) {
            x[i] = points[i]!.x
            y[i] = points[i]!.y
            if (i > 0) total += Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!)
            at[i] = total
        }
        this.path = { x, y, at, total }
    }

    get pathLength() {
        return this.path?.total ?? 0
    }

    update(time: number) {
        if (this.path) this.updatePath(time)
        else this.updateReach(time)
        this.skin()
    }

    private updateReach(time: number) {
        const r = this.reach
        const step = r.length / (JOINTS - 1)
        const from = r.from ?? 0.45
        let x = r.x
        let y = r.y
        for (let i = 0; i < JOINTS; i++) {
            this.xs[i] = x
            this.ys[i] = y
            const s = i / (JOINTS - 1)
            const tip = Math.max(0, (s - from) / (1 - from))
            const angle = r.angle
                + r.bend * s
                + r.curl * tip * tip * (3 - 2 * tip)
                + Math.sin(s * 5.2 - time * r.rate * 1.7 + r.phase) * r.sway * s
                + Math.sin(s * 2.1 - time * r.rate * 0.9 + r.phase * 1.7) * r.sway * 0.7 * s
            x += Math.cos(angle) * step
            y += Math.sin(angle) * step
        }
    }

    private updatePath(time: number) {
        const p = this.path!
        const head = p.total * this.progress
        let k = 0
        for (let i = 0; i < JOINTS; i++) {
            const s = head - p.total * (1 - i / (JOINTS - 1))
            let x: number
            let y: number
            if (s <= 0) {
                // Still outside: a straight tail behind the path's start.
                const dx = p.x[1]! - p.x[0]!
                const dy = p.y[1]! - p.y[0]!
                const d = Math.hypot(dx, dy) || 1
                x = p.x[0]! + dx / d * s
                y = p.y[0]! + dy / d * s
            } else {
                while (k < p.at.length - 2 && p.at[k + 1]! < s) k++
                const f = Math.min(1, (s - p.at[k]!) / Math.max(0.001, p.at[k + 1]! - p.at[k]!))
                x = p.x[k]! + (p.x[k + 1]! - p.x[k]!) * f
                y = p.y[k]! + (p.y[k + 1]! - p.y[k]!) * f
            }
            const wave = Math.sin(i * 0.48 - time * 3.4) * this.ripple * (i / JOINTS)
            this.xs[i] = x + wave
            this.ys[i] = y + wave * 0.6
        }
    }

    private skin() {
        const { xs, ys, points } = this
        const half = this.thickness / 2 * (this.flipped ? -1 : 1)
        for (let i = 0; i < JOINTS; i++) {
            const a = Math.max(0, i - 1)
            const b = Math.min(JOINTS - 1, i + 1)
            const dx = xs[b]! - xs[a]!
            const dy = ys[b]! - ys[a]!
            const d = Math.hypot(dx, dy) || 1
            const nx = -dy / d * half
            const ny = dx / d * half
            points[i * 4] = xs[i]! - nx
            points[i * 4 + 1] = ys[i]! - ny
            points[i * 4 + 2] = xs[i]! + nx
            points[i * 4 + 3] = ys[i]! + ny
        }
        this.mesh.vertices = points
        this.mesh.geometry.getBuffer('aPosition').update()
    }

    /** Where the tip is now, in this container's space. */
    get tip(): KwPoint {
        return { x: this.xs[JOINTS - 1]!, y: this.ys[JOINTS - 1]! }
    }
}

/** A path that comes in along `lead` and then winds round a rounded box, `turns` times. */
export function kwCoil(lead: KwPoint[], box: { x: number, y: number, w: number, h: number }, startAngle: number, turns: number, clockwise: boolean): KwPoint[] {
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    const out = [...lead]
    const steps = Math.round(44 * turns)
    for (let i = 0; i <= steps; i++) {
        const f = i / steps
        const a = startAngle + (clockwise ? 1 : -1) * f * turns * Math.PI * 2
        // A superellipse hugs the cell better than a circle; it tightens a little as it goes round.
        const c = Math.cos(a)
        const s = Math.sin(a)
        const k = 1 / (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (1 / 5)
        const tight = 1 - 0.07 * f
        out.push({ x: cx + c * k * box.w / 2 * tight, y: cy + s * k * box.h / 2 * tight })
    }
    return kwPath(out)
}

/** Even out corners so the ribbon never folds. */
export function kwPath(points: KwPoint[]): KwPoint[] {
    const even: KwPoint[] = [points[0]!]
    let carry = 0
    const gap = 5
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!
        const b = points[i]!
        const d = Math.hypot(b.x - a.x, b.y - a.y)
        let t = gap - carry
        while (t <= d) {
            even.push({ x: a.x + (b.x - a.x) * t / d, y: a.y + (b.y - a.y) * t / d })
            t += gap
        }
        carry = d - (t - gap)
    }
    for (let pass = 0; pass < 5; pass++) {
        for (let i = 1; i < even.length - 1; i++) {
            even[i] = {
                x: (even[i - 1]!.x + even[i]!.x * 2 + even[i + 1]!.x) / 4,
                y: (even[i - 1]!.y + even[i]!.y * 2 + even[i + 1]!.y) / 4
            }
        }
    }
    return even
}

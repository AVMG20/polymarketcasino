// Supernova 7s: the three-ring wheel. A spin is one push and a long run-down;
// the flapper rides the pegs and springs back, and what lies under it won.
import { Container, GlProgram, Mesh, MeshGeometry, Shader, Sprite } from 'pixi.js'
import type { Texture } from 'pixi.js'
import { gsap } from 'gsap'
import { NOVA_WHEEL } from '#shared/slots/nova7s'
import { FLAPPER, HUB_LAYOUT, RING_ART_INNER, RING_LAYOUT, WHEEL_R, WHEEL_Y } from './nova7s-geometry'
import { DRUM_VERTEX, WHEEL_FRAGMENT } from './nova7s-shaders'

const TAU = Math.PI * 2

type Trio = Record<number, number>

export interface NovaWheelArt {
    rings: Texture[]
    hub: Texture
    flapper: Texture
}

export class NovaWheelRig {
    readonly view = new Container()
    readonly flapper: Sprite
    readonly hub: Sprite
    /** Clockwise turn of each ring. */
    readonly angle = [0.1, -0.4, 0.7]
    ring = 0
    /** Fired for every peg under the flapper, with how fast it went (0-1). */
    onPeg: (speed: number) => void = () => {}
    light = 0.5
    private readonly shader: Shader
    // Plain objects: gsap reads a typed array as a list of targets.
    private readonly from: Trio = { 0: 0, 1: 0, 2: 0 }
    private readonly to: Trio = { 0: 0, 1: 0, 2: 0 }
    private readonly dim: Trio = { 0: 0.55, 1: 0.55, 2: 0.55 }
    private readonly heat: Trio = { 0: 0, 1: 0, 2: 0 }
    private readonly smear = new Float32Array(3)
    private readonly last = [0, 0, 0]
    private readonly win = new Float32Array([-1, 0, 0])
    private hubRadius: number = HUB_LAYOUT[0]
    private tongue = 0
    private tongueSpeed = 0
    private spinning = false
    private rush: gsap.core.Tween | null = null
    private pegSpeed = 0

    constructor(art: NovaWheelArt) {
        const r = WHEEL_R + 4
        this.shader = new Shader({
            glProgram: GlProgram.from({ vertex: DRUM_VERTEX, fragment: WHEEL_FRAGMENT }),
            resources: {
                uRing0: art.rings[0]!.source,
                uRing1: art.rings[1]!.source,
                uRing2: art.rings[2]!.source,
                wheel: {
                    uAngle: { value: new Float32Array(3), type: 'vec3<f32>' },
                    uSpin: { value: this.smear, type: 'vec3<f32>' },
                    uFrom: { value: new Float32Array(3), type: 'vec3<f32>' },
                    uTo: { value: new Float32Array(3), type: 'vec3<f32>' },
                    uArt: { value: new Float32Array(RING_ART_INNER), type: 'vec3<f32>' },
                    uDim: { value: new Float32Array(3), type: 'vec3<f32>' },
                    uHeat: { value: new Float32Array(3), type: 'vec3<f32>' },
                    uLight: { value: 0.5, type: 'f32' },
                    uTime: { value: 0, type: 'f32' },
                    uWin: { value: this.win, type: 'vec3<f32>' }
                }
            }
        })
        const mesh = new Mesh({
            geometry: new MeshGeometry({
                positions: new Float32Array([-r, -r, r, -r, r, r, -r, r]),
                uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
                indices: new Uint32Array([0, 1, 2, 0, 2, 3])
            }),
            shader: this.shader
        })
        this.hub = new Sprite(art.hub)
        this.hub.anchor.set(0.5)
        this.view.addChild(mesh, this.hub)
        this.view.y = WHEEL_Y
        this.flapper = new Sprite(art.flapper)
        const a = FLAPPER.art
        this.flapper.anchor.set(a.px / a.w, a.py / a.h)
        this.flapper.width = a.w * 0.92
        this.flapper.height = a.h * 0.92
        this.flapper.y = FLAPPER.y
        this.layout(0)
    }

    private get uniforms(): Record<string, number | Float32Array> {
        return (this.shader.resources.wheel as { uniforms: Record<string, number | Float32Array> }).uniforms
    }

    private layout(ring: number) {
        RING_LAYOUT[ring as 0 | 1 | 2].forEach(([from, to], i) => {
            this.from[i] = from
            this.to[i] = to
        })
        this.hubRadius = HUB_LAYOUT[ring as 0 | 1 | 2]
        this.ring = ring
    }

    /** Back to the outer ring, dark. */
    reset() {
        this.rush?.kill()
        this.win[0] = -1
        gsap.killTweensOf([this.heat, this.dim, this.from, this.to, this])
        for (let i = 0; i < 3; i++) {
            this.heat[i] = 0
            this.dim[i] = 0.55
        }
        this.layout(0)
    }

    /** Light the ring that turns next. */
    focus(ring: number, seconds = 0.5) {
        this.win[0] = -1
        gsap.to(this.dim, { 0: ring === 0 ? 1 : 0.45, 1: ring === 1 ? 1 : 0.45, 2: ring === 2 ? 1 : 0.45, duration: seconds })
    }

    /** Hold the wheel where the lever pulls it: a little back, against the push. */
    lean(amount: number) {
        if (!this.spinning) this.angle[this.ring]! -= amount
    }

    /** Spin the active ring until `wedge` stops under the flapper. */
    spin(wedge: number, seconds: number, turns: number): Promise<void> {
        const ring = this.ring
        const step = TAU / NOVA_WHEEL[ring]!.length
        this.win[0] = -1
        const start = this.angle[ring]!
        // Where inside the wedge it stops is only looks; it never comes near the next one.
        const rest = -wedge * step + (Math.random() - 0.5) * step * 0.66
        const ahead = ((rest - start) % TAU + TAU) % TAU
        const total = ahead + TAU * turns
        const run = { t: 0 }
        this.spinning = true
        return new Promise((resolve) => {
            this.rush = gsap.to(run, {
                t: 1,
                duration: seconds,
                ease: 'none',
                onUpdate: () => {
                    // A push over the first 6% and friction from there: speed falls off as (1 - t)^1.7.
                    const push = 0.06
                    const area = push / 2 + (1 - push) / 2.7
                    const t = run.t
                    const done = t < push
                        ? t * t / (2 * push)
                        : push / 2 + (1 - push) / 2.7 * (1 - (1 - (t - push) / (1 - push)) ** 2.7)
                    this.angle[ring] = start + total * done / area
                },
                onComplete: () => {
                    this.spinning = false
                    this.angle[ring] = ((rest % TAU) + TAU) % TAU
                    resolve()
                }
            })
        })
    }

    /** Hurry a running spin to its end (skip). */
    hurry() {
        this.rush?.timeScale(5)
    }

    /** Light the wedge under the flapper. */
    showWin() {
        const step = TAU / NOVA_WHEEL[this.ring]!.length
        this.win[0] = step / 2
        this.win[1] = this.ring
        // It rests a little off the pointer: light the wedge, not the pointer.
        this.win[2] = this.angle[this.ring]! - Math.round(this.angle[this.ring]! / step) * step
    }

    /** The active ring burns up and falls into the hub; the next one opens to the rim. */
    collapse(seconds: number): Promise<void> {
        const gone = this.ring
        const next = gone + 1
        const target = RING_LAYOUT[next as 1 | 2]
        this.win[0] = -1
        const tl = gsap.timeline()
        tl.to(this.heat, { [gone]: 1.5, duration: seconds * 0.34, ease: 'power2.in' })
        // The rim runs inwards over the other rings.
        tl.to(this.to, { [gone]: this.from[gone]! + 0.012, duration: seconds * 0.3, ease: 'power3.in' })
        tl.set(this.from, { [gone]: target[gone]![0] })
        tl.set(this.to, { [gone]: target[gone]![1] })
        tl.set(this.heat, { [gone]: 0.9 })
        for (let i = next; i < 3; i++) {
            tl.to(this.from, { [i]: target[i]![0], duration: seconds * 0.36, ease: 'back.out(1.5)' }, seconds * 0.64)
            tl.to(this.to, { [i]: target[i]![1], duration: seconds * 0.36, ease: 'back.out(1.2)' }, seconds * 0.64)
        }
        tl.to(this, { hubRadius: HUB_LAYOUT[next as 1 | 2], duration: seconds * 0.36, ease: 'back.out(2)' }, seconds * 0.64)
        tl.to(this.heat, { [gone]: 0.12, duration: 0.5 }, seconds * 0.7)
        tl.fromTo(this.heat, { [next]: 0 }, { [next]: 0.5, duration: 0.12, yoyo: true, repeat: 1 }, seconds * 0.64)
        this.ring = next
        this.focus(next, seconds)
        return new Promise(resolve => tl.eventCallback('onComplete', () => resolve()))
    }

    update(dt: number, time: number) {
        const u = this.uniforms
        const count = NOVA_WHEEL[this.ring]!.length
        const step = TAU / count
        for (let i = 0; i < 3; i++) {
            const moved = this.angle[i]! - this.last[i]!
            this.smear[i] = Math.abs(moved) < 1 ? Math.abs(moved) * 1.05 : 0
            if (i === this.ring) {
                // Pegs sit on the borders between wedges.
                const phase = this.angle[i]! / step + 0.5
                const pegs = Math.floor(phase) - Math.floor(this.last[i]! / step + 0.5)
                const speed = Math.min(1, Math.abs(moved) / Math.max(dt, 0.004) / 11)
                if (pegs > 0 && pegs < count) {
                    this.pegSpeed = speed
                    // A slow peg lets go with a snap; fast ones hold the tongue out.
                    if (speed < 0.35) this.tongueSpeed -= 7
                    this.onPeg(speed)
                }
                // A slow peg pushes the tongue along before it lets go.
                if (this.spinning) {
                    const reach = phase - Math.floor(phase)
                    if (speed < 0.35 && reach > 0.72) this.tongue += ((reach - 0.72) / 0.28 * 0.52 - this.tongue) * Math.min(1, dt * 40)
                    else if (speed >= 0.35) this.tongue += (0.3 + speed * 0.22 - this.tongue) * Math.min(1, dt * 18)
                }
            }
            this.last[i] = this.angle[i]!
        }
        this.tongueSpeed += (-this.tongue * 900 - this.tongueSpeed * 15) * dt
        this.tongue = Math.max(-0.35, Math.min(0.75, this.tongue + this.tongueSpeed * dt))
        // The rim runs clockwise under the pivot, so it drags the tip to the right.
        this.flapper.rotation = -this.tongue
        for (let i = 0; i < 3; i++) {
            (u.uAngle as Float32Array)[i] = this.angle[i]!
            ;(u.uFrom as Float32Array)[i] = this.from[i]!
            ;(u.uTo as Float32Array)[i] = this.to[i]!
            ;(u.uDim as Float32Array)[i] = this.dim[i]!
            ;(u.uHeat as Float32Array)[i] = this.heat[i]!
        }
        u.uLight = this.light
        u.uTime = time % 1000
        // The dome fills the hole in the rings; the star's points reach past it.
        const size = this.hubRadius * WHEEL_R * 2.9
        this.hub.width = this.hub.height = size
        this.hub.rotation = Math.sin(time * 0.3) * 0.02
    }

    destroy() {
        this.rush?.kill()
        gsap.killTweensOf([this, this.heat, this.dim, this.from, this.to])
    }
}

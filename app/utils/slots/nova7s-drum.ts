// Supernova 7s: one mechanical drum. It winds up, runs, and is caught by its
// pawl: a hard stop with a short rebound, never an ease-out.
import { GlProgram, Mesh, MeshGeometry, Shader } from 'pixi.js'
import type { Texture } from 'pixi.js'
import type { NovaSymbol } from '#shared/slots/nova7s'
import { DRUM_R, PITCH, WINDOW_H, WINDOW_W } from './nova7s-geometry'
import { DRUM_FRAGMENT, DRUM_VERTEX } from './nova7s-shaders'

/** The symbols in symbols.webp, row by row. */
export const NOVA_ATLAS: readonly NovaSymbol[] = ['cherry', 'bar1', 'bar2', 'bar3', 'bell', 'seven', 'blaze', 'nova2', 'nova3', 'nova5', 'nova10', 'bonus']
export const ATLAS_COLS = 4
export const ATLAS_ROWS = 3

/** Full speed, in stops a second. */
const SPEED = 27

type Motion =
    | { kind: 'rest' }
    | { kind: 'wind', t: number }
    | { kind: 'run' }
    | { kind: 'land', t: number, time: number, lead: number, stop: number, crawl: boolean, caught: () => void }
    | { kind: 'bounce', t: number, stop: number, hit: number }
    | { kind: 'nudge', t: number, from: number, to: number, clunk: () => void, done: () => void }

export class NovaDrum {
    readonly mesh: Mesh<MeshGeometry, Shader>
    /** The strip position on the payline. */
    pos: number
    /** Lamp brightness behind the stop above, on and below the payline. */
    lamp: [number, number, number] = [0.5, 0.8, 0.5]
    lampColor: [number, number, number] = [1, 0.92, 0.8]
    /** 0 ivory film, 1 the deep Nova Spins film. */
    deep = 0
    hot = 0
    private motion: Motion = { kind: 'rest' }
    private strip: readonly NovaSymbol[] = []
    private readonly shown: [number, number, number] = [0, 0, 0]
    private readonly shader: Shader
    private speed = 0

    constructor(atlas: Texture, x: number, strip: readonly NovaSymbol[], stop: number) {
        this.pos = stop
        const w = WINDOW_W / 2 + 3
        const h = WINDOW_H / 2 + 3
        this.shader = new Shader({
            glProgram: GlProgram.from({ vertex: DRUM_VERTEX, fragment: DRUM_FRAGMENT }),
            resources: {
                uAtlas: atlas.source,
                drum: {
                    uStrip: { value: new Float32Array(128), type: 'vec4<f32>', size: 32 },
                    uPos: { value: stop, type: 'f32' },
                    uBlur: { value: 0, type: 'f32' },
                    uLamp: { value: new Float32Array(3), type: 'vec3<f32>' },
                    uLampColor: { value: new Float32Array([1, 0.92, 0.8]), type: 'vec3<f32>' },
                    uDeep: { value: 0, type: 'f32' },
                    uHot: { value: 0, type: 'f32' },
                    uTime: { value: 0, type: 'f32' },
                    uSize: { value: new Float32Array([w * 2, h * 2]), type: 'vec2<f32>' },
                    uRadius: { value: DRUM_R, type: 'f32' },
                    uPitch: { value: PITCH, type: 'f32' }
                }
            }
        })
        this.mesh = new Mesh({
            geometry: new MeshGeometry({
                positions: new Float32Array([-w, -h, w, -h, w, h, -w, h]),
                uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
                indices: new Uint32Array([0, 1, 2, 0, 2, 3])
            }),
            shader: this.shader
        })
        this.mesh.x = x
        this.setStrip(strip)
    }

    get running(): boolean {
        return this.motion.kind === 'wind' || this.motion.kind === 'run' || this.motion.kind === 'land'
    }

    private get uniforms(): Record<string, number | Float32Array> {
        return (this.shader.resources.drum as { uniforms: Record<string, number | Float32Array> }).uniforms
    }

    setStrip(strip: readonly NovaSymbol[]) {
        this.strip = strip
        const data = this.uniforms.uStrip as Float32Array
        strip.forEach((symbol, i) => (data[i] = NOVA_ATLAS.indexOf(symbol)))
    }

    symbolAt(offset = 0): NovaSymbol {
        const n = this.strip.length
        return this.strip[((Math.round(this.pos) + offset) % n + n) % n]!
    }

    /** Release the drum: it leans back against its spring, then runs. */
    start(windUp: boolean) {
        this.motion = windUp ? { kind: 'wind', t: 0 } : { kind: 'run' }
        if (!windUp) this.speed = SPEED
    }

    /** Catch the drum on `stop`; `crawl` seconds of slowing down first shows every stop on the way there. */
    land(stop: number, crawl: number, caught: () => void) {
        const time = crawl || 0.13
        const lead = crawl ? SPEED * crawl / 2.52 : SPEED * time
        this.motion = { kind: 'land', t: 0, time, lead, stop, crawl: crawl > 0, caught }
    }

    /** Stop at once (skip). */
    snap() {
        if (this.motion.kind !== 'land') return
        this.motion.t = this.motion.time
    }

    /** The film rattles, then steps one stop. */
    nudge(to: number, clunk: () => void): Promise<void> {
        return new Promise((resolve) => {
            this.motion = { kind: 'nudge', t: 0, from: this.pos, to, clunk, done: resolve }
        })
    }

    /** Put the drum somewhere without a spin. */
    set(stop: number) {
        this.motion = { kind: 'rest' }
        this.pos = stop
        this.speed = 0
    }

    update(dt: number, time: number) {
        const before = this.pos
        const m = this.motion
        switch (m.kind) {
            case 'wind': {
                m.t += dt
                // A quarter of a stop backwards, then let go.
                if (m.t < 0.11) {
                    this.pos += Math.sin(m.t / 0.11 * Math.PI) * 0.045
                } else {
                    this.speed = Math.min(SPEED, this.speed + dt * 190)
                    this.pos -= this.speed * dt
                    if (this.speed >= SPEED) this.motion = { kind: 'run' }
                }
                break
            }
            case 'run':
                this.speed = SPEED
                this.pos -= SPEED * dt
                break
            case 'land': {
                m.t += dt
                const left = Math.max(0, 1 - m.t / m.time)
                this.pos = m.stop + m.lead * (m.crawl ? 0.24 * left + 0.76 * left ** 3 : left)
                if (left <= 0) {
                    this.speed = 0
                    this.motion = { kind: 'bounce', t: 0, stop: m.stop, hit: m.crawl ? 0.07 : 0.17 }
                    m.caught()
                }
                break
            }
            case 'bounce': {
                m.t += dt
                this.pos = m.stop - m.hit * Math.exp(-m.t * 13) * Math.sin(m.t * 36)
                if (m.t > 0.5) {
                    this.pos = m.stop
                    this.motion = { kind: 'rest' }
                }
                break
            }
            case 'nudge': {
                m.t += dt
                const rattle = 0.42
                const step = 0.2
                if (m.t < rattle) {
                    const k = m.t / rattle
                    this.pos = m.from + Math.sin(m.t * 95) * 0.055 * k + (m.to - m.from) * 0.07 * k
                } else if (m.t < rattle + step) {
                    const k = (m.t - rattle) / step
                    this.pos = m.from + (m.to - m.from) * (0.07 + 0.93 * k * k)
                } else {
                    this.motion = { kind: 'bounce', t: 0, stop: m.to, hit: (m.to - m.from) * -0.1 }
                    m.clunk()
                    m.done()
                }
                break
            }
        }
        const u = this.uniforms
        const n = this.strip.length || 1
        // A drum caught this frame jumped to its lead: measure the smear from its speed, not the jump.
        const moved = Math.min(Math.abs(this.pos - before), SPEED * dt * 1.2)
        u.uPos = ((this.pos % n) + n) % n
        u.uBlur = moved > 0.06 ? moved * 1.15 : 0
        u.uTime = time % 1000
        u.uDeep = this.deep
        u.uHot = this.hot
        const lamp = u.uLamp as Float32Array
        for (let i = 0; i < 3; i++) {
            this.shown[i]! += (this.lamp[i]! - this.shown[i]!) * Math.min(1, dt * 16)
            lamp[i] = this.shown[i]!
        }
        ;(u.uLampColor as Float32Array).set(this.lampColor)
    }
}

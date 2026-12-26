// Piggy Riot's particles: a pool of sprites with weight, spin and a life. Cosmetic only.
import type { Container, Sprite, Texture } from 'pixi.js'
import { rand } from './piggyriot-clock'

type Pixi = typeof import('pixi.js')

export interface Spray {
    texture: Texture | Texture[]
    count: number
    x: number
    y: number
    /** Scatter of the starting point. */
    spread?: number
    speed: [number, number]
    /** Direction range in radians (−π/2 is up). */
    angle?: [number, number]
    scale: [number, number]
    /** Scale at the end of its life, × the start. */
    grow?: number
    gravity?: number
    drag?: number
    spin?: number
    life: [number, number]
    alpha?: number
    tint?: number | number[]
    add?: boolean
    /** Turn a flat disc over as it flies: coins and shards. */
    flip?: boolean
    /** Seconds before it shows, spread over the count. */
    stagger?: number
    /** Bounces once off this y. */
    floor?: number
}

interface Bit {
    sprite: Sprite
    vx: number
    vy: number
    vr: number
    g: number
    drag: number
    age: number
    life: number
    scale: number
    grow: number
    alpha: number
    flip: number
    phase: number
    floor?: number
}

const LIMIT = 520

export class PigFx {
    private bits: Bit[] = []
    private pool: Sprite[] = []

    constructor(private readonly P: Pixi, private readonly layer: Container) {}

    spray(s: Spray) {
        const [a0, a1] = s.angle ?? [0, Math.PI * 2]
        for (let i = 0; i < s.count && this.bits.length < LIMIT; i++) {
            const texture = Array.isArray(s.texture) ? s.texture[Math.floor(Math.random() * s.texture.length)]! : s.texture
            const sprite = this.pool.pop() ?? new this.P.Sprite()
            sprite.texture = texture
            sprite.anchor.set(0.5)
            const a = rand(a0, a1)
            const v = rand(...s.speed)
            const d = (s.spread ?? 0) * Math.sqrt(Math.random())
            const at = Math.random() * Math.PI * 2
            sprite.position.set(s.x + Math.cos(at) * d, s.y + Math.sin(at) * d)
            sprite.rotation = s.spin ? rand(0, 6.28) : 0
            sprite.tint = Array.isArray(s.tint) ? s.tint[Math.floor(Math.random() * s.tint.length)]! : s.tint ?? 0xffffff
            sprite.blendMode = s.add ? 'add' : 'normal'
            const scale = rand(...s.scale)
            sprite.scale.set(scale)
            sprite.visible = false
            this.layer.addChild(sprite)
            this.bits.push({
                sprite, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: s.spin ? rand(-s.spin, s.spin) : 0, g: s.gravity ?? 0, drag: s.drag ?? 0,
                age: s.stagger ? -s.stagger * (i / s.count) : 0, life: rand(...s.life), scale, grow: s.grow ?? 1, alpha: s.alpha ?? 1, flip: s.flip ? rand(5, 13) : 0, phase: rand(0, 6), floor: s.floor
            })
        }
    }

    tick(ms: number) {
        const dt = Math.min(ms, 50) / 1000
        for (let i = this.bits.length - 1; i >= 0; i--) {
            const b = this.bits[i]!
            b.age += dt
            if (b.age < 0) continue
            const k = b.age / b.life
            if (k >= 1) {
                b.sprite.visible = false
                b.sprite.removeFromParent()
                this.pool.push(b.sprite)
                this.bits.splice(i, 1)
                continue
            }
            const drag = Math.exp(-b.drag * dt)
            b.vx *= drag
            b.vy = b.vy * drag + b.g * dt
            const s = b.sprite
            s.visible = true
            s.x += b.vx * dt
            s.y += b.vy * dt
            if (b.floor !== undefined && s.y > b.floor && b.vy > 0) {
                s.y = b.floor
                b.vy *= -0.42
                b.vx *= 0.6
                b.vr *= 0.5
            }
            s.rotation += b.vr * dt
            const size = b.scale * (1 + (b.grow - 1) * k)
            s.scale.set(b.flip ? size * Math.cos(b.age * b.flip + b.phase) : size, size)
            s.alpha = b.alpha * (k > 0.72 ? (1 - k) / 0.28 : Math.min(1, k * 14))
        }
    }

    clear() {
        for (const b of this.bits) b.sprite.removeFromParent()
        this.bits = []
    }
}

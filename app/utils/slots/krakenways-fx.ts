// Small moving things: bubbles, shards, sparks and coins, and the gilt
// numbers the machine counts with.
import { Container, Sprite, type Texture } from 'pixi.js'
import type { KwTextures } from './krakenways-assets'

interface Bit {
    sprite: Sprite
    vx: number
    vy: number
    spin: number
    gravity: number
    drag: number
    life: number
    age: number
    fade: number
    scale: number
    grow: number
    sway: number
    frames: Texture[] | null
    rate: number
    /** Homes in on this point over its life. */
    to: { x: number, y: number, fx: number, fy: number } | null
    done: (() => void) | null
}

export interface KwBitOptions {
    texture: Texture
    x: number
    y: number
    vx?: number
    vy?: number
    spin?: number
    gravity?: number
    drag?: number
    life?: number
    fade?: number
    size: number
    grow?: number
    sway?: number
    tint?: number
    alpha?: number
    add?: boolean
    frames?: Texture[]
    rate?: number
    to?: { x: number, y: number }
    done?: () => void
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)

export class KwBits extends Container {
    private readonly bits: Bit[] = []
    private readonly pool: Sprite[] = []

    constructor(private readonly tex: KwTextures, private readonly max = 420) {
        super()
        this.eventMode = 'none'
    }

    spawn(o: KwBitOptions) {
        if (this.bits.length >= this.max) {
            o.done?.()
            return
        }
        const sprite = this.pool.pop() ?? new Sprite()
        sprite.texture = o.texture
        sprite.anchor.set(0.5)
        sprite.position.set(o.x, o.y)
        sprite.rotation = o.spin ? Math.random() * 6 : 0
        sprite.tint = o.tint ?? 0xffffff
        sprite.alpha = o.alpha ?? 1
        sprite.blendMode = o.add ? 'add' : 'normal'
        const scale = o.size / o.texture.width
        sprite.scale.set(scale)
        this.addChild(sprite)
        this.bits.push({
            sprite,
            vx: o.vx ?? 0,
            vy: o.vy ?? 0,
            spin: o.spin ?? 0,
            gravity: o.gravity ?? 0,
            drag: o.drag ?? 0,
            life: o.life ?? 1,
            age: 0,
            fade: o.alpha ?? 1,
            scale,
            grow: o.grow ?? 0,
            sway: o.sway ?? 0,
            frames: o.frames ?? null,
            rate: o.rate ?? 16,
            to: o.to ? { ...o.to, fx: o.x, fy: o.y } : null,
            done: o.done ?? null
        })
    }

    update(dt: number) {
        for (let i = this.bits.length - 1; i >= 0; i--) {
            const b = this.bits[i]!
            b.age += dt
            const f = b.age / b.life
            if (f >= 1) {
                b.done?.()
                this.removeChild(b.sprite)
                this.pool.push(b.sprite)
                this.bits[i] = this.bits[this.bits.length - 1]!
                this.bits.pop()
                continue
            }
            const s = b.sprite
            if (b.to) {
                const k = f * f * (3 - 2 * f)
                const lift = Math.sin(f * Math.PI)
                s.x = b.to.fx + (b.to.x - b.to.fx) * k + b.vx * lift
                s.y = b.to.fy + (b.to.y - b.to.fy) * k + b.vy * lift
            } else {
                b.vy += b.gravity * dt
                const keep = Math.max(0, 1 - b.drag * dt)
                b.vx *= keep
                b.vy *= keep
                s.x += b.vx * dt + (b.sway ? Math.sin(b.age * 5 + b.life * 40) * b.sway * dt : 0)
                s.y += b.vy * dt
            }
            s.rotation += b.spin * dt
            s.scale.set(b.scale * (1 + b.grow * f))
            s.alpha = b.fade * (f < 0.12 ? f / 0.12 : f > 0.65 ? (1 - f) / 0.35 : 1)
            if (b.frames) s.texture = b.frames[Math.floor(b.age * b.rate) % b.frames.length]!
        }
    }

    bubbles(x: number, y: number, n: number, spread: number, power = 1) {
        for (let i = 0; i < n; i++) {
            this.spawn({
                texture: this.tex.bubble, x: x + rand(-spread, spread), y: y + rand(-spread, spread) * 0.6,
                vx: rand(-90, 90) * power, vy: rand(-150, 10) * power, gravity: -260, drag: 1.4,
                life: rand(0.6, 1.5), size: rand(5, 21), sway: 34, alpha: rand(0.5, 0.95)
            })
        }
    }

    /** A symbol giving way: chips of itself, a puff and a rush of bubbles. */
    burst(x: number, y: number, size: number, tint: number, rich = false) {
        const n = rich ? 11 : 7
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2
            const v = rand(120, 380)
            this.spawn({
                texture: this.tex.shard, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, gravity: 420, drag: 1.9,
                spin: rand(-9, 9), life: rand(0.45, 0.95), size: rand(6, 17), tint
            })
        }
        this.spawn({ texture: this.tex.glow, x, y, life: 0.34, size: size * 1.2, grow: 0.9, tint, add: true, alpha: 0.9 })
        this.spawn({ texture: this.tex.smoke, x, y, vy: -30, life: 0.7, size: size * 1.1, grow: 0.8, tint: 0x9fdfe0, alpha: 0.42 })
        this.bubbles(x, y, rich ? 6 : 4, size * 0.3)
    }

    sparks(x: number, y: number, n: number, tint: number, power = 1) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2
            const v = rand(60, 420) * power
            this.spawn({ texture: this.tex.glow, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.6, life: rand(0.3, 0.9), size: rand(6, 20), tint, add: true })
        }
    }

    coin(x: number, y: number, vx: number, vy: number, size: number) {
        this.spawn({ texture: this.tex.symbols[6]![0]!, x, y, vx, vy, gravity: 620, drag: 0.7, life: rand(1.8, 2.8), size, frames: this.tex.symbols[6]!, rate: rand(18, 34) })
    }

    clear() {
        for (const b of this.bits) this.removeChild(b.sprite)
        this.bits.length = 0
    }
}

/** A number in the machine's gilt figures. */
export class KwNumber extends Container {
    private readonly sprites: Sprite[] = []
    private shown = ''

    constructor(private readonly tex: KwTextures, private readonly size: number, private readonly maxWidth = Infinity) {
        super()
        this.eventMode = 'none'
    }

    set(value: string) {
        if (value === this.shown) return
        this.shown = value
        const k = this.size / this.tex.glyphHeight * 1.45
        let x = 0
        const chars = [...value].filter(ch => ch === ' ' || this.tex.glyphs[ch])
        chars.forEach((ch, i) => {
            let s = this.sprites[i]
            if (!s) {
                s = new Sprite()
                s.anchor.set(0.5)
                this.sprites.push(s)
                this.addChild(s)
            }
            const g = this.tex.glyphs[ch]
            s.visible = !!g
            if (!g) {
                x += 26 * k
                return
            }
            s.texture = g.texture
            s.scale.set(k)
            // Points and commas need air, or 32,5 reads as 325.
            const adv = ch === '.' || ch === ',' ? g.adv + 15 : g.adv
            s.position.set(x + adv * k / 2, 0)
            x += adv * k
        })
        for (let i = chars.length; i < this.sprites.length; i++) this.sprites[i]!.visible = false
        for (const s of this.sprites) s.x -= x / 2
        // Long figures shrink to fit what they stand in.
        const fit = Math.min(1, this.maxWidth / Math.max(1, x))
        for (const s of this.sprites) {
            s.x *= fit
            s.scale.set(k * fit)
        }
    }
}

// Supernova 7s: the room. One rendered rib, repeated into the distance with a
// dying star at the far end; the light runs along it and the whole thing can
// be flown through.
import { Container, Sprite } from 'pixi.js'
import type { Texture } from 'pixi.js'

const RIBS = 10
/** How much smaller each rib looks than the one before it. */
const STEP = 1.34
/** The rib's opening in its picture (of 44 × 34 units). */
const OPEN_W = 30 / 44
const OPEN_H = 21 / 34

export class NovaTunnel {
    readonly view = new Container()
    /** Flight speed in ribs a second. */
    speed = 0
    /** Brightness of the strips, 0-1. */
    light = 0.4
    /** A pulse running towards the player: strength and how fast. */
    pulse = 0.35
    pace = 0.35
    /** Tint of the light. */
    color = 0xffffff
    /** The star at the end. */
    star = 0.5
    private readonly ribs: { body: Sprite, strip: Sprite }[] = []
    private readonly core: Sprite
    private readonly halo: Sprite
    private readonly rays: Sprite[] = []
    private travel = 0
    private phase = 0
    private width = 1
    private height = 1

    constructor(rib: Texture, strip: Texture, glow: Texture, ray: Texture) {
        this.halo = new Sprite(glow)
        this.halo.anchor.set(0.5)
        this.halo.blendMode = 'add'
        this.halo.tint = 0xff4a1c
        this.core = new Sprite(glow)
        this.core.anchor.set(0.5)
        this.core.blendMode = 'add'
        this.core.tint = 0xffd9a0
        for (let i = 0; i < 2; i++) {
            const sprite = new Sprite(ray)
            sprite.anchor.set(0.5)
            sprite.blendMode = 'add'
            sprite.tint = i ? 0xff7a2c : 0xffc27a
            this.rays.push(sprite)
        }
        this.view.addChild(this.halo)
        // Far ribs first: the near ones cover them.
        for (let i = 0; i < RIBS; i++) {
            const body = new Sprite(rib)
            body.anchor.set(0.5)
            const light = new Sprite(strip)
            light.anchor.set(0.5)
            light.blendMode = 'add'
            this.ribs.push({ body, strip: light })
            this.view.addChild(body, light)
        }
        this.view.addChild(this.core, ...this.rays)
    }

    resize(width: number, height: number) {
        this.width = width
        this.height = height
    }

    update(dt: number, time: number, driftX: number, driftY: number) {
        this.travel += this.speed * dt
        this.phase += this.pace * dt * (1 + Math.abs(this.speed) * 0.4)
        // An upright screen gets a narrower tunnel, or its walls would be out of sight.
        const squash = Math.max(0.5, Math.min(1, this.width / this.height * 0.86))
        const near = Math.max(this.width / (44 * OPEN_W * squash), this.height * 1.18 / (34 * OPEN_H)) * 1.22
        const slide = ((this.travel % 1) + 1) % 1
        for (let i = 0; i < RIBS; i++) {
            const rib = this.ribs[i]!
            // Depth 0 is the nearest rib, just out of the picture.
            const depth = RIBS - 1 - i - slide
            const scale = near * STEP ** -depth
            const w = 44 * scale * squash
            const h = 34 * scale
            const x = driftX * STEP ** -depth
            const y = driftY * STEP ** -depth
            for (const sprite of [rib.body, rib.strip]) {
                sprite.width = w
                sprite.height = h
                sprite.position.set(x, y)
            }
            const far = Math.max(0, Math.min(1, depth / (RIBS - 1)))
            // The dark middle distance; the star lights the far end again.
            const base = 0.1 + 0.34 * (1 - far) ** 1.6 + 0.3 * this.star * far ** 3
            const wave = Math.max(0, Math.cos((this.phase + far * 1.1) * Math.PI * 2)) ** 6
            const lit = this.light * (0.55 + 0.45 * (1 - far)) + this.pulse * wave
            const grey = Math.min(255, Math.round(255 * Math.min(1, base * (0.6 + 0.9 * lit))))
            rib.body.tint = (grey << 16) | (Math.round(grey * 0.86) << 8) | Math.round(grey * 0.84)
            rib.strip.alpha = Math.min(1, lit) * (depth < 0 ? 1 + depth : 1)
            // Warm where it is dim, white where it is bright.
            const heat = Math.min(1, lit)
            const r = this.color >> 16 & 255
            const g = Math.round((this.color >> 8 & 255) * (0.5 + 0.42 * heat))
            const b = Math.round((this.color & 255) * (0.2 + 0.6 * heat))
            rib.strip.tint = (r << 16) | (g << 8) | b
        }
        const reach = near * STEP ** -(RIBS - 2) * 21
        const beat = 1 + 0.05 * Math.sin(time * 2.1) + 0.03 * Math.sin(time * 5.3)
        this.halo.width = this.halo.height = reach * (5.5 + this.star * 6) * beat
        this.halo.alpha = Math.min(1, 0.35 + this.star * 0.6)
        this.core.width = this.core.height = reach * (1.4 + this.star * 2.2) * beat
        this.core.alpha = Math.min(1, 0.6 + this.star * 0.5)
        this.rays.forEach((ray, i) => {
            ray.width = ray.height = reach * (3.4 + this.star * 7) * (i ? 0.8 : 1)
            ray.rotation = time * (i ? -0.05 : 0.07)
            ray.alpha = Math.min(1, 0.22 + this.star * 0.6)
        })
    }
}

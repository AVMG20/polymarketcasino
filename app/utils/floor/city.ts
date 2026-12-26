import type { Container, Sprite, Texture } from 'pixi.js'
import type { CityId } from '#shared/cities'
import type { TextureBank } from './art/bank'
import { drawSky, skyTwinkles } from './art/city'
import type { FxTextures } from './art/fx'
import { drawSprite, forgetSprite, spriteImage, spriteMeta } from './art/sprites'
import { project } from './iso'

type Pixi = typeof import('pixi.js')

interface CityContext {
    PIXI: Pixi
    bank: TextureBank
    fx: FxTextures
    reduced: boolean
}

/** The sky's canvas, stretched to cover the screen. */
const SKY = 720
/** Where the surroundings can be seen: the picture's box, minus its faded rim. */
const AREA = { minX: -1050, maxX: 1050, minY: -470, maxY: 1020 }
/** The foot of the casino's foundation: the street's height. */
const STREET = -16
/** On a phone the picture is scaled down to this share: as sharp as the floor there, at half the memory. */
const PHONE_SCALE = 0.72

interface Mover {
    update: (dt: number, t: number) => void
}

/**
 * The city the casino stands in: its sky (screen space, `sky`) and one large
 * rendered picture of the surroundings under the building (`ground`, in the
 * world), with a few cheap moving things over it: cars, rain, snow, waves,
 * stars. Nothing moves under reduced motion.
 */
export class CityView {
    readonly sky: Container
    readonly ground: Container
    private readonly backdrop: Sprite
    private readonly movers: Mover[] = []
    private readonly texture: Texture | null = null
    private stars: { sprite: Sprite, x: number, y: number, phase: number }[] = []
    private t = 0

    constructor(private readonly ctx: CityContext, readonly id: CityId) {
        const { PIXI, bank, fx } = ctx
        this.sky = new PIXI.Container()
        this.ground = new PIXI.Container()
        const baked = bank.get(`sky:${id}`, () => bank.bake(SKY, SKY, 0, 0, (_p, c) => drawSky(c, SKY, id)))
        this.backdrop = new PIXI.Sprite(baked.texture)
        this.backdrop.anchor.set(0.5)
        this.sky.addChild(this.backdrop)
        for (const s of skyTwinkles(id)) {
            const sprite = new PIXI.Sprite(fx.glow.texture)
            sprite.anchor.set(0.5)
            sprite.scale.set(0.07)
            sprite.alpha = 0.7
            sprite.blendMode = 'add'
            this.sky.addChild(sprite)
            this.stars.push({ sprite, x: s.x, y: s.y, phase: Math.random() * 6 })
        }

        const key = `cities/${id}`
        const meta = spriteMeta(key)
        const image = spriteImage(key)
        if (meta && image) {
            const phone = Math.min(window.innerWidth, window.innerHeight) < 520
            this.texture = new PIXI.Texture({ source: new PIXI.ImageSource({ resource: phone ? shrink(image) : image, autoGenerateMipmaps: true, scaleMode: 'linear' }) })
            // The full picture is no longer needed: let the browser drop it.
            if (phone) forgetSprite(key)
            const art = new PIXI.Sprite(this.texture)
            art.position.set(-meta.ox, -meta.oy)
            art.setSize(meta.w, meta.h)
            this.ground.addChild(art)
            if (!ctx.reduced) this.life()
        }
    }

    resize(w: number, h: number) {
        const k = Math.max(w, h) / SKY
        this.backdrop.position.set(w / 2, h / 2)
        this.backdrop.scale.set(k)
        for (const s of this.stars) s.sprite.position.set(w / 2 + (s.x - 0.5) * SKY * k, h / 2 + (s.y - 0.5) * SKY * k)
    }

    update(dt: number) {
        if (this.ctx.reduced) return
        this.t += dt
        for (const s of this.stars) s.sprite.alpha = 0.45 + 0.45 * Math.sin(this.t * 1.7 + s.phase)
        for (const m of this.movers) m.update(dt, this.t)
    }

    destroy() {
        this.sky.destroy({ children: true })
        this.ground.destroy({ children: true })
        this.texture?.destroy(true)
        this.ctx.bank.drop(`sky:${this.id}`)
        this.ctx.bank.drop('city:')
    }

    private life() {
        switch (this.id) {
            case 'polynux':
                this.traffic(26.9, 29.5, 4, 0xb9a6d8)
                break
            case 'neon':
                this.traffic(27.3, 29.5, 4, 0x9c96d8, ['y'])
                this.fall(90, 'rain')
                break
            case 'dunes':
                this.traffic(27.2, 29.4, 4, 0xe0b0a8)
                break
            case 'isla':
                this.waves()
                break
            case 'alps':
                this.fall(110, 'snow')
                break
            case 'orbit':
                this.beacons()
        }
    }

    private glow(tint: number, sx: number, sy = sx, alpha = 0): Sprite {
        const s = new this.ctx.PIXI.Sprite(this.ctx.fx.glow.texture)
        s.anchor.set(0.5)
        s.blendMode = 'add'
        s.tint = tint
        s.scale.set(sx, sy)
        s.alpha = alpha
        this.ground.addChild(s)
        return s
    }

    /** Cars on the two streets in front: one lane each way at gx or gy = `near` and `far`, in the evening's colour. */
    private traffic(near: number, far: number, count: number, tint: number, axes: ('x' | 'y')[] = ['x', 'y']) {
        const FROM = -17
        const TO = 45
        const { PIXI, bank } = this.ctx
        for (let i = 0; i < count; i++) {
            const axis = axes[i % axes.length]!
            const forward = Math.floor(i / axes.length) % 2 === 0
            const dir = forward ? 1 : -1
            const lane = forward ? near : far
            const key = `rooms/car-${i % 4}-${axis === 'x' ? (forward ? 'e' : 'w') : (forward ? 's' : 'n')}`
            const meta = spriteMeta(key)
            if (!meta) continue
            const baked = bank.get(`city:${key}`, () => bank.bake(meta.w, meta.h, meta.ox, meta.oy, (p) => {
                const [x, y, w, d] = axis === 'x' ? [0.25, 1, 2.5, 1] : [1, 0.25, 1, 2.5]
                p.shadow([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], 6, 0.5, 0)
                drawSprite(p, key)
            }, true))
            const beam = this.glow(0xffdf9e, 1.3, 0.62)
            const car = new PIXI.Sprite(baked.texture)
            car.anchor.set(baked.ox / baked.width, baked.oy / baked.height)
            car.tint = tint
            this.ground.addChild(car)
            const speed = 3.2 + Math.random() * 1.4
            let at = FROM + ((i + 0.5) / count) * (TO - FROM)
            this.movers.push({
                update: (dt) => {
                    at += speed * dt * dir
                    if (at > TO) at = FROM
                    if (at < FROM) at = TO
                    // Out of and into the haze at the picture's edge.
                    const seen = Math.max(0, Math.min(1, (Math.min(at - FROM, TO - at) - 1) / 7))
                    const p = axis === 'x' ? project(at - 1.5, lane - 1.5, STREET) : project(lane - 1.5, at - 1.5, STREET)
                    car.position.set(p.x, p.y)
                    car.alpha = seen
                    const b = axis === 'x' ? project(at + dir * 2, lane, STREET) : project(lane, at + dir * 2, STREET)
                    beam.position.set(b.x, b.y)
                    beam.alpha = seen * 0.3
                }
            })
        }
    }

    /** Rain or snow over the surroundings (the building hides what falls behind it). */
    private fall(count: number, kind: 'rain' | 'snow') {
        const rain = kind === 'rain'
        const drops = Array.from({ length: count }, () => {
            const s = this.glow(rain ? 0x9fc8ff : 0xffffff, rain ? 0.018 : 0.03 + Math.random() * 0.045, rain ? 0.3 : undefined, rain ? 0.4 : 0.75)
            if (rain) s.rotation = 0.16
            else s.scale.y = s.scale.x
            s.position.set(AREA.minX + Math.random() * (AREA.maxX - AREA.minX), AREA.minY + Math.random() * (AREA.maxY - AREA.minY))
            return { s, v: rain ? 620 + Math.random() * 260 : 26 + Math.random() * 26, phase: Math.random() * 6 }
        })
        this.movers.push({
            update: (dt, t) => {
                for (const d of drops) {
                    d.s.y += d.v * dt
                    d.s.x += (rain ? -d.v * 0.16 : Math.sin(t * 0.8 + d.phase) * 14) * dt
                    if (d.s.y > AREA.maxY) {
                        d.s.y = AREA.minY
                        d.s.x = AREA.minX + Math.random() * (AREA.maxX - AREA.minX)
                    }
                }
            }
        })
    }

    /** Glints on the lagoon round the island. */
    private waves() {
        const glints = Array.from({ length: 34 }, () => ({ s: this.glow(0xe2fffb, 0.5, 0.09), k: Math.random(), speed: 0.2 + Math.random() * 0.25 }))
        const move = (g: typeof glints[number]) => {
            const a = Math.random() * Math.PI * 2
            const r = 18 + Math.random() * 7
            // Out from the middle of the block, square-ish like the beach.
            const k = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.72
            const p = project(11 + Math.cos(a) * k, 11 + Math.sin(a) * k, STREET - 14)
            g.s.position.set(p.x, p.y)
            g.s.scale.set(0.3 + Math.random() * 0.5, 0.06 + Math.random() * 0.05)
        }
        glints.forEach(move)
        this.movers.push({
            update: (dt) => {
                for (const g of glints) {
                    g.k += dt * g.speed
                    if (g.k >= 1) {
                        g.k = 0
                        move(g)
                    }
                    g.s.x -= dt * 4
                    g.s.alpha = Math.sin(g.k * Math.PI) * 0.55
                }
            }
        })
    }

    /** The station's edge lights run round the deck; now and then a shooting star. */
    private beacons() {
        const corners: [number, number][] = [[-0.89, -20.5], [22.89, -20.5], [31.5, -0.89], [31.5, 22.89], [22.89, 31.5], [-0.89, 31.5], [-9.5, 22.89], [-9.5, -0.89]]
        corners[0] = [-0.89, -9.5]
        corners[1] = [22.89, -9.5]
        const lamps = corners.map(([gx, gy], i) => {
            const s = this.glow(i % 2 ? 0x4fe6ff : 0xb56bff, 0.5)
            const p = project(gx, gy, STREET - 2)
            s.position.set(p.x, p.y)
            return s
        })
        const star = this.glow(0xe8f4ff, 0.9, 0.035)
        star.rotation = 0.42
        let next = 4
        let k = 1
        this.movers.push({
            update: (dt, t) => {
                lamps.forEach((s, i) => {
                    s.alpha = 0.25 + 0.75 * Math.max(0, Math.sin(t * 1.6 - i * (Math.PI / 4))) ** 3
                })
                if (k >= 1) {
                    star.alpha = 0
                    next -= dt
                    if (next > 0) return
                    next = 7 + Math.random() * 9
                    k = 0
                    star.position.set(-900 + Math.random() * 700, -430 + Math.random() * 120)
                }
                k += dt * 1.3
                star.x += 640 * dt
                star.y += 290 * dt
                star.alpha = Math.sin(Math.min(1, k) * Math.PI)
            }
        })
    }
}

function shrink(image: HTMLImageElement): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * PHONE_SCALE)
    canvas.height = Math.round(image.naturalHeight * PHONE_SCALE)
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
}

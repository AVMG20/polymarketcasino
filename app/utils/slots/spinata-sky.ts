// Behind the box: a paper sky over the plaza. A pleated sun sinks as fiesta stars land and a
// paper moon takes over for the free spins, with rosette fireworks over the town.
import type { Container, Graphics, Sprite } from 'pixi.js'
import { CONFETTI, LAND_TOP, type SpinataArt } from './spinata-art'
import { backOut, easeIn, easeInOut, easeOut, lerp, rand, type SpinataClock } from './spinata-clock'
import type { PigFx } from './piggyriot-fx'

const LAND_W = 1920
const LAND_H = 1080
/** The mission in the plaza picture: what every crop keeps in view. */
const FOCUS = 1500

export class SpinataSky {
    readonly view: Container
    /** Between the sky and the mountains. */
    readonly far: Container
    private readonly skies: Record<'day' | 'dusk' | 'night', Sprite>
    private readonly sun: Sprite
    private readonly moon: Sprite
    private readonly clouds: { view: Container, x: number, y: number, speed: number, thread: Graphics }[] = []
    private readonly land: Container
    private readonly lands: Sprite[]
    private readonly flags: Sprite[] = []
    private readonly bunting: Container
    private readonly string: Graphics
    private width = 1
    private height = 1
    private time = 0
    private sunAt = { x: 0, y: 0, r: 100 }
    /** 0 noon-ish, 1 the sun touches the hills. */
    dusk = 0
    night = 0

    constructor(private readonly art: SpinataArt, private readonly clock: SpinataClock, private readonly fx: PigFx, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        const sprite = (name: string, parent: Container, ax = 0.5, ay = 0.5) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(ax, ay)
            parent.addChild(s)
            return s
        }
        this.skies = { day: sprite('sky-day', this.view, 0, 0), dusk: sprite('sky-dusk', this.view, 0, 0), night: sprite('sky-night', this.view, 0, 0) }
        this.far = new P.Container()
        this.sun = sprite('sun-day', this.view)
        this.moon = sprite('sun-night', this.view)
        for (const [name, x, y, speed] of [['cloud-0', 0.12, 0.15, 5], ['cloud-1', 0.52, 0.06, 8], ['cloud-0', 0.96, 0.22, 4]] as const) {
            const view = new P.Container()
            const thread = new P.Graphics()
            view.addChild(thread)
            sprite(name, view)
            this.view.addChild(view)
            this.clouds.push({ view, x, y, speed, thread })
        }
        this.view.addChild(this.far)
        this.land = new P.Container()
        this.view.addChild(this.land)
        this.lands = ['land-day', 'land-night'].map((name) => {
            const s = sprite(name, this.land, 0, 0)
            s.y = LAND_TOP
            return s
        })
        this.bunting = new P.Container()
        this.view.addChild(this.bunting)
        this.string = new P.Graphics()
        this.bunting.addChild(this.string)
        for (let i = 0; i < 26; i++) this.flags.push(sprite(`flag-${i % 6}`, this.bunting, 0.5, 0.02))
    }

    /** `sun` is where it hangs by day (behind the burro), `floor` where the table starts. */
    resize(width: number, height: number, floor: number, sun: { x: number, y: number, r: number }) {
        this.width = width
        this.height = height
        for (const s of Object.values(this.skies)) {
            s.width = width
            s.height = height
        }
        // Stars stay round.
        this.skies.night.scale.set(Math.max(width / 960, height / 540))
        const scale = Math.max(width / LAND_W, (floor + 40) / LAND_H * 0.92, 0.5)
        this.land.scale.set(scale)
        const x = width >= LAND_W * scale - 1 ? 0 : Math.max(width - LAND_W * scale, Math.min(0, width * (width > floor * 1.2 ? 0.8 : 0.5) - FOCUS * scale))
        // Its lower hills run on behind the table.
        this.land.position.set(x, floor + 60 * scale - 930 * scale)
        this.sunAt = sun
        for (const cloud of this.clouds) {
            const k = Math.max(0.42, Math.min(0.95, width / 1500))
            cloud.view.scale.set(k)
            cloud.thread.clear()
            for (const side of [-52, 48]) cloud.thread.moveTo(side, 0).lineTo(side, -900).stroke({ width: 1.5, color: 0xfffaf0, alpha: 0.75 })
        }
        // Papel picado along the top, in two swags.
        const count = Math.min(this.flags.length, Math.max(9, Math.round(width / 58)))
        const w = width / count
        const swag = (t: number) => -8 + Math.abs(Math.sin(t * Math.PI * 2)) * Math.min(46, height * 0.05)
        this.string.clear().moveTo(-10, swag(0))
        for (let i = 1; i <= 60; i++) this.string.lineTo(width * i / 60, swag(i / 60))
        this.string.stroke({ width: 2, color: 0xfff6e0, alpha: 0.9 })
        this.flags.forEach((flag, i) => {
            flag.visible = i < count
            const t = (i + 0.5) / count
            flag.position.set(t * width, swag(t))
            flag.scale.set(w * 0.92 / flag.texture.orig.width)
        })
    }

    /** Let the evening in: 0 to 1 by the stars that landed. */
    sink(dusk: number, ms = 700) {
        const from = this.dusk
        if (Math.abs(from - dusk) < 0.001) return Promise.resolve()
        return this.clock.tween(ms, k => (this.dusk = lerp(from, dusk, k)), easeInOut, 0, this.sun)
    }

    setNight(night: number, ms = 1100) {
        const from = this.night
        return this.clock.tween(ms, k => (this.night = lerp(from, night, k)), easeInOut, 0, this.moon)
    }

    /** A paper rosette bursts open at (x, y), folds and rains confetti. */
    async firework(x: number, y: number, size: number, dye = CONFETTI[Math.floor(Math.random() * CONFETTI.length)]!) {
        const { P } = this.art
        const from = { x: x + rand(-60, 60), y: this.height * 0.72 }
        const spark = new P.Sprite(this.art.get('soft'))
        spark.anchor.set(0.5)
        spark.scale.set(0.16)
        spark.tint = 0xffe9a8
        this.far.addChild(spark)
        await this.clock.tween(520, (k) => {
            spark.position.set(lerp(from.x, x, k), lerp(from.y, y, k))
            spark.scale.set(0.16 * (1 - k * 0.4), 0.3)
        }, easeOut)
        spark.destroy()
        const fan = new P.Container()
        fan.position.set(x, y)
        const glow = new P.Sprite(this.art.get('soft'))
        glow.anchor.set(0.5)
        glow.tint = dye
        glow.blendMode = 'add'
        fan.addChild(glow)
        const discs = [1, 0.64, 0.3].map((r, i) => {
            const s = new P.Sprite(this.art.get('fan'))
            s.anchor.set(0.5)
            s.tint = i === 1 ? 0xfff0d2 : dye
            fan.addChild(s)
            return { s, r }
        })
        this.far.addChild(fan)
        const unit = size / 160
        await this.clock.tween(420, (k) => {
            glow.scale.set(size / 128 * 2.6 * k)
            glow.alpha = 0.6 * k
            discs.forEach(({ s, r }, i) => {
                s.scale.set(unit * r * Math.max(0, k * (1 + i * 0.12)))
                s.rotation = (i % 2 ? 1 : -1) * (1 - k) * 2.4
            })
        }, backOut(1.6))
        this.fx.spray({ texture: this.art.get('bit'), count: this.quiet ? 4 : 14, x, y, spread: size * 0.3, speed: [size * 0.4, size * 1.4], scale: [0.25, 0.55], gravity: size * 1.1, drag: 1.6, spin: 5, flip: true, life: [1, 2], tint: CONFETTI })
        await this.clock.tween(620, (k) => {
            fan.alpha = 1 - k
            fan.y = y + k * size * 0.25
            fan.scale.set(1 + k * 0.12)
            for (const { s } of discs) s.rotation += 0.006
        }, easeIn, 260)
        fan.destroy({ children: true })
    }

    tick(ms: number, drift: { x: number, y: number }) {
        this.time += ms / 1000
        const { dusk, night, sunAt } = this
        this.skies.dusk.alpha = Math.min(1, dusk * 1.15)
        this.skies.night.alpha = night
        this.sun.position.set(sunAt.x + drift.x * 4, lerp(sunAt.y, this.height * 0.94, Math.min(1, dusk * 0.62 + night * 0.6)) + drift.y * 2)
        this.sun.scale.set(sunAt.r / 212 * (1 + dusk * 0.12))
        this.sun.rotation = this.quiet ? 0 : this.time * 0.025
        this.sun.tint = this.art.P.Color.shared.setValue([1, 1 - dusk * 0.2, 1 - dusk * 0.35]).toNumber()
        this.sun.visible = night < 0.99
        this.moon.visible = night > 0.01
        this.moon.position.set(sunAt.x + drift.x * 4, lerp(-sunAt.r * 1.4, sunAt.y, night) + drift.y * 2)
        this.moon.scale.set(sunAt.r / 212 * 0.86)
        this.moon.rotation = this.quiet ? 0 : -this.time * 0.018
        const shade = (r: number, g: number, b: number) => this.art.P.Color.shared.setValue([lerp(1, r, night), lerp(1, g, night), lerp(1, b, night)]).toNumber()
        for (const cloud of this.clouds) {
            const span = this.width + 420
            const x = ((cloud.x * this.width + this.time * cloud.speed + 210) % span + span) % span - 210
            cloud.view.position.set(x + drift.x * 7, cloud.y * this.height + Math.sin(this.time * 0.6 + cloud.x * 9) * 4 + 30)
            cloud.view.rotation = Math.sin(this.time * 0.5 + cloud.x * 7) * 0.02
            cloud.view.children[1]!.tint = shade(0.42, 0.34, 0.78)
            cloud.view.alpha = 1 - night * 0.35
        }
        this.lands[0]!.visible = night < 0.99
        this.lands[1]!.alpha = night
        this.lands[0]!.tint = this.art.P.Color.shared.setValue([1, 1 - dusk * 0.12, 1 - dusk * 0.1]).toNumber()
        this.land.pivot.set(drift.x * -9, 0)
        // It makes room for the lanterns.
        this.bunting.y = -night * 190
        this.bunting.visible = night < 0.99
        this.flags.forEach((flag, i) => {
            if (!flag.visible) return
            const gust = this.quiet ? 0 : Math.sin(this.time * 1.8 - i * 0.55) * 0.5 + Math.sin(this.time * 0.7 - i * 0.2) * 0.5
            flag.skew.x = gust * 0.09
            flag.scale.y = flag.scale.x * (1 - Math.abs(gust) * 0.07)
            flag.tint = shade(0.74, 0.62, 0.96)
        })
    }

}

export const fireworkAt = (width: number, height: number) => ({ x: rand(0.06, 0.94) * width, y: rand(0.1, 0.34) * height, size: rand(0.1, 0.17) * Math.min(width, height * 1.1) })

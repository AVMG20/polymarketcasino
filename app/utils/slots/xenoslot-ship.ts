// Xeno in his saucer: he hovers, looks at what you do, has opinions about it, and picks things up with the beam.
import type { Container, Sprite } from 'pixi.js'
import type { XenoArt } from './xenoslot-art'
import { backOut, clamp, easeInOut, lerp, linear, rand, type Clock } from './piggyriot-clock'

export type XenoMood = 'rest' | 'wow' | 'joy' | 'rich'

const BULBS = 11

export class XenoShip {
    readonly view: Container
    /** The hull and all that is in it: it bobs and leans. */
    private readonly boat: Container
    private readonly beamBox: Container
    private readonly beams: Sprite[] = []
    private readonly head: Container
    private readonly faces: Partial<Record<XenoMood | 'blink', Sprite>> = {}
    private readonly hand: Sprite
    private readonly bulbs: Sprite[] = []
    private readonly under: Sprite
    private mood: XenoMood = 'rest'
    private hold = 0
    private blinkIn = 3000
    private time = 0
    private lean = 0
    private want = 0
    private look = 0
    private bounce = 0
    private wave = 0
    private power = 0
    /** Faster lights and a deeper hum: something is on. */
    heat = 0

    constructor(private readonly art: XenoArt, private readonly clock: Clock, private readonly quiet: boolean) {
        this.view = art.box()
        this.beamBox = art.box(this.view)
        this.beamBox.alpha = 0
        for (const [tint, w] of [[0x6dff2a, 1], [0xf2ffb0, 0.5]] as const) {
            const beam = art.sprite('beam', this.beamBox)
            beam.anchor.set(0.5, 0)
            beam.tint = tint
            beam.blendMode = 'add'
            beam.label = String(w)
            this.beams.push(beam)
        }
        this.boat = art.box(this.view)
        this.under = art.sprite('soft', this.boat)
        this.under.position.set(0, 134)
        this.under.scale.set(3.4, 1.1)
        this.under.tint = 0x9dff4a
        this.under.blendMode = 'add'
        this.hand = art.sprite('hand', this.boat)
        this.hand.position.set(118, 60)
        this.head = art.box(this.boat)
        for (const mood of ['rest', 'blink', 'wow', 'joy', 'rich'] as const) {
            const face = this.faces[mood] = art.sprite(`xeno-${mood}`, this.head)
            face.visible = mood === 'rest'
        }
        art.sprite('dome', this.boat)
        art.sprite('hull', this.boat)
        for (let i = 0; i < BULBS; i++) {
            const a = Math.PI * (i + 0.5) / BULBS
            const glow = art.sprite('soft', this.boat)
            glow.position.set(-Math.cos(a) * 204, 63 + Math.sin(a) * 31 + 8)
            glow.tint = 0xffc23a
            glow.blendMode = 'add'
            this.bulbs.push(glow)
        }
    }

    feel(mood: XenoMood, ms = 1200, hop = 0) {
        this.mood = mood
        this.hold = ms
        this.show(mood)
        if (hop) this.bounce = Math.max(this.bounce, hop)
        if (mood === 'joy') this.wave = Math.max(this.wave, ms)
    }

    calm() {
        this.hold = 0
        this.mood = 'rest'
        this.show('rest')
    }

    private show(name: XenoMood | 'blink') {
        for (const [key, face] of Object.entries(this.faces)) face.visible = key === name
    }

    /** −1 to 1: which way he looks. */
    glance(x: number) {
        this.want = clamp(x, -1, 1)
    }

    place(x: number, y: number, scale: number) {
        this.clock.cancel(this.view)
        this.view.position.set(x, y)
        this.view.scale.set(scale)
    }

    /** Over there, nose down, and a wobble when he stops. */
    async fly(x: number, y: number, scale: number, ms: number) {
        const { view } = this
        const [x0, y0, s0] = [view.x, view.y, view.scale.x]
        const tilt = clamp((x - x0) / 700, -1, 1) * 0.34
        const lift = Math.min(90, Math.hypot(x - x0, y - y0) * 0.14)
        await this.clock.tween(ms, (k) => {
            const e = easeInOut(k)
            view.position.set(lerp(x0, x, e), lerp(y0, y, e) - Math.sin(k * Math.PI) * lift)
            view.scale.set(lerp(s0, scale, e))
            this.lean = tilt * Math.sin(k * Math.PI * 1.6) * (1 - k * 0.6)
        }, linear, 0, view)
        this.lean = 0
    }

    /** The beam, `far` units down and `wide` across at the ground. */
    beam(on: boolean, far = 400, wide = 260, ms = 220) {
        for (const beam of this.beams) {
            beam.texture = this.art.get(wide > 600 ? 'flood' : 'beam')
            beam.scale.set(wide * Number(beam.label) / 256, far / 256)
        }
        const from = this.power
        return this.clock.tween(ms, k => (this.power = lerp(from, on ? 1 : 0, k)), undefined, 0, this.beams)
    }

    /** Something heavy came aboard. */
    gulp(size = 1) {
        void this.clock.tween(260, (k) => {
            const s = Math.sin(k * Math.PI) * 0.055 * size
            this.boat.scale.set(1 + s, 1 - s * 1.2)
        }, linear, 0, this.boat)
    }

    /** In screen terms: the mouth of the ship. */
    get hatch() {
        return { x: this.view.x, y: this.view.y + 140 * this.view.scale.y }
    }

    tick(ms: number) {
        this.time += ms / 1000
        const t = this.time
        if (this.hold > 0 && (this.hold -= ms) <= 0) this.calm()
        if (this.hold <= 0 && (this.blinkIn -= ms) < 0) {
            const shut = this.faces.blink!.visible
            this.show(shut ? 'rest' : 'blink')
            this.blinkIn = shut ? rand(1800, 5200) : 110
        }
        this.look = lerp(this.look, this.want, 1 - Math.exp(-ms / 160))
        this.bounce *= Math.exp(-ms / 420)
        const still = this.quiet ? 0 : 1
        const hop = Math.abs(Math.sin(t * 11)) * this.bounce * still
        this.head.position.set(this.look * 26, -hop * 20 + Math.sin(t * 2.2) * 2 * still)
        this.head.rotation = this.look * 0.07 + Math.sin(t * 9) * this.bounce * 0.07 * still
        this.wave = Math.max(0, this.wave - ms)
        const up = Math.min(1, this.wave / 200)
        this.hand.visible = up > 0
        this.hand.position.set(112, 80 - 92 * backOut(1)(up))
        this.hand.rotation = 0.25 + Math.sin(t * 13) * 0.3 * still
        this.boat.y = Math.sin(t * 1.7) * 9 * still
        this.boat.rotation = this.lean + Math.sin(t * 1.15) * 0.028 * still
        const speed = 5 + this.heat * 9
        this.bulbs.forEach((b, i) => {
            const on = Math.max(0, Math.sin(t * speed - i * 0.9))
            b.alpha = 0.15 + on * 0.85
            b.scale.set(0.4 + on * 0.3)
        })
        this.under.alpha = 0.32 + 0.1 * Math.sin(t * 3) + this.power * 0.5
        this.beamBox.visible = this.power > 0.01
        this.beamBox.position.set(0, 128 + this.boat.y)
        this.beamBox.alpha = this.power * (0.86 + 0.14 * Math.sin(t * 31) * still)
        const [, core] = this.beams
        if (core) core.alpha = 0.6 + 0.25 * Math.sin(t * 7)
    }
}

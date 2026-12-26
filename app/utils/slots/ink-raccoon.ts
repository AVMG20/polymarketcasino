// The raccoon of both Trash Panda slots, alive: a cut-out puppet that breathes, blinks, sways its tail and has opinions about
// what you win. 0 0 is between his feet; about 620 units tall, looking at you, his lamp on the right.
import type { Container, Sprite } from 'pixi.js'
import type { InkArt } from './ink-art'
import { backOut, clamp, easeInOut, easeOut, elastic, lerp, rand, type Clock } from './piggyriot-clock'

export type Mood = 'sly' | 'joy' | 'rich' | 'oh'

/** Where the parts hang (art/ink/raccoon.ts, `standing`). */
const HEAD = { x: 0, y: -412 }
const LAMP = { x: 82, y: -278 }
const SACK = { x: -84, y: -286 }

export class InkRaccoon {
    static readonly HEIGHT = 640
    readonly view: Container
    private readonly inner: Container
    private readonly head: Container
    private readonly tail: Sprite
    private readonly body: Sprite
    private readonly lamp: Container
    private readonly sack: Sprite | null
    private readonly scarf: Sprite | null
    private readonly faces: Record<string, Sprite> = {}
    private mood: Mood = 'sly'
    private time = rand(0, 10)
    private blinkIn = 2400
    private shut = 0
    private moodLeft = 0
    private energy = 0
    /** Extra turn of the lamp arm, and of the head. */
    aim = 0
    private look = 0
    private lookTo = 0
    private hopY = 0
    private low = 0

    constructor(private readonly art: InkArt, private readonly clock: Clock, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        this.inner = new P.Container()
        this.view.addChild(this.inner)
        this.tail = art.piece('raccoon', 'tail', this.inner)
        const stripes = art.game === 'stickypaws'
        this.sack = stripes ? art.piece('raccoon', 'swag', this.inner) : null
        this.sack?.position.set(SACK.x, SACK.y)
        this.body = art.piece('raccoon', 'body', this.inner)
        this.scarf = stripes ? art.piece('raccoon', 'scarf', this.inner) : null
        this.lamp = new P.Container()
        this.lamp.position.set(LAMP.x, LAMP.y)
        art.piece('raccoon', 'lamp', this.lamp)
        this.inner.addChild(this.lamp)
        this.head = new P.Container()
        this.head.position.set(HEAD.x, HEAD.y)
        this.inner.addChild(this.head)
        for (const name of ['sly', 'blink', 'joy', 'rich', 'oh']) {
            const face = this.faces[name] = art.piece('raccoon', `head-${name}`, this.head)
            face.visible = name === 'sly'
        }
    }

    /** Pull a face for a while. `energy` 0 to 1 is how much of him joins in. */
    feel(mood: Mood, ms = 1200, energy = 0.4) {
        if (mood !== this.mood && !this.head.destroyed) void this.clock.tween(420, k => this.head.scale.set(lerp(1.08, 1, k), lerp(0.9, 1, k)), elastic(2, 5), 0, this.head)
        this.mood = mood
        this.moodLeft = ms
        this.energy = Math.max(this.energy, energy)
    }

    calm() {
        this.moodLeft = 0
    }

    /** Look left (−1) to right (1), in his own drawing. */
    glance(to: number) {
        this.lookTo = clamp(to, -1, 1)
    }

    hop(height = 40, ms = 420) {
        if (this.quiet) return
        void this.clock.tween(ms, (k) => {
            this.hopY = -Math.sin(Math.min(1, k * 1.25) * Math.PI) * height * (k < 0.8 ? 1 : 0)
            const land = k > 0.8 ? Math.sin((k - 0.8) / 0.2 * Math.PI) : 0
            this.inner.scale.set(1 + 0.07 * land, 1 - 0.09 * land)
        }, t => t, 0, this.inner)
    }

    /** Swing the lamp up at something; `to` in radians, 0 is hanging as drawn. */
    async raise(to: number, ms = 320) {
        const from = this.aim
        await this.clock.tween(ms, k => (this.aim = lerp(from, to, k)), to ? backOut(1.6) : easeInOut, 0, this.lamp)
    }

    /** Where the light comes out, in the parent's space. */
    lens(): { x: number, y: number } {
        const parent = this.view.parent
        if (!parent) return { x: 0, y: 0 }
        return parent.toLocal({ x: 212, y: 40 }, this.lamp)
    }

    /** Sink behind something (`to` units), 0 to come back up. */
    async duck(to: number, ms = 260) {
        const from = this.low
        await this.clock.tween(ms, k => (this.low = lerp(from, to, k)), easeOut, 0, this.view)
    }

    tick(ms: number) {
        this.time += ms / 1000
        const t = this.time
        if (this.moodLeft > 0) this.moodLeft -= ms
        else if (this.mood !== 'sly') this.mood = 'sly'
        else this.energy = Math.max(0, this.energy - ms / 900)
        this.blinkIn -= ms
        if (this.blinkIn < 0) {
            this.shut = 130
            this.blinkIn = Math.random() < 0.2 ? 260 : rand(1800, 5200)
        }
        this.shut -= ms
        const face = this.mood === 'sly' && this.shut > 0 ? 'blink' : this.mood
        for (const [name, sprite] of Object.entries(this.faces)) sprite.visible = name === face
        this.look = lerp(this.look, this.lookTo, Math.min(1, ms / 180))

        const still = this.quiet ? 0.25 : 1
        const e = this.energy
        const breath = Math.sin(t * 1.9)
        const bop = Math.abs(Math.sin(t * 7.5)) * e
        this.inner.y = this.low + this.hopY - bop * 16 * still
        this.body.scale.y = this.body.scale.x * (1 + 0.012 * breath * still)
        this.head.position.set(HEAD.x + this.look * 12, HEAD.y - breath * 3.4 * still + Math.sin(t * 15) * 5 * e * still)
        this.head.rotation = (Math.sin(t * 0.9) * 0.022 + Math.sin(t * 7.5) * 0.07 * e) * still + this.look * 0.07
        this.tail.rotation = (Math.sin(t * 1.35) * 0.055 + Math.sin(t * 9) * 0.05 * e) * still
        this.lamp.rotation = this.aim + (Math.sin(t * 1.9 + 1) * 0.022 + Math.sin(t * 7.5 + 1) * 0.12 * e) * still
        if (this.sack) this.sack.rotation = (Math.sin(t * 1.5) * 0.018 + Math.sin(t * 7.5) * 0.05 * e) * still
        if (this.scarf) this.scarf.y = -breath * 2.4 * still
    }
}

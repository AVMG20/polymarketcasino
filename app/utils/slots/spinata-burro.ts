// The burro: a paper puppet on a rope. The body swings as a pendulum, everything jointed to
// it (head, ears, legs, tail) lags behind on its own spring, and a face goes over the head.
// He watches the pointer and the reels, and he knows what the stick is for.
import type { Container, Sprite, TilingSprite } from 'pixi.js'
import { BURRO_JOINTS, BURRO_SIZE, type SpinataArt } from './spinata-art'
import { backOut, clamp, easeIn, easeOut, elastic, lerp, linear, rand, type SpinataClock } from './spinata-clock'

export type BurroFace = 'calm' | 'blink' | 'happy' | 'worried' | 'panic' | 'dizzy'
type Limb = 'tail' | 'leg-fr' | 'leg-br' | 'leg-fl' | 'leg-bl' | 'ear-l' | 'ear-r' | 'head'

const KNOT = BURRO_JOINTS.knot!
/** The middle of his body, below the knot (window px). */
export const BURRO_BELLY = { x: -10, y: 150 }

interface Spring {
    view: Container
    turn: number
    speed: number
    /** Stiffness, damping and how much the swing pulls on it. */
    k: number
    c: number
    pull: number
}

export class Burro {
    readonly view: Container
    /** Everything that hangs from the knot. */
    readonly puppet: Container
    readonly rope: TilingSprite
    private readonly head: Container
    private readonly face: Sprite
    private readonly pupils: [Sprite, Sprite]
    private readonly limbs = {} as Record<Limb, Spring>
    private mood: BurroFace = 'calm'
    private hold = 0
    /** What his face goes back to. */
    private base: BurroFace = 'calm'
    private blinkIn = rand(900, 3200)
    private glanceIn = rand(1500, 4000)
    private glance = { x: 0, y: 0 }
    private gaze = { x: 0, y: 0 }
    private target: { x: number, y: number } | null = null
    private time = 0
    private squash = { x: 1, y: 1 }
    private nod = 0
    /** Where the knot hangs at rest, and how high the rope is tied (stage px). */
    private home = { x: 0, y: 0 }
    private top = -80
    private size = 1
    private angle = 0
    private swing = 0
    private tilt = 0
    private tiltSpeed = 0
    /** Extra drop of the rope (a new one is let down from above). */
    private drop = 0
    /** Legs running in the air, 0 to 1. */
    run = 0
    tremble = 0
    dance = 0
    /** How stuffed he is, 0 to 1. */
    full = 0
    whole = true
    /** How far a shove carries him: less on a narrow screen. */
    reach = 1

    constructor(private readonly art: SpinataArt, private readonly clock: SpinataClock, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        this.rope = new P.TilingSprite({ texture: art.get('rope'), width: 24, height: 100 })
        this.rope.anchor.set(0.5, 1)
        this.puppet = new P.Container()
        this.view.addChild(this.rope, this.puppet)
        this.head = new P.Container()
        const place = (view: Container, joint: [number, number], from = KNOT) => view.position.set(joint[0] - from[0], joint[1] - from[1])
        const limb = (name: Limb, parent: Container, from: [number, number], spring: [number, number, number]) => {
            const joint = BURRO_JOINTS[name]!
            const s = new P.Sprite(art.get(name))
            s.anchor.set(joint[0] / BURRO_SIZE.w, joint[1] / BURRO_SIZE.h)
            place(s, joint, from)
            parent.addChild(s)
            this.limbs[name] = { view: s, turn: 0, speed: 0, k: spring[0], c: spring[1], pull: spring[2] }
        }
        limb('tail', this.puppet, KNOT, [60, 3.4, 1.5])
        limb('leg-fr', this.puppet, KNOT, [90, 4.4, 0.9])
        limb('leg-br', this.puppet, KNOT, [80, 4.2, 0.95])
        limb('leg-fl', this.puppet, KNOT, [84, 4, 1])
        limb('leg-bl', this.puppet, KNOT, [76, 4, 1.05])
        const body = new P.Sprite(art.get('body'))
        body.anchor.set(KNOT[0] / BURRO_SIZE.w, KNOT[1] / BURRO_SIZE.h)
        this.puppet.addChild(body)
        const neck = BURRO_JOINTS.head!
        place(this.head, neck)
        this.puppet.addChild(this.head)
        this.limbs.head = { view: this.head, turn: 0, speed: 0, k: 95, c: 5, pull: -0.5 }
        limb('ear-l', this.head, neck, [120, 4.5, -1])
        limb('ear-r', this.head, neck, [110, 4.2, -1.1])
        this.face = new P.Sprite(art.get('head-calm'))
        this.face.anchor.set(neck[0] / BURRO_SIZE.w, neck[1] / BURRO_SIZE.h)
        this.head.addChild(this.face)
        const pupil = () => {
            const s = new P.Sprite(art.get('pupil'))
            s.anchor.set(0.5)
            this.head.addChild(s)
            return s
        }
        this.pupils = [pupil(), pupil()]
    }

    /** Hang him with the knot at (x, y), stage px; `size` scales the 750 px window. */
    place(x: number, y: number, size: number, top: number) {
        this.home = { x, y }
        this.size = size
        this.top = top
    }

    get scale() {
        return this.size
    }

    /** Glide to another spot (the finale brings him to the middle). */
    moveTo(x: number, y: number, size: number, ms: number) {
        const from = { ...this.home, size: this.size }
        this.swing += (x > from.x ? -1 : 1) * 1.1
        return this.clock.tween(ms, (k) => {
            this.home.x = lerp(from.x, x, k)
            this.home.y = lerp(from.y, y, k)
            this.size = lerp(from.size, size, k)
        }, backOut(0.8), 0, this.home)
    }

    /** A point of him (window px from the knot) in stage px. */
    at(x = BURRO_BELLY.x, y = BURRO_BELLY.y) {
        const s = this.puppet.scale.x
        const r = this.puppet.rotation
        return { x: this.puppet.x + (x * Math.cos(r) - y * Math.sin(r)) * s, y: this.puppet.y + (x * Math.sin(r) + y * Math.cos(r)) * s }
    }

    /** The middle of him when he hangs still. */
    get rest() {
        return { x: this.home.x + BURRO_BELLY.x * this.size, y: this.home.y + BURRO_BELLY.y * this.size }
    }

    get mouth() {
        return this.at(-255, 60)
    }

    /** Pull a face, for `ms` or until the next one. */
    show(face: BurroFace, ms = 0) {
        this.hold = ms
        if (!ms) this.base = face
        this.dress(face)
    }

    private dress(face: BurroFace) {
        if (face === this.mood) return
        this.mood = face
        this.face.texture = this.art.get(`head-${face}`)
        for (const p of this.pupils) p.visible = face === 'calm' || face === 'worried' || face === 'panic'
    }

    look(at: { x: number, y: number } | null) {
        this.target = at
    }

    /** A shove along the rope's arc, radians a second; negative goes left. */
    push(speed: number) {
        this.swing += speed * this.reach * (this.quiet ? 0.35 : 1)
    }

    private pose(x: number, y: number) {
        this.squash.x = x
        this.squash.y = y
    }

    /** Swallow something: gulp, and a bit rounder. */
    async eat() {
        this.show('happy', 620)
        this.nod = 0.16
        await this.clock.tween(90, k => this.pose(lerp(1, 0.93, k), lerp(1, 1.08, k)), easeOut, 0, this.squash)
        await this.clock.tween(110, k => this.pose(lerp(0.93, 1.1, k), lerp(1.08, 0.92, k)), easeOut, 0, this.squash)
        void this.clock.tween(520, k => this.pose(lerp(1.1, 1, k), lerp(0.92, 1, k)), elastic(2.2, 5), 0, this.squash)
    }

    hop(height = 26) {
        void this.clock.tween(420, k => (this.drop = -Math.sin(k * Math.PI) * height), linear, 0, this.puppet)
    }

    /** Legs go first, then the rest of him. The stick hits air. */
    async dodge(way: number) {
        this.show('panic', 900)
        this.run = 1
        this.push(way * 2.6)
        await this.clock.wait(520)
        this.show('happy', 900)
        void this.clock.tween(500, k => (this.run = 1 - k), linear, 0, this.head)
    }

    /** THWACK. */
    hit(way: number, power = 1) {
        this.push(way * 3.1 * power)
        this.tiltSpeed += way * 5 * power
        for (const limb of Object.values(this.limbs)) limb.speed += rand(-7, 7) * power
        this.show('dizzy', 1000)
        void this.clock.tween(560, k => this.pose(lerp(0.76, 1, k), lerp(1.2, 1, k)), elastic(2.4, 5), 0, this.squash)
    }

    vanish() {
        this.whole = false
        this.puppet.visible = false
        this.tremble = 0
        this.run = 0
        this.full = 0
        // The rope whips up.
        void this.clock.tween(380, k => (this.drop = -k * (this.home.y - this.top + 60)), easeIn, 0, this.puppet)
    }

    /** The next one comes down on the rope. */
    async renew() {
        this.clock.cancel(this.puppet)
        this.whole = true
        this.full = 0
        this.tremble = 0
        this.show('calm')
        this.angle = 0.1
        this.swing = 0
        this.puppet.visible = true
        const from = -(this.home.y - this.top) - 700 * this.size
        this.drop = from
        this.show('worried', 700)
        await this.clock.tween(780, k => (this.drop = from * (1 - k)), backOut(1.1), 0, this.puppet)
        this.show('happy', 800)
    }

    tick(ms: number) {
        const dt = Math.min(ms, 40) / 1000
        this.time += dt
        // The pendulum: gravity, air, a breath of wind.
        const breeze = this.quiet ? 0 : Math.sin(this.time * 0.9) * 0.22 + Math.sin(this.time * 0.37 + 1) * 0.16
        const before = this.swing
        this.swing += (-9.5 * Math.sin(this.angle) + breeze) * dt
        this.swing *= Math.exp(-0.95 * dt)
        this.angle = clamp(this.angle + this.swing * dt, -0.75, 0.75)
        const pull = (this.swing - before) / Math.max(dt, 1e-3)
        this.tiltSpeed += (-46 * this.tilt - 4.4 * this.tiltSpeed + pull * 0.55) * dt
        this.tilt = clamp(this.tilt + this.tiltSpeed * dt, -0.9, 0.9)

        const length = this.home.y - this.top + this.drop
        const x = this.home.x + Math.sin(this.angle) * length
        const y = this.top + Math.cos(this.angle) * length
        const shake = this.quiet ? 0 : this.tremble
        const jig = this.dance ? Math.sin(this.time * 10.5) * this.dance : 0
        this.puppet.position.set(x + Math.sin(this.time * 71) * shake * 4, y + Math.cos(this.time * 63) * shake * 3 - Math.abs(jig) * 10)
        const puff = 1 + this.full * 0.13
        const breathe = this.quiet ? 0 : Math.sin(this.time * 2) * 0.006
        this.puppet.scale.set(this.size * puff * (this.squash.x + breathe), this.size * puff * (this.squash.y - breathe))
        this.puppet.rotation = -this.angle * 0.4 + this.tilt * 0.6 + jig * 0.06

        this.rope.position.set(x, y + 6 * this.size)
        this.rope.rotation = -this.angle
        this.rope.tileScale.set(Math.max(0.5, this.size * 1.5))
        this.rope.width = 24 * this.rope.tileScale.x
        this.rope.height = Math.max(1, length / Math.max(0.3, Math.cos(this.angle)) + 60)

        this.nod *= Math.exp(-6 * dt)
        for (const [name, limb] of Object.entries(this.limbs) as [Limb, Spring][]) {
            const beat = name === 'leg-fl' || name === 'leg-br' ? 0 : Math.PI
            let rest = 0
            if (name.startsWith('leg')) rest = this.run * Math.sin(this.time * 26 + beat) * 0.75 + jig * (beat ? 0.3 : -0.3)
            else if (name === 'tail') rest = this.quiet ? 0 : Math.sin(this.time * 1.7) * 0.12 + jig * 0.4
            else if (name === 'head') rest = this.gaze.x * 0.04 + this.gaze.y * 0.05 * -1 - this.nod + jig * -0.12
            else rest = (this.quiet ? 0 : Math.sin(this.time * 1.3 + beat) * 0.03) + (this.mood === 'worried' || this.mood === 'panic' ? (name === 'ear-l' ? -0.42 : 0.42) : 0)
            const stiff = this.run > 0.1 && name.startsWith('leg') ? 900 : limb.k
            const damp = this.run > 0.1 && name.startsWith('leg') ? 40 : limb.c
            limb.speed += (stiff * (rest - limb.turn) - damp * limb.speed - pull * limb.pull * 1.4) * dt
            limb.turn = clamp(limb.turn + limb.speed * dt, -1.1, 1.1)
            limb.view.rotation = limb.turn
        }
        this.act(ms)
    }

    private act(ms: number) {
        if (this.hold > 0) {
            this.hold -= ms
            if (this.hold <= 0) this.dress(this.base)
        } else if (this.mood === 'calm') {
            this.blinkIn -= ms
            if (this.blinkIn <= 0) {
                this.hold = 130
                this.dress('blink')
                this.blinkIn = Math.random() < 0.2 ? 220 : rand(1700, 5200)
            }
        }
        this.glanceIn -= ms
        if (this.glanceIn <= 0) {
            this.glance = Math.random() < 0.4 ? { x: 0, y: 0.1 } : { x: rand(-1, 1), y: rand(-0.3, 0.9) }
            this.glanceIn = rand(900, 3800)
        }
        let aim = this.glance
        if (this.target) {
            const from = this.at(-240, -90)
            const dx = this.target.x - from.x
            const dy = this.target.y - from.y
            const d = Math.hypot(dx, dy) || 1
            const pull = Math.min(1, d / (160 * this.size + 40))
            aim = { x: dx / d * pull, y: dy / d * pull }
        }
        const ease = 1 - Math.exp(-ms / 80)
        this.gaze.x += (aim.x - this.gaze.x) * ease
        this.gaze.y += (aim.y - this.gaze.y) * ease
        const neck = BURRO_JOINTS.head!
        const calm = this.mood === 'calm'
        const size = this.mood === 'panic' ? 0.42 : calm ? 0.72 : 0.66
        this.pupils.forEach((p, i) => {
            const eye = BURRO_JOINTS[i ? 'eye-r' : 'eye-l']!
            const jitter = this.mood === 'panic' ? rand(-1.6, 1.6) : 0
            p.scale.set(size * 0.92, size)
            p.position.set(eye[0] - neck[0] + this.gaze.x * 17 + jitter, eye[1] - neck[1] + (calm ? 17 + clamp(this.gaze.y, -0.2, 1) * 9 : this.mood === 'worried' ? 12 + this.gaze.y * 10 : this.gaze.y * 20) + jitter)
        })
    }
}

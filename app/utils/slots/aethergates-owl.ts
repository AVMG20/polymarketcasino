// The Gatekeeper: a colossal owl of marble and gold behind the gate. Its wings are laid feather by feather, so they can fold,
// spread, beat and ruffle; its eyes follow the board and burn in the colour of the storm.
import type { Container, Graphics, Sprite } from 'pixi.js'
import type { AgArt } from './aethergates-art'
import { clamp, type Clock, easeInOut, easeOut, lerp, rand } from './piggyriot-clock'

export type OwlMood = 'calm' | 'watch' | 'joy' | 'wow' | 'wrath' | 'sleep'

/** How far the lids are open, how the brows stand (−1 raised, 1 a frown), and how wide the pupils are. */
const MOODS: Record<OwlMood, { lids: number, brow: number, pupil: number }> = {
    sleep: { lids: 0.12, brow: -0.1, pupil: 0.8 },
    calm: { lids: 0.86, brow: -0.35, pupil: 0.85 },
    watch: { lids: 0.95, brow: 0.25, pupil: 0.8 },
    joy: { lids: 0.9, brow: -0.8, pupil: 1.12 },
    wow: { lids: 1.12, brow: -1, pupil: 1.35 },
    wrath: { lids: 0.86, brow: 1.1, pupil: 0.5 }
}

interface Feather {
    sprite: Sprite
    /** Where it is set on the arm, 0 the shoulder, 1 the wrist. */
    at: number
    /** Off the arm, along its normal. */
    drop: number
    folded: number
    spread: number
    phase: number
    /** How much of a beat it feels, and how late. */
    whip: number
    lag: number
}

/** The arm the feathers hang from, in units (y up): the curve `arm` was rendered along. */
const ARM = [[0, 0], [0.8, 0.72], [1.75, 1.12], [2.7, 0.98], [3.35, 0.42]] as const
function arm(at: number) {
    const f = clamp(at, 0, 1) * (ARM.length - 1)
    const i = Math.min(ARM.length - 2, Math.floor(f))
    const [p, q] = [ARM[i]!, ARM[i + 1]!]
    return { x: lerp(p[0], q[0], f - i) * 100, y: -lerp(p[1], q[1], f - i) * 100 }
}

const EYE = { x: 90, r: 66 }
const SHADE = [0xdde4f6, 0xe6ebf9, 0xf0f3fc, 0xfbfcff]

export class AgOwl {
    /** Behind the gate: wings and chest. */
    readonly back: Container
    /** In front of it: the head. */
    readonly front: Container
    /** Where the owl is and how big. Both halves follow it. */
    readonly at = { x: 0, y: 0, scale: 1, wing: 1 }

    private readonly wings: { view: Container, arm: Container, feathers: Feather[] }[] = []
    private readonly eyes: { ball: Container, iris: Sprite, hot: Sprite, pupil: Graphics, lid: Sprite, glow: Sprite }[] = []
    private readonly brows: Sprite[]
    private readonly face: Container
    private readonly chest: Container
    private time = 0
    private open = 0.55
    private beat = 0
    private beats: { age: number, power: number, ms: number }[] = []
    private ruffled = 0
    private lids = 0.1
    private brow = 0
    private pupil = 0.8
    private mood: OwlMood = 'sleep'
    private moodFor = 0
    private rest: OwlMood = 'calm'
    private blinkIn = 4200
    private blink = 0
    private gaze = { x: 0, y: 0 }
    private aim = { x: 0, y: 0 }
    private nod = 0
    private tilt = 0
    private tiltTo = 0
    private tiltIn = 5000
    private color = 0x59c4ff
    private charge = 0.35
    private flare = 0

    constructor(private readonly art: AgArt, private readonly clock: Clock, private readonly quiet: boolean) {
        const { P } = art
        this.back = new P.Container()
        this.front = new P.Container()
        for (const side of [1, -1]) this.wings.push(this.wing(side))
        this.chest = new P.Container()
        this.back.addChild(this.chest)
        // Rows of feathers from the belly up, each over the one below.
        for (let row = 7; row >= 0; row--) {
            const n = 6 + (row % 2)
            for (let i = 0; i < n; i++) {
                const t = (i / (n - 1)) * 2 - 1
                const s = art.piece('owl', row > 4 ? 'feather-secondary' : 'feather-covert', this.chest, row > 4 ? 0.8 : 0.95)
                s.position.set(t * (168 - row * 4), 30 + row * 62 - 30 * t * t)
                s.rotation = -t * 0.22
                s.tint = row > 5 ? 0xd3d9ee : row > 2 ? 0xe2e6f5 : 0xf0f2fb
            }
        }

        this.face = new P.Container()
        this.front.addChild(this.face)
        art.piece('owl', 'head', this.face)
        for (const side of [-1, 1]) {
            const socket = new P.Container()
            socket.position.set(EYE.x * side, 0)
            this.face.addChild(socket)
            const mask = new P.Graphics().circle(0, 0, EYE.r).fill(0xffffff)
            socket.addChild(mask)
            const inside = new P.Container()
            inside.mask = mask
            socket.addChild(inside)
            const ball = new P.Container()
            inside.addChild(ball)
            const iris = art.piece('owl', 'iris', ball, 1.02)
            const hot = new P.Sprite(art.get('soft'))
            hot.anchor.set(0.5)
            hot.blendMode = 'add'
            hot.scale.set(0.95)
            ball.addChild(hot)
            const pupil = new P.Graphics().circle(0, 0, 27).fill(0x050a26)
            ball.addChild(pupil)
            const shine = new P.Graphics().ellipse(-20, -24, 13, 9).fill({ color: 0xffffff, alpha: 0.95 }).circle(17, 19, 5).fill({ color: 0xffffff, alpha: 0.55 })
            shine.angle = -12
            const lid = art.piece('owl', 'lid', inside, 1.04)
            lid.scale.x *= side
            lid.tint = 0xdcd8f0
            inside.addChild(shine)
            const glow = new P.Sprite(art.get('soft'))
            glow.anchor.set(0.5)
            glow.blendMode = 'add'
            socket.addChild(glow)
            this.eyes.push({ ball, iris, hot, pupil, lid, glow })
        }
        this.brows = [-1, 1].map((side) => {
            const s = art.piece('owl', 'brow', this.face)
            s.scale.x *= side
            return s
        })
    }

    private wing(side: number) {
        const { P } = this.art
        const view = new P.Container()
        view.scale.x = side
        view.position.x = 150 * side
        this.back.addChild(view)
        const hang = new P.Container()
        view.addChild(hang)
        const feathers: Feather[] = []
        const row = (name: string, count: number, size: number, from: number, to: number, drop: number, folded: [number, number], spread: [number, number], shade: number, whip: number) => {
            // The outer ones lie behind their neighbours nearer the body.
            for (let i = count - 1; i >= 0; i--) {
                const k = count > 1 ? i / (count - 1) : 0
                const sprite = this.art.piece('owl', `feather-${name}`, hang, size * lerp(0.86, 1.04, Math.sin(k * 2.2)))
                sprite.tint = SHADE[shade]!
                feathers.push({ sprite, at: lerp(from, to, k), drop, folded: lerp(...folded, k), spread: lerp(...spread, k), phase: rand(0, 6), whip, lag: 0.05 + 0.16 * k + shade * -0.02 })
            }
        }
        // Angles from straight down, outwards.
        row('primary', 10, 1.02, 0.62, 1, 4, [0.06, 0.42], [0.2, 1.5], 0, 1.25)
        row('secondary', 9, 1.06, 0.05, 0.86, 8, [-0.06, 0.2], [-0.08, 0.62], 1, 0.9)
        row('covert', 11, 1.02, 0.02, 1, 4, [0, 0.34], [-0.04, 0.95], 2, 0.6)
        row('scale', 13, 1.02, 0, 0.98, -4, [0, 0.4], [0, 0.9], 3, 0.35)
        this.art.piece('owl', 'arm', hang)
        return { view, arm: hang, feathers }
    }

    // --- what it does ------------------------------------------------------------------------------------------

    /** A mood for a while; then back to how it rests. */
    feel(mood: OwlMood, ms = 1200) {
        this.mood = mood
        this.moodFor = ms
    }

    /** How it sits between moods. */
    settle(mood: OwlMood) {
        this.rest = mood
        this.moodFor = Math.min(this.moodFor, 300)
    }

    /** One beat of both wings. */
    flap(power = 1, ms = 620) {
        this.beats.push({ age: 0, power, ms })
        this.ruffled = Math.max(this.ruffled, power * 0.5)
    }

    /** From folded (0) to as wide as they go (1). */
    spread(to: number, ms = 700) {
        const from = this.open
        return this.clock.tween(ms, k => (this.open = lerp(from, to, k)), easeInOut, 0, this.wings)
    }

    ruffle(power = 1) {
        this.ruffled = Math.max(this.ruffled, power)
    }

    /** Look at a spot, −1 to 1 either way. */
    look(x: number, y: number) {
        this.aim = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }
    }

    /** A bow of the head, as when it counts something. */
    bow(power = 1) {
        this.nod = Math.max(this.nod, power)
    }

    /** The storm in its eyes: a colour, and how hard it burns from 0 to 1. */
    storm(color: number, charge: number) {
        this.color = color
        this.charge = charge
    }

    blaze(power = 1) {
        this.flare = Math.max(this.flare, power)
    }

    /** Where an eye is, in the parent's units. */
    eye(side: number) {
        return { x: this.at.x + EYE.x * side * this.at.scale, y: this.at.y }
    }

    tick(ms: number) {
        const dt = ms / 1000
        this.time += dt
        const t = this.time
        const soft = (from: number, to: number, speed: number) => lerp(from, to, 1 - Math.exp(-dt * speed))

        if (this.moodFor > 0) this.moodFor -= ms
        const pose = MOODS[this.moodFor > 0 ? this.mood : this.rest]
        this.lids = soft(this.lids, pose.lids, 9)
        this.brow = soft(this.brow, pose.brow, 9)
        this.pupil = soft(this.pupil, pose.pupil, 11)
        this.gaze.x = soft(this.gaze.x, this.aim.x, 7)
        this.gaze.y = soft(this.gaze.y, this.aim.y, 7)
        this.nod = Math.max(0, this.nod - dt * 2.6)
        this.ruffled = Math.max(0, this.ruffled - dt * 0.9)
        this.flare = Math.max(0, this.flare - dt * 1.7)
        if ((this.blinkIn -= ms) < 0) {
            this.blink = 1
            this.blinkIn = rand(2200, 5600)
        }
        this.blink = Math.max(0, this.blink - dt * 6.5)
        // Owls turn their heads for no reason at all.
        if ((this.tiltIn -= ms) < 0) {
            this.tiltTo = this.tiltTo ? 0 : rand(0.09, 0.17) * (Math.random() < 0.5 ? -1 : 1)
            this.tiltIn = this.tiltTo ? rand(900, 1700) : rand(4500, 9000)
        }
        this.tilt = soft(this.tilt, this.quiet ? 0 : this.tiltTo, 5)

        this.beats = this.beats.filter(b => (b.age += ms) < b.ms * 1.6)
        this.beat = 0
        const beatAt = (lag: number) => this.beats.reduce((sum, b) => {
            const k = clamp(b.age / b.ms - lag, 0, 1)
            // Up a little, down hard, and ease out.
            return sum + b.power * (k < 0.3 ? -Math.sin(k / 0.3 * Math.PI) * 0.45 : Math.sin((k - 0.3) / 0.7 * Math.PI) * (1 - (k - 0.3) * 0.6))
        }, 0)

        const breath = this.quiet ? 0 : Math.sin(t * 1.25)
        const lift = this.open + breath * 0.022
        const now = beatAt(0)
        for (const { view, arm: hang, feathers } of this.wings) {
            hang.scale.set(this.at.wing)
            view.rotation = Math.sign(view.scale.x) * (lerp(0.3, -0.2, lift) + now * 0.24)
            for (const f of feathers) {
                const p = arm(f.at)
                const wind = this.quiet ? 0 : Math.sin(t * 1.6 + f.phase * 0.4 + f.at * 3) * 0.016 + Math.sin(t * 17 + f.phase) * 0.045 * this.ruffled
                f.sprite.position.set(p.x, p.y + f.drop)
                // Sprites hang down; a positive angle swings them outwards.
                f.sprite.rotation = -(lerp(f.folded, f.spread, clamp(lift, 0, 1.15)) + wind - beatAt(f.lag) * 0.3 * f.whip)
            }
        }
        this.back.position.set(this.at.x, this.at.y)
        this.back.scale.set(this.at.scale)
        this.chest.scale.set(1 + breath * 0.008, 1 + breath * 0.012)
        this.front.position.set(this.at.x, this.at.y + breath * 1.6 + now * 5)
        this.front.scale.set(this.at.scale)
        this.face.rotation = this.tilt + this.gaze.x * 0.035
        this.face.position.set(this.gaze.x * 5, this.nod * 14 + this.gaze.y * 4)

        const shut = Math.max(0, 1 - this.lids) + Math.sin(Math.min(1, this.blink) * Math.PI) * 1.1
        const power = this.charge + this.flare * 0.9 + (this.quiet ? 0 : Math.sin(t * 2.3) * 0.04)
        for (const eye of this.eyes) {
            eye.ball.position.set(this.gaze.x * 15, this.gaze.y * 12)
            eye.iris.tint = this.color
            eye.hot.tint = this.color
            eye.hot.alpha = 0.35 + power * 0.5
            eye.pupil.scale.set(this.pupil * (1 - this.flare * 0.45))
            eye.lid.y = lerp(-138, 4, clamp(shut, 0, 1))
            eye.glow.tint = this.color
            eye.glow.alpha = clamp(power * 0.75, 0, 1) * clamp(1.2 - shut, 0, 1)
            eye.glow.scale.set(1.8 + power * 1.5 + this.flare * 2.2)
        }
        this.brows.forEach((brow, i) => {
            const side = i ? 1 : -1
            brow.rotation = side * (this.brow * 0.13 - this.flare * 0.04)
            brow.y = this.brow * 13 - Math.max(0, -this.brow) * 14
        })
    }

    /** Come forward to `at` (or go back). */
    move(to: { x: number, y: number, scale: number }, ms: number) {
        const from = { ...this.at }
        return this.clock.tween(ms, (k) => {
            this.at.x = lerp(from.x, to.x, k)
            this.at.y = lerp(from.y, to.y, k)
            this.at.scale = lerp(from.scale, to.scale, k)
        }, easeOut, 0, this.at)
    }
}

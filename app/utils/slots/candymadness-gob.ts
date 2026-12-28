// Gob, the gummy monster who frames the board of Candy Madness. His skin is a mesh that wobbles round a board that keeps
// still; eyes, lids, teeth and arms are loose pieces. Units are the stage's: a cell is 100, (0, 0) the middle of the board's top edge.
import type { Container, MeshPlane, Sprite } from 'pixi.js'
import type { CandyArt, GobMood } from './candymadness-art'
import { backOut, clamp, easeInOut, easeOut, elastic, lerp, rand, type Clock } from './piggyriot-clock'

/** Rendered px a unit cell: his body and arms, his eyes, his teeth. The render's window, and how wide its cells are. */
const PX = 170
const K = 100 / PX
const EYE_K = 100 / 200
const TOOTH_K = 100 / 150
const BODY = { w: 1080, h: 980, y: 300, cell: 118 }
/** His rim is plain between his eyes and its corners: that part gives when the cells are narrower. */
const GIVE = { from: 235, to: 360 }
export const GOB_EYE = { x: 96, y: -76 }
const ARM = 0.8
const TEETH_UP = ['b', 'a', 'a', 'c', 'b', 'a', 'b', 'c', 'a'] as const
const TEETH_DOWN = ['c', 'b', 'c', 'a', 'c', 'b', 'c'] as const
/** Where the rows of teeth rest: behind his lips, until he bites. */
const UP = -48
const DOWN = 748

export type GobFace = 'calm' | 'joy' | 'wow' | 'greedy' | 'sad' | 'love' | 'mad'
type Lid = 'open' | 'calm' | 'half' | 'closed' | 'happy' | 'none'
const FACES: Record<GobFace, { lid: Lid, tilt: number, iris: 'day' | 'heart' | 'spiral', size: number }> = {
    calm: { lid: 'calm', tilt: 0, iris: 'day', size: 0.92 },
    joy: { lid: 'happy', tilt: 0, iris: 'day', size: 1 },
    wow: { lid: 'none', tilt: 0, iris: 'day', size: 0.72 },
    greedy: { lid: 'calm', tilt: 0.3, iris: 'day', size: 1.08 },
    sad: { lid: 'calm', tilt: -0.34, iris: 'day', size: 1 },
    love: { lid: 'open', tilt: 0, iris: 'heart', size: 1 },
    mad: { lid: 'open', tilt: 0.12, iris: 'spiral', size: 1 }
}

interface Eye { view: Container, iris: Sprite, lid: Sprite, side: number }

/** A value on a spring: pull it with `push`, it swings back to 0. */
class Spring {
    at = 0
    private v = 0

    constructor(private readonly stiff: number, private readonly damp: number) {}

    push(v: number) {
        this.v += v
    }

    tick(dt: number) {
        this.v += (-this.stiff * this.at - this.damp * this.v) * dt
        this.at += this.v * dt
    }
}

export class Gob {
    /** Behind the board. */
    readonly back: Container
    /** Over the board, in his mouth: the lips hide their roots. */
    readonly teeth: Container
    /** His eyes, before everything. */
    readonly front: Container
    readonly arms: { left: Sprite, right: Sprite, view: { left: Container, right: Container } }
    mood: GobMood = 'day'
    private readonly skins: { mesh: MeshPlane, mood: GobMood }[] = []
    private readonly rest: Float32Array
    private readonly weight: Float32Array
    /** Half the board he holds. */
    private half = 3.5 * BODY.cell
    private readonly eyes: Eye[] = []
    private readonly up: Sprite[] = []
    private readonly down: Sprite[] = []
    private readonly squash = new Spring(210, 9)
    private readonly sway = new Spring(120, 6.5)
    private readonly jelly = new Spring(330, 7)
    private time = 0
    private face: GobFace = 'calm'
    private faceFor = 0
    private blinkIn = 2400
    private blink = 0
    private gaze = { x: 0, y: 0, tx: 0, ty: 0, hold: 0 }
    private bite = 0
    private spin = 0
    /** Blown up with sweets, 0 to 1. */
    fat = 0
    /** Dances to a beat, 0 to 1. */
    dance = 0

    constructor(private readonly art: CandyArt, private readonly clock: Clock, private readonly quiet: boolean) {
        const { P } = art
        this.back = new P.Container()
        this.teeth = new P.Container()
        this.front = new P.Container()
        const mesh = this.skin('day')
        this.rest = Float32Array.from(mesh.geometry.getBuffer('aPosition').data)
        this.weight = new Float32Array(this.rest.length / 2)
        const arm = (side: 'left' | 'right') => {
            const view = new P.Container()
            const s = new P.Sprite(art.get(`arm-${side}-day`))
            s.anchor.set(0.5 + (side === 'left' ? 1 : -1) / 4.2, 0.5)
            s.scale.set(K * ARM)
            view.addChild(s)
            return { view, s }
        }
        const [left, right] = [arm('left'), arm('right')]
        this.arms = { left: left.s, right: right.s, view: { left: left.view, right: right.view } }

        const teeth = (kinds: readonly ('a' | 'b' | 'c')[], list: Sprite[], y: number) => {
            const widths = { a: 78, b: 65, c: 52 }
            let x = -kinds.reduce((sum, k) => sum + widths[k], 0) / 2
            for (const kind of kinds) {
                const s = art.piece(`tooth-${kind}`, this.teeth, TOOTH_K)
                s.position.set(x + widths[kind] / 2, y)
                x += widths[kind]
                list.push(s)
            }
        }
        teeth(TEETH_UP, this.up, UP)
        teeth(TEETH_DOWN, this.down, DOWN)
        for (const side of [-1, 1]) {
            const view = new P.Container()
            art.piece('eyeball', view, EYE_K)
            const iris = art.piece('iris-day', view, EYE_K)
            const lid = art.piece('lid-calm-day', view, EYE_K)
            this.front.addChild(view)
            this.eyes.push({ view, iris, lid, side })
        }
    }

    /** Fit him round a board of seven cells of this width (units). */
    fit(cell: number) {
        this.half = 3.5 * cell
        for (let i = 0; i < this.weight.length; i++) {
            const { x, y } = this.skinAt(i)
            // His rim gives, the edge round the sweets does not.
            const dx = Math.max(0, Math.abs(x) - this.half - 14)
            const dy = Math.max(0, -14 - y, y - 714)
            const k = Math.min(1, Math.hypot(dx, dy) / 74)
            this.weight[i] = k * k * (3 - 2 * k)
        }
        // What he holds up in his left hand goes under the logo.
        this.arms.view.left.position.set(-this.half - 62, 410)
        this.arms.view.right.position.set(this.half + 62, 300)
    }

    /** Where a corner of his mesh lies at rest, units. */
    private skinAt(i: number) {
        const x = this.rest[i * 2]! * K - BODY.w / 2
        const give = clamp((Math.abs(x) - GIVE.from) / (GIVE.to - GIVE.from), 0, 1) * (3.5 * BODY.cell - this.half)
        return { x: x - Math.sign(x) * give, y: this.rest[i * 2 + 1]! * K - BODY.h / 2 + BODY.y }
    }

    private skin(mood: GobMood) {
        const { P } = this.art
        const mesh = new P.MeshPlane({ texture: this.art.get(`body-${mood}`), verticesX: 61, verticesY: 55 })
        mesh.scale.set(K)
        mesh.position.set(-BODY.w / 2, BODY.y - BODY.h / 2)
        this.back.addChild(mesh)
        this.skins.push({ mesh, mood })
        return mesh
    }

    /** The other flavour runs through him. */
    async flavour(mood: GobMood, ms: number) {
        if (mood === this.mood) return
        const next = this.skins.find(s => s.mood === mood)?.mesh ?? this.skin(mood)
        this.back.addChild(next)
        this.mood = mood
        next.visible = true
        await this.clock.tween(ms, k => (next.alpha = k), easeInOut, 0, this.skins)
        for (const s of this.skins) s.mesh.visible = s.mood === mood
        this.arms.left.texture = this.art.get(`arm-left-${mood}`)
        this.arms.right.texture = this.art.get(`arm-right-${mood}`)
    }

    // --- feelings ------------------------------------------------------------------------------------

    feel(face: GobFace, ms = 900) {
        this.face = face
        this.faceFor = ms
    }

    /** Look at a spot on the stage; he keeps his eyes on it for a while. */
    look(x: number, y: number, hold = 700) {
        this.gaze.tx = clamp(x / 420, -1, 1)
        this.gaze.ty = clamp((y - GOB_EYE.y) / 420, -1, 1)
        this.gaze.hold = hold
    }

    /** Down he goes, and back up: a landing, a pop, a blow. */
    boing(power: number) {
        if (this.quiet) return
        this.squash.push(power * 5)
        this.jelly.push(power * 9)
    }

    lean(power: number) {
        if (!this.quiet) this.sway.push(power * 5)
    }

    /** A bite: the teeth meet for a moment. */
    chomp(ms = 210) {
        return this.clock.tween(ms, k => (this.bite = Math.sin(k * Math.PI)), easeOut, 0, this.up)
    }

    /** Swallow: everything goes down, he swells and settles. */
    async gulp(power = 0.4) {
        const from = this.fat
        this.boing(-power * 1.4)
        await this.clock.tween(420, k => (this.fat = from + power * Math.sin(k * Math.PI)), easeInOut, 0, this.weight)
        this.fat = from
    }

    async swell(to: number, ms: number) {
        const from = this.fat
        await this.clock.tween(ms, k => (this.fat = lerp(from, to, k)), to > from ? backOut(2) : elastic(2, 5), 0, this.weight)
    }

    private move(x: number, y: number, w: number) {
        const s = this.squash.at
        const j = this.jelly.at * 7
        const fat = this.fat
        const beat = this.dance * Math.sin(this.time * 11)
        const breath = this.quiet ? 0 : Math.sin(this.time * 1.9) * 0.7
        const nx = x / (this.half + 60)
        const ny = (y - 350) / 480
        return {
            x: x + w * (nx * (s * 26 + fat * 52 + breath * 4 - beat * 16) + this.sway.at * 34 * (1 - ny) + j * Math.sin(y * 0.021 + this.time * 9)),
            y: y + w * (ny * (fat * 44 + breath * 5 + beat * 20) + (ny < 0 ? 1 : 0.25) * s * 40 + j * Math.sin(x * 0.019 + this.time * 11))
        }
    }

    tick(ms: number) {
        const dt = Math.min(ms, 40) / 1000
        this.time += dt
        for (const spring of [this.squash, this.sway, this.jelly]) {
            spring.tick(dt / 2)
            spring.tick(dt / 2)
        }
        if (this.dance && !this.quiet) this.sway.push(Math.sin(this.time * 5.5) * this.dance * 9 * dt)
        for (const { mesh } of this.skins) {
            if (!mesh.visible) continue
            const buffer = mesh.geometry.getBuffer('aPosition')
            const data = buffer.data
            for (let i = 0; i < this.weight.length; i++) {
                const { x, y } = this.skinAt(i)
                const to = this.move(x, y, this.weight[i]!)
                data[i * 2] = (to.x + BODY.w / 2) * PX / 100
                data[i * 2 + 1] = (to.y + BODY.h / 2 - BODY.y) * PX / 100
            }
            buffer.update()
        }
        this.eyesTick(ms)
        this.up.forEach(s => (s.y = UP + this.bite * 58))
        this.down.forEach(s => (s.y = DOWN - this.bite * 56))
        const swing = this.quiet ? 0 : Math.sin(this.time * 1.4) * 0.018
        const lift = this.squash.at * 0.12 + this.dance * Math.sin(this.time * 11) * 0.09
        this.arms.view.left.rotation = swing + lift - this.sway.at * 0.12
        this.arms.view.right.rotation = -swing - lift - this.sway.at * 0.12
    }

    private eyesTick(ms: number) {
        const g = this.gaze
        g.hold -= ms
        if (g.hold <= 0) {
            g.hold = rand(1200, 3200)
            g.tx = rand(-0.7, 0.7)
            g.ty = rand(-0.2, 0.7)
        }
        const near = 1 - Math.exp(-ms / 70)
        g.x += (g.tx - g.x) * near
        g.y += (g.ty - g.y) * near
        this.faceFor -= ms
        const mad = this.mood === 'rush'
        const face = { ...FACES[this.faceFor > 0 ? this.face : mad ? 'mad' : 'calm'] }
        // On sugar his eyes never stop turning.
        if (mad && face.iris === 'day') face.iris = 'spiral'
        this.blinkIn -= ms
        if (this.blinkIn <= 0) {
            this.blinkIn = rand(1800, 5200)
            this.blink = 170
        }
        this.blink = Math.max(0, this.blink - ms)
        this.spin += ms / 1000 * (this.quiet ? 0.6 : 5)
        for (const eye of this.eyes) {
            const x = GOB_EYE.x * eye.side
            const at = this.move(x, GOB_EYE.y, 0.8)
            eye.view.position.set(at.x, at.y)
            eye.view.scale.set(1 + this.fat * 0.12, 1 + this.fat * 0.12)
            const reach = face.iris === 'day' ? 25 : 10
            eye.iris.position.set(g.x * reach, g.y * reach * 0.9 + 3)
            const texture = this.art.get(`iris-${face.iris}`)
            if (eye.iris.texture !== texture) eye.iris.texture = texture
            const pulse = face.iris === 'heart' && !this.quiet ? 1 + 0.12 * Math.sin(this.time * 12) : 1
            eye.iris.scale.set(EYE_K * face.size * pulse)
            eye.iris.rotation = face.iris === 'spiral' ? this.spin * eye.side : 0
            let lid = face.lid
            if (this.blink > 0 && lid !== 'happy') lid = this.blink > 130 || this.blink < 40 ? 'half' : 'closed'
            eye.lid.visible = lid !== 'none'
            if (lid !== 'none') {
                const t = this.art.get(`lid-${lid}-${this.mood}`)
                if (eye.lid.texture !== t) eye.lid.texture = t
            }
            eye.lid.rotation = face.tilt * eye.side
        }
    }
}

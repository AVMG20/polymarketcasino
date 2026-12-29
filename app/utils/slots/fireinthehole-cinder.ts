// Cinder: a canary hired to smell gas, who found the dynamite. She stands on the plunger of her detonator, and nothing in
// this mine goes off without her; then she dives behind it. A puppet of rendered parts with live eyes. One unit is what the
// art calls a unit (ACT_PX px); y is up from the ground she and her box stand on.
import type { Container, Sprite } from 'pixi.js'
import { ACT_PX, type FithArt } from './fireinthehole-art'
import { type EyeLook, FithEyes, INK } from './fireinthehole-eyes'
import { backOut, type Clock, easeIn, easeInOut, easeOut, elastic, lerp, rand } from './piggyriot-clock'

/** Design px a unit at scale 1. */
const U = 100
const K = U / ACT_PX
/** Heights above the ground: the lid of the box, her handle up and down, and how far she drops behind the box. */
const LID = 1.27 * U
const UP = LID + 0.92 * U
const DOWN = LID + 0.3 * U
const DIVE = 2.62 * U
/** The middle of the picture of her feet. */
const FEET = 0.12
const YELLOW = 0xffc51e
const SOOT = 0x40384f

export type CinderFace = 'calm' | 'glee' | 'look' | 'wince' | 'shock' | 'proud' | 'glare'
const FACES: Record<CinderFace, { eyes: EyeLook, beak: 'beak' | 'beak-talk' | 'beak-wide', wing: number }> = {
    calm: { eyes: { lid: 0.2 }, beak: 'beak', wing: 0.12 },
    glee: { eyes: { joy: true }, beak: 'beak-wide', wing: 2.3 },
    look: { eyes: {}, beak: 'beak', wing: 0.2 },
    glare: { eyes: { lid: 0.36, slant: 0.42 }, beak: 'beak', wing: 0.5 },
    wince: { eyes: { lid: 1 }, beak: 'beak', wing: 2.75 },
    shock: { eyes: { pupil: 0.42 }, beak: 'beak-wide', wing: 1.5 },
    proud: { eyes: { lid: 0.52, slant: 0.1 }, beak: 'beak-talk', wing: 0.9 }
}

export class Cinder {
    readonly view: Container
    /** Units of the whole act: box, plunger and bird. */
    static readonly HEIGHT = 5.15 * U
    readonly eyes: FithEyes
    tremble = 0
    /** Sparkles from her lamp to the board, and the wire's end on her box. */
    static readonly PLUG = { x: -1.05 * U, y: -0.5 * U }
    private readonly bird: Container
    private readonly body: Sprite
    private readonly beak: Sprite
    private readonly helmet: Sprite
    private readonly wings: Sprite[] = []
    private readonly plunger: Sprite
    private readonly feet: Sprite
    private face: CinderFace = 'calm'
    private handle = UP
    private hop = 0
    private dive = 0
    private squash = 0
    private lean = 0
    private lift = 0
    private tilt = 0
    private wing = 0.12
    private time = 0
    private busy = 0
    private flapping = 0
    private sooty = false
    private wanderIn = 1500
    /** What she keeps an eye on, on the page. */
    private spot: { x: number, y: number, until: number } | null = null

    constructor(private readonly art: FithArt, private readonly clock: Clock, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        const sprite = (name: string, parent: Container, x = 0, y = 0) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(0.5)
            s.scale.set(K)
            s.position.set(x * U, -y * U)
            parent.addChild(s)
            return s
        }
        const shade = sprite('shade', this.view)
        shade.scale.set(2.1, 0.3)
        this.plunger = sprite('plunger', this.view)
        // Her feet stay on the handle, the rest of her turns and squashes over them.
        this.bird = new P.Container()
        this.view.addChild(this.bird)
        this.feet = sprite('feet', this.bird, 0, FEET)
        this.body = sprite('body', this.bird, 0, 1.24)
        for (const side of [-1, 1]) {
            const wing = sprite('wing', this.bird, side * 0.84 - 0.02, 1.55)
            wing.anchor.set(0.5, 0.5 - 0.4 / 1.4)
            wing.scale.x = -side * K
            this.wings.push(wing)
        }
        this.eyes = new FithEyes(art, 0.335 * U, 0.62 * U, YELLOW)
        this.eyes.view.position.set(-0.16 * U, -1.72 * U)
        this.beak = sprite('beak', this.bird, -0.3, 1.36)
        this.bird.addChild(this.eyes.view, this.beak)
        this.helmet = sprite('helmet', this.bird, 0, 2.02)
        this.helmet.anchor.set(0.5, 0.5 + 0.4 / 1.3)
        const box = sprite('box', this.view, 0, 0.77)
        box.zIndex = 1
        this.tick(0)
    }

    /** Top of her helmet, CSS px. */
    get head() {
        return this.view.toGlobal({ x: 0, y: -(this.handle + 2.7 * U + this.hop) })
    }

    /** Where she and her box are on the page. */
    hit(x: number, y: number) {
        const a = this.view.toGlobal({ x: -1.4 * U, y: -Cinder.HEIGHT })
        const b = this.view.toGlobal({ x: 1.5 * U, y: 0 })
        return x > a.x && x < b.x && y > a.y && y < b.y
    }

    set(face: CinderFace) {
        this.face = face
        const { eyes, beak } = FACES[face]
        this.eyes.feel(eyes)
        this.beak.texture = this.art.get(beak)
    }

    /** Keep an eye on a spot (CSS px) for a while. */
    look(x: number, y: number, ms = 900) {
        this.spot = { x, y, until: this.time + ms }
    }

    private soot(on: boolean) {
        this.sooty = on
        const tail = on ? '-soot' : ''
        this.body.texture = this.art.get(`body${tail}`)
        for (const wing of this.wings) wing.texture = this.art.get(`wing${tail}`)
        this.eyes.tint = on ? SOOT : YELLOW
        this.eyes.line = on ? 0xffffff : INK
    }

    /** Put on a face for a while. */
    async show(face: CinderFace, ms: number) {
        const turn = ++this.busy
        this.set(face)
        void this.pop(0.1)
        await this.clock.wait(ms)
        if (turn === this.busy) this.calm()
    }

    calm() {
        this.busy++
        this.flapping = 0
        this.tremble = 0
        this.set('calm')
    }

    private pop(power: number) {
        return this.clock.tween(420, k => (this.squash = power * (1 - k)), elastic(2, 5), 0, this.bird)
    }

    /** Out from behind the box, if she is still there. */
    private async rise() {
        if (this.dive < 1 && this.handle > UP - 1) return
        const [dive, handle] = [this.dive, this.handle]
        void this.clock.tween(200, k => (this.handle = lerp(handle, UP, k)), easeOut, 0, this.plunger)
        await this.clock.tween(200, k => (this.dive = dive * (1 - k)), easeOut, 0, this.view)
    }

    /** Up in the air and down on the plunger with all she has. Resolves the moment the contacts meet; then she is gone. */
    async fire(power = 1) {
        this.busy++
        this.flapping = 0
        if (this.sooty) {
            this.soot(false)
            this.puff?.()
        }
        this.set('glare')
        await this.rise()
        await this.clock.tween(170, k => (this.squash = 0.2 * k), easeOut, 0, this.bird)
        this.set('glee')
        const height = 62 + 40 * power
        void this.clock.tween(190, k => (this.squash = lerp(0.2, -0.12, k)), easeOut, 0, this.bird)
        void this.clock.tween(330, k => (this.lift = 34 * Math.sin(k * Math.PI)), easeOut, 60, this.helmet)
        await this.clock.tween(210, k => (this.hop = height * k), easeOut, 0, this.view)
        await this.clock.tween(130, k => (this.hop = height * (1 - k)), easeIn, 0, this.view)
        await this.clock.tween(55, k => (this.handle = lerp(UP, DOWN, k)), easeIn, 0, this.plunger)
        this.squash = 0.24
        void this.cover()
    }

    /** A hop, and down behind the box: only the helmet and a pair of eyes are left. */
    private async cover() {
        this.set('shock')
        await this.clock.tween(110, k => (this.hop = 34 * k), easeOut, 0, this.view)
        this.squash = 0
        this.set('wince')
        await this.clock.tween(150, (k) => {
            this.hop = 34 * (1 - k)
            this.dive = DIVE * k
        }, easeIn, 0, this.view)
    }

    /** The dust is settling: first the eyes, then the rest. `sooty` when it was a big one. */
    async emerge(sooty: boolean) {
        const turn = ++this.busy
        this.tremble = 0
        if (sooty) this.soot(true)
        this.set('look')
        this.eyes.gaze(-0.8, -0.3)
        const from = this.dive
        await this.clock.tween(170, k => (this.dive = lerp(from, DIVE * 0.62, k)), easeOut, 0, this.view)
        await this.clock.wait(sooty ? 420 : 230)
        if (turn !== this.busy) return
        void this.clock.tween(340, k => (this.handle = lerp(DOWN, UP, k)), backOut(2.4), 0, this.plunger)
        await this.clock.tween(260, k => (this.dive = DIVE * 0.62 * (1 - k)), backOut(1.6), 0, this.view)
        if (turn !== this.busy) return
        if (sooty) {
            // She needs a moment. Then a good shake, and she is yellow again.
            this.set('look')
            this.eyes.feel({ pupil: 0.5 })
            this.eyes.gaze(0, 0.1)
            await this.clock.wait(560)
            this.eyes.blink()
            await this.clock.wait(420)
            if (turn !== this.busy) return
            this.tremble = 1.6
            await this.clock.wait(300)
            this.tremble = 0
            if (turn !== this.busy) return
            this.soot(false)
            this.puff?.()
        }
        this.set('proud')
        void this.pop(-0.12)
        await this.clock.wait(520)
        if (turn === this.busy) this.calm()
    }

    /** A cloud where she stands: the stage makes it. */
    puff: (() => void) | null = null

    /** Whatever was going on, she stands on her plunger again. */
    stand() {
        this.busy++
        for (const key of [this.view, this.plunger, this.bird, this.helmet]) this.clock.cancel(key)
        this.handle = UP
        this.dive = this.hop = this.squash = this.lean = this.lift = 0
        this.soot(false)
        this.calm()
    }

    cheer(ms: number, hops = 2) {
        const turn = ++this.busy
        this.flapping = ms
        this.set('glee')
        void this.rise()
        if (!this.quiet) {
            for (let i = 0; i < hops; i++) {
                void this.clock.tween(320, (k) => {
                    this.hop = Math.sin(k * Math.PI) * 46
                    this.lift = Math.sin(k * Math.PI) * 20
                }, easeInOut, i * 330)
            }
        }
        return this.clock.wait(ms).then(() => {
            if (turn === this.busy) this.calm()
        })
    }

    /** She winds up and lobs something into the shaft. */
    async lob() {
        this.busy++
        this.set('glare')
        await this.clock.tween(120, (k) => {
            this.squash = 0.14 * k
            this.lean = 0.2 * k
        }, easeOut, 0, this.bird)
        this.set('glee')
        void this.clock.tween(360, (k) => {
            this.squash = lerp(0.14, 0, k)
            this.lean = lerp(-0.3, 0, k)
        }, elastic(1.2, 4), 0, this.bird)
    }

    tick(ms: number) {
        this.time += ms
        const s = this.time / 1000
        if (this.flapping > 0) this.flapping -= ms
        if (this.spot && this.time < this.spot.until) {
            const at = this.eyes.view.toGlobal({ x: 0, y: 0 })
            const reach = 190
            this.eyes.gaze((this.spot.x - at.x) / reach, (this.spot.y - at.y) / reach)
        } else if (this.face === 'calm') {
            this.wanderIn -= ms
            if (this.wanderIn < 0) {
                this.wanderIn = rand(900, 2800)
                // Mostly at the board: that is where it happens.
                if (Math.random() < 0.7) this.eyes.gaze(rand(-1, -0.5), rand(-0.3, 0.6))
                else this.eyes.gaze(rand(-0.3, 0.9), rand(-0.6, 0.2))
            }
        }
        this.eyes.tick(ms, this.face === 'calm' || this.face === 'look')

        const still = this.quiet
        const breath = still ? 0 : Math.sin(s * 1.7) * 0.012
        const shiver = still ? 0 : this.tremble * Math.sin(this.time / 17) * 3
        const flap = this.flapping > 0 && !still ? Math.sin(s * 26) * 0.42 : 0
        this.wing += (FACES[this.face].wing - this.wing) * (1 - Math.exp(-ms / 45))
        this.wings.forEach((wing, i) => {
            const side = i ? 1 : -1
            wing.rotation = -side * (this.wing + flap + (still ? 0 : Math.sin(s * 1.7 + 0.6) * 0.03))
        })
        this.plunger.position.set(0, -(this.handle - 0.75 * U))
        const y = this.handle + 0.12 * U + this.hop - this.dive
        this.bird.position.set(shiver, -y)
        this.bird.rotation = this.lean + shiver * 0.006 + (still ? 0 : Math.sin(s * 0.7) * 0.014)
        this.bird.scale.set(1 + this.squash * 0.7 - breath * 0.5, 1 - this.squash + breath)
        this.feet.y = -FEET * U
        // The helmet is a size too big and always a beat behind.
        const under = this.face === 'wince' ? -30 : 0
        this.tilt += ((under ? 0 : -0.05 - this.lean * 0.6) - this.tilt) * (1 - Math.exp(-ms / 90))
        this.helmet.y = -(2.02 * U + this.lift + under + (still ? 0 : Math.sin(s * 1.7 - 0.5) * 1.2))
        this.helmet.rotation = this.tilt + (this.sooty ? 0.13 : 0)
        this.beak.y = -1.36 * U + (this.face === 'proud' && !still ? Math.sin(s * 22) * 1.5 : 0)
    }
}

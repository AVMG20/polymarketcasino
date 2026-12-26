// One of Piggy Riot's pigs: a rendered body per fatness, a face laid over it, live pupils,
// and the acting (breathing, blinking, glancing, trembling, hopping). How fat a pig is and
// how much gold holds it together is decoration kept in the browser; it never decides anything.
import type { Container, Sprite } from 'pixi.js'
import type { PigColor } from '#shared/slots/piggyriot'
import { PIG_EYES, type PigArt } from './piggyriot-art'
import { backOut, clamp, Clock, easeIn, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'

type Pixi = typeof import('pixi.js')
export type PigFace = 'calm' | 'blink' | 'happy' | 'worried' | 'panic'

/** Where the feet are on the 585 × 525 body sprite (150 px a unit). */
const FEET = 508 / 525
/** Design px a sprite px. */
const SIZE = 0.53
/** Coins until a pig looks its fattest. */
export const PIG_FULL = 4

export class Pig {
    readonly view: Container
    /** Everything that squashes: the body, face and pupils. */
    readonly body: Container
    private readonly skin: Sprite
    private readonly seams: Sprite
    private readonly cracks: Sprite
    private readonly mask: Sprite
    private readonly pupils: [Sprite, Sprite]
    private face: PigFace = 'calm'
    private hold = 0
    private blinkIn = rand(900, 3500)
    private glanceIn = rand(1500, 5000)
    private glance = { x: 0, y: 0 }
    private gaze = { x: 0, y: 0 }
    private target: { x: number, y: number } | null = null
    private time = rand(0, 9)
    private squash = { x: 1, y: 1 }
    private lift = 0
    private lean = 0
    private slide = 0
    /** 0 to 1: how badly it shakes, and how hot its cracks glow. */
    tremble = 0
    glow = 0
    /** 0 calm to 1: everyone on the shelf dances. */
    dance = 0
    fat = 0
    /** Gold seams, 0 to 3. */
    mended = 0
    whole = true

    constructor(P: Pixi, private readonly art: PigArt, private readonly clock: Clock, readonly color: PigColor, private readonly quiet: boolean) {
        this.view = new P.Container()
        this.body = new P.Container()
        const sprite = () => {
            const s = new P.Sprite()
            s.anchor.set(0.5, FEET)
            this.body.addChild(s)
            return s
        }
        this.skin = sprite()
        this.seams = sprite()
        this.cracks = sprite()
        this.cracks.blendMode = 'add'
        this.mask = sprite()
        const pupil = () => {
            const s = new P.Sprite(art.get('pupil'))
            s.anchor.set(0.5)
            this.body.addChild(s)
            return s
        }
        this.pupils = [pupil(), pupil()]
        this.body.scale.set(SIZE)
        this.view.addChild(this.body)
        this.dress()
    }

    /** The rendered stage for the current fatness. */
    get stage(): number {
        return clamp(Math.floor(this.fat), 0, 3)
    }

    /** Design px from the feet to the coin slot. */
    get height(): number {
        const k = this.stage / 3
        return (0.2 + (0.86 + 0.4 * k) * 1.96) * 150 * SIZE * this.puff
    }

    private get puff(): number {
        return 1 + (this.fat - this.stage) * 0.05
    }

    private dress() {
        const key = `${this.color}-${this.stage}`
        this.skin.texture = this.art.get(key)
        this.mask.visible = this.face !== 'calm'
        if (this.mask.visible) this.mask.texture = this.art.get(`${key}-${this.face}`)
        this.seams.visible = this.mended > 0
        if (this.mended) this.seams.texture = this.art.get(`seams-${this.stage}-${Math.min(3, this.mended)}`)
        this.cracks.texture = this.art.get(`glow-${Math.max(1, this.stage)}`)
        const open = this.face === 'calm' || this.face === 'worried' || this.face === 'panic'
        for (const p of this.pupils) p.visible = open
    }

    /** Pull a face, for `ms` or until the next one. */
    show(face: PigFace, ms = 0) {
        this.hold = ms
        if (face === this.face) return
        this.face = face
        this.dress()
    }

    /** Follow a point (in the shelf's coordinates) with its eyes; null lets them wander. */
    look(at: { x: number, y: number } | null) {
        this.target = at
    }

    setFat(fat: number) {
        const before = this.stage
        this.fat = clamp(fat, 0, PIG_FULL - 0.01)
        if (this.stage !== before) this.dress()
        return this.stage > before
    }

    setMended(level: number) {
        this.mended = level
        this.dress()
    }

    /** Swallow a coin: gulp, then swell. */
    async eat() {
        this.show('happy', 520)
        const { squash } = this
        await this.clock.tween(90, k => this.pose(lerp(1, 0.9, k), lerp(1, 1.12, k)), easeOut, 0, squash)
        await this.clock.tween(110, k => this.pose(lerp(0.9, 1.16, k), lerp(1.12, 0.86, k)), easeOut, 0, squash)
        void this.clock.tween(560, k => this.pose(lerp(1.16, 1, k), lerp(0.86, 1, k)), elastic(2.2, 5), 0, squash)
    }

    private pose(x: number, y: number) {
        this.squash.x = x
        this.squash.y = y
    }

    async hop(height: number, ms = 380) {
        const key = this.gaze
        await this.clock.tween(70, k => this.pose(lerp(1, 1.08, k), lerp(1, 0.9, k)), easeOut, 0, this.squash)
        void this.clock.tween(ms, k => this.pose(lerp(1.08, 1, k), lerp(0.9, 1, k)), elastic(1.6, 5), 0, this.squash)
        await this.clock.tween(ms, (k) => {
            this.lift = Math.sin(k * Math.PI) * height
        }, linear, 0, key)
        void this.clock.tween(320, k => this.pose(lerp(1.1, 1, k), lerp(0.9, 1, k)), elastic(2, 6), 0, this.squash)
    }

    /** Puff up to `size` × over `ms` (the last breath before a burst, or the big huff). */
    swell(size: number, ms: number) {
        const from = this.squash.x
        const fy = this.squash.y
        return this.clock.tween(ms, k => this.pose(lerp(from, size, k), lerp(fy, 1 + (size - 1) * 0.7, k)), easeIn, 0, this.squash)
    }

    settle(ms = 500) {
        const { x, y } = this.squash
        return this.clock.tween(ms, k => this.pose(lerp(x, 1, k), lerp(y, 1, k)), elastic(2.4, 5), 0, this.squash)
    }

    /** Move the whole pig off its cushion (design px) and back. */
    offset(x: number, y: number, turn = 0) {
        this.slide = x
        this.lift = -y
        this.lean = turn
    }

    vanish() {
        this.whole = false
        this.view.visible = false
        this.tremble = 0
        this.glow = 0
    }

    /** Back from the glue pot: thin, whole, one more line of gold. */
    async restore(mended: number) {
        this.whole = true
        this.offset(0, 0)
        this.fat = 0
        this.mended = mended
        this.show('blink', 420)
        this.dress()
        this.view.visible = true
        await this.clock.tween(420, k => this.pose(lerp(0.3, 1, k), lerp(0.2, 1, k)), backOut(2), 0, this.squash)
        this.show('happy', 900)
    }

    tick(ms: number) {
        if (!this.view.visible) return
        this.time += ms / 1000
        if (this.hold > 0) {
            this.hold -= ms
            if (this.hold <= 0) this.show('calm')
        } else if (this.face === 'calm') {
            this.blinkIn -= ms
            if (this.blinkIn <= 0) {
                this.show('blink', 130)
                this.blinkIn = Math.random() < 0.2 ? 220 : rand(1600, 5200)
            }
            this.glanceIn -= ms
            if (this.glanceIn <= 0) {
                this.glance = Math.random() < 0.4 ? { x: 0, y: 0.1 } : { x: rand(-1, 1), y: rand(-0.4, 0.8) }
                this.glanceIn = rand(900, 4200)
            }
        }

        const [ex, ey, er] = PIG_EYES[`${this.color}-${this.stage}-${this.face}`] ?? [0, 0, 1]
        let aim = this.glance
        if (this.target) {
            const dx = this.target.x - this.view.x
            const dy = this.target.y - (this.view.y - this.height * 0.6)
            const d = Math.hypot(dx, dy) || 1
            const pull = Math.min(1, d / 90)
            aim = { x: dx / d * pull, y: dy / d * pull }
        }
        const ease = 1 - Math.exp(-ms / 70)
        this.gaze.x += (aim.x - this.gaze.x) * ease
        this.gaze.y += (aim.y - this.gaze.y) * ease
        // Heavy lids leave only the lower half of a calm eye; a scared pupil shrinks to a dot.
        const calm = this.face === 'calm'
        const size = er * (calm ? 0.5 : this.face === 'panic' ? 0.27 : 0.4) / 30
        const jitter = this.face === 'panic' ? rand(-1.5, 1.5) : 0
        this.pupils.forEach((p, i) => {
            p.scale.set(size)
            p.position.set(
                (i ? 1 : -1) * ex + this.gaze.x * er * 0.4 + jitter,
                ey - 508 + (calm ? er * 0.34 + clamp(this.gaze.y, -0.25, 1) * er * 0.2 : this.gaze.y * er * 0.45) + jitter
            )
        })

        const breathe = this.quiet ? 0 : Math.sin(this.time * 2.1 + ex) * 0.011
        const shake = this.quiet ? 0 : this.tremble
        const groove = this.dance ? Math.sin(this.time * 9.5) * this.dance : 0
        const s = SIZE * this.puff
        this.body.scale.set(s * (this.squash.x + breathe + shake * Math.sin(this.time * 47) * 0.018), s * (this.squash.y - breathe + shake * Math.cos(this.time * 53) * 0.022 + Math.abs(groove) * 0.05))
        this.body.x = this.slide + shake * Math.sin(this.time * 71) * 5.5
        this.body.y = -this.lift - Math.max(0, groove) * 16
        this.body.rotation = this.lean + shake * Math.sin(this.time * 39) * 0.035 + groove * 0.055
        this.cracks.alpha = clamp(this.glow * (0.72 + 0.28 * Math.sin(this.time * 21)), 0, 1)
        this.cracks.visible = this.glow > 0.01
    }
}

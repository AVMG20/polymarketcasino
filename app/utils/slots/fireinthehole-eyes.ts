// The eyes of this mine: Cinder's, the dynamite's, the gems' when a stick lands next to them, and those of whoever lives in
// the rock. They follow a spot, blink on their own and widen with fright.
import type { Container, Sprite } from 'pixi.js'
import { EYE_R, type FithArt, LIDS } from './fireinthehole-art'
import { clamp, rand } from './piggyriot-clock'

export const INK = 0x1b1236

export interface EyeLook {
    /** How far the lids are down (0 open, 1 shut) and their slant: above 0 is stern, below 0 is sorry. */
    lid?: number
    slant?: number
    /** Size of the pupils, 1 is calm. Fright makes them small. */
    pupil?: number
    joy?: boolean
}

export class FithEyes {
    readonly view: Container
    private readonly pair: { ball: Sprite, pupil: Sprite, lid: Sprite, joy: Sprite, side: number }[] = []
    private look: Required<EyeLook> = { lid: 0, slant: 0, pupil: 1, joy: false }
    private x = 0
    private y = 0
    private tx = 0
    private ty = 0
    private size = 1
    private shut = 0
    private blinkIn = rand(800, 4000)
    private lidAt = 0
    private readonly k: number
    private readonly r: number

    /** Laughing eyes are a line: dark on feathers, light on soot. */
    set line(value: number) {
        for (const eye of this.pair) eye.joy.tint = value
    }

    /** `r`: half an eye; `gap`: between their middles; `tint`: the colour of the lids. */
    constructor(art: FithArt, r: number, gap: number, tint: number) {
        const { P } = art
        this.view = new P.Container()
        this.r = r
        this.k = r / EYE_R
        for (const side of [-1, 1]) {
            const eye = new P.Container()
            eye.x = side * gap / 2
            this.view.addChild(eye)
            const sprite = (name: string) => {
                const s = new P.Sprite(art.get(name))
                s.anchor.set(0.5)
                s.scale.set(this.k)
                eye.addChild(s)
                return s
            }
            const [ball, pupil, lid, joy] = [sprite('eye'), sprite('pupil'), sprite('lid-0'), sprite('joy')]
            lid.tint = tint
            joy.visible = false
            joy.tint = INK
            this.pair.push({ ball, pupil, lid, joy, side })
        }
        this.art = art
        this.show()
    }

    private readonly art: FithArt

    set tint(value: number) {
        for (const eye of this.pair) eye.lid.tint = value
    }

    feel(look: EyeLook) {
        this.look = { lid: 0, slant: 0, pupil: 1, joy: false, ...look }
    }

    /** Look this way, −1 to 1 both ways. */
    gaze(x: number, y: number) {
        const far = Math.hypot(x, y)
        const k = far > 1 ? 1 / far : 1
        this.tx = x * k
        this.ty = y * k
    }

    /** Look at a spot, in the coordinates `from` is in. */
    at(x: number, y: number, from: { x: number, y: number }, reach = 140) {
        this.gaze((x - from.x) / reach, (y - from.y) / reach)
    }

    blink() {
        this.shut = 130
    }

    tick(ms: number, blinks = true) {
        const ease = 1 - Math.exp(-ms / 55)
        this.x += (this.tx - this.x) * ease
        this.y += (this.ty - this.y) * ease
        this.size += (this.look.pupil - this.size) * ease
        this.shut -= ms
        this.blinkIn -= ms
        if (this.blinkIn < 0) {
            this.blinkIn = rand(1500, 5200)
            if (blinks) this.blink()
        }
        this.show()
    }

    private show() {
        const lid = this.shut > 0 ? 1 : this.look.lid
        const step = LIDS.reduce((best, v, i) => (Math.abs(v - lid) < Math.abs(LIDS[best]! - lid) ? i : best), 0)
        const free = this.r * (1 - 0.54 * this.size) * 0.92
        for (const eye of this.pair) {
            eye.ball.visible = eye.pupil.visible = !this.look.joy
            eye.joy.visible = this.look.joy
            eye.lid.visible = !this.look.joy && step > 0
            eye.pupil.position.set(this.x * free - eye.side * this.r * 0.06, this.y * free)
            eye.pupil.scale.set(this.k * this.size)
            if (step !== this.lidAt || eye.lid.visible) eye.lid.texture = this.art.get(`lid-${step}`)
            eye.lid.rotation = clamp(this.look.slant, -0.6, 0.6) * -eye.side
        }
        this.lidAt = step
    }
}

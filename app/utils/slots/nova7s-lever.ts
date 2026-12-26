// Supernova 7s: the lever. It turns towards the player, against a spring and a
// ratchet; past the last tooth it lets the drums go and snaps back.
import { Container, Sprite } from 'pixi.js'
import type { Texture } from 'pixi.js'
import { LEVER_ARM, LEVER_REST_Y, LEVER_X } from './nova7s-geometry'

/** From leaning slightly away to pointing down past the player. */
const UP = -0.16
const DOWN = 2.05
const TEETH = 9
/** How far the pull must go before the machine fires. */
export const LEVER_FIRE = 0.86

export interface NovaLeverArt {
    base: Texture
    arm: Texture
    knob: Texture
}

export class NovaLever {
    readonly view = new Container()
    readonly knob: Sprite
    /** 0 = at rest, 1 = all the way down. */
    pull = 0
    onTooth: (pull: number) => void = () => {}
    onFire: () => void = () => {}
    onReturn: () => void = () => {}
    private readonly arm: Sprite
    private readonly base: Sprite
    private held = false
    private wanted = 0
    private speed = 0
    private tooth = 0
    private fired = false
    private home = true
    private auto: { t: number, resolve: () => void } | null = null
    private grabY = 0

    constructor(art: NovaLeverArt) {
        this.base = new Sprite(art.base)
        this.base.anchor.set(0.5)
        this.base.width = 158
        this.base.height = 246
        this.arm = new Sprite(art.arm)
        this.arm.anchor.set(0.5, 1)
        this.knob = new Sprite(art.knob)
        this.knob.anchor.set(0.5, 0.62 / 1.7 + 0.075)
        this.view.addChild(this.base, this.arm, this.knob)
        this.view.position.set(LEVER_X, LEVER_REST_Y)
        this.place()
    }

    /** The player takes the knob at `y` (in lever units). */
    grab(y: number) {
        this.held = true
        this.auto = null
        this.grabY = y - this.knob.y
    }

    drag(y: number) {
        if (!this.held) return
        const top = -Math.cos(UP) * LEVER_ARM
        const low = -Math.cos(DOWN) * LEVER_ARM
        const at = Math.max(top, Math.min(low, y - this.grabY))
        const angle = Math.acos(Math.max(-1, Math.min(1, -at / LEVER_ARM)))
        this.wanted = Math.max(0, Math.min(1, (angle - UP) / (DOWN - UP) - 0.075 * (1 - angle / DOWN)))
    }

    release() {
        this.held = false
        this.wanted = 0
    }

    get isHeld(): boolean {
        return this.held
    }

    /** The machine pulls its own lever; resolves when it fires. */
    pullItself(): Promise<void> {
        if (this.held) return Promise.resolve()
        return new Promise((resolve) => {
            this.auto = { t: 0, resolve }
        })
    }

    update(dt: number, fast: boolean) {
        const before = this.pull
        if (this.auto) {
            this.auto.t += dt / (fast ? 0.14 : 0.3)
            const t = Math.min(1, this.auto.t)
            this.pull = Math.max(this.pull, t * t * (3 - 2 * t))
            this.speed = 0
            if (t >= 1) {
                const done = this.auto.resolve
                this.auto = null
                done()
            }
        } else if (this.held) {
            // The spring fights the hand: the arm trails the finger.
            this.speed = 0
            this.pull += (this.wanted - this.pull) * Math.min(1, dt * 26)
        } else {
            this.speed += (-this.pull * 520 - this.speed * 13) * dt
            this.pull += this.speed * dt
            if (this.pull < 0 && this.speed < 0) {
                // It hits its stop and rebounds.
                if (!this.home) {
                    this.home = true
                    this.onReturn()
                }
                this.pull *= -0.25
                this.speed *= -0.28
            }
        }
        const tooth = Math.floor(this.pull * TEETH)
        if (tooth > this.tooth && this.pull > before) this.onTooth(this.pull)
        this.tooth = tooth
        if (!this.fired && this.pull >= LEVER_FIRE && this.pull > before) {
            this.fired = true
            this.onFire()
        }
        if (this.pull < 0.3) this.fired = false
        if (this.pull > 0.25) this.home = false
        this.place()
    }

    private place() {
        const angle = UP + (DOWN - UP) * this.pull
        const near = Math.sin(angle)
        const y = -Math.cos(angle) * LEVER_ARM
        this.knob.y = y
        const size = 104 * (1 + 0.24 * Math.max(0, near))
        this.knob.width = size * 1.5 / 1.24
        this.knob.height = size * 1.7 / 1.24
        // The arm foreshortens: a chrome bar looks the same at any length.
        const length = Math.abs(y)
        this.arm.height = Math.max(4, length)
        this.arm.width = 40 * (1 + 0.16 * Math.max(0, near))
        this.arm.rotation = y > 0 ? Math.PI : 0
        // The collar points down only while the knob is above the hub.
        this.knob.scale.y = Math.abs(this.knob.scale.y) * (y > 0 ? -1 : 1)
    }
}

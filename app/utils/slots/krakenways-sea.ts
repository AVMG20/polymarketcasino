// The world outside the bell: the lit scenes of each depth, and the Kraken.
import { Container, Graphics, MeshPlane, Sprite, type Texture } from 'pixi.js'
import { loadKwScene, type KwScene, type KwTextures } from './krakenways-assets'
import type { KwPace } from './krakenways-pace'
import { KwTentacle } from './krakenways-tentacle'

/** Lamp colours: every light in the scene is one of these. */
export const KW_LIGHT = { lamp: 0xffb45e, kraken: 0xff4a4a, ink: 0x8f5cff, deep: 0x4fe3dc, gold: 0xffd27a } as const

const SCENE_TINT: Record<KwScene | 'twilight', number> = { wreck: 0xffffff, drop: 0xffffff, twilight: 0x6f8fd0, midnight: 0xffffff, abyss: 0xffffff, trench: 0xffffff }

/** One rendered place: its own light plus a lamp pass, both rippling slightly. */
class Place extends Container {
    private readonly planes: MeshPlane[] = []
    private readonly rest: Float32Array
    /** Darkness above and below, so a scene that slides has no edge. */
    readonly edge: Sprite[] = []
    readonly lit: MeshPlane

    constructor(base: Texture, lit: Texture, fade: Texture, tint: number) {
        super()
        const plane = (texture: Texture) => new MeshPlane({ texture, verticesX: 12, verticesY: 9 })
        const ground = plane(base)
        ground.tint = tint
        this.lit = plane(lit)
        this.lit.blendMode = 'add'
        this.planes.push(ground, this.lit)
        this.addChild(ground, this.lit)
        for (const up of [true, false]) {
            const s = new Sprite(fade)
            s.anchor.set(0, 0)
            s.width = 1840
            s.height = up ? 700 : -700
            s.position.set(-40, up ? -8 : 1108)
            s.tint = 0x03141c
            this.edge.push(s)
            this.addChild(s)
        }
        this.rest = Float32Array.from(ground.geometry.getBuffer('aPosition').data)
    }

    update(time: number) {
        for (const plane of this.planes) {
            const buffer = plane.geometry.getBuffer('aPosition')
            const data = buffer.data
            for (let i = 0; i < data.length; i += 2) {
                const x = this.rest[i]!
                const y = this.rest[i + 1]!
                data[i] = x + Math.sin(y * 0.011 + time * 0.7) * 3.4 + Math.sin(x * 0.006 - time * 0.5) * 2.4
                data[i + 1] = y + Math.sin(x * 0.009 + time * 0.6) * 3
            }
            buffer.update()
        }
    }
}

export class KwSea extends Container {
    private current: Place | null = null
    private scene: KwScene | 'twilight' | null = null
    private width_ = 1
    private height_ = 1
    /** Pointer parallax, -1..1. */
    lean = { x: 0, y: 0 }
    private sway = { x: 0, y: 0 }
    /** Drop: scenes slide up while the bell sinks. */
    readonly drift = { y: 0 }

    constructor(private readonly pace: KwPace, private readonly fade: Texture, private readonly gone: () => boolean) {
        super()
    }

    async show(name: KwScene | 'twilight', seconds = 0) {
        if (name === this.scene) return
        this.scene = name
        const { base, lit } = await loadKwScene(name === 'twilight' ? 'drop' : name)
        if (this.gone() || this.scene !== name) return
        const place = new Place(base, lit, this.fade, SCENE_TINT[name])
        const old = this.current
        this.current = place
        this.addChild(place)
        this.fit()
        if (!old || seconds <= 0) {
            old?.destroy({ children: true })
            return
        }
        place.alpha = 0
        await this.pace.run(place, { alpha: 1, duration: seconds, ease: 'sine.inOut' })
        old.destroy({ children: true })
    }

    resize(width: number, height: number) {
        this.width_ = width
        this.height_ = height
        this.fit()
    }

    private fit() {
        for (const place of this.children as Place[]) {
            // Cover, with room for parallax and the sinking.
            const k = Math.max(this.width_ / 1760, this.height_ / 1100) * 1.08
            place.scale.set(k)
            place.position.set((this.width_ - 1760 * k) / 2, (this.height_ - 1100 * k) * 0.62)
        }
    }

    update(dt: number, time: number, light: number, tint: number) {
        this.sway.x += (this.lean.x - this.sway.x) * Math.min(1, dt * 2.5)
        this.sway.y += (this.lean.y - this.sway.y) * Math.min(1, dt * 2.5)
        this.x = -this.sway.x * this.width_ * 0.012 + Math.sin(time * 0.23) * 5
        this.y = -this.sway.y * this.height_ * 0.012 + Math.sin(time * 0.31) * 4 + this.drift.y
        for (const place of this.children as Place[]) {
            place.update(time)
            place.lit.alpha = light
            place.lit.tint = tint
            for (const edge of place.edge) edge.alpha = Math.min(1, Math.max(0, Math.abs(this.drift.y) - 40) / 120)
        }
    }
}

/** Art px of the head sheet: the eyes, and where the strip with the lids belongs. */
const HEAD = { w: 1440, h: 1140, eyes: [{ x: 564, y: 629 }, { x: 876, y: 629 }], eye: 136, lids: { x: 445, y: 510 } }

export class KwKraken extends Container {
    private readonly pupils: { eye: Sprite, pupil: Graphics, x: number, y: number }[] = []
    private readonly lids: Sprite[] = []
    /** 0 shut, 1 wide open. */
    open = 0
    /** Where it looks, in this container's space. */
    gaze = { x: 0, y: 0 }
    private look = { x: 0, y: 0 }
    private blink = 3

    constructor(tex: KwTextures) {
        super()
        for (const at of HEAD.eyes) {
            const eye = new Sprite(tex.eye)
            eye.anchor.set(0.5)
            eye.scale.set(HEAD.eye * 1.04 / tex.eye.width)
            const pupil = new Graphics().roundRect(-35, -11, 70, 22, 11).fill(0x07030a).ellipse(-17, -5, 7, 3).fill({ color: 0xffffff, alpha: 0.5 })
            this.pupils.push({ eye, pupil, x: at.x - HEAD.w / 2, y: at.y - HEAD.h / 2 })
            this.addChild(eye, pupil)
        }
        const head = new Sprite(tex.kraken)
        head.anchor.set(0.5)
        this.addChild(head)
        for (const frame of tex.lids) {
            const s = new Sprite(frame)
            s.position.set(HEAD.lids.x - HEAD.w / 2, HEAD.lids.y - HEAD.h / 2)
            this.lids.push(s)
            this.addChild(s)
        }
    }

    update(dt: number, time: number) {
        this.blink -= dt
        if (this.blink < -0.16) this.blink = 3 + Math.random() * 5
        const shut = this.blink < 0 ? 0 : this.open
        const f = shut * this.lids.length
        this.lids.forEach((lid, i) => {
            // Frame i shows between i and i + 1; past the last one the eye is simply open.
            lid.visible = Math.floor(f) === i
        })
        const dx = this.gaze.x
        const dy = this.gaze.y
        const d = Math.hypot(dx, dy) || 1
        const k = Math.min(1, d / 500)
        this.look.x += (dx / d * k * 17 - this.look.x) * Math.min(1, dt * 5)
        this.look.y += (dy / d * k * 10 - this.look.y) * Math.min(1, dt * 5)
        for (const p of this.pupils) {
            p.eye.position.set(p.x + this.look.x * 0.6, p.y + this.look.y * 0.6)
            p.pupil.position.set(p.x + this.look.x * 1.35, p.y + this.look.y * 1.35)
        }
        this.rotation = Math.sin(time * 0.4) * 0.018
    }
}

/** An arm idling somewhere at the edge of the light. */
export function kwIdleArm(tex: KwTextures, thickness: number, tint: number): KwTentacle {
    const arm = new KwTentacle(tex.tentacle, thickness)
    arm.mesh.tint = tint
    return arm
}

import gsap from 'gsap'
import type { Container, Sprite, Texture } from 'pixi.js'
import { LAYOUT, project, type ViewName } from './camera'

/**
 * The dealer: a puppet of rendered layers (art/blender/tables.py): a body, a head, a face and two arms in the
 * poses a hand passes through. It breathes, blinks, looks at whoever is up, and its hands go where the cards and
 * chips go. `behind` stands under everything on the table, `arms` over the cloth.
 */
type Pixi = typeof import('pixi.js')
type Face = 'calm' | 'blink' | 'happy' | 'oh'
type Side = 'l' | 'r'

const EDGE = { wide: project('wide', 0, LAYOUT.edge.wide), tall: project('tall', 0, LAYOUT.edge.tall) }

export class TableDealer {
    readonly behind: Container
    readonly arms: Container
    private readonly head: Container
    private readonly body: Sprite
    private readonly faces = {} as Record<Face, Sprite>
    private readonly poses = {} as Record<Side, Record<string, Sprite>>
    private readonly runs: Partial<Record<Side, gsap.core.Timeline>> = {}
    private readonly look = { x: 0, turn: 0, nod: 0 }
    private readonly neck: { x: number, y: number }
    private cheering: gsap.core.Tween | null = null
    private mood: Face = 'calm'
    private moodUntil = 0
    private clock = 0
    private nextBlink = 2.4

    constructor(private PIXI: Pixi, texture: Texture, data: { scale: number, frames: Record<string, number[]> }) {
        const layer = (name: string) => {
            const [x, y, w, h, px, py] = data.frames[name]!
            const sprite = new PIXI.Sprite(new PIXI.Texture({ source: texture.source, frame: new PIXI.Rectangle(x, y, w, h) }))
            sprite.position.set(px!, py!)
            sprite.scale.set(1 / data.scale)
            return sprite
        }
        this.behind = new PIXI.Container()
        this.arms = new PIXI.Container()
        this.head = new PIXI.Container()
        this.body = layer('body')
        const top = data.frames.head!
        this.neck = { x: top[4]! + top[2]! / data.scale / 2, y: top[5]! + top[3]! / data.scale - 14 }
        this.head.addChild(layer('head'))
        for (const name of ['calm', 'blink', 'happy', 'oh'] as const) {
            const face = this.faces[name] = layer(name)
            face.visible = name === 'calm'
            this.head.addChild(face)
        }
        this.behind.addChild(this.body, this.head)
        for (const side of ['l', 'r'] as const) {
            this.poses[side] = {}
            for (const key of Object.keys(data.frames)) {
                if (!key.startsWith(`${side}-`)) continue
                const pose = layer(key)
                pose.visible = key === `${side}-rest`
                this.poses[side][key.slice(2)] = pose
                this.arms.addChild(pose)
            }
        }
        this.head.pivot.set(this.neck.x, this.neck.y)
    }

    /** The layers were rendered for the wide camera: on a phone they stand at the same edge, a little bigger. */
    setView(view: ViewName) {
        const k = view === 'tall' ? 1.12 : 1
        for (const node of [this.behind, this.arms]) {
            node.scale.set(k)
            node.position.set(EDGE[view].x - EDGE.wide.x * k, EDGE[view].y - EDGE.wide.y * k)
        }
    }

    private show(side: Side, name: string) {
        for (const [key, sprite] of Object.entries(this.poses[side])) sprite.visible = key === name
    }

    private play(side: Side, frames: [string, number][]) {
        this.runs[side]?.kill()
        const run = this.runs[side] = gsap.timeline()
        let at = 0
        for (const [name, hold] of frames) {
            run.add(() => this.show(side, name), at)
            at += hold
        }
        run.add(() => this.show(side, 'rest'), at)
    }

    /** A card out of the shoe and onto the felt; `pace` is the time to the next one. */
    deal(pace: number) {
        const k = Math.min(1, pace / 0.24)
        this.play('r', [['shoe', 0.06 * k], ['pull1', 0.05 * k], ['pull2', 0.05 * k], ['lay', 0.12], ['pull2', 0.05], ['card1', 0.06]])
        this.nod(0.6)
    }

    /** Both hands to the hole card. */
    flip() {
        this.play('r', [['card1', 0.07], ['card2', 0.34], ['card1', 0.07]])
        this.nod(1)
    }

    sweep() {
        this.play('l', [['side1', 0.06], ['side2', 0.16], ['fwd2', 0.09], ['fwd1', 0.09]])
    }

    pay() {
        this.play('l', [['fwd1', 0.06], ['fwd2', 0.07], ['fwd3', 0.34], ['fwd2', 0.08], ['fwd1', 0.07]])
        this.play('r', [['card1', 0.08], ['pull2', 0.06], ['lay', 0.3], ['pull2', 0.08], ['card1', 0.07]])
    }

    cheer() {
        this.feel('happy', 3.4)
        this.cheering?.kill()
        // The chips first, then the arms go up.
        this.cheering = gsap.delayedCall(0.95, () => {
            this.play('l', [['up1', 0.07], ['up2', 0.9], ['up1', 0.07]])
            this.play('r', [['up1', 0.07], ['up2', 0.9], ['up1', 0.07]])
            gsap.fromTo(this.look, { nod: -9 }, { nod: 0, duration: 0.9, ease: 'elastic.out(1, 0.35)' })
        })
    }

    feel(mood: Face, seconds: number) {
        this.mood = mood
        this.moodUntil = this.clock + seconds
    }

    private nod(amount: number) {
        gsap.fromTo(this.look, { nod: 5 * amount }, { nod: 0, duration: 0.34, ease: 'power2.out', overwrite: 'auto' })
    }

    /** Turn towards a felt x (0 = straight ahead). */
    lookAt(x: number) {
        const to = Math.max(-1, Math.min(1, x / 6))
        gsap.to(this.look, { x: to * 9, turn: to * 0.09, duration: 0.5, ease: 'power2.out' })
    }

    tick(delta: number) {
        this.clock += delta
        const breath = Math.sin(this.clock * 1.7)
        this.body.scale.y = this.body.scale.x * (1 + breath * 0.006)
        this.head.position.set(this.neck.x + this.look.x, this.neck.y + breath * 1.1 + this.look.nod)
        this.head.rotation = this.look.turn + Math.sin(this.clock * 0.6) * 0.012
        this.arms.pivot.y = breath * 0.4
        if (this.moodUntil && this.clock > this.moodUntil) {
            this.moodUntil = 0
            this.mood = 'calm'
        }
        let face = this.mood
        if (this.clock > this.nextBlink) {
            if (face === 'calm') face = 'blink'
            if (this.clock > this.nextBlink + 0.13) this.nextBlink = this.clock + 2.2 + Math.abs(Math.sin(this.clock * 7)) * 3
        }
        for (const [name, sprite] of Object.entries(this.faces)) sprite.visible = name === face
        // The features slide over the head as it turns.
        for (const sprite of Object.values(this.faces)) sprite.pivot.x = -this.look.x * 0.7
    }

    destroy() {
        for (const run of Object.values(this.runs)) run?.kill()
        this.cheering?.kill()
        gsap.killTweensOf(this.look)
    }
}

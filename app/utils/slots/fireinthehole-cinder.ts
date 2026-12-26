// Cinder: a canary hired to smell gas, who found the dynamite. She stands on the plunger of her detonator, and
// nothing in this mine goes off without her. Drawn from ten rendered poses; the life is in how she moves between them.
import type { Container, Sprite } from 'pixi.js'
import type { FithArt } from './fireinthehole-art'
import { backOut, bounce, type Clock, easeIn, easeInOut, easeOut, elastic, lerp, rand } from './piggyriot-clock'

export type CinderPose = 'idle' | 'blink' | 'glee' | 'brace' | 'jump' | 'slam' | 'cheer' | 'flap' | 'soot' | 'look'

/** Unscaled px: how high the plunger stands, up and down, and where her feet are in a pose. */
const HANDLE_UP = -232
const HANDLE_DOWN = -170
const FEET = 158

export class Cinder {
    readonly view: Container
    /** Unscaled px of the whole act: box, plunger and bird. */
    static readonly HEIGHT = 525
    readonly puppet: Container
    private readonly bird: Sprite
    private readonly plunger: Sprite
    private readonly shade: Sprite
    private handle = HANDLE_UP
    private hop = 0
    private squash = 0
    private lean = 0
    private time = 0
    private nextBlink = 1800
    private busy = 0
    private pose: CinderPose = 'idle'
    /** What she falls back to when left alone. */
    private rest: CinderPose = 'idle'
    private flapping = 0
    tremble = 0

    constructor(private readonly art: FithArt, private readonly clock: Clock, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        this.puppet = new P.Container()
        this.view.addChild(this.puppet)
        const sprite = (name: string) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(0.5)
            this.puppet.addChild(s)
            return s
        }
        this.shade = sprite('shade')
        this.shade.scale.set(2.6, 0.42)
        this.shade.y = -4
        this.plunger = sprite('plunger')
        // The rod goes into the box, not through it.
        const lid = new P.Graphics().rect(-200, -500, 400, 440).fill(0xffffff)
        this.puppet.addChild(lid)
        this.plunger.mask = lid
        const box = sprite('box')
        box.scale.set(0.95)
        box.y = -94
        this.bird = sprite('bird-idle')
        // She stands in front of the handle, so she turns around her feet.
        this.bird.anchor.set(0.5, 0.5 + FEET / 430)
        this.place()
    }

    /** Top of her helmet, CSS px. */
    get head() {
        return this.view.toGlobal({ x: 0, y: this.handle - 270 - this.hop })
    }

    set(pose: CinderPose) {
        if (pose === this.pose) return
        this.pose = pose
        this.bird.texture = this.art.get(`bird-${pose}`)
    }

    /** Put on a face for a while. */
    async show(pose: CinderPose, ms: number) {
        const turn = ++this.busy
        this.set(pose)
        void this.pop(0.1)
        await this.clock.wait(ms)
        if (turn === this.busy) this.calm()
    }

    calm(rest: CinderPose = 'idle') {
        this.busy++
        this.rest = rest
        this.flapping = 0
        this.tremble = 0
        this.set(rest)
    }

    private pop(power: number) {
        return this.clock.tween(420, k => (this.squash = power * (1 - k)), elastic(2, 5), 0, this.bird)
    }

    private place() {
        this.plunger.position.set(0, this.handle + 114)
        this.bird.position.set(2, this.handle + 8 - this.hop)
    }

    /** Up in the air, and down on the plunger with all she has. Resolves the moment the contacts meet. */
    async fire(power = 1) {
        this.busy++
        this.flapping = 0
        this.set('slam')
        await this.clock.tween(130, k => (this.squash = 0.14 * k), easeOut, 0, this.bird)
        this.set('jump')
        const height = 58 + 34 * power
        void this.clock.tween(190, k => (this.squash = lerp(0.14, -0.1, k)), easeOut, 0, this.bird)
        await this.clock.tween(200, k => (this.hop = height * k), easeOut, 0, this.puppet)
        await this.clock.tween(130, (k) => {
            this.hop = height * (1 - k)
            this.lean = 0.05 * k
        }, easeIn, 0, this.puppet)
        this.set('slam')
        await this.clock.tween(55, k => (this.handle = lerp(HANDLE_UP, HANDLE_DOWN, k)), easeIn, 0, this.plunger)
        this.squash = 0.2
        this.set('brace')
        void this.clock.tween(260, k => (this.squash = lerp(0.2, 0.06, k)), backOut(2), 0, this.bird)
    }

    /** The dust is settling: out from under the helmet. `sooty` when it was a big one. */
    async emerge(sooty: boolean) {
        const turn = ++this.busy
        this.tremble = 0
        this.set(sooty ? 'soot' : 'glee')
        void this.pop(-0.16)
        void this.clock.tween(240, k => (this.lean = 0.05 * (1 - k)), easeOut, 0, this.puppet)
        const from = this.handle
        void this.clock.tween(340, k => (this.handle = lerp(from, HANDLE_UP, k)), backOut(2.4), 0, this.plunger)
        await this.clock.wait(sooty ? 1300 : 650)
        if (turn !== this.busy) return
        if (sooty) {
            // A good shake and she is yellow again.
            this.tremble = 1.4
            await this.clock.wait(260)
            if (turn !== this.busy) return
            this.tremble = 0
        }
        this.calm()
        void this.pop(-0.08)
    }

    cheer(ms: number, hops = 2) {
        const turn = ++this.busy
        this.flapping = ms
        this.set('cheer')
        if (!this.quiet) {
            for (let i = 0; i < hops; i++) {
                void this.clock.tween(320, k => (this.hop = Math.sin(k * Math.PI) * 46), easeInOut, i * 330, i ? undefined : this.puppet)
            }
        }
        return this.clock.wait(ms).then(() => {
            if (turn === this.busy) this.calm()
        })
    }

    /** She leans over and lobs something into the shaft. */
    async lob() {
        this.busy++
        this.set('slam')
        await this.clock.tween(120, (k) => {
            this.squash = 0.12 * k
            this.lean = 0.12 * k
        }, easeOut, 0, this.bird)
        this.set('cheer')
        void this.clock.tween(320, (k) => {
            this.squash = lerp(0.12, 0, k)
            this.lean = lerp(-0.24, 0, k)
        }, bounce, 0, this.bird)
    }

    tick(ms: number) {
        this.time += ms
        if (this.flapping > 0) {
            this.flapping -= ms
            this.set(Math.floor(this.time / 110) % 2 ? 'cheer' : 'flap')
        }
        if (this.pose === this.rest && this.rest === 'idle') {
            this.nextBlink -= ms
            if (this.nextBlink < 0) {
                const curious = Math.random() < 0.2
                void this.show(curious ? 'look' : 'blink', curious ? 1100 : 120)
                this.nextBlink = rand(1700, 4600)
            }
        }
        const breath = this.quiet ? 0 : Math.sin(this.time / 620) * 0.012
        const shiver = this.quiet ? 0 : this.tremble * Math.sin(this.time / 17) * 3
        this.place()
        this.bird.x += shiver
        this.bird.rotation = this.lean + shiver * 0.004 + (this.quiet ? 0 : Math.sin(this.time / 1450) * 0.014)
        this.bird.scale.set(1 + this.squash * 0.7 - breath * 0.5, 1 - this.squash + breath)
        this.shade.alpha = 0.9
    }
}

// The jar Gob holds: every multiplier spot adds to it, and when the board stops it is poured over the win.
import type { Container, Graphics, Sprite } from 'pixi.js'
import { type CandyArt, CANDY_HOT } from './candymadness-art'
import { backOut, easeIn, easeOut, elastic, lerp, linear, type Clock } from './piggyriot-clock'
import type { PigFx } from './piggyriot-fx'

const GLYPHS: Record<string, string> = { '.': 'dot', ',': 'comma', 'K': 'k', 'm': 'm', 'B': 'b', '×': 'x', '+': 'plus' }

/** A number in candy digits, centred on its own origin; `size` is a digit's height. */
export class CandyDigits {
    readonly view: Container
    /** Width of the current text at scale 1. */
    width = 0
    private readonly line: Container
    private readonly glyphs: Sprite[] = []
    private text = ''

    constructor(private readonly art: CandyArt, parent: Container, private readonly size = 100, private readonly room = Infinity) {
        this.view = new art.P.Container()
        this.line = new art.P.Container()
        this.view.addChild(this.line)
        parent.addChild(this.view)
    }

    set(text: string) {
        if (text === this.text) return
        this.text = text
        const chars = [...text].filter(c => /\d/.test(c) || GLYPHS[c])
        let x = 0
        chars.forEach((c, i) => {
            let s = this.glyphs[i]
            if (!s) {
                s = new this.art.P.Sprite()
                s.anchor.set(0, 0.5)
                this.glyphs.push(s)
                this.line.addChild(s)
            }
            s.texture = this.art.get(`digit-${GLYPHS[c] ?? c}`)
            s.visible = true
            const { trim } = s.texture
            s.x = x - trim!.x
            x += trim!.width - 11
        })
        this.glyphs.forEach((s, i) => {
            if (i >= chars.length) s.visible = false
            s.x -= x / 2
        })
        const k = Math.min(this.size / 92, this.room / Math.max(1, x))
        this.line.scale.set(k)
        this.width = x * k
    }
}

/** Rendered px a unit cell. */
const K = 100 / 170

/** Units: its base stands on (0, 0), it is 250 high. */
export class CandyJar {
    readonly view: Container
    readonly number: CandyDigits
    private readonly fill: Sprite
    private readonly glass: Sprite
    private readonly lid: Sprite
    private readonly glow: Sprite
    private level = 0
    private sum = 0

    constructor(private readonly art: CandyArt, private readonly clock: Clock, private readonly fx: PigFx, private readonly quiet: boolean) {
        const { P } = art
        const k = K
        this.view = new P.Container()
        this.glow = art.piece('soft', this.view, 4)
        this.glow.y = -125
        this.glow.tint = 0xffe07a
        this.glow.blendMode = 'add'
        this.glow.alpha = 0
        // The glass from within: straight sides, round shoulders, a neck.
        const inside: Graphics = new P.Graphics()
            .moveTo(-76, -4).lineTo(76, -4).quadraticCurveTo(106, -5, 107, -36).lineTo(107, -166)
            .bezierCurveTo(107, -200, 78, -196, 78, -226).lineTo(-78, -226).bezierCurveTo(-78, -196, -107, -200, -107, -166)
            .lineTo(-107, -36).quadraticCurveTo(-106, -5, -76, -4).fill(0xffffff)
        this.view.addChild(inside)
        this.fill = new P.Sprite(art.get('jar-fill'))
        this.fill.anchor.set(0.5, 0)
        this.fill.scale.set(k)
        this.fill.mask = inside
        this.view.addChild(this.fill)
        this.glass = art.piece('jar', this.view, k)
        this.glass.y = -130
        this.lid = art.piece('jar-lid', this.view, k)
        this.lid.y = -295
        const label = art.piece('label', this.view, k * 0.98)
        label.position.set(0, -98)
        this.number = new CandyDigits(art, this.view, 56, 176)
        this.number.view.position.set(0, -98)
        this.number.set('×0')
        this.place()
    }

    private place() {
        this.fill.y = lerp(4, -218, this.level)
    }

    /** Where a drop has to fly to, in the parent's units. */
    get mouth() {
        return { x: this.view.x, y: this.view.y - 235 * this.view.scale.y }
    }

    /** Show a new sum; the sweets inside rise with it. */
    set(sum: number, text: string) {
        const grew = sum > this.sum
        this.sum = sum
        this.number.set(text)
        const from = this.level
        const to = sum ? Math.min(1, 0.12 + Math.log2(1 + sum) / 12.5) : 0
        void this.clock.tween(420, (k) => {
            this.level = lerp(from, to, k)
            this.place()
        }, easeOut, 0, this.fill)
        if (!grew) return
        void this.clock.tween(420, k => this.number.view.scale.set(lerp(1.5, 1, k)), elastic(2, 6), 0, this.number)
        void this.clock.tween(380, (k) => {
            const q = Math.sin(k * Math.PI * 2) * (1 - k) * 0.07
            this.glass.scale.set(K * (1 + q), K * (1 - q))
        }, linear, 0, this.glass)
    }

    /** The lid jumps off and a fountain comes out. Resolves at its height. */
    async pour(power: number) {
        void this.clock.tween(620, (k) => {
            this.lid.y = -295 - Math.sin(k * Math.PI) * 130 * (0.5 + power * 0.5)
            this.lid.rotation = Math.sin(k * Math.PI) * 0.5
        }, linear, 0, this.lid)
        void this.clock.tween(700, k => (this.glow.alpha = Math.sin(k * Math.PI) * 0.8), linear, 0, this.glow)
        const { x, y } = this.mouth
        const n = this.quiet ? 4 : 10 + Math.round(power * 26)
        this.fx.spray({ texture: ['banana-0', 'grape-0', 'green-1', 'red-0', 'orange-0', 'blue-0'].map(b => this.art.get(`bit-${b}`)), count: n, x, y, spread: 30, speed: [300, 640 + power * 300], angle: [-2.1, -1.05], scale: [0.34, 0.75], gravity: 1500, spin: 8, life: [0.6, 1.1], stagger: 0.16 })
        this.fx.spray({ texture: this.art.get('spark'), count: Math.ceil(n / 2), x, y, spread: 30, speed: [160, 520], angle: [-2.4, -0.7], scale: [0.12, 0.36], life: [0.4, 0.8], drag: 1.5, add: true, tint: CANDY_HOT })
        await this.clock.wait(150)
    }

    async shake(ms: number) {
        await this.clock.tween(ms, k => (this.view.rotation = this.quiet ? 0 : Math.sin(k * 40) * 0.05 * k), easeIn, 0, this.view)
        void this.clock.tween(260, k => (this.view.rotation = (1 - k) * 0.06), backOut(3), 0, this.view)
    }
}

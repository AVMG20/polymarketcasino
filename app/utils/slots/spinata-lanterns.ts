// The multiplier, hung up: twenty paper lanterns, one for every step. They come down when the
// fiesta starts; each wild lights the next one and it stays lit until the end.
import type { Container, Graphics, Sprite } from 'pixi.js'
import { SPN_TRACK_CAP } from '#shared/slots/spinata'
import type { SpinataArt } from './spinata-art'
import { backOut, easeIn, easeOut, lerp, type SpinataClock } from './spinata-clock'

const DYES = ['pink', 'orange', 'yellow', 'teal', 'violet'] as const
const GLOW = { pink: 0xff5c96, orange: 0xff9a3c, yellow: 0xffd24a, teal: 0x3fe0cc, violet: 0xb77bff }

/** A lantern nobody lit, by moonlight. */
const UNLIT = 0x7a6aa8

interface Lantern {
    view: Container
    paper: Sprite
    glow: Sprite
    dye: typeof DYES[number]
    lit: boolean
    phase: number
}

export interface Garland {
    from: { x: number, y: number }
    to: { x: number, y: number }
    sag: number
    count: number
}

export class SpinataLanterns {
    readonly view: Container
    private readonly wire: Graphics
    private readonly lanterns: Lantern[] = []
    private garlands: Garland[] = []
    private time = 0
    private away = 1
    private height = 400
    lit = 0

    constructor(private readonly art: SpinataArt, private readonly clock: SpinataClock, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        this.view.visible = false
        this.wire = new P.Graphics()
        this.view.addChild(this.wire)
        for (let i = 0; i < SPN_TRACK_CAP; i++) {
            const dye = DYES[i % DYES.length]!
            const view = new P.Container()
            const glow = new P.Sprite(art.get('soft'))
            glow.anchor.set(0.5)
            glow.tint = GLOW[dye]
            glow.blendMode = 'add'
            glow.scale.set(2.5)
            glow.y = 78
            glow.alpha = 0
            const paper = new P.Sprite(art.get(`lantern-${dye}-off`))
            paper.tint = UNLIT
            paper.anchor.set(0.5, 0.07)
            view.addChild(glow, paper)
            this.view.addChild(view)
            this.lanterns.push({ view, paper, glow, dye, lit: false, phase: i * 0.7 })
        }
    }

    /** Lanterns are 168 px tall sprites; `size` is their height on screen. */
    layout(garlands: Garland[], size: number, height: number) {
        this.garlands = garlands
        this.height = height
        for (const l of this.lanterns) l.view.scale.set(size / 168)
        this.string()
    }

    private point(g: Garland, t: number) {
        return { x: lerp(g.from.x, g.to.x, t), y: lerp(g.from.y, g.to.y, t) + 4 * g.sag * t * (1 - t) }
    }

    private string() {
        this.wire.clear()
        let i = 0
        for (const g of this.garlands) {
            this.wire.moveTo(g.from.x, g.from.y)
            for (let q = 1; q <= 30; q++) {
                const p = this.point(g, q / 30)
                this.wire.lineTo(p.x, p.y)
            }
            this.wire.stroke({ width: 2, color: 0x1b0d38, alpha: 0.85 })
            for (let q = 0; q < g.count && i < this.lanterns.length; q++) {
                const p = this.point(g, (q + 0.5) / g.count)
                this.lanterns[i++]!.view.position.set(p.x, p.y - 2)
            }
        }
    }

    /** Where lantern `level` (1 to 20) hangs, stage px. */
    at(level: number) {
        const l = this.lanterns[Math.max(0, Math.min(this.lanterns.length, level) - 1)]!
        return { x: l.view.x + this.view.x, y: l.view.y + this.view.y + 78 * l.view.scale.y }
    }

    async show(on: boolean, ms = 800) {
        this.view.visible = true
        const from = this.away
        await this.clock.tween(ms, (k) => {
            this.away = lerp(from, on ? 0 : 1, k)
            this.view.y = -this.away * this.height
        }, on ? backOut(1) : easeIn, 0, this.view)
        if (!on) {
            this.view.visible = false
            this.reset()
        }
    }

    reset() {
        this.lit = 0
        for (const l of this.lanterns) {
            l.lit = false
            l.glow.alpha = 0
            l.paper.texture = this.art.get(`lantern-${l.dye}-off`)
            l.paper.tint = UNLIT
        }
    }

    /** Light lantern `level`. */
    light(level: number) {
        const l = this.lanterns[level - 1]
        this.lit = Math.max(this.lit, level)
        if (!l || l.lit) return
        l.lit = true
        l.paper.texture = this.art.get(`lantern-${l.dye}-on`)
        l.paper.tint = 0xffffff
        void this.clock.tween(620, (k) => {
            const pop = 1 + Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.5
            l.paper.scale.set(pop)
            l.glow.scale.set(2.5 + (1 - k) * 4)
        }, easeOut, 0, l.paper)
    }

    tick(ms: number) {
        if (!this.view.visible) return
        this.time += ms / 1000
        for (const l of this.lanterns) {
            l.view.rotation = this.quiet ? 0 : Math.sin(this.time * 1.4 + l.phase) * 0.09
            const want = l.lit ? 0.78 + 0.14 * Math.sin(this.time * 5 + l.phase * 3) : 0
            l.glow.alpha += (want - l.glow.alpha) * Math.min(1, ms / 90)
        }
    }
}

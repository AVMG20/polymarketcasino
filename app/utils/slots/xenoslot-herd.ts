// The pasture under the mothership: cows with a price on their tag, barrels of goo that make them bigger, and the circles
// where the ship comes down to take them all.
import type { Container, Graphics, Sprite, Text } from 'pixi.js'
import type { Cell, XsCoin } from '#shared/slots/xenoslot'
import { backOut, easeIn, easeOut, elastic, lerp, linear, rand, type Clock } from './piggyriot-clock'
import type { PigFx } from './piggyriot-fx'
import { XENO_INK, type XenoArt } from './xenoslot-art'
import type { XenoSound } from './xenoslot-synth'

export const GOO: Record<number, number> = { 2: 0x8dff3c, 5: 0x38c8ff, 10: 0xff4fd0 }
const COATS = ['plain', 'brown', 'gold', 'cosmic'] as const
/** A dearer cow has a finer coat. */
export const coatOf = (value: number) => (value >= 25 ? 3 : value >= 5 ? 2 : value >= 1 ? 1 : 0)
export const cellKey = (cell: Cell) => `${cell.col}-${cell.row}`

export interface HerdHooks {
    at: (cell: Cell) => { x: number, y: number }
    amount: (multiple: number) => string
    sound: (name: XenoSound, k?: number, pan?: number) => void
    jolt: (power: number) => void
}

class Cow {
    readonly view: Container
    readonly body: Container
    readonly art: Sprite
    readonly tag: Container
    private readonly plate: Graphics
    private readonly label: Text
    private readonly glow: Sprite
    coat = 0
    size = 0.72
    busy = false
    private hopIn = rand(1500, 9000)
    private readonly phase = rand(0, 6)

    constructor(private readonly pics: XenoArt, readonly cell: Cell, public value: number) {
        this.view = pics.box()
        this.glow = pics.sprite('soft', this.view)
        this.glow.blendMode = 'add'
        this.glow.scale.set(2.1, 1.7)
        this.body = pics.box(this.view)
        this.art = pics.sprite('plain-stand', this.body)
        this.tag = pics.box(this.view)
        this.plate = new pics.P.Graphics()
        this.tag.addChild(this.plate)
        this.label = new pics.P.Text({ text: '', style: { fontFamily: 'Bangers', fontSize: 36, fill: XENO_INK, letterSpacing: 1, padding: 12 }, resolution: 2 })
        this.label.anchor.set(0.5)
        // The letters hang low in their line.
        this.label.y = -5
        this.tag.addChild(this.label)
    }

    dress(text: string, pose: 'stand' | 'lift') {
        this.coat = coatOf(this.value)
        this.pics.wear(this.art, `${COATS[this.coat]!}-${pose}`)
        this.art.scale.set(this.art.scale.x * this.size)
        this.glow.tint = [0, 0, 0xffb92e, 0xb45cff][this.coat]!
        this.glow.visible = this.coat > 1
        this.label.text = text
        this.label.scale.set(1)
        const wide = Math.min(168, this.label.width + 26)
        this.label.scale.set(Math.min(1, 146 / Math.max(1, this.label.width)))
        this.plate.clear().roundRect(-wide / 2, -22, wide, 44, 11).fill([0xfff1d2, 0xffd02e, 0xffd02e, 0xd8ff6a][this.coat]!).stroke({ color: XENO_INK, width: 6 })
    }

    tick(ms: number, t: number, quiet: boolean) {
        if (this.coat > 1) this.glow.alpha = 0.34 + 0.14 * Math.sin(t * 3 + this.phase)
        if (quiet || this.busy) return
        const s = Math.sin(t * 2.4 + this.phase) * 0.014
        this.body.scale.set(1 - s, 1 + s)
        this.body.rotation = Math.sin(t * 1.1 + this.phase) * 0.03
        this.hopIn -= ms
        if (this.hopIn < 0) this.hopIn = rand(3000, 11_000)
        this.body.y = this.hopIn < 240 ? -Math.sin(this.hopIn / 240 * Math.PI) * 13 : 0
    }
}

export class XenoHerd {
    readonly view: Container
    readonly cows = new Map<string, Cow>()
    private readonly spots: Sprite[] = []
    private readonly marks: Container
    private readonly shadows: Container
    private readonly stock: Container
    private readonly drums = new Map<string, { view: Container, shade: Sprite }>()
    /** Where the cell's feet are, from its middle. */
    foot = 58

    constructor(private readonly art: XenoArt, private readonly clock: Clock, private readonly fx: PigFx, private readonly hooks: HerdHooks, private readonly quiet: boolean) {
        this.view = art.box()
        this.marks = art.box(this.view)
        this.shadows = art.box(this.view)
        for (let i = 0; i < 4; i++) {
            const spot = art.sprite('soft', this.view)
            spot.blendMode = 'add'
            spot.tint = 0xd8ffa0
            spot.alpha = 0
            this.spots.push(spot)
        }
        this.stock = art.box(this.view)
        this.stock.sortableChildren = true
    }

    private pan(cell: Cell) {
        return (cell.col - 2) * 0.25
    }

    /** Lights run over the free grass: something is about to come down. */
    async search(free: readonly Cell[], ms: number) {
        if (!free.length) return
        this.hooks.sound('search')
        const pick = () => this.hooks.at(free[Math.floor(Math.random() * free.length)]!)
        await Promise.all(this.spots.map(async (spot) => {
            let from = pick()
            const legs = 3
            for (let i = 0; i < legs; i++) {
                const to = pick()
                const a = from
                await this.clock.tween(ms / legs, (k) => {
                    spot.position.set(lerp(a.x, to.x, k), lerp(a.y, to.y, k))
                    spot.scale.set(2.3, 1.8)
                    const fade = (i + k) / legs
                    spot.alpha = 0.75 * Math.min(1, fade * 5, (1 - fade) * 4)
                }, linear, 0, spot)
                from = to
            }
            spot.alpha = 0
        }))
    }

    /** Grass and dirt fly. */
    private dust(x: number, y: number, heavy: boolean) {
        const n = this.quiet ? 2 : heavy ? 12 : 7
        this.fx.spray({ texture: this.art.get('puff'), count: heavy ? 7 : 4, x, y, spread: 34, speed: [40, heavy ? 240 : 150], angle: [-3.05, -0.1], scale: [0.35, 0.8], grow: 1.7, drag: 3, life: [0.3, 0.6], alpha: 0.4, tint: 0xd9c08a })
        this.fx.spray({ texture: this.art.get('straw'), count: n, x, y, spread: 30, speed: [120, heavy ? 520 : 340], angle: [-2.8, -0.34], scale: [0.12, 0.26], gravity: 1100, spin: 9, life: [0.35, 0.7], tint: [0x66d94a, 0x2f9a34, 0xa8f05a] })
    }

    private async fall(cell: Cell, make: (view: Container) => void, delay: number, heavy: boolean) {
        const at = this.hooks.at(cell)
        const view = this.art.box(this.stock)
        view.zIndex = cell.row
        view.visible = false
        const shade = this.art.sprite('soft', this.shadows)
        shade.tint = 0x06210c
        shade.position.set(at.x, at.y + this.foot)
        make(view)
        const high = 900
        view.position.set(at.x, at.y - high)
        const turn = rand(-0.5, 0.5)
        await this.clock.tween(heavy ? 380 : 430, (k) => {
            view.visible = true
            view.y = at.y - high * (1 - k)
            view.rotation = turn * (1 - k)
            shade.alpha = 0.2 + 0.55 * k
            shade.scale.set(lerp(2.6, 1.25, k), lerp(0.9, 0.42, k))
        }, t => t ** 1.7, delay, view)
        view.rotation = 0
        this.dust(at.x, at.y + this.foot, heavy)
        this.hooks.jolt(heavy ? 0.42 : 0.16)
        return { view, shade }
    }

    /** A cow comes down on her feet. */
    async drop(coin: XsCoin, delay = 0, i = 0) {
        const cow = new Cow(this.art, coin.cell, coin.value)
        cow.busy = true
        cow.dress(this.hooks.amount(coin.value), 'lift')
        cow.tag.visible = false
        const { view, shade } = await this.fall(coin.cell, v => v.addChild(cow.view), delay, false)
        shade.destroy()
        view.removeChild(cow.view)
        view.destroy()
        if (this.stock.destroyed) return
        this.put(cow)
        this.hooks.sound('land', i, this.pan(coin.cell))
        if (coin.value >= 1 || Math.random() < 0.45) this.hooks.sound('moo', cow.coat, this.pan(coin.cell))
        if (coin.value >= 5) {
            this.hooks.sound('shine', cow.coat, this.pan(coin.cell))
            const { x, y } = this.hooks.at(coin.cell)
            this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? 4 : 16, x, y, spread: 40, speed: [120, 420], scale: [0.2, 0.6], spin: 4, drag: 2, life: [0.4, 0.9], tint: cow.coat === 3 ? [0xd29cff, 0x8df0ff] : [0xffd02e, 0xfff0a0] })
        }
        await this.clock.tween(440, (k) => {
            const s = Math.sin(k * Math.PI * 2.4) * (1 - k) ** 2
            cow.body.scale.set(1 + s * 0.3, 1 - s * 0.34)
            cow.body.y = s * 26
            cow.tag.scale.set(backOut(3)(Math.min(1, k * 1.8)))
        }, linear, 0, cow.body)
        cow.busy = false
    }

    private put(cow: Cow) {
        cow.dress(this.hooks.amount(cow.value), 'stand')
        cow.tag.visible = true
        const { x, y } = this.hooks.at(cow.cell)
        cow.view.position.set(x, y)
        cow.view.zIndex = cow.cell.row
        cow.body.pivot.set(0, 0)
        cow.art.y = -14
        cow.tag.position.set(0, this.foot + 2)
        this.stock.addChild(cow.view)
        this.cows.get(cellKey(cow.cell))?.view.destroy({ children: true })
        this.cows.set(cellKey(cow.cell), cow)
    }

    // --- goo ----------------------------------------------------------------------------------------------

    async drum(cell: Cell, times: number, delay = 0) {
        const { view, shade } = await this.fall(cell, (v) => {
            const s = this.art.sprite(`drum-${times}`, v)
            s.scale.set(s.scale.x * 0.8)
            const t = this.art.text(`×${times}`, 56, 0xffffff, v, 0.24)
            t.position.set(0, 24)
        }, delay, true)
        if (this.stock.destroyed) return
        this.hooks.sound('drum', times, this.pan(cell))
        this.drums.set(cellKey(cell), { view, shade })
        await this.clock.tween(300, (k) => {
            const s = Math.sin(k * Math.PI * 2) * (1 - k)
            view.scale.set(1 + s * 0.16, 1 - s * 0.2)
        }, linear, 0, view)
    }

    /** It shakes, it swells, it goes everywhere: every cow it hits grows. */
    async burst(cell: Cell, times: number, hits: readonly { cell: Cell, to: number }[]) {
        const drum = this.drums.get(cellKey(cell))
        if (!drum) return
        const { view, shade } = drum
        const { x, y } = this.hooks.at(cell)
        const tint = GOO[times]!
        this.hooks.sound('fizz', times, this.pan(cell))
        await this.clock.tween(460, (k) => {
            view.position.set(x + Math.sin(k * 80) * 5 * k, y)
            view.scale.set(1 + 0.22 * k ** 2, 1 + 0.16 * k ** 2)
        }, linear, 0, view)
        this.drums.delete(cellKey(cell))
        view.destroy({ children: true })
        shade.destroy()
        this.hooks.sound('burst', times, this.pan(cell))
        this.hooks.jolt(0.5 + times * 0.05)
        this.flash(x, y, tint, 5)
        this.splat(x, y, tint, 1.5)
        const goo = this.art.get('goo')
        this.fx.spray({ texture: goo, count: this.quiet ? 8 : 34, x, y, spread: 30, speed: [160, 760], angle: [-3.4, 0.3], scale: [0.1, 0.42], gravity: 1300, life: [0.4, 0.9], tint: tint === 0x8dff3c ? 0xffffff : tint })
        await Promise.all(hits.map(async (hit, i) => {
            const cow = this.cows.get(cellKey(hit.cell))
            if (!cow) return
            const to = this.hooks.at(hit.cell)
            const blob = this.art.sprite('goo', this.view)
            blob.tint = tint === 0x8dff3c ? 0xffffff : tint
            await this.clock.tween(300, (k) => {
                blob.position.set(lerp(x, to.x, k), lerp(y, to.y, k) - Math.sin(k * Math.PI) * 120)
                blob.scale.set(0.42 + 0.25 * Math.sin(k * Math.PI), 0.42)
            }, linear, i * 40, blob)
            blob.destroy()
            this.hooks.sound('grow', i, this.pan(hit.cell))
            this.splat(to.x, to.y, tint, 0.9)
            this.fx.spray({ texture: goo, count: this.quiet ? 3 : 9, x: to.x, y: to.y, spread: 30, speed: [120, 420], angle: [-3.2, 0.1], scale: [0.08, 0.22], gravity: 1200, life: [0.3, 0.6], tint: tint === 0x8dff3c ? 0xffffff : tint })
            cow.value = hit.to
            cow.size = Math.min(0.92, cow.size + 0.07)
            cow.dress(this.hooks.amount(hit.to), 'stand')
            cow.busy = true
            await this.clock.tween(560, (k) => {
                const e = elastic(2.4, 5)(k)
                cow.body.scale.set(lerp(0.6, 1, e), lerp(1.5, 1, e))
                cow.tag.scale.set(lerp(1.7, 1, e))
                cow.art.tint = k < 0.3 ? tint : 0xffffff
            }, linear, 0, cow.body)
            cow.busy = false
        }))
    }

    private flash(x: number, y: number, tint: number, size: number) {
        const glow = this.art.sprite('soft', this.view)
        glow.position.set(x, y)
        glow.tint = tint
        glow.blendMode = 'add'
        void this.clock.tween(420, (k) => {
            glow.scale.set(size * (0.5 + 0.8 * k))
            glow.alpha = 1 - k
        }, easeOut, 0, glow).then(() => glow.destroy())
    }

    /** Goo on the grass, for a while. */
    private splat(x: number, y: number, tint: number, size: number) {
        const g = new this.art.P.Graphics()
        for (let i = 0; i < 9; i++) {
            const a = i / 9 * Math.PI * 2 + rand(-0.2, 0.2)
            const r = rand(34, 62)
            g.circle(Math.cos(a) * r, Math.sin(a) * r * 0.7, rand(9, 20))
        }
        g.ellipse(0, 0, 52, 36).fill({ color: tint, alpha: 0.75 })
        g.position.set(x, y + this.foot * 0.4)
        this.marks.addChild(g)
        void this.clock.tween(180, k => g.scale.set(size * k), backOut(2), 0, g)
            .then(() => this.clock.tween(2600, k => (g.alpha = 1 - k), linear, 900, g)).then(() => g.destroy())
    }

    // --- the ship ---------------------------------------------------------------------------------------------

    /** The grass burns in rings: here. */
    async circle(cell: Cell, delay = 0) {
        await this.clock.wait(delay)
        const { x, y } = this.hooks.at(cell)
        this.hooks.sound('circle', 0, this.pan(cell))
        this.hooks.jolt(0.3)
        const box = this.art.box(this.marks)
        box.position.set(x, y)
        box.label = 'circle'
        const under = this.art.sprite('soft', box)
        under.scale.set(2.4)
        under.tint = 0x3aff2a
        under.blendMode = 'add'
        const mark = this.art.sprite('circle', box)
        mark.tint = 0xd8ff7a
        this.flash(x, y, 0x8dff3c, 3)
        await this.clock.tween(520, (k) => {
            mark.scale.set(0.62 * backOut(1.6)(k))
            mark.rotation = (1 - k) * 4
            under.alpha = 0.7 * k
        }, easeOut, 0, mark)
    }

    clearCircles() {
        for (const box of this.marks.children.filter(c => c.label === 'circle')) {
            for (const child of box.children) this.clock.cancel(child)
            void this.clock.tween(300, k => (box.alpha = 1 - k), linear, 0, box).then(() => box.destroy({ children: true }))
        }
    }

    /**
     * Every cow goes up into the hatch at (x, y), the nearest first. `ghosts`: green copies go, the herd stays for the next ship.
     */
    async abduct(x: number, y: number, ghosts: boolean, aboard: (value: number, i: number, of: number) => void) {
        const herd = [...this.cows.values()].sort((a, b) => Math.abs(a.view.x - x) - Math.abs(b.view.x - x) || a.view.y - b.view.y)
        const gap = Math.max(70, Math.min(190, 1500 / Math.max(1, herd.length)))
        // They all leave the ground a little at once.
        if (!ghosts) {
            for (const cow of herd) {
                cow.busy = true
                cow.dress(this.hooks.amount(cow.value), 'lift')
                void this.clock.tween(5000, (k) => {
                    const t = k * 5
                    cow.body.y = -26 * Math.min(1, t * 2.2) - Math.sin(t * 5 + cow.cell.col) * 5
                    cow.body.rotation = Math.sin(t * 4 + cow.cell.row) * 0.16
                }, linear, 0, cow.body)
            }
        }
        await Promise.all(herd.map(async (cow, i) => {
            await this.clock.wait(160 + i * gap)
            this.hooks.sound('lift', i, this.pan(cow.cell))
            let view = cow.view
            if (ghosts) {
                view = this.art.box(this.stock)
                view.position.copyFrom(cow.view.position)
                const s = this.art.sprite(`${COATS[cow.coat]!}-lift`, view)
                s.scale.set(s.scale.x * cow.size)
                s.tint = 0x9dff7a
                view.alpha = 0.72
            } else this.cows.delete(cellKey(cow.cell))
            view.zIndex = 20 + i
            const [x0, y0] = [view.x, view.y]
            const spin = (i % 2 ? 1 : -1) * rand(4, 7)
            await this.clock.tween(620, (k) => {
                const up = easeIn(k)
                view.position.set(lerp(x0, x, k ** 1.4), lerp(y0, y, up))
                view.rotation = spin * up
                view.scale.set(Math.max(0.12, 1 - 0.86 * up))
            }, linear, 0, view)
            view.alpha = 0
            this.clock.cancel(cow.body)
            aboard(cow.value, i, herd.length)
            // Not from under the feet of the tween that ends here.
            view.removeFromParent()
            view.destroy({ children: true })
        }))
    }

    // --- housekeeping -------------------------------------------------------------------------------------------

    /** What is left on the grass hops off. */
    async scatter() {
        const left = [...this.cows.values()]
        this.cows.clear()
        await Promise.all(left.map(async (cow, i) => {
            cow.busy = true
            cow.tag.visible = false
            const side = cow.cell.col < 2 ? -1 : cow.cell.col > 2 ? 1 : i % 2 ? 1 : -1
            const [x, y] = [cow.view.x, cow.view.y]
            await this.clock.tween(760, (k) => {
                cow.view.position.set(x + side * 1500 * k ** 1.6, y - Math.abs(Math.sin(k * Math.PI * 5)) * 46)
                cow.view.rotation = Math.sin(k * Math.PI * 10) * 0.12
            }, linear, i * 40, cow.view)
            this.clock.cancel(cow.body)
            cow.view.destroy({ children: true })
        }))
    }

    clear() {
        for (const cow of this.cows.values()) {
            this.clock.cancel(cow.view)
            this.clock.cancel(cow.body)
            cow.view.destroy({ children: true })
        }
        this.cows.clear()
        for (const { view, shade } of this.drums.values()) {
            this.clock.cancel(view)
            view.destroy({ children: true })
            shade.destroy()
        }
        this.drums.clear()
        for (const mark of this.marks.removeChildren()) {
            this.clock.cancel(mark)
            for (const child of mark.children) this.clock.cancel(child)
            mark.destroy({ children: true })
        }
    }

    /** After the board changed shape. */
    settle() {
        for (const cow of this.cows.values()) {
            const { x, y } = this.hooks.at(cow.cell)
            cow.view.position.set(x, y)
            cow.tag.y = this.foot + 2
        }
    }

    tick(ms: number, t: number) {
        for (const cow of this.cows.values()) cow.tick(ms, t, this.quiet)
    }
}

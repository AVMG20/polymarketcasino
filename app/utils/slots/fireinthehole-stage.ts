// Fire in the Hole's stage: one full-bleed Pixi scene. The cut through the mountain (or the Glitterdeep under it) at the
// back, the shaft in the middle, Cinder and her detonator beside or on top of it, and everything that flies in front.
// The component decides what happens, the stage shows it.
import type { Application, Container, Graphics, Sprite, Text } from 'pixi.js'
import type { FireCell, FireOpenedRow, FireStep } from '#shared/slots/fireinthehole'
import { FITH_ROWS } from '#shared/slots/fireinthehole'
import { CELL_H, CUTS, type FithArt, type FithCut, type FithPlace, type FithScene } from './fireinthehole-art'
import { cellX, cellY, FithBoard, FUSE_TIP, GEM_TINT, type Piece } from './fireinthehole-board'
import { Cinder } from './fireinthehole-cinder'
import { FithDigits } from './fireinthehole-digits'
import { type FithFireball, fithFireball, FithShock } from './fireinthehole-shaders'
import type { FithSound } from './fireinthehole-synth'
import { backOut, clamp, Clock, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'

export interface FithHooks {
    sound: (name: FithSound, k?: number, pan?: number) => void
    /** The layout changed: the lower beam, CSS px. */
    placed: (at: { x: number, y: number, width: number, height: number }) => void
}

const BALLS = 7

export class FithStage {
    readonly clock = new Clock()
    readonly root: Container
    readonly board: FithBoard
    readonly cinder: Cinder
    /** Over the shaft, under the titles. */
    readonly over: Container
    readonly fx: PigFx
    readonly fxTop: PigFx
    /** Behind titles and big numbers, over the dark they stand on. */
    private readonly fxBehind: PigFx
    width = 1
    height = 1
    /** CSS px per design px. */
    scale = 1
    /** Where the console starts. */
    floor = 1
    cut: FithCut = 'wide'
    place: FithPlace = 'mine'
    /** Multiplier in the mine, vault in the deep. */
    readonly sign: Container
    readonly signDigits: FithDigits

    private readonly world: Container
    private readonly backs: Sprite[] = []
    /** The pictures, and everything in front of them; they move as one. */
    private readonly rear: Container
    private readonly set: Container
    private readonly lamps: Sprite[] = []
    private readonly dim: Graphics
    private readonly logo: Sprite
    private readonly signName: Text
    private readonly tally: Text
    private readonly night: Graphics
    private readonly flash: Graphics
    private readonly corner: Sprite
    private readonly glare: Sprite
    private readonly balls: { ball: FithFireball, busy: boolean }[] = []
    private readonly shock = new FithShock()
    private readonly scenes = new Map<string, FithScene>()
    private inset = 0
    private middle = 0
    private shake = 0
    private zoom = 1
    private time = 0
    private moteIn = 0
    private travel = 0
    private lampLevel = 1
    private dead = false
    private readonly fuses = new Set<Piece>()

    constructor(readonly app: Application, readonly art: FithArt, readonly hooks: FithHooks, readonly quiet: boolean) {
        const { P } = art
        const box = (parent: Container) => {
            const c = new P.Container()
            parent.addChild(c)
            return c
        }
        const sprite = (name: string, parent: Container) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(0.5)
            parent.addChild(s)
            return s
        }
        this.root = box(app.stage)
        this.world = box(this.root)
        this.rear = box(this.world)
        this.corner = sprite('corner', this.world)
        this.set = box(this.world)
        for (let i = 0; i < 5; i++) {
            const s = new P.Sprite()
            s.anchor.set(0.5)
            this.rear.addChild(s)
            this.backs.push(s)
        }
        for (let i = 0; i < 2; i++) {
            const s = sprite('soft', this.rear)
            s.blendMode = 'add'
            s.tint = 0xff8a30
            this.lamps.push(s)
        }
        this.dim = new P.Graphics().rect(-1400, -900, 2800, 2600).fill(0x05020a)
        this.dim.alpha = 0
        this.set.addChild(this.dim)
        this.board = new FithBoard(art, this.clock, {
            clack: (col, piece, last) => this.landed(col, piece, last),
            slab: (row) => {
                hooks.sound('slab', row)
                this.jolt(0.35)
                this.dust(0, (row + 1) * CELL_H - 6, 10, 0.8)
            }
        }, quiet)
        this.glare = sprite('soft', this.set)
        this.glare.blendMode = 'add'
        this.glare.tint = 0xffc04a
        this.glare.alpha = 0
        this.set.addChild(this.board.view)

        this.logo = sprite('logo', this.set)
        this.sign = box(this.set)
        const plank = sprite('sign', this.sign)
        plank.scale.set(100 / 120)
        plank.y = -26
        this.signName = new P.Text({ text: '', style: { fontFamily: 'Lilita One', fontSize: 48, fill: 0xffdf9f, stroke: { color: 0x2a1206, width: 8, join: 'round' } } })
        this.signName.anchor.set(0.5)
        this.signName.scale.set(0.5)
        this.sign.addChild(this.signName)
        this.signDigits = new FithDigits(art)
        this.sign.addChild(this.signDigits.view)
        this.tally = new P.Text({ text: '', style: { fontFamily: 'Lilita One', fontSize: 56, fill: 0xffe3b0, stroke: { color: 0x2a1206, width: 9, join: 'round' } } })
        this.tally.anchor.set(0.5)
        this.tally.scale.set(0.5)
        this.tally.position.set(0, -27)
        this.set.addChild(this.tally)

        this.cinder = new Cinder(art, this.clock, quiet)
        this.set.addChild(this.cinder.view)

        const fires = box(this.root)
        for (let i = 0; i < BALLS; i++) {
            const ball = fithFireball()
            ball.mesh.visible = false
            fires.addChild(ball.mesh)
            this.balls.push({ ball, busy: false })
        }
        this.fx = new PigFx(P, box(this.root))
        this.night = new P.Graphics()
        this.night.alpha = 0
        this.root.addChild(this.night)
        this.fxBehind = new PigFx(P, box(this.root))
        this.over = box(this.root)
        this.fxTop = new PigFx(P, box(this.root))
        this.flash = new P.Graphics()
        this.flash.alpha = 0
        this.flash.blendMode = 'add'
        this.root.addChild(this.flash)
        app.ticker.add(this.tick)
    }

    // --- places and layout -----------------------------------------------------------------------------

    private wants(width: number, height: number): FithCut {
        return width >= 640 && width > height * 1.12 ? 'wide' : 'tall'
    }

    /** Load a place in the cut the window needs, ready to show. */
    async fetch(place: FithPlace, width = this.width, height = this.floor) {
        const cut = this.wants(width, height)
        const scene = await this.art.scene(place, cut)
        this.scenes.set(`${place}-${cut}`, scene)
    }

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.floor = height - inset
        this.night.clear().rect(-80, -80, width + 160, height + 160).fill(0x080208)
        this.flash.clear().rect(-80, -80, width + 160, height + 160).fill(0xffffff)
        const cut = this.wants(width, this.floor)
        if (this.scenes.has(`${this.place}-${cut}`)) {
            this.cut = cut
            this.dress()
        } else {
            void this.fetch(this.place).then(() => {
                if (!this.dead) this.resize(this.width, this.height, this.inset)
            }).catch(() => {})
        }
        this.layout()
    }

    /** Put the pictures of this place up. */
    private dress() {
        const scene = this.scenes.get(`${this.place}-${this.cut}`)
        if (!scene) return
        const { ppu, mid, w, h } = CUTS[this.cut]
        const k = 100 / ppu
        // Around the picture its own mirror image: the mountain goes on for whoever has a very wide window.
        this.backs.forEach((s, i) => {
            const [dx, dy] = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]][i]!
            s.texture = scene.view
            s.position.set(dx! * (w * k - 2), mid + dy! * (h * k - 2))
            s.scale.set(dx ? -k : k, dy ? -k : k)
        })
        this.board.setScene(scene)
    }

    private layout() {
        const { width, height, floor } = this
        const wide = this.cut === 'wide'
        let y: number
        const s = this.scale = wide ? clamp(Math.min(floor / 688, width / 1320), floor / 860, 2) : clamp(Math.min(width / 742, floor / 900), 0.2, 2)
        const seen = floor / s
        if (wide) y = (seen - 682) / 2 * 0.7 + 70
        // On a phone the room above the shaft is where everything happens, what is left goes under it.
        else y = Math.min(seen - 612, 342)
        this.middle = y
        this.set.scale.set(s)
        this.rear.scale.set(s)
        this.place_()
        const low = 576
        this.hooks.placed({ x: width / 2, y: (y + low) * s, width: 610 * s, height: 34 * s })

        const lamp = wide ? { x: 374, y: 102 } : { x: 320, y: 115 }
        this.lamps.forEach((l, i) => l.position.set((i ? 1 : -1) * lamp.x, lamp.y))
        const deep = this.place === 'deep'
        if (wide) {
            const side = Math.min(610, width / 2 / s - 128)
            const gap = Math.max(150, (width / 2 / s - 400) * 0.92)
            this.logo.scale.set(Math.min(gap, 330) / 588)
            this.logo.position.set(-(400 + Math.max(gap, width / 2 / s - 400) / 2) + 6, Math.max(-y + 118, -20))
            this.sign.position.set(-side, deep ? 372 : 258)
            this.sign.scale.set(deep ? 1.02 : 0.92)
            this.cinder.view.position.set(side - 8, 352)
            this.cinder.view.scale.set(0.62)
        } else {
            const room = y - 52
            const size = Math.min(room / Cinder.HEIGHT, 0.62)
            this.cinder.view.position.set(200, -46)
            this.cinder.view.scale.set(size)
            const l = Math.min(room / 480, 330 / 588)
            this.logo.scale.set(l)
            this.logo.position.set(-190, -46 - room / 2)
            // The plank hangs from the lower beam when there is room under it, else between the logo and Cinder.
            const under = seen - y - 612
            if (under > 96) this.sign.position.set(0, 612 + Math.min(84, under * 0.5))
            else this.sign.position.set(22, -106)
            this.sign.scale.set(under > 96 ? Math.min(1, under / 150) : 0.52)
        }
        this.logo.visible = !deep
        this.corner.position.set(width / 2, floor / 2)
        this.corner.scale.set((width + 260) / 256, (height + 340) / 256)
        this.root.filterArea = this.shock.area(width, height)
    }

    /** Where the set hangs: `travel` runs from the mine (0) down to the deep (1). */
    private place_() {
        const run = CUTS[this.cut].h * 100 / CUTS[this.cut].ppu * this.scale
        const t = this.travel
        this.set.position.set(this.width / 2, this.middle * this.scale + (this.place === 'mine' ? -t * run : (1 - t) * run))
        this.rear.position.copyFrom(this.set.position)
    }

    /** Down the shaft (or back up). `arrive` runs while nobody can see the board. */
    async go(place: FithPlace, arrive: () => void) {
        await this.fetch(place)
        if (this.dead) return
        const from = this.travel
        const to = place === 'deep' ? 1 : 0
        const ms = this.quiet ? 500 : 1500
        this.hooks.sound('lift', to)
        let there = false
        const rush = { at: 0 }
        await this.clock.tween(ms, (k) => {
            this.travel = lerp(from, to, k)
            if (!there && k >= 0.5) {
                there = true
                this.place = place
                this.dress()
                arrive()
                this.layout()
            }
            const v = Math.sin(k * Math.PI)
            this.night.alpha = v ** 1.5 * (this.quiet ? 1 : 0.92)
            if (!this.quiet && this.time - rush.at > 0.025) {
                rush.at = this.time
                // Rock rushing past in the dark, with a gem in it now and then.
                const way = to ? -1 : 1
                this.fxTop.spray({ texture: this.art.get(Math.random() < 0.2 ? `sym-${['ruby', 'emerald', 'sapphire', 'amethyst'][Math.floor(rand(0, 4))]}` : `rock-${Math.floor(rand(0, 6))}`), count: 1, x: rand(0, this.width), y: way < 0 ? this.height + 60 : -60, speed: [this.height * 1.5 * v + 200, this.height * 2.2 * v + 300], angle: way < 0 ? [-1.65, -1.5] : [1.5, 1.65], scale: [0.2 * this.scale, 0.55 * this.scale], spin: 5, life: [0.8, 0.9], tint: 0x8d7f92 })
                this.shake = Math.max(this.shake, 0.35 * v)
            }
            this.place_()
        }, easeInOut)
        this.night.alpha = 0
        this.jolt(0.8)
        this.hooks.sound('slab', 5)
    }

    /** Shaft px → CSS px. */
    screen(x: number, y: number) {
        return { x: this.set.x + x * this.scale, y: this.set.y + y * this.scale }
    }

    cell(cell: FireCell) {
        return this.screen(cellX(cell.col), cellY(cell.row))
    }

    pan(col: number) {
        return (col - 2.5) * 0.2
    }

    // --- every frame ----------------------------------------------------------------------------------------

    private readonly tick = (ticker: { deltaMS: number }) => {
        if (this.dead) return
        const ms = Math.min(ticker.deltaMS, 60)
        this.time += ms / 1000
        this.clock.tick(ms)
        const s = this.scale
        this.board.tick(ms, (x, y) => {
            const at = this.screen(x, y)
            this.fx.spray({ texture: this.art.get('spark'), count: 1, x: at.x, y: at.y, speed: [0, 0], scale: [0.2 * s, 0.46 * s], grow: 1.6, life: [0.35, 0.6], add: true, alpha: 0.85, tint: 0xfff4d8, spin: 1.4 })
        })
        this.cinder.tick(ms)
        const pace = Math.min(this.clock.rate, 2)
        this.fx.tick(ms * pace)
        this.fxTop.tick(ms * pace)
        this.fxBehind.tick(ms * pace)

        // Two flames that never burn the same.
        this.lamps.forEach((lamp, i) => {
            const f = this.quiet ? 0.9 : 0.86 + 0.09 * Math.sin(this.time * 5.3 + i * 2) + 0.06 * Math.sin(this.time * 13.7 + i)
            lamp.scale.set(4.2 * f * (0.7 + this.lampLevel * 0.3))
            lamp.alpha = 0.34 * f * this.lampLevel
        })
        this.moteIn -= ms
        if (this.moteIn < 0 && !this.quiet) {
            this.moteIn = 320
            this.fx.spray({ texture: this.art.get('soft'), count: 1, x: rand(0, this.width), y: rand(0, this.floor), speed: [4, 18], angle: [-2.4, -0.7], scale: [0.025 * s, 0.07 * s], life: [3, 6], add: true, alpha: 0.5, tint: this.place === 'mine' ? 0xffc27a : 0x8fe6ff })
        }
        for (const piece of this.fuses) {
            if (piece.view.destroyed) {
                this.fuses.delete(piece)
                continue
            }
            const at = this.screen(piece.view.x + FUSE_TIP.x, piece.view.y + FUSE_TIP.y)
            this.fx.spray({ texture: this.art.get('spark'), count: 1, x: at.x, y: at.y, spread: 3 * s, speed: [20 * s, 190 * s], scale: [0.08 * s, 0.34 * s], life: [0.12, 0.34], gravity: 260 * s, add: true, spin: 3, tint: [0xfff1b0, 0xffb84a, 0xff7a2a] })
        }

        this.shake = Math.max(0, this.shake - ms / 480 * Math.max(0.3, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 1.8 * 15 * Math.min(1, s + 0.2)
        this.root.scale.set(this.zoom)
        this.root.position.set(this.width / 2 * (1 - this.zoom) + Math.sin(this.time * 89) * jolt, this.floor * 0.5 * (1 - this.zoom) + Math.cos(this.time * 71) * jolt)
        this.root.rotation = Math.sin(this.time * 47) * jolt * 0.00025
        const bending = this.shock.tick(ms * pace)
        if (bending && !this.quiet) {
            if (!this.root.filters?.length) this.root.filters = [this.shock.filter]
        } else if (this.root.filters?.length) this.root.filters = []
    }

    jolt(power: number) {
        this.shake = Math.min(1.7, Math.max(this.shake, power))
    }

    blink(alpha: number, ms = 220, color = 0xfff2d6) {
        this.flash.tint = color
        const a = this.quiet ? alpha * 0.25 : alpha
        return this.clock.tween(ms, k => (this.flash.alpha = a * (1 - k)), easeOut, 0, this.flash)
    }

    darken(alpha: number, ms = 300) {
        const from = this.night.alpha
        return this.clock.tween(ms, k => (this.night.alpha = lerp(from, alpha, k)), easeInOut, 0, this.night)
    }

    /** The mine around the shaft goes dark; the shaft doesn't. */
    hush(alpha: number, ms = 260) {
        const from = this.dim.alpha
        const lamp = this.lampLevel
        const to = alpha ? 0.25 : 1
        return this.clock.tween(ms, (k) => {
            this.dim.alpha = lerp(from, alpha, k)
            this.lampLevel = lerp(lamp, to, k)
        }, easeOut, 0, this.dim)
    }

    push(zoom: number, ms = 500) {
        const from = this.zoom
        return this.clock.tween(ms, k => (this.zoom = lerp(from, this.quiet ? 1 : zoom, k)), easeInOut, 0, this.root)
    }

    /** Light from the bottom of the shaft. */
    shine(alpha: number, ms = 500) {
        const from = this.glare.alpha
        this.glare.position.set(0, FITH_ROWS * CELL_H - 30)
        this.glare.scale.set(9, 6)
        return this.clock.tween(ms, k => (this.glare.alpha = lerp(from, alpha, k)), easeOut, 0, this.glare)
    }

    // --- small things ----------------------------------------------------------------------------------------------

    private landed(col: number, piece: Piece, last: boolean) {
        if (last || piece.kind === 'dynamite' || piece.kind === 'lantern') this.hooks.sound(piece.kind === 'dynamite' ? 'thud' : 'clack', col, this.pan(col))
        if (piece.kind === 'dynamite') this.fuses.add(piece)
    }

    dust(x: number, y: number, count: number, size = 1) {
        const at = this.screen(x, y)
        const s = this.scale
        const deep = this.place === 'deep'
        this.fx.spray({ texture: [0, 1, 2].map(i => this.art.get(`smoke-${i}`)), count: this.quiet ? Math.ceil(count / 3) : count, x: at.x, y: at.y, spread: 120 * s * size, speed: [10 * s, 90 * s], angle: [-2.8, -0.3], scale: [0.35 * s * size, 0.95 * s * size], grow: 1.9, drag: 1.6, life: [0.6, 1.6], alpha: 0.36, spin: 0.5, tint: deep ? [0x6f78b8, 0x4d5590] : [0xc99b74, 0x93674a, 0xb0825e] })
    }

    /** A gem breaks into slivers of its own colour. */
    shatter(piece: Piece, power = 1) {
        const at = this.screen(piece.view.x, piece.view.y)
        const s = this.scale
        const tint = GEM_TINT[piece.kind] ?? 0xffffff
        const few = this.quiet ? 2 : 7
        this.fx.spray({ texture: [0, 1, 2].map(i => this.art.get(`shard-${i}`)), count: few, x: at.x, y: at.y, spread: 20 * s, speed: [120 * s, 520 * s * power], scale: [0.22 * s, 0.55 * s], gravity: 1150 * s, spin: 9, flip: true, life: [0.5, 1.0], tint: [tint, tint, 0xffffff] })
        this.fx.spray({ texture: this.art.get('soft'), count: 1, x: at.x, y: at.y, speed: [0, 0], scale: [0.9 * s, 0.9 * s], grow: 1.8, life: [0.22, 0.22], add: true, tint })
    }

    /** Set the plank: `text` in digits, `name` over it. */
    setSign(text: string, name = '', bump = true) {
        this.signName.text = name
        this.signName.position.set(0, -22)
        this.signDigits.set(text)
        const size = this.signDigits.fit(name ? 58 : 84, 128)
        this.signDigits.view.y = name ? 22 : 10
        if (bump) void this.clock.tween(520, k => this.signDigits.view.scale.set(size * lerp(1.55, 1, k)), elastic(2.2, 5), 0, this.signDigits)
    }

    setTally(text: string) {
        if (this.tally.text === text) return
        this.tally.text = text
        void this.clock.tween(300, k => this.tally.scale.set(0.5 * lerp(1.2, 1, k)), backOut(2), 0, this.tally)
    }

    /** A number that pops up over the shaft and floats off. */
    async float(text: string, x: number, y: number, options: { size?: number, hold?: number, tint?: number } = {}) {
        const digits = new FithDigits(this.art)
        digits.set(text)
        if (options.tint) digits.tint = options.tint
        this.over.addChild(digits.view)
        const at = this.screen(x, y)
        const size = digits.fit((options.size ?? 74) * this.scale, this.width * 0.8)
        const edge = digits.width * size / 2 + 6
        at.x = clamp(at.x, edge, this.width - edge)
        await this.clock.tween(300, (k) => {
            digits.view.scale.set(size * k)
            digits.view.position.set(at.x, at.y)
        }, backOut(2.6))
        await this.clock.wait(options.hold ?? 420)
        await this.clock.tween(260, (k) => {
            digits.view.alpha = 1 - k
            digits.view.y = at.y - 34 * this.scale * k
        }, easeIn)
        digits.destroy()
    }

    // --- fire --------------------------------------------------------------------------------------------------------------

    /** One stick goes off. `k` grows with every one after another. */
    explode(cell: FireCell, k: number) {
        const { art, scale: s } = this
        const at = this.cell(cell)
        const power = 1 + Math.min(k, 8) * 0.14
        this.hooks.sound('boom', k, this.pan(cell.col))
        this.jolt(0.75 + Math.min(k, 6) * 0.13)
        // Only the first one lights up the mine: a chain must not strobe.
        void this.blink(k ? 0.12 : 0.42, 230, 0xffc890)
        this.shock.push(at.x, at.y, power)
        const slot = this.balls.find(b => !b.busy)
        if (slot) {
            slot.busy = true
            const { mesh, values } = slot.ball
            mesh.visible = true
            mesh.position.set(at.x, at.y)
            mesh.scale.set(235 * s * power)
            mesh.rotation = rand(0, 6)
            values.uSeed = rand(0, 40)
            values.uSmoke.set(this.place === 'mine' ? [0.34, 0.23, 0.17] : [0.22, 0.22, 0.4])
            void this.clock.tween(900, t => (values.uTime = t), linear).then(() => {
                mesh.visible = false
                slot.busy = false
            })
        }
        const n = this.quiet ? 0.3 : 1
        const rock = Array.from({ length: 6 }, (_, i) => art.get(`rock-${i}`))
        const tint = this.place === 'mine' ? 0xffffff : 0x8f98d8
        this.fx.spray({ texture: rock, count: Math.round(11 * n * power), x: at.x, y: at.y, spread: 40 * s, speed: [280 * s, 980 * s * power], angle: [-3.3, 0.16], scale: [0.12 * s, 0.42 * s], gravity: 1900 * s, spin: 9, life: [0.8, 1.6], tint })
        this.fxTop.spray({ texture: rock, count: Math.round(2 * n), x: at.x, y: at.y, speed: [700 * s, 1300 * s], angle: [-2.6, -0.5], scale: [0.6 * s, 1.1 * s], grow: 1.7, gravity: 2100 * s, spin: 6, life: [0.9, 1.2], tint })
        this.fx.spray({ texture: art.get('streak'), count: Math.round(16 * n), x: at.x, y: at.y, spread: 14 * s, speed: [420 * s, 1500 * s], scale: [0.1 * s, 0.4 * s], drag: 2.2, gravity: 600 * s, spin: 6, life: [0.25, 0.7], add: true, tint: [0xfff0b0, 0xffb040, 0xff6a1a] })
        this.fx.spray({ texture: art.get('soft'), count: Math.round(12 * n), x: at.x, y: at.y, spread: 60 * s, speed: [60 * s, 420 * s], angle: [-2.9, -0.2], scale: [0.03 * s, 0.08 * s], gravity: -40 * s, drag: 1.6, life: [0.9, 2.2], add: true, tint: [0xffd070, 0xff8a30] })
        this.dust(cellX(cell.col), cellY(cell.row), 9, 1.05)
    }

    /** What a blast throws out of its cell. */
    private hurl(piece: Piece, from: FireCell) {
        const s = this.scale
        const at = this.screen(piece.view.x, piece.view.y)
        const dx = piece.col - from.col
        const dy = piece.row - from.row - 0.75
        const way = Math.atan2(dy, dx || rand(-0.3, 0.3))
        if (piece.kind !== 'dynamite') this.fxTop.spray({ texture: this.art.get(`sym-${piece.kind}`), count: 1, x: at.x, y: at.y, speed: [520 * s, 900 * s], angle: [way - 0.25, way + 0.25], scale: [0.4 * s, 0.4 * s], gravity: 2100 * s, spin: 7, life: [0.9, 1.1] })
        this.shatter(piece, 1.3)
    }

    /** Blow a closed row out of the shaft. */
    burstRow(row: number, from: FireCell) {
        const rubble = this.board.rubble(row)
        this.board.open(row)
        this.hooks.sound('crumble', row)
        this.dust(0, cellY(row), 22, 1.7)
        if (!rubble) return
        const s = this.scale
        for (const piece of rubble.row.pieces) {
            const x = rubble.row.x + piece.x
            const y = rubble.row.y + piece.y
            const chunk = new this.art.P.Sprite(piece.texture)
            chunk.anchor.set(0.5)
            this.over.addChildAt(chunk, 0)
            const way = Math.atan2(y - cellY(from.row) - 120, x - cellX(from.col)) + rand(-0.25, 0.25)
            // Near the blast it goes far, at the ends of the row it only comes loose.
            const speed = rand(560, 820) * clamp(1.25 - Math.abs(x - cellX(from.col)) / 700, 0.5, 1.2)
            const spin = rand(-5, 5)
            const life = rand(0.85, 1.15)
            const near = rand(1, 1.7)
            void this.clock.tween(life * 1000, (k) => {
                const t = k * life
                const at = this.screen(x + Math.cos(way) * speed * t, y + Math.sin(way) * speed * t + 1150 * t * t)
                chunk.position.set(at.x, at.y)
                chunk.rotation = spin * t
                chunk.scale.set(rubble.scale * s * lerp(1, near, k))
                chunk.alpha = Math.min(1, (1 - k) * 5)
            }, linear).then(() => chunk.destroy())
        }
        const mid = this.screen(0, cellY(row))
        this.fx.spray({ texture: Array.from({ length: 6 }, (_, i) => this.art.get(`rock-${i}`)), count: this.quiet ? 6 : 22, x: mid.x, y: mid.y, spread: 260 * s, speed: [120 * s, 760 * s], angle: [-2.9, -0.24], scale: [0.08 * s, 0.32 * s], gravity: 1800 * s, spin: 8, life: [0.7, 1.4], tint: this.place === 'mine' ? 0xffffff : 0x8f98d8 })
    }

    /** She goes up, everybody holds their breath, and it all goes off, stick after stick. */
    async detonate(step: Pick<FireStep, 'blasts' | 'cleared'>, opened: readonly FireOpenedRow[], rowsBefore: number, reveal: (row: FireOpenedRow) => void) {
        const { board, clock } = this
        const sticks = step.blasts.map(b => board.at(b)).filter(Boolean) as Piece[]
        board.dark()
        for (const stick of sticks) this.fuses.add(stick)
        this.hooks.sound('fuse', Math.min(1, sticks.length / 4))
        void this.hush(0.42, 240)
        board.spotlight('dynamite')
        for (const stick of sticks) board.halo(stick, 0xff5a1a, 1.7)
        await this.cinder.fire(Math.min(1.6, 0.7 + sticks.length * 0.2))
        this.hooks.sound('plunge')
        // The beat before.
        for (const stick of sticks) void clock.tween(150, k => stick.view.scale.set(1 + 0.16 * k), easeIn, 0, stick.sprite)
        await clock.wait(165)
        this.cinder.tremble = 1
        board.dark()
        void this.hush(0, 500)
        const left = new Map(step.cleared.map(c => [`${c.col}:${c.row}`, c]))
        const lines = [...opened]
        let gap = 0
        for (const [k, blast] of step.blasts.entries()) {
            if (k) await clock.wait(gap)
            gap = blast.chained || step.blasts[k + 1]?.chained ? Math.max(80, 150 - k * 10) : Math.max(110, 210 - k * 14)
            this.explode(blast, k)
            for (let col = blast.col - 1; col <= blast.col + 1; col++) {
                for (let row = blast.row - 1; row <= blast.row + 1; row++) {
                    const id = `${col}:${row}`
                    if (!left.has(id)) continue
                    // The next sticks in the chain wait for their own turn.
                    if (step.blasts.some((b, i) => i > k && b.col === col && b.row === row)) continue
                    left.delete(id)
                    const piece = board.at({ col, row })
                    if (piece) this.hurl(piece, blast)
                    board.remove(col, row)
                }
            }
            if (blast.row === rowsBefore - 1 && lines.length) {
                const line = lines.shift()!
                await clock.wait(45)
                this.burstRow(line.row, blast)
                reveal(line)
            }
        }
        await clock.wait(step.blasts.length > 2 ? 520 : 380)
        void this.cinder.emerge(step.blasts.length > 2 || opened.length > 1)
    }

    /** Coins leave for the win meter, one ring each. */
    async collect(cells: readonly FireCell[], got: (i: number) => void) {
        const { board, clock } = this
        const s = this.scale
        await Promise.all(cells.map(async (cell, i) => {
            await clock.wait(i * 130)
            const piece = board.at(cell)
            if (!piece) return
            await clock.tween(190, k => piece.view.scale.set(1 + 0.34 * Math.sin(k * Math.PI * 0.6)), easeOut, 0, piece.sprite)
            const at = this.cell(cell)
            this.hooks.sound('coin', i, this.pan(cell.col))
            got(i)
            this.fx.spray({ texture: this.art.get('spark'), count: 9, x: at.x, y: at.y, spread: 24 * s, speed: [60 * s, 330 * s], scale: [0.12 * s, 0.42 * s], life: [0.3, 0.7], add: true, spin: 4, tint: [0xffe08a, 0xffb52e] })
            const { x, y } = piece.view
            await clock.tween(330, (k) => {
                piece.view.position.set(lerp(x, 0, k * k), lerp(y, FITH_ROWS * CELL_H + 70, k))
                piece.view.scale.set(1.24 * (1 - k * 0.5))
            }, easeIn, 60, piece.view)
            board.remove(cell.col, cell.row)
        }))
    }

    /** Gold comes up out of the floor. */
    geyser(count: number, power = 1) {
        const at = this.screen(0, FITH_ROWS * CELL_H - 20)
        const s = this.scale
        const n = this.quiet ? Math.ceil(count / 5) : count
        this.fxBehind.spray({ texture: this.art.get('sym-coin'), count: n, x: at.x, y: at.y, spread: 230 * s, speed: [800 * s * power, 1750 * s * power], angle: [-2.05, -1.1], scale: [0.14 * s, 0.36 * s], gravity: 1900 * s, flip: true, spin: 3, life: [1.3, 2.2], stagger: 1.1 })
        this.fxBehind.spray({ texture: this.art.get('spark'), count: n, x: at.x, y: at.y, spread: 280 * s, speed: [300 * s, 1300 * s * power], angle: [-2.3, -0.84], scale: [0.1 * s, 0.5 * s], gravity: 700 * s, life: [0.6, 1.5], add: true, spin: 3, stagger: 1, tint: [0xfff0b0, 0xffc040] })
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
        this.fxBehind.clear()
        this.root.filters = []
        this.shock.destroy()
    }
}

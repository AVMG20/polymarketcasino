// Fire in the Hole's stage: one full-bleed Pixi scene. A calm cave at the back, the shaft in its frame in the middle, the
// powder keg with the multiplier on one side and Cinder on her detonator on the other, all standing on the console, and
// everything that flies in front. The component decides what happens, the stage shows it.
import type { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import type { FireCell, FireOpenedRow, FireStep } from '#shared/slots/fireinthehole'
import { FITH_ROWS } from '#shared/slots/fireinthehole'
import { ACT_PX, CELL_H, CUTS, type FithArt, type FithCut, type FithPlace, FRAME, LOGO, SHAFT_W } from './fireinthehole-art'
import { cellX, cellY, FithBoard, GEM_TINT, type Piece } from './fireinthehole-board'
import { Cinder } from './fireinthehole-cinder'
import { FithDigits } from './fireinthehole-digits'
import { FithEyes } from './fireinthehole-eyes'
import { type FithFireball, fithFireball, FithShock } from './fireinthehole-shaders'
import type { FithSound } from './fireinthehole-synth'
import { backOut, clamp, Clock, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'

export interface FithHooks {
    sound: (name: FithSound, k?: number, pan?: number) => void
    /** The layout changed: the sill of the frame, CSS px. */
    placed: (at: { x: number, y: number, width: number, height: number }) => void
}

const BALLS = 7
/** Fire on a light board: solid colours, nothing that only shows in the dark. */
const FIRE = [0xfff3c0, 0xffc42e, 0xff8a1a, 0xff5a1f]

export class FithStage {
    readonly clock = new Clock()
    readonly root: Container
    readonly board: FithBoard
    readonly cinder: Cinder
    /** Over the shaft, under the titles. */
    readonly over: Container
    /** What is shouted, over everything that flies. */
    private readonly words: Container
    readonly fx: PigFx
    readonly fxTop: PigFx
    /** Dust in the light, behind it all. */
    private readonly fxFar: PigFx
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
    /** The powder keg (the multiplier) in the mine, the chest (the vault) in the deep. */
    readonly sign: Container
    readonly signDigits: FithDigits

    private readonly world: Container
    private readonly backs: Sprite[] = []
    /** The pictures, and everything in front of them; they move as one. */
    private readonly rear: Container
    private readonly set: Container
    private readonly dim: Graphics
    private readonly logo: Container
    private readonly logoEyes: FithEyes
    private readonly store: Sprite
    private readonly signName: Text
    private readonly tally: Text
    private readonly wire: Graphics
    private readonly night: Graphics
    private readonly under: Graphics
    /** Over the night: Cinder while she celebrates, in the set's own coordinates, and the fireworks behind the number. */
    private readonly lifted: Container
    private readonly bangs: Container
    private readonly fires: Container
    private readonly flash: Graphics
    private readonly balls: { ball: FithFireball, busy: boolean }[] = []
    private readonly shock = new FithShock()
    private readonly scenes = new Map<string, Texture>()
    /** Where the wire runs from her box into the frame, design px. */
    private wirePath: { x: number, y: number }[] = []
    private inset = 0
    private middle = 0
    private shake = 0
    private zoom = 1
    private time = 0
    private moteIn = 0
    private travel = 0
    private swell = 0
    private pointer: { x: number, y: number, until: number } | null = null
    private dead = false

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
        this.set = box(this.world)
        for (let i = 0; i < 5; i++) {
            const s = new P.Sprite()
            s.anchor.set(0.5)
            this.rear.addChild(s)
            this.backs.push(s)
        }
        this.fxFar = new PigFx(P, box(this.world))
        this.world.addChild(this.set)
        this.dim = new P.Graphics().rect(-1600, -900, 3200, 2600).fill(0x120b33)
        this.dim.alpha = 0
        this.set.addChild(this.dim)

        this.wire = new P.Graphics()
        this.set.addChild(this.wire)
        this.cinder = new Cinder(art, this.clock, quiet)
        this.cinder.puff = () => this.puff(this.cinder.head, 9)
        this.sign = box(this.set)
        this.store = sprite('keg', this.sign)
        this.signName = new P.Text({ text: '', style: { fontFamily: 'Lilita One', fontSize: 56, fill: 0xfff0cf, stroke: { color: 0x2a1a4e, width: 12, join: 'round' } } })
        this.signName.anchor.set(0.5)
        this.signName.scale.set(0.5)
        this.sign.addChild(this.signName)
        this.signDigits = new FithDigits(art)
        this.sign.addChild(this.signDigits.view)
        this.set.addChild(this.cinder.view)

        this.board = new FithBoard(art, this.clock, {
            clack: (col, piece, last) => this.landed(col, piece, last),
            slab: (row) => {
                hooks.sound('slab', row)
                this.jolt(0.35)
                this.dust(0, (row + 1) * CELL_H - 6, 8, 0.8)
            }
        }, quiet)
        this.set.addChild(this.board.view)
        const frame = sprite('frame', this.set)
        frame.scale.set(FRAME.k)
        frame.y = FRAME.y

        // The title, with somebody in it.
        this.logo = box(this.set)
        sprite('logo', this.logo)
        const eyes = this.logoEyes = new FithEyes(art, 31, 58, 0x4a4090)
        eyes.view.position.set(LOGO.hole.x, LOGO.hole.y)
        this.logo.addChild(eyes.view)

        this.tally = new P.Text({ text: '', style: { fontFamily: 'Lilita One', fontSize: 60, fill: 0xfff0cf, stroke: { color: 0x3a1d0c, width: 9, join: 'round' } } })
        this.tally.anchor.set(0.5)
        this.tally.scale.set(0.5)
        this.tally.position.set(0, -FRAME.beam / 2)
        this.set.addChild(this.tally)

        const fires = this.fires = box(this.root)
        for (let i = 0; i < BALLS; i++) {
            const ball = fithFireball()
            ball.mesh.visible = false
            fires.addChild(ball.mesh)
            this.balls.push({ ball, busy: false })
        }
        this.fx = new PigFx(P, box(this.root))
        // What the planks of the console leave open is dark, not cave.
        this.under = new P.Graphics()
        this.root.addChild(this.under)
        this.night = new P.Graphics()
        this.night.alpha = 0
        this.root.addChild(this.night)
        this.lifted = box(this.root)
        this.bangs = box(this.root)
        this.fxBehind = new PigFx(P, box(this.root))
        this.over = box(this.root)
        this.fxTop = new PigFx(P, box(this.root))
        this.words = box(this.root)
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
        this.scenes.set(`${place}-${cut}`, await this.art.scene(place, cut))
    }

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.floor = height - inset
        this.night.clear().rect(-80, -80, width + 160, height + 160).fill(0x120b33)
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
        const texture = this.scenes.get(`${this.place}-${this.cut}`)
        if (!texture) return
        const { ppu, mid, w, h } = CUTS[this.cut]
        const k = 100 / ppu
        // Around the picture its own mirror image: the cave goes on for whoever has a very wide window.
        this.backs.forEach((s, i) => {
            const [dx, dy] = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]][i]!
            s.texture = texture
            s.position.set(dx! * (w * k - 2), mid + dy! * (h * k - 2))
            s.scale.set(dx ? -k : k, dy ? -k : k)
        })
        this.board.dress(this.place)
        this.store.texture = this.art.get(this.place === 'deep' ? 'chest' : 'keg')
    }

    private layout() {
        const { width, floor } = this
        const wide = this.cut === 'wide'
        const deep = this.place === 'deep'
        // Everything stands on the console; next to a wide one its big button sticks out over the edge by this much.
        const lip = width > 760 ? 24 : 2
        const ground = floor + lip
        this.under.clear().rect(-80, ground + 2, width + 160, 600).fill(0x1d0f08)
        const top = wide ? FRAME.beam + 14 : FRAME.beam + 200
        const s = this.scale = wide
            ? clamp(Math.min((ground - lip) / (FRAME.sill + top), width / 1230), 0.2, 2)
            : clamp(Math.min(width / 722, ground / (FRAME.sill + top)), 0.2, 2)
        const seen = ground / s
        const spare = seen - FRAME.sill - top
        const leg = clamp(spare * (wide ? 0.62 : 0.4), lip > 2 ? (lip + 3) / s : 0, 60)
        const y = this.middle = seen - FRAME.sill - leg
        const low = seen - y
        this.set.scale.set(s)
        this.rear.scale.set(s)
        this.lifted.scale.set(s)
        this.place_()
        this.hooks.placed({ x: width / 2, y: (y + 556) * s, width: 590 * s, height: 50 * s })

        const { cinder, sign, logo, store } = this
        const room = width / 2 / s - (SHAFT_W / 2 + FRAME.beam + 12)
        const unit = (px: number) => px / ACT_PX
        if (wide) {
            const size = clamp(room / 300, 0.45, 1)
            const beside = SHAFT_W / 2 + FRAME.beam + 12
            cinder.view.scale.set(size)
            cinder.view.position.set(beside + Math.max(room / 2, 122 * size) - 4, low)
            store.scale.set(unit(deep ? 88 : 92) * clamp(room / 290, 0.45, 1.05))
            sign.position.set(-(beside + room / 2), low - (deep ? 1.28 : 1.06) * store.scale.x * ACT_PX)
            const l = Math.min(room * 0.96, 330) / LOGO.w
            logo.scale.set(l)
            logo.position.set(-(beside + room / 2) - 4, -y + 34 + LOGO.h * l / 2)
        } else {
            // On a phone they stand on the lintel.
            const above = y - FRAME.beam
            const size = clamp(Math.min((above - 6) / Cinder.HEIGHT, 1.02), 0.2, 1.02)
            cinder.view.scale.set(size)
            cinder.view.position.set(340 - 132 * size, -FRAME.beam + 2)
            const tall = clamp(above * 0.42, 90, 150)
            store.scale.set(unit(tall / (deep ? 2.5 : 2.3)))
            const l = Math.min((above - tall - 14) / LOGO.h, 370 / LOGO.w)
            // No room for one over the other: side by side.
            const beside = l < 0.17
            const lone = beside ? Math.min((above - 8) / LOGO.h, 300 / LOGO.w) : l
            logo.scale.set(lone)
            logo.position.set(-346 + LOGO.w * lone / 2, -FRAME.beam - (beside ? 4 : tall + 8) - LOGO.h * lone / 2)
            sign.position.set(beside ? 20 : logo.x, -FRAME.beam - tall * 0.46 + 2)
        }
        store.y = 0
        logo.visible = !deep
        this.seat()
        this.root.filterArea = this.shock.area(width, this.height)
        this.wires()
    }

    /** Put the number where this keg or chest has room for it. */
    private seat() {
        const k = this.store.scale.x * ACT_PX
        const deep = this.place === 'deep'
        this.signDigits.view.position.set(0, deep ? 0.62 * k : 0.02 * k)
        this.signName.position.set(0, deep ? -1.36 * k : 0)
        this.fitSign()
    }

    private fitSign() {
        const k = this.store.scale.x * ACT_PX
        return this.signDigits.fit(this.place === 'deep' ? 0.72 * k : 0.98 * k, (this.place === 'deep' ? 2.05 : 1.75) * k)
    }

    /** Her wire hangs from the box into the frame. */
    private wires() {
        const { x, y } = this.cinder.view
        const k = this.cinder.view.scale.x
        const wide = this.cut === 'wide'
        const from = { x: x + Cinder.PLUG.x * k, y: y + Cinder.PLUG.y * k }
        const to = wide ? { x: SHAFT_W / 2 + FRAME.beam - 6, y: 470 } : { x: 60, y: -FRAME.beam + 4 }
        const bend = wide ? [{ x: from.x - 34, y: from.y + 4 }, { x: to.x + 40, y: to.y + 2 }] : [{ x: from.x - 40, y: from.y + 12 }, { x: to.x, y: from.y - 26 }]
        this.wirePath = Array.from({ length: 25 }, (_, i) => {
            const t = i / 24
            const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
            return { x: a * from.x + b * bend[0]!.x + c * bend[1]!.x + d * to.x, y: a * from.y + b * bend[0]!.y + c * bend[1]!.y + d * to.y }
        })
        const g = this.wire.clear()
        for (const [w, color] of [[9, 0x2a1a4e], [5, 0xffc42e]] as const) {
            this.wirePath.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
            g.stroke({ width: w, color, cap: 'round', join: 'round' })
        }
    }

    /** The spark runs down the wire. */
    private spark(ms: number) {
        const s = this.scale
        return this.clock.tween(ms, (k) => {
            const p = this.wirePath[Math.min(24, Math.floor(k * 24))]!
            const at = this.screen(p.x, p.y)
            this.fx.spray({ texture: this.art.get('spark'), count: 2, x: at.x, y: at.y, spread: 4 * s, speed: [20 * s, 160 * s], scale: [0.2 * s, 0.46 * s], life: [0.14, 0.34], spin: 3, tint: FIRE })
        }, linear)
    }

    /** Where the set hangs: `travel` runs from the mine (0) down to the deep (1). */
    private place_() {
        const run = CUTS[this.cut].h * 100 / CUTS[this.cut].ppu * this.scale
        const t = this.travel
        this.set.position.set(this.width / 2, this.middle * this.scale + (this.place === 'mine' ? -t * run : (1 - t) * run))
        this.rear.position.copyFrom(this.set.position)
        this.lifted.position.copyFrom(this.set.position)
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
                this.fxTop.spray({ texture: this.art.get(Math.random() < 0.2 ? `sym-${['ruby', 'emerald', 'sapphire', 'amethyst'][Math.floor(rand(0, 4))]}` : `bit-${Math.floor(rand(0, 3))}`), count: 1, x: rand(0, this.width), y: way < 0 ? this.height + 60 : -60, speed: [this.height * 1.5 * v + 200, this.height * 2.2 * v + 300], angle: way < 0 ? [-1.65, -1.5] : [1.5, 1.65], scale: [0.2 * this.scale, 0.55 * this.scale], spin: 5, life: [0.8, 0.9], tint: 0xa79fe0 })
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
        const eye = this.pointer && this.time < this.pointer.until ? this.pointer : null
        this.board.tick(ms, eye && { x: (eye.x - this.set.x) / s, y: (eye.y - this.set.y) / s }, (x, y) => {
            const at = this.screen(x, y)
            this.fx.spray({ texture: this.art.get('spark'), count: 1, x: at.x, y: at.y, speed: [0, 0], scale: [0.22 * s, 0.42 * s], grow: 1.5, life: [0.35, 0.6], tint: 0xffffff, spin: 1.4 })
        })
        if (eye) {
            const at = this.logoEyes.view.toGlobal({ x: 0, y: 0 })
            this.logoEyes.gaze((eye.x - at.x) / 200, (eye.y - at.y) / 200)
        } else if (Math.random() < ms / 1900) this.logoEyes.gaze(rand(-1, 1), rand(-0.7, 0.7))
        this.logoEyes.tick(ms)
        this.cinder.tick(ms)
        const pace = Math.min(this.clock.rate, 2)
        this.fx.tick(ms * pace)
        this.fxTop.tick(ms * pace)
        this.fxBehind.tick(ms * pace)
        this.burning()

        this.moteIn -= ms
        if (this.moteIn < 0 && !this.quiet) {
            this.moteIn = 520
            this.fxFar.spray({ texture: this.art.get('soft'), count: 1, x: rand(0, this.width), y: rand(0, this.floor), speed: [4, 18], angle: [-2.4, -0.7], scale: [0.04 * s, 0.1 * s], life: [3, 6], alpha: 0.4, tint: this.place === 'mine' ? 0xd8fbff : 0xffd873 })
        }
        this.fxFar.tick(ms)
        // The keg can hardly hold it.
        const throb = this.quiet ? 0 : Math.sin(this.time * (3 + this.swell * 16)) * (0.006 + this.swell * 0.05)
        this.sign.scale.set(1 + this.swell * 0.2 + throb, 1 + this.swell * 0.12 - throb)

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

    /** Sticks that burn: sparks at the end of the fuse. */
    private burning() {
        const s = this.scale
        if (this.logo.visible && !this.quiet && Math.random() < 0.3) {
            const at = this.logo.toGlobal(LOGO.fuse)
            this.fx.spray({ texture: this.art.get('spark'), count: 1, x: at.x, y: at.y, spread: 2 * s, speed: [20 * s, 90 * s], scale: [0.12 * s, 0.28 * s], life: [0.16, 0.36], gravity: 200 * s, spin: 3, tint: FIRE })
        }
        for (const piece of this.board.sticks()) {
            if (!piece.lit && Math.random() > 0.25) continue
            const tip = this.board.tip(piece)
            if (tip.y < 0) continue
            const at = this.screen(tip.x, tip.y)
            this.fx.spray({ texture: this.art.get('spark'), count: 1, x: at.x, y: at.y, spread: 3 * s, speed: [20 * s, (piece.lit ? 190 : 70) * s], scale: [0.12 * s, (piece.lit ? 0.42 : 0.24) * s], life: [0.14, 0.36], gravity: 260 * s, spin: 3, tint: FIRE })
        }
    }

    /** The mouse, a finger: everybody with eyes looks at it for a while. */
    point(x: number, y: number) {
        this.pointer = { x, y, until: this.time + 2.2 }
        this.cinder.look(x, y, 1600)
    }

    /** A finger in the burrow: whoever lives there goes down. */
    pokeHole(x: number, y: number) {
        const { lurker } = this.board
        const at = this.screen(lurker.x, lurker.y)
        if (!this.board.lurking || Math.hypot(x - at.x, y - at.y) > 46 * this.scale) return false
        this.board.duck(1100)
        return true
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
        return this.clock.tween(ms, k => (this.dim.alpha = lerp(from, alpha, k)), easeOut, 0, this.dim)
    }

    push(zoom: number, ms = 500) {
        const from = this.zoom
        return this.clock.tween(ms, k => (this.zoom = lerp(from, this.quiet ? 1 : zoom, k)), easeInOut, 0, this.root)
    }

    // --- small things ----------------------------------------------------------------------------------------------

    private landed(col: number, piece: Piece, last: boolean) {
        if (last || piece.kind === 'dynamite' || piece.kind === 'lantern') this.hooks.sound(piece.kind === 'dynamite' ? 'thud' : 'clack', col, this.pan(col))
        if (piece.kind !== 'dynamite') return
        const at = this.screen(piece.view.x, piece.view.y)
        this.cinder.look(at.x, at.y, 1100)
        this.jolt(0.25)
        this.dust(piece.view.x, piece.view.y + 36, 4, 0.5)
    }

    dust(x: number, y: number, count: number, size = 1) {
        this.puff(this.screen(x, y), count, size)
    }

    /** Round puffs of smoke, CSS px. */
    private puff(at: { x: number, y: number }, count: number, size = 1) {
        const s = this.scale
        this.fx.spray({ texture: this.art.get('puff'), count: this.quiet ? Math.ceil(count / 3) : count, x: at.x, y: at.y, spread: 60 * s * size, speed: [30 * s, 170 * s * size], angle: [-3.3, 0.16], scale: [0.26 * s * size, 0.56 * s * size], grow: 0.15, drag: 2.4, life: [0.5, 1.0], tint: this.place === 'deep' ? [0x7fb9c9, 0x5f9fb5] : [0xb9b1e6, 0xa79fe0, 0xcfc8f2] })
    }

    /** A gem breaks into slivers of its own colour; frightened ones lose their eyes. */
    shatter(piece: Piece, power = 1) {
        const at = this.screen(piece.view.x, piece.view.y)
        const s = this.scale
        const tint = GEM_TINT[piece.kind] ?? 0xffffff
        this.fx.spray({ texture: [0, 1, 2].map(i => this.art.get(`shard-${i}`)), count: this.quiet ? 3 : 8, x: at.x, y: at.y, spread: 22 * s, speed: [140 * s, 520 * s * power], scale: [0.18 * s, 0.46 * s], gravity: 1150 * s, spin: 9, life: [0.5, 1.0], tint: [tint, tint, 0xffffff] })
        this.fx.spray({ texture: this.art.get('ring'), count: 1, x: at.x, y: at.y, speed: [0, 0], scale: [0.16 * s, 0.16 * s], grow: 2.6, life: [0.24, 0.24], alpha: 0.8, tint })
        if (piece.eyes && !this.quiet) this.fxTop.spray({ texture: this.art.get('googly'), count: 2, x: at.x, y: at.y, spread: 14 * s, speed: [420 * s, 820 * s], angle: [-2.4, -0.74], scale: [0.13 * s, 0.16 * s], gravity: 1700 * s, spin: 12, life: [1.0, 1.4] })
    }

    /** Set the keg or the chest: `text` in digits, `name` over it. */
    setSign(text: string, name = '', bump = true) {
        this.signName.text = name
        this.signDigits.set(text)
        this.seat()
        // Every step presses more powder into the keg.
        const by = this.place === 'mine' ? Number(text.slice(1)) || 1 : 1
        const from = this.swell
        const to = clamp((by - 1) / 9, 0, 1)
        if (!bump) this.swell = to
        else {
            const size = this.signDigits.view.scale.x
            void this.clock.tween(520, k => this.signDigits.view.scale.set(size * lerp(1.45, 1, k)), elastic(2.2, 5), 0, this.signDigits)
            void this.clock.tween(420, k => (this.swell = lerp(from, to, k) + 0.5 * (1 - k)), easeOut, 0, this.sign)
        }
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

    /** A ball of fire, CSS px; what is on `layer` lies under it. */
    private fireball(x: number, y: number, size: number, layer: Container) {
        const slot = this.balls.find(b => !b.busy)
        if (!slot) return
        slot.busy = true
        const { mesh, values } = slot.ball
        layer.addChild(mesh)
        mesh.visible = true
        mesh.position.set(x, y)
        mesh.scale.set(size)
        values.uSeed = rand(0, 40)
        values.uSoft = 1.2 / (size * this.app.renderer.resolution)
        values.uSmoke.set(this.place === 'mine' ? [0.72, 0.68, 0.9] : [0.42, 0.66, 0.74])
        void this.clock.tween(this.quiet ? 700 : 980, t => (values.uTime = t), linear).then(() => {
            mesh.visible = false
            slot.busy = false
        })
    }

    /** Fireworks round the middle of the screen, behind a big number. */
    async fireworks(count: number, y: number, wide: number) {
        for (let i = 0; i < (this.quiet ? 1 : count); i++) {
            const side = i % 2 ? 1 : -1
            this.fireball(this.width / 2 + side * wide * rand(0.3, 0.52), y + this.floor * rand(-0.2, 0.2), rand(0.7, 1) * Math.min(190 * this.scale, this.width * 0.26), this.bangs)
            this.hooks.sound('boom', i + 3, side * 0.5)
            await this.clock.wait(150)
        }
    }

    /** Cinder steps into the light, or back to her place behind the frame. */
    limelight(on: boolean) {
        if (on) this.lifted.addChild(this.cinder.view)
        else this.set.addChildAt(this.cinder.view, this.set.getChildIndex(this.board.view))
    }

    /** One stick goes off. `k` grows with every one after another. */
    explode(cell: FireCell, k: number) {
        const { art, scale: s } = this
        const at = this.cell(cell)
        const power = 1 + Math.min(k, 8) * 0.14
        this.hooks.sound('boom', k, this.pan(cell.col))
        this.jolt(0.75 + Math.min(k, 6) * 0.13)
        // Only the first one lights up the mine: a chain must not strobe.
        void this.blink(k ? 0.05 : 0.16, 160, 0xffb050)
        this.shock.push(at.x, at.y, power, Math.min(1, s))
        this.fireball(at.x, at.y, 205 * s * power, this.fires)
        const n = this.quiet ? 0.3 : 1
        const rock = [0, 1, 2].map(i => art.get(`bit-${i}`))
        const tint = this.place === 'mine' ? [0x8f87d2, 0xa79fe0, 0x7a72bd] : [0x5f9fb5, 0x7fb9c9]
        this.fx.spray({ texture: rock, count: Math.round(9 * n * power), x: at.x, y: at.y, spread: 40 * s, speed: [280 * s, 980 * s * power], angle: [-3.3, 0.16], scale: [0.1 * s, 0.34 * s], gravity: 1900 * s, spin: 9, life: [0.8, 1.5], tint })
        this.fxTop.spray({ texture: rock, count: Math.round(2 * n), x: at.x, y: at.y, speed: [700 * s, 1300 * s], angle: [-2.6, -0.5], scale: [0.5 * s, 0.9 * s], grow: 1.7, gravity: 2100 * s, spin: 6, life: [0.9, 1.2], tint })
        this.fx.spray({ texture: art.get('spark'), count: Math.round(14 * n), x: at.x, y: at.y, spread: 30 * s, speed: [420 * s, 1300 * s], scale: [0.16 * s, 0.5 * s], drag: 2.4, gravity: 600 * s, spin: 6, life: [0.3, 0.8], tint: FIRE })
    }

    /** The word for it, over the blast. */
    private async shout(x: number, y: number) {
        const { art, clock, scale: s } = this
        const word = new art.P.Sprite(art.get('title-boom'))
        word.anchor.set(0.5)
        const size = Math.min(330 * s, this.width * 0.62) / word.texture.orig.width
        const at = this.screen(x, y)
        word.position.set(clamp(at.x, 175 * s, this.width - 175 * s), Math.max(60 * s, at.y))
        this.words.addChild(word)
        const lean = rand(-0.14, 0.14)
        await clock.tween(420, (k) => {
            word.scale.set(size * Math.max(0.05, k))
            word.rotation = lean * k
        }, elastic(1.7, 6))
        await clock.wait(330)
        await clock.tween(190, (k) => {
            word.scale.set(size * (1 + 0.2 * k))
            word.alpha = 1 - k
        }, easeIn)
        word.destroy()
    }

    /** The rock is gone and so is the burrow. The eyes take a moment to find out. */
    private async evict() {
        const { board, clock, scale: s } = this
        const at = this.screen(board.lurker.x, board.lurker.y)
        const eyes = new FithEyes(this.art, 23 * s, 43 * s, 0x4a4090)
        this.over.addChild(eyes.view)
        eyes.view.position.set(at.x, at.y)
        eyes.feel({ pupil: 0.5 })
        const beat = async (ms: number, x: number, y: number) => {
            eyes.gaze(x, y)
            await clock.tween(ms, () => eyes.tick(16, false), linear)
        }
        await beat(430, 0, 0)
        await beat(260, -1, 0.1)
        await beat(260, 1, 0.1)
        eyes.feel({ pupil: 0.36 })
        await beat(300, 0, 0.9)
        this.hooks.sound('whoosh')
        await clock.tween(520, (k) => {
            eyes.tick(16, false)
            eyes.gaze(0, -1)
            eyes.view.y = at.y + (this.height - at.y + 80) * k * k
            eyes.view.scale.set(1 - 0.12 * k, 1 + 0.5 * k)
        }, linear)
        eyes.view.destroy({ children: true })
    }

    /** What a blast throws out of its cell. */
    private hurl(piece: Piece, from: FireCell) {
        const s = this.scale
        const at = this.screen(piece.view.x, piece.view.y)
        const way = Math.atan2(piece.row - from.row - 0.75, piece.col - from.col || rand(-0.3, 0.3))
        if (piece.kind !== 'dynamite') this.fxTop.spray({ texture: this.art.get(`sym-${piece.kind}`), count: 1, x: at.x, y: at.y, speed: [520 * s, 900 * s], angle: [way - 0.25, way + 0.25], scale: [0.29 * s, 0.29 * s], gravity: 2100 * s, spin: 7, life: [0.9, 1.1] })
        this.shatter(piece, 1.3)
    }

    /** Blow a closed row out of the shaft. */
    burstRow(row: number, from: FireCell) {
        const { board, scale: s } = this
        const home = row === 3 && board.lurking && !this.quiet
        board.open(row)
        if (home) void this.evict()
        this.hooks.sound('crumble', row)
        const tint = this.place === 'mine' ? [0x8f87d2, 0xa79fe0, 0x7a72bd] : [0x5f9fb5, 0x7fb9c9]
        const rock = [0, 1, 2].map(i => this.art.get(`bit-${i}`))
        const n = this.quiet ? 0.35 : 1
        // Near the blast it flies far, at the ends of the row it only comes loose.
        for (let col = 0; col < 6; col++) {
            const at = this.screen(cellX(col), cellY(row))
            const near = clamp(1.25 - Math.abs(col - from.col) / 6, 0.5, 1.2)
            const way = Math.atan2(-1.1, (col - from.col) * 0.7)
            this.fx.spray({ texture: rock, count: Math.round(6 * n), x: at.x, y: at.y, spread: 44 * s, speed: [260 * s * near, 860 * s * near], angle: [way - 0.5, way + 0.5], scale: [0.16 * s, 0.46 * s], gravity: 1900 * s, spin: 7, life: [0.8, 1.5], tint })
            this.fxTop.spray({ texture: rock, count: Math.round(1 * n), x: at.x, y: at.y, speed: [560 * s, 820 * s], angle: [way - 0.4, way + 0.4], scale: [0.5 * s, 0.8 * s], grow: 1.5, gravity: 2000 * s, spin: 4, life: [0.9, 1.3], tint })
            this.dust(cellX(col), cellY(row), 2, 1.1)
        }
    }

    /** The wire sparks, the sticks think again, and it all goes off, one after another. */
    async detonate(step: Pick<FireStep, 'blasts' | 'cleared'>, opened: readonly FireOpenedRow[], rowsBefore: number, reveal: (row: FireOpenedRow) => void) {
        const { board, clock } = this
        const sticks = step.blasts.map(b => board.at(b)).filter(Boolean) as Piece[]
        board.dark()
        this.hooks.sound('fuse', Math.min(1, sticks.length / 4))
        const mid = this.cell(step.blasts[0]!)
        this.cinder.look(mid.x, mid.y, 500)
        for (const stick of sticks) board.mood(stick, 'worry')
        await this.cinder.fire(Math.min(1.6, 0.7 + sticks.length * 0.2))
        this.hooks.sound('plunge')
        await this.spark(130)
        // The fuses burn down, and their owners notice.
        for (const stick of sticks) {
            stick.lit = true
            board.mood(stick, 'panic')
            void clock.tween(330, k => board.burnTo(stick, 1 - k), linear, 0, stick)
            void clock.tween(330, k => stick.view.scale.set(1 + 0.24 * k), easeIn, 0, stick.view)
        }
        board.duck(2600)
        await clock.wait(340)
        this.cinder.tremble = 1
        const left = new Map(step.cleared.map(c => [`${c.col}:${c.row}`, c]))
        const lines = [...opened]
        let gap = 0
        for (const [k, blast] of step.blasts.entries()) {
            if (k) await clock.wait(gap)
            gap = blast.chained || step.blasts[k + 1]?.chained ? Math.max(80, 150 - k * 10) : Math.max(110, 210 - k * 14)
            this.explode(blast, k)
            if (!k) void this.shout(step.blasts.reduce((sum, b) => sum + cellX(b.col), 0) / step.blasts.length, cellY(blast.row) - 124)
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
        board.fret()
        await clock.wait(step.blasts.length > 2 ? 620 : 480)
        void this.cinder.emerge(step.blasts.length > 1 || opened.length > 0)
    }

    /** Coins leave for the win meter, one ring each. */
    async collect(cells: readonly FireCell[], got: (i: number) => void) {
        const { board, clock } = this
        const s = this.scale
        await Promise.all(cells.map(async (cell, i) => {
            await clock.wait(i * 130)
            const piece = board.at(cell)
            if (!piece) return
            await clock.tween(190, k => piece.view.scale.set(1 + 0.34 * Math.sin(k * Math.PI * 0.6)), easeOut, 0, piece.view)
            const at = this.cell(cell)
            this.hooks.sound('coin', i, this.pan(cell.col))
            got(i)
            this.fx.spray({ texture: this.art.get('spark'), count: 9, x: at.x, y: at.y, spread: 24 * s, speed: [60 * s, 330 * s], scale: [0.16 * s, 0.46 * s], life: [0.3, 0.7], spin: 4, tint: [0xffffff, 0xffc42e, 0xff9d1a] })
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
        this.fxBehind.spray({ texture: this.art.get('sym-coin'), count: n, x: at.x, y: at.y, spread: 230 * s, speed: [800 * s * power, 1750 * s * power], angle: [-2.05, -1.1], scale: [0.1 * s, 0.26 * s], gravity: 1900 * s, flip: true, spin: 3, life: [1.3, 2.2], stagger: 1.1 })
        this.fxBehind.spray({ texture: this.art.get('spark'), count: n, x: at.x, y: at.y, spread: 280 * s, speed: [300 * s, 1300 * s * power], angle: [-2.3, -0.84], scale: [0.1 * s, 0.5 * s], gravity: 700 * s, life: [0.6, 1.5], add: true, spin: 3, stagger: 1, tint: [0xfff0b0, 0xffc040] })
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
        this.fxBehind.clear()
        this.fxFar.clear()
        this.root.filters = []
        this.shock.destroy()
    }
}

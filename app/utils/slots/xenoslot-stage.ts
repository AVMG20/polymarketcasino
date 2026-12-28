// Xeno Slot's stage: the farm at sunset, the barn with the reels, Xeno in his saucer, a cow who has seen things, and for the
// bonus the pasture under the mothership. The show (xenoslot-show.ts) says what happens; this is where it happens.
import type { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import { XS_COLS, XS_LINES, XS_PAYLINES, XS_ROWS, type Cell, type XsSymbol } from '#shared/slots/xenoslot'
import { backOut, bounce, clamp, Clock, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'
import { XENO_HUB, type XenoArt, type XenoCut, type XenoTime } from './xenoslot-art'
import { XenoHerd } from './xenoslot-herd'
import { BOARD_W, CELL_W, colX, XenoReels } from './xenoslot-reels'
import { XenoShip } from './xenoslot-ship'
import type { XenoSound } from './xenoslot-synth'

export const LINE_TINTS = [0x7dff3a, 0xffc531, 0x3ad8ff, 0xff5ad0, 0xff7a2a] as const

export interface XenoHooks {
    sound: (name: XenoSound, k?: number, pan?: number) => void
    amount: (multiple: number) => string
}

interface Plasma {
    line: number
    points: { x: number, y: number }[]
    /** How far it has run, 0 to 1. */
    head: number
    alpha: number
}

export class XenoStage {
    readonly clock = new Clock()
    readonly reels: XenoReels
    readonly herd: XenoHerd
    readonly ship: XenoShip
    readonly fx: PigFx
    /** In front of everything, in px. */
    readonly fxTop: PigFx
    readonly top: Container
    width = 1
    height = 1
    /** Where the console starts. */
    floor = 1
    scale = 1
    cut: XenoCut = 'wide'
    time: XenoTime = 'dusk'
    /** Something everyone should look at, on the board, or null. */
    gaze: { x: number, y: number } | null = null

    private readonly root: Container
    private readonly lands: Record<XenoTime, Sprite>
    private readonly blades: Sprite
    private readonly mother: Container
    private readonly motherLight: Sprite
    private readonly sweep: Sprite
    private readonly set: Container
    private readonly field: Sprite
    private readonly pasture: Container
    private readonly barnBox: Container
    private readonly barn: Sprite
    private readonly reelBox: Container
    private readonly mask: Graphics
    private readonly tease: Sprite
    private readonly shade: Sprite
    private readonly glow: Container
    private readonly lamps: Sprite[] = []
    private readonly plasma: Graphics
    private readonly lines: Plasma[] = []
    private readonly doors: [Container, Container]
    private readonly doorMask: Graphics
    private readonly over: Container
    private readonly logo: Sprite
    private readonly note: Text
    private readonly plates: { view: Container, value: Text }[]
    private readonly bessie: { view: Container, art: Sprite, beam: Sprite, mood: string, hold: number, next: number }
    private readonly corn: Sprite[]
    private readonly dark: Graphics
    private readonly flashBox: Graphics
    private readonly grounds = new Map<string, Texture>()
    private inset = 0
    private shake = 0
    private t = 0
    private moteIn = 0
    private pointer: { x: number, y: number } | null = null
    private pointerAge = Infinity
    private descent = 0
    private doorK = 0
    private home = { x: 0, y: 0, scale: 1 }
    private away = false
    private dead = false

    constructor(readonly app: Application, readonly art: XenoArt, readonly hooks: XenoHooks, readonly quiet: boolean) {
        const { P } = art
        this.root = art.box(app.stage)
        const land = () => {
            const s = new P.Sprite()
            this.root.addChild(s)
            return s
        }
        this.lands = { dusk: land(), night: land() }
        this.lands.night.alpha = 0
        this.blades = art.sprite('blades', this.root)
        this.mother = art.box(this.root)
        this.mother.visible = false
        this.sweep = art.sprite('beam', this.mother)
        this.sweep.anchor.set(0.5, 0)
        this.sweep.tint = 0x8dff4a
        this.sweep.blendMode = 'add'
        art.sprite('mother', this.mother)
        this.motherLight = art.sprite('soft', this.mother)
        this.motherLight.blendMode = 'add'
        this.motherLight.tint = 0xb8ff6a

        this.set = art.box(this.root)
        this.pasture = art.box(this.set)
        this.pasture.visible = false
        this.field = new P.Sprite()
        this.pasture.addChild(this.field)

        this.barnBox = art.box(this.set)
        this.barn = new P.Sprite()
        this.barnBox.addChild(this.barn)
        this.glow = art.box(this.barnBox)
        this.reelBox = art.box(this.barnBox)
        this.mask = new P.Graphics()
        this.reels = new XenoReels(art, this.clock, { thud: col => this.thud(col) }, quiet)
        this.tease = art.sprite('beam', this.reelBox)
        this.tease.anchor.set(0.5, 0)
        this.tease.tint = 0x7dff3a
        this.tease.alpha = 0
        this.reelBox.addChild(this.reels.view)
        this.shade = art.sprite('shade', this.reelBox)
        this.shade.anchor.set(0.5, 0)
        this.plasma = new P.Graphics()
        this.plasma.blendMode = 'add'
        this.barnBox.addChild(this.plasma)
        const doorBox = art.box(this.barnBox)
        this.doorMask = new P.Graphics()
        doorBox.addChild(this.doorMask)
        doorBox.mask = this.doorMask
        this.doors = [1, -1].map((side) => {
            const view = art.box(doorBox)
            view.scale.x = side
            view.addChild(new P.Sprite())
            view.visible = false
            return view
        }) as [Container, Container]
        for (const side of [-1, 1]) {
            const lamp = art.sprite('soft', this.barnBox)
            lamp.x = side * 542
            lamp.tint = 0xffa63a
            lamp.blendMode = 'add'
            this.lamps.push(lamp)
        }

        this.logo = art.sprite('logo', this.set)
        this.note = art.text('', 27, 0xfff1d2, this.set, 0.14)
        this.fx = new PigFx(P, art.box(this.set))
        this.herd = new XenoHerd(art, this.clock, this.fx, {
            at: cell => this.reels.at(cell),
            amount: hooks.amount,
            sound: hooks.sound,
            jolt: power => this.jolt(power)
        }, quiet)
        this.pasture.addChild(this.herd.view)
        this.plates = ['Spins left', 'Abducted'].map((name) => {
            const view = art.box(this.set)
            const back = art.sprite('tag', view)
            back.scale.set(back.scale.x * 0.62, back.scale.y * 0.8)
            const title = art.text(name, 24, 0xffe3ae, view, 0.16)
            title.y = -28
            const value = art.text('0', 48, 0xffffff, view, 0.16)
            value.y = 10
            view.visible = false
            return { view, value }
        })
        this.over = art.box(this.set)
        this.corn = [-1, 1].map((side) => {
            const s = art.sprite('corn', this.root)
            s.anchor.y = 1
            s.label = String(side)
            return s
        })
        const cow = art.box(this.root)
        const beam = art.sprite('beam', cow)
        beam.anchor.set(0.5, 1)
        beam.tint = 0x9dff5a
        beam.alpha = 0
        this.bessie = { view: cow, art: art.sprite('plain-stand', cow), beam, mood: 'stand', hold: 0, next: 2000 }

        this.dark = new P.Graphics()
        this.dark.alpha = 0
        this.root.addChild(this.dark)
        this.ship = new XenoShip(art, this.clock, quiet)
        this.root.addChild(this.ship.view)
        this.fxTop = new PigFx(P, art.box(this.root))
        this.top = art.box(this.root)
        this.flashBox = new P.Graphics()
        this.flashBox.alpha = 0
        this.root.addChild(this.flashBox)
        app.ticker.add(this.tick)
    }

    get boardH() {
        return this.reels.cellH * XS_ROWS
    }

    // --- places and layout ---------------------------------------------------------------------------------------------

    private wants(width: number, floor: number): XenoCut {
        return width >= 600 && width > floor * 1.1 ? 'wide' : 'tall'
    }

    /** Load what this shape of the screen needs. */
    async fetch(time: XenoTime, width = this.width, floor = this.floor) {
        const cut = this.wants(width, floor)
        const [, land] = await Promise.all([this.art.set(cut), this.art.land(time, cut)])
        this.grounds.set(`${time}-${cut}`, land)
    }

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.floor = height - inset
        this.cut = this.wants(width, this.floor)
        this.dark.clear().rect(-60, -60, width + 120, height + 120).fill(0x0e0420)
        this.flashBox.clear().rect(-60, -60, width + 120, height + 120).fill(0xeaffd0)
        this.dress()
    }

    private dress() {
        const { cut } = this
        const grounds = (['dusk', 'night'] as const).filter(time => time === this.time || this.grounds.has(`${time}-${cut}`))
        if (!this.grounds.has(`${this.time}-${cut}`)) {
            void this.fetch(this.time).then(() => {
                if (!this.dead) this.resize(this.width, this.height, this.inset)
            }).catch(() => {})
            // The old shape stays up meanwhile.
            if (!this.lands[this.time].texture || this.lands[this.time].texture.width <= 1) return
        }
        for (const time of grounds) {
            const land = this.grounds.get(`${time}-${cut}`)
            if (land) this.lands[time].texture = land
        }
        if (this.grounds.has(`${this.time}-${cut}`)) {
            this.art.wear(this.barn, `barn-${cut}`)
            this.art.wear(this.field, `field-${cut}`)
            for (const door of this.doors) this.art.wear(door.children[0] as Sprite, `door-${cut}`)
            this.reels.resize(cut === 'wide' ? 180 : 230, cut === 'wide' ? 0.86 : 0.95)
            this.herd.foot = cut === 'wide' ? 60 : 78
            this.herd.settle()
        }
        this.layout()
    }

    private layout() {
        const { width, height, floor, boardH } = this
        const wide = this.cut === 'wide'
        const low = floor < 420
        let y: number
        let s: number
        const middle = boardH / 2 - 95
        this.barn.position.set(0, middle)
        this.field.position.set(0, middle)
        for (const door of this.doors) (door.children[0] as Sprite).position.set(-250, boardH / 2)
        this.setDoors(this.doorK)
        this.mask.clear().rect(-BOARD_W / 2 - 6, 0, BOARD_W + 12, boardH).fill(0xffffff)
        this.doorMask.clear().rect(-BOARD_W / 2 - 14, -4, BOARD_W + 28, boardH + 6).fill(0xffffff)
        this.shade.scale.set((BOARD_W + 10) / 8, boardH / 128)
        this.tease.scale.set(1.5, boardH / 256)
        for (const lamp of this.lamps) lamp.y = wide ? 36 : 72
        this.note.y = boardH + 31
        if (wide) {
            s = low ? Math.min(floor / 672, width / 1500) : Math.min(floor / 838, width / 1560, 1.7)
            y = low ? 52 : floor / s - boardH - 92
            if (!low) y = Math.min(y, 230 + (floor / s - 838) * 0.5)
        } else {
            s = Math.min(width / 1096, floor / 1180)
            const free = floor / s - boardH - 74
            y = Math.min(free, 760)
        }
        this.scale = s
        this.set.scale.set(s)
        this.set.position.set(width / 2, y * s)
        const side = (width / 2 - 600 * s) / 2

        if (wide) {
            this.logo.visible = !this.away && (!low || side > 60)
            const base = this.art.unit('logo')
            if (low) {
                this.logo.scale.set(base * Math.min(0.62, side * 2 / s / 700))
                this.logo.position.set(-(width / 2 - side * 0.98) / s, 70)
            } else {
                this.logo.scale.set(base * 0.6)
                this.logo.position.set(0, -104)
            }
            const k = clamp((side * 2 + 74 * s) / 430, 0.34, 1.15)
            this.home = { x: width - 222 * k - 8, y: floor * 0.36, scale: k }
        } else {
            const air = y * s
            this.logo.visible = !this.away
            this.logo.scale.set(this.art.unit('logo') * clamp(air / s / 1000, 0.4, 0.8))
            this.logo.position.set(-250, -Math.min(y * 0.3, 215))
            const k = Math.min(air / 570, width / 700, 1.1)
            this.home = { x: width - 222 * k - 14, y: Math.max(air * 0.36, 60), scale: k }
        }
        if (!this.away) this.ship.place(this.home.x, this.home.y, this.home.scale)
        else {
            const spot = this.wait
            this.ship.place(spot.x, spot.y, spot.scale)
        }

        for (const land of Object.values(this.lands)) {
            const { width: w, height: h } = land.texture
            if (w <= 1) continue
            // The yard ends at the console.
            const k = Math.max(width / w, (floor + 30) / h) * 1.03
            land.scale.set(k)
            land.position.set((width - w * k) / 2, floor + 26 - h * k)
        }
        const land = this.lands[this.time]
        const hub = XENO_HUB[this.cut]
        this.blades.position.set(land.x + hub.x * land.width, land.y + hub.y * land.height)
        this.blades.scale.set(this.art.unit('blades') * hub.r * land.width / 350)
        const broad = Math.max(width * 1.12, 760) / 2000
        this.mother.scale.set(broad)
        this.mother.x = width / 2
        this.sweep.scale.set(2000 / 256, (height / broad) / 256)
        this.sweep.y = 130
        this.motherLight.y = 132
        this.lower(this.descent)

        this.bessie.view.visible = wide && side > 74 && !this.away
        this.bessie.view.scale.set(clamp(side / 118, 0.4, 1.5))
        this.bessie.view.position.set(side * 0.98, floor - 88 * this.bessie.view.scale.y - 6)
        this.bessie.beam.scale.set(1, 1400 / 256)
        this.bessie.beam.y = 110
        this.corn.forEach((s2) => {
            const dir = Number(s2.label)
            s2.visible = wide && side > 50 && !(low && this.away)
            const k = clamp(side / 250, 0.3, 1)
            s2.scale.set(k * this.art.unit('corn') * dir, k * this.art.unit('corn'))
            s2.position.set(width / 2 + dir * (width / 2 - 30 * k), floor + 70 * k)
        })
        this.plates.forEach(({ view }, i) => {
            if (wide) {
                const k = clamp(side * 2 / s / 270, 0.5, 1.35)
                view.scale.set(k)
                view.position.set(-(width / 2 - side) / s, low ? 170 + i * 160 * k : boardH * 0.42 + i * 150 * k)
            } else {
                view.scale.set(1.15)
                view.position.set(-390 + i * 270, -128)
            }
        })
    }

    /** Units on the board → px. */
    screen(x: number, y: number) {
        return { x: this.set.x + x * this.scale, y: this.set.y + y * this.scale }
    }

    pan(col: number) {
        return (col - 2) * 0.25
    }

    say(text: string) {
        if (this.note.text === text) return
        this.note.text = text
        this.note.scale.set(1)
        const size = Math.min(1, 690 / Math.max(1, this.note.width))
        void this.clock.tween(240, k => this.note.scale.set(size * lerp(1.14, 1, k)), backOut(2), 0, this.note)
    }

    // --- every frame ---------------------------------------------------------------------------------------------------------

    point(x: number, y: number) {
        this.pointer = { x, y }
        this.pointerAge = 0
    }

    private readonly tick = (ticker: { deltaMS: number }) => {
        if (this.dead) return
        const ms = Math.min(ticker.deltaMS, 60)
        this.t += ms / 1000
        const { t } = this
        this.clock.tick(ms)
        const pace = Math.min(this.clock.rate, 3)
        // Eyes: where it happens, else at the pointer for a while, else anywhere.
        this.pointerAge += ms
        let gaze = this.gaze
        if (!gaze && this.pointer && this.pointerAge < 2600) gaze = { x: (this.pointer.x - this.set.x) / this.scale, y: (this.pointer.y - this.set.y) / this.scale }
        this.reels.tick(ms * pace, t, gaze)
        const look = this.gaze ? this.screen(this.gaze.x, 0).x : this.pointerAge < 2600 ? this.pointer!.x : null
        this.ship.glance(look === null ? Math.sin(t * 0.4) * 0.7 : (look - this.ship.view.x) / this.width * 2.4)
        this.ship.tick(ms)
        this.herd.tick(ms, t)
        this.fx.tick(ms * Math.min(pace, 2))
        this.fxTop.tick(ms * Math.min(pace, 2))
        this.cowTick(ms)
        this.drawPlasma()
        if (!this.quiet) {
            this.blades.rotation = t * 0.7
            this.corn.forEach((s, i) => (s.skew.x = Math.sin(t * 1.1 + i * 2) * 0.03 + Math.sin(t * 2.7 + i) * 0.012))
            this.lamps.forEach((lamp, i) => {
                lamp.scale.set(1.5 + 0.09 * Math.sin(t * 9 + i * 4) + 0.06 * Math.sin(t * 23 + i))
                lamp.alpha = 0.5
            })
            this.motes(ms)
        }
        if (this.mother.visible) {
            const beat = 0.5 + 0.5 * Math.sin(t * 2.2)
            this.motherLight.scale.set(5.6 + beat * 0.8, 2.2 + beat * 0.4)
            this.motherLight.alpha = 0.5 + 0.4 * beat
            this.sweep.alpha = this.descent * (0.2 + 0.05 * beat)
            this.mother.rotation = this.quiet ? 0 : Math.sin(t * 0.5) * 0.008
        }
        this.shake = Math.max(0, this.shake - ms / 430 * Math.max(0.3, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 1.7 * 14
        this.root.position.set(Math.sin(t * 91) * jolt, Math.cos(t * 73) * jolt)
    }

    /** Fireflies at sunset, sparks of the ship at night. */
    private motes(ms: number) {
        this.moteIn -= ms
        if (this.moteIn > 0) return
        this.moteIn = this.time === 'dusk' ? 260 : 110
        const rise = this.time === 'night'
        this.fx.spray({
            texture: this.art.get('soft'), count: 1, x: rand(-this.width / 2, this.width / 2) / this.scale, y: rand(rise ? 200 : 60, this.boardH + 60),
            speed: [8, rise ? 90 : 34], angle: rise ? [-1.9, -1.2] : [0, 6.28], scale: [0.08, 0.2], life: [2, 4.5], alpha: 0.8, add: true, tint: rise ? 0x9dff5a : 0xffd75a
        })
    }

    private cowTick(ms: number) {
        const cow = this.bessie
        const { t } = this
        if (cow.hold > 0 && (cow.hold -= ms) <= 0) this.cowFace('stand')
        if (cow.hold <= 0 && (cow.next -= ms) < 0) {
            const moo = Math.random() < 0.12
            this.cowFace(moo ? 'moo' : 'blink', moo ? 900 : 130)
            cow.next = rand(1800, 6000)
            if (moo && cow.view.visible) this.hooks.sound('moo', 0, -0.6)
        }
        if (cow.mood === 'lift' || this.quiet) return
        const chew = Math.sin(t * 5) * 0.008
        cow.art.scale.set(this.art.unit('plain-stand') * (1 - chew), this.art.unit('plain-stand') * (1 + chew))
    }

    private cowFace(mood: string, ms = 0) {
        this.bessie.mood = mood
        this.bessie.hold = ms
        this.art.wear(this.bessie.art, `plain-${mood}`)
    }

    /** Bessie, at home, notices: `power` 0 to 1 is how high the beam takes her. */
    async levitate(power: number) {
        const cow = this.bessie
        if (!cow.view.visible || this.quiet) return
        this.cowFace('lift', 60_000)
        const high = 60 + 330 * power
        await this.clock.tween(500 + 700 * power, (k) => {
            const up = Math.sin(Math.min(1, k * 1.25) * Math.PI / 2)
            cow.art.y = -high * up + Math.sin(k * 14) * 6
            cow.art.rotation = Math.sin(k * 7) * 0.22 * (0.4 + power)
            cow.beam.alpha = 0.85 * Math.min(1, k * 5)
        }, linear, 0, cow.art)
        await this.clock.tween(420, (k) => {
            cow.art.y = -high * (1 - k)
            cow.art.rotation *= 0.9
            cow.beam.alpha = 0.85 * (1 - k)
        }, bounce, 0, cow.art)
        cow.art.y = cow.art.rotation = cow.beam.alpha = 0
        this.cowFace('blink', 300)
    }

    poke(x: number, y: number) {
        const hit = (box: { minX: number, maxX: number, minY: number, maxY: number }) => x > box.minX && x < box.maxX && y > box.minY && y < box.maxY
        if (this.ship.view.visible && hit(this.ship.view.getBounds())) {
            this.hooks.sound('chuckle')
            this.ship.feel('joy', 1300, 1)
        } else if (this.bessie.view.visible && this.bessie.mood !== 'lift' && hit(this.bessie.art.getBounds())) {
            this.hooks.sound('moo', 0, -0.6)
            void this.levitate(0.1)
        } else return false
        return true
    }

    jolt(power: number) {
        this.shake = Math.min(1.7, Math.max(this.shake, power))
    }

    darken(alpha: number, ms = 300) {
        const from = this.dark.alpha
        return this.clock.tween(ms, k => (this.dark.alpha = lerp(from, alpha, k)), easeInOut, 0, this.dark)
    }

    flash(alpha = 0.8, ms = 420) {
        const peak = this.quiet ? alpha * 0.35 : alpha
        return this.clock.tween(ms, k => (this.flashBox.alpha = peak * (1 - k)), easeOut, 0, this.flashBox)
    }

    // --- the reels ----------------------------------------------------------------------------------------------------------------

    rest(grid: readonly (readonly XsSymbol[])[]) {
        this.clearWin()
        this.reels.rest(grid)
        this.cover(false)
    }

    /** Whatever was going on, it is evening on the farm again. */
    reset(grid: readonly (readonly XsSymbol[])[]) {
                this.time = 'dusk'
        this.away = false
        this.lands.night.alpha = this.dark.alpha = this.flashBox.alpha = this.tease.alpha = 0
        this.lower(0)
        this.setDoors(0)
        this.barnBox.visible = this.logo.visible = true
        this.barnBox.position.set(0)
        this.barnBox.rotation = 0
        this.barnBox.scale.set(1)
        this.pasture.visible = false
        for (const { view } of this.plates) view.visible = false
        this.herd.clear()
        for (const old of [...this.over.removeChildren(), ...this.top.removeChildren()]) old.destroy({ children: true })
        this.ship.heat = 0
        this.ship.calm()
        this.rest(grid)
        this.resize(this.width, this.height, this.inset)
    }

    /** Only while they turn: a winner may stick out of the barn. */
    private cover(on: boolean) {
        if (on === (this.reelBox.mask === this.mask)) return
        if (on) {
            this.reelBox.addChild(this.mask)
            this.reelBox.mask = this.mask
        } else {
            this.reelBox.mask = null
            this.mask.removeFromParent()
        }
    }

    spin() {
        this.clearWin()
        this.cover(true)
        this.hooks.sound('spin')
        this.reels.start()
    }

    private thud(col: number) {
        this.hooks.sound('stop', col, this.pan(col))
        this.jolt(0.1)
        this.fx.spray({ texture: this.art.get('straw'), count: this.quiet ? 0 : 5, x: colX(col), y: this.boardH - 4, spread: 60, speed: [60, 260], angle: [-2.9, -0.24], scale: [0.14, 0.26], gravity: 900, spin: 8, life: [0.3, 0.6] })
        this.fx.spray({ texture: this.art.get('puff'), count: this.quiet ? 0 : 2, x: colX(col), y: this.boardH, spread: 50, speed: [20, 80], angle: [-3, -0.14], scale: [0.4, 0.8], grow: 1.6, life: [0.25, 0.45], alpha: 0.24, tint: 0xffd9a0 })
    }

    landed() {
        this.cover(false)
    }

    /** The ship lights one reel: this could be it. */
    async teaseOn(col: number) {
        const x = colX(col)
        this.gaze = { x, y: this.boardH / 2 }
        this.tease.x = x
        this.tease.y = 0
        await this.clock.tween(220, k => (this.tease.alpha = 0.62 * k), easeOut, 0, this.tease)
    }

    teaseOff() {
        this.gaze = null
        const from = this.tease.alpha
        if (from) void this.clock.tween(200, k => (this.tease.alpha = from * (1 - k)), linear, 0, this.tease)
    }

    glowAt(cells: readonly Cell[], tint: number) {
        for (const cell of cells) {
            const { x, y } = this.reels.at(cell)
            const s = this.art.sprite('soft', this.glow)
            s.position.set(x, y)
            s.tint = tint
            s.blendMode = 'add'
            void this.clock.tween(260, k => s.scale.set(2.3 * k, 1.9 * k), backOut(2), 0, s)
        }
    }

    // --- winning lines ----------------------------------------------------------------------------------------------------------------

    /** A bolt runs along the line from the left. */
    async bolt(line: number, count: number, ms: number) {
        const rows = XS_PAYLINES[line % XS_LINES]!
        const points = [{ x: -BOARD_W / 2 - 16, y: this.reels.rowY(rows[0]!) }, ...rows.map((row, col) => ({ x: colX(col), y: this.reels.rowY(row) }))]
        points.push({ x: BOARD_W / 2 + 16, y: this.reels.rowY(rows[XS_COLS - 1]!) })
        const bolt: Plasma = { line, points: count >= XS_COLS ? points : points.slice(0, count + 1), head: 0, alpha: 1 }
        this.lines.push(bolt)
        const seen = new Set<number>()
        await this.clock.tween(ms, (k) => {
            bolt.head = k
            const at = this.along(bolt.points, k)
            const col = Math.round(at.x / CELL_W + 2)
            if (col >= 0 && col < count && !seen.has(col)) {
                seen.add(col)
                this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? 2 : 6, x: at.x, y: at.y, spread: 20, speed: [120, 420], scale: [0.2, 0.55], spin: 5, drag: 2, life: [0.25, 0.55], tint: [LINE_TINTS[line]!, 0xffffff], add: true })
            }
        }, linear, 0, bolt)
    }

    private along(points: Plasma['points'], k: number) {
        const at = k * (points.length - 1)
        const i = Math.min(points.length - 2, Math.floor(at))
        const [a, b] = [points[i]!, points[i + 1]!]
        return { x: lerp(a.x, b.x, at - i), y: lerp(a.y, b.y, at - i) }
    }

    private drawPlasma() {
        const g = this.plasma
        g.clear()
        for (const { line, points, head, alpha } of this.lines) {
            if (head <= 0) continue
            const steps = Math.ceil(points.length * 9 * head)
            const tint = LINE_TINTS[line]!
            for (const [width, a, wild, color] of [[30, 0.16, 5, tint], [15, 0.42, 8, tint], [7, 0.95, 10, tint], [3, 1, 10, 0xffffff]] as const) {
                for (let i = 0; i <= steps; i++) {
                    const p = this.along(points, head * i / steps)
                    const w = this.quiet ? 0 : wild
                    const dx = Math.sin(i * 12.9 + this.t * 31 + width) * w * 0.4
                    const dy = Math.sin(i * 7.7 + this.t * 43) * w * (i === 0 || i === steps ? 0 : 1)
                    if (i) g.lineTo(p.x + dx, p.y + dy)
                    else g.moveTo(p.x, p.y)
                }
                g.stroke({ width, color, alpha: a * alpha, cap: 'round', join: 'round' })
            }
        }
    }

    /** All that shows a win goes. */
    clearWin() {
        for (const bolt of this.lines.splice(0)) this.clock.cancel(bolt)
        for (const s of this.glow.removeChildren()) {
            this.clock.cancel(s)
            s.destroy()
        }
        this.reels.fade(null)
        this.gaze = null
    }

    /** A number that jumps up, hangs, and is beamed away. */
    async float(text: string, x: number, y: number, size = 60, fill = 0xffe45a, hold = 420) {
        const t = this.art.text(text, size, fill, this.over)
        const edge = this.width / 2 / this.scale - t.width / 2 - 8
        t.position.set(clamp(x, -edge, edge), y)
        await this.clock.tween(300, k => t.scale.set(k), backOut(3), 0, t)
        await this.clock.wait(hold)
        await this.clock.tween(260, (k) => {
            t.alpha = 1 - k
            t.y = y - 90 * k
            t.scale.set(1 - 0.3 * k, 1 + 0.5 * k)
        }, easeIn, 0, t)
        t.destroy()
    }

    sparks(x: number, y: number, count: number, tint: number | number[] = [0xffe45a, 0xffffff]) {
        this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? Math.ceil(count / 3) : count, x, y, spread: 30, speed: [140, 560], scale: [0.2, 0.7], gravity: 300, drag: 1.4, spin: 5, life: [0.4, 0.95], tint })
    }

    // --- the abduction ----------------------------------------------------------------------------------------------------------------------

    private setDoors(k: number) {
        this.doorK = k
        for (const door of this.doors) {
            door.visible = k > 0
            door.x = door.scale.x * -500 * (1 - k)
        }
    }

    /** The barn doors, slamming or rolling open. */
    async shut(on: boolean) {
        if (on) this.hooks.sound('doors')
        const from = this.doorK
        await this.clock.tween(on ? 420 : 520, k => this.setDoors(lerp(from, on ? 1 : 0, k)), on ? t => t ** 2.4 : easeInOut, 0, this.doors)
        if (!on) return
        this.hooks.sound('slam')
        this.jolt(0.9)
        this.fx.spray({ texture: this.art.get('puff'), count: this.quiet ? 3 : 14, x: 0, y: this.boardH, spread: 160, speed: [40, 320], angle: [-2.9, -0.24], scale: [0.6, 1.4], grow: 1.8, drag: 2, life: [0.4, 0.8], alpha: 0.35, tint: 0xffd9a0 })
    }

    /** How far the mothership is down, 0 to 1. */
    private lower(k: number) {
        this.descent = k
        this.mother.visible = k > 0
        const rest = this.cut === 'wide' ? Math.min(this.set.y * 0.44, 150) : this.set.y * 0.3
        this.mother.y = lerp(-520 * this.mother.scale.y, rest, k)
    }

    /** Where Xeno waits during the bonus. */
    private get wait() {
        if (this.cut === 'wide') return this.home
        const scale = this.home.scale * 0.86
        return { x: this.width - 222 * scale - 6, y: this.home.y, scale }
    }

    /** They take the whole barn. What it stood on is the pasture. */
    async takeBarn(change: () => void) {
        const { clock, hooks } = this
        await this.fetch('night').catch(() => {})
        await this.shut(true)
        this.ship.feel('rich', 5000, 0.6)
        this.ship.heat = 1
        hooks.sound('arrive')
        this.jolt(0.5)
        const night = this.lands.night
        this.time = 'night'
        this.resize(this.width, this.height, this.inset)
        this.away = true
        this.lower(0.001)
        void clock.tween(1500, k => (night.alpha = k), easeInOut, 0, night)
        void clock.tween(1500, k => this.lower(Math.max(0.001, k)), easeOut, 0, this.mother)
        // It rattles, lets go of the ground, and is gone.
        const { barnBox, logo } = this
        await clock.tween(1150, (k) => {
            barnBox.position.set(Math.sin(k * 90) * 7 * k, -26 * k ** 2)
            barnBox.rotation = Math.sin(k * 61) * 0.008 * k
            if (!this.quiet) this.shake = Math.max(this.shake, 0.25 + 0.4 * k)
        }, linear, 0, barnBox)
        change()
        this.pasture.visible = true
        hooks.sound('launch')
        void this.flash(0.9, 700)
        this.jolt(1.4)
        const debris = this.quiet ? 6 : 26
        this.fx.spray({ texture: this.art.get('plank'), count: debris, x: 0, y: this.boardH * 0.6, spread: 460, speed: [200, 900], angle: [-2.6, -0.5], scale: [0.4, 0.9], gravity: 1100, spin: 7, life: [0.8, 1.5] })
        this.fx.spray({ texture: this.art.get('straw'), count: debris * 2, x: 0, y: this.boardH, spread: 480, speed: [200, 900], angle: [-2.8, -0.3], scale: [0.2, 0.4], gravity: 700, spin: 9, drag: 0.6, life: [0.8, 1.7] })
        const l0 = logo.y
        await clock.tween(900, (k) => {
            const up = k ** 2.2
            barnBox.position.set(60 * up, -26 - 1700 * up)
            barnBox.rotation = 0.16 * up
            barnBox.scale.set(1 - 0.35 * up)
            logo.y = l0 - 1700 * up
        }, linear, 0, barnBox)
        barnBox.visible = false
        this.bessie.view.visible = false
        logo.visible = false
        logo.y = l0
        this.layout()
        logo.visible = false
        void this.hang(true)
    }

    /** They have no use for a barn: it drops back where it was. */
    async returnBarn(change: () => void) {
        const { clock, barnBox, hooks, logo } = this
        void this.hang(false)
        this.ship.heat = 0
        hooks.sound('launch')
        this.time = 'dusk'
        const night = this.lands.night
        void clock.tween(1300, k => this.lower(1 - k), easeIn, 0, this.mother).then(() => this.lower(0))
        void clock.tween(1100, k => (night.alpha = 1 - k), easeInOut, 300, night)
        await clock.wait(650)
        change()
        this.setDoors(1)
        barnBox.visible = true
        barnBox.scale.set(1)
        hooks.sound('whistle')
        await clock.tween(520, (k) => {
            barnBox.position.set(0, -1300 * (1 - k))
            barnBox.rotation = -0.12 * (1 - k)
        }, t => t ** 1.8, 0, barnBox)
        barnBox.rotation = 0
        this.pasture.visible = false
        this.herd.clear()
        hooks.sound('slam')
        this.jolt(1.5)
        this.fx.spray({ texture: this.art.get('puff'), count: this.quiet ? 6 : 34, x: 0, y: this.boardH + 40, spread: 420, speed: [80, 520], angle: [-3.1, -0.04], scale: [0.8, 2], grow: 1.8, drag: 2, life: [0.5, 1.2], alpha: 0.42, tint: 0xffd9a0 })
        void clock.tween(500, (k) => {
            barnBox.scale.set(1 + 0.03 * Math.sin(k * Math.PI * 2) * (1 - k), 1 - 0.06 * Math.sin(k * Math.PI * 2) * (1 - k))
        }, linear, 0, barnBox)
        this.away = false
        this.resize(this.width, this.height, this.inset)
        const [ly, base] = [logo.y, logo.scale.x]
        logo.visible = true
        void clock.tween(620, (k) => {
            logo.y = ly - 500 * (1 - k)
            logo.scale.set(base)
        }, bounce, 0, logo)
        await clock.wait(200)
        await this.shut(false)
    }

    private async hang(on: boolean) {
        await Promise.all(this.plates.map(async ({ view }, i) => {
            const size = view.scale.x
            view.visible = true
            await this.clock.tween(on ? 480 : 220, k => view.scale.set(size * Math.max(0.01, on ? k : 1 - k)), on ? backOut(2) : easeIn, i * 90, view)
            view.scale.set(size)
            view.visible = on
        }))
    }

    setSpins(left: number) {
        const { value } = this.plates[0]!
        value.text = String(left)
        value.style.fill = left <= 3 ? 0xffb03a : 0xffffff
        void this.clock.tween(420, k => value.scale.set(lerp(1.7, 1, k)), elastic(2, 5), 0, value)
    }

    setTaken(multiple: number) {
        const { value } = this.plates[1]!
        value.text = this.hooks.amount(multiple)
        value.scale.set(1)
        const size = Math.min(1, 190 / Math.max(1, value.width))
        void this.clock.tween(360, k => value.scale.set(size * (multiple ? lerp(1.4, 1, k) : 1)), backOut(2), 0, value)
    }

    /** Xeno over a cell of the pasture; resolves with his hatch, in board units. */
    async shipOver(cell: Cell, ms: number) {
        const at = this.reels.at(cell)
        const to = this.screen(at.x, at.y)
        const k = 1.02 * this.scale
        const y = to.y - 300 * this.scale
        await this.ship.fly(to.x, y, k, ms)
        const { hatch } = this.ship
        return { x: (hatch.x - this.set.x) / this.scale, y: (hatch.y - this.set.y) / this.scale, far: (to.y - hatch.y) / k + 60 }
    }

    async shipHome(ms: number) {
        const spot = this.away ? this.wait : this.home
        await this.ship.fly(spot.x, spot.y, spot.scale, ms)
    }

    // --- big wins --------------------------------------------------------------------------------------------------------------------------------

    /** Everything that is not nailed down goes up. */
    rise(count: number, power = 1) {
        const n = this.quiet ? Math.ceil(count / 5) : count
        const s = clamp(Math.min(this.width, this.height) / 800, 0.5, 1.2)
        const cows = ['plain-lift', 'brown-lift', 'gold-lift'].map(name => this.art.get(name))
        const lanes = this.quiet ? 3 : 9
        for (let i = 0; i < lanes; i++) {
            const at = { x: this.width * (i + rand(0.2, 0.8)) / lanes, y: this.height + 80, spread: 40, angle: [-1.72, -1.42] as [number, number], stagger: 1.7 }
            this.fxTop.spray({ ...at, texture: this.art.get('coin'), count: Math.ceil(n / lanes), speed: [260 * s * power, 640 * s * power], scale: [0.2 * s, 0.55 * s], gravity: -340 * s, flip: true, spin: 1.5, life: [2, 3] })
            this.fxTop.spray({ ...at, texture: cows, count: Math.ceil(n / lanes / 5), speed: [210 * s * power, 430 * s * power], scale: [0.28 * s, 0.62 * s], gravity: -260 * s, spin: 1.1, life: [2.4, 3.4] })
            this.fxTop.spray({ ...at, texture: this.art.get('soft'), count: Math.ceil(n / lanes), speed: [300 * s, 900 * s], scale: [0.1, 0.36], gravity: -300 * s, life: [1, 2.2], tint: 0x9dff5a, add: true })
        }
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
    }
}

// Spiñata's stage: one full-bleed Pixi scene of paper. The plaza and its sky at the back, the
// cardboard box with the reels, the burro on his rope next to (or over) it, lanterns, candy
// and titles in front. The component decides what happens, the stage shows it. Units inside
// the box are design px: a cell is 164 × 148, y = 0 is the floor of the window, up is negative.
import type { Application, Container, Graphics, Sprite } from 'pixi.js'
import type { Cell, LineWin, SpinSymbol } from '#shared/slots/spinata'
import { SPN_TRACK_CAP } from '#shared/slots/spinata'
import { PigFx } from './piggyriot-fx'
import { CANDIES, CONFETTI, type SpinataArt } from './spinata-art'
import { Burro, type BurroFace } from './spinata-burro'
import { SpinataCandy } from './spinata-candy'
import { backOut, clamp, easeIn, easeInOut, easeOut, elastic, lerp, rand, SpinataClock } from './spinata-clock'
import { DigitLine } from './spinata-digits'
import { SpinataLanterns, type Garland } from './spinata-lanterns'
import { cellAt, LINE_DYES, SpinataReels, WIN_H, WIN_W } from './spinata-reels'
import { fireworkAt, SpinataSky } from './spinata-sky'
import type { SpinataSound } from './spinata-synth'

export interface SpinataHooks {
    sound: (name: SpinataSound, k?: number, pan?: number) => void
    /** The layout changed: the paper strip under the reels, CSS px. */
    placed: (at: { x: number, y: number, width: number, height: number }) => void
}

const HEAD = 84
const FOOT = 62
/** The frame picture is drawn at 1.6 px a design px. */
const FRAME = 1 / 1.6

export class SpinataStage {
    readonly clock = new SpinataClock()
    readonly root: Container
    readonly sky: SpinataSky
    readonly lanterns: SpinataLanterns
    readonly reels: SpinataReels
    readonly burro: Burro
    readonly candy: SpinataCandy
    readonly over: Container
    /** Behind the titles, over everything else. */
    readonly fx: PigFx
    readonly fxTop: PigFx
    width = 1
    height = 1
    /** CSS px per design px. */
    scale = 1
    /** Where the table starts. */
    floor = 1
    wide = true

    private readonly fxFar: PigFx
    private readonly box: Container
    private readonly frame: Sprite
    private readonly logo: Sprite
    private readonly dim: Graphics
    private readonly flash: Graphics
    private readonly stick: Sprite
    private readonly badge: Container
    private readonly number: DigitLine
    private readonly halo: Sprite
    private burroHome = { x: 0, y: 0, size: 0.5 }
    private logoAt = { x: 0, y: 0, size: 1 }
    private logoAway = 0
    private pointer = { x: 0, y: 0 }
    private drift = { x: 0, y: 0 }
    private shake = 0
    private zoom = 1
    private time = 0
    private inset = 0
    private show = 0
    private dead = false
    /** Centre stage: the layout leaves the burro alone. */
    private starring = false

    constructor(readonly app: Application, readonly art: SpinataArt, readonly hooks: SpinataHooks, readonly quiet: boolean) {
        const { P } = art
        const box = (parent: Container) => {
            const c = new P.Container()
            parent.addChild(c)
            return c
        }
        const sprite = (name: string, parent: Container, ax = 0.5, ay = 0.5) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(ax, ay)
            parent.addChild(s)
            return s
        }
        this.root = box(app.stage)
        const far = new P.Container()
        this.fxFar = new PigFx(P, far)
        this.sky = new SpinataSky(art, this.clock, this.fxFar, quiet)
        this.sky.far.addChild(far)
        this.root.addChild(this.sky.view)
        this.lanterns = new SpinataLanterns(art, this.clock, quiet)
        this.logo = sprite('logo', this.root)
        this.root.addChild(this.lanterns.view)

        this.box = box(this.root)
        const ground = sprite('soft', this.box)
        ground.tint = 0x2c1020
        ground.alpha = 0.6
        ground.position.set(0, FOOT + 4)
        ground.scale.set(9.6, 0.55)
        const back = new P.Graphics().rect(-WIN_W / 2 - 8, -WIN_H - 8, WIN_W + 16, WIN_H + 16).fill(0x8f5c30)
        this.box.addChild(back)
        this.reels = new SpinataReels(art, this.clock, quiet, (col, x) => hooks.sound('stop', col, this.pan(x)))
        this.box.addChild(this.reels.view)
        this.frame = sprite('frame', this.box)
        this.frame.scale.set(FRAME)
        this.frame.y = -(WIN_H + HEAD - FOOT) / 2

        this.dim = new P.Graphics()
        this.dim.alpha = 0
        this.root.addChild(this.dim)
        this.halo = sprite('soft', this.root)
        this.halo.blendMode = 'add'
        this.halo.tint = 0xffb457
        this.halo.alpha = 0
        this.burro = new Burro(art, this.clock, quiet)
        this.root.addChild(this.burro.view)
        this.badge = box(this.burro.puppet)
        this.badge.position.set(92, 178)
        this.badge.scale.set(0)
        const rosette = sprite('badge', this.badge)
        rosette.y = 22
        this.number = new DigitLine(art)
        this.badge.addChild(this.number.view)
        this.stick = sprite('stick', this.root, 0.5, 0.86)
        this.stick.visible = false
        this.candy = new SpinataCandy(art, box(this.root), (speed, x) => {
            if (Math.random() < 0.4) hooks.sound('patter', speed / 900, clamp(x / this.width * 2 - 1, -0.7, 0.7))
        })
        this.fx = new PigFx(P, box(this.root))
        this.over = box(this.root)
        this.fxTop = new PigFx(P, box(this.root))
        this.flash = new P.Graphics()
        this.flash.alpha = 0
        this.root.addChild(this.flash)
        app.ticker.add(t => this.tick(t.deltaMS))
    }

    // --- layout ---------------------------------------------------------------------------------

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.dim.clear().rect(-60, -60, width + 120, height + 120).fill(0x1d0a2e)
        this.flash.clear().rect(-60, -60, width + 120, height + 120).fill(0xffffff)
        this.layout()
    }

    private layout() {
        const { width, height } = this
        const floor = this.floor = height - this.inset
        this.wide = width >= 700 && width > floor * 1.25
        let garlands: Garland[]
        let lantern: number
        if (this.wide) {
            // The box, and the burro beside it.
            const group = 1396
            const s = this.scale = Math.min((width - 24) / group, (floor - 4) / (WIN_H + HEAD + FOOT + 6 + 112), 1.5)
            const left = (width - group * s) / 2
            this.box.position.set(left + 496 * s, floor - (FOOT + 4) * s)
            const size = 0.625 * s
            this.burroHome = { x: left + 1206 * s, y: floor - 370 * size - 78 * s, size }
            const top = this.box.y - (WIN_H + HEAD) * s
            this.logoAt = { x: this.box.x, y: top - 58 * s, size: 0.62 * s }
            garlands = [-1, 0].map(i => ({ from: { x: this.box.x + i * 478 * s, y: top - 92 * s }, to: { x: this.box.x + (i + 1) * 478 * s, y: top - 92 * s }, sag: 22 * s, count: 10 }))
            lantern = 66 * s
        } else {
            // He hangs over it.
            const s = this.scale = Math.min(width / (WIN_W + 70), floor * 0.7 / (WIN_H + HEAD + FOOT))
            this.box.position.set(width / 2, floor - (FOOT + 2) * s)
            const top = this.box.y - (WIN_H + HEAD) * s
            const size = Math.min((top + 6) / 790, width * 0.48 / 560)
            this.burroHome = { x: Math.min(width - 205 * size, width / 2 + 240), y: top + 10 - 370 * size, size }
            const room = this.burroHome.x - 300 * size
            this.logoAt = { x: room / 2 + 1, y: top * 0.5, size: Math.min((room - 24) / 780, top * 0.6 / 230, 0.9) }
            garlands = [0, 1, 2, 3].map(i => ({ from: { x: 0, y: top * (0.13 + i * 0.205) }, to: { x: room, y: top * (0.1 + i * 0.205) }, sag: top * 0.035, count: 5 }))
            lantern = top * 0.2
        }
        this.box.scale.set(this.scale)
        this.burro.reach = clamp(width / (floor * 1.15), 0.42, 1)
        this.badge.x = this.wide ? 92 : 40
        this.lanterns.layout(garlands, lantern, this.wide ? 240 * this.scale : this.burroHome.y + 160)
        if (this.starring) this.star(0)
        else this.burro.place(this.burroHome.x, this.burroHome.y, this.burroHome.size, -90)
        const hero = this.burroHome
        this.sky.resize(width, height, floor, { x: hero.x - 6 * hero.size, y: hero.y - 10 * hero.size, r: (this.wide ? 400 : 372) * hero.size })
        this.candy.bounds(0, width, floor + 6, clamp(24 * this.scale, 12, 26))
        this.hooks.placed({ x: this.box.x, y: this.box.y + 31 * this.scale, width: WIN_W * 0.8 * this.scale, height: 40 * this.scale })
    }

    /** Box px → CSS px. */
    screen(x: number, y: number) {
        return { x: this.box.x + x * this.scale, y: this.box.y + y * this.scale }
    }

    cell(cell: Cell) {
        const { x, y } = cellAt(cell.col, cell.row)
        return this.screen(x, y)
    }

    pan(x: number) {
        return clamp(x / 480, -1, 1) * 0.6
    }

    point(x: number, y: number) {
        this.pointer = { x: x / this.width * 2 - 1, y: y / this.height * 2 - 1 }
        if (!this.show) this.burro.look(y < this.floor ? { x, y } : null)
    }

    /** Is this point on the burro? */
    onBurro(x: number, y: number) {
        const at = this.burro.at(-80, 40)
        return this.burro.whole && Math.hypot(x - at.x, (y - at.y) * 0.8) < 330 * this.burro.scale
    }

    /** Teased between spins: he is quicker. */
    poke(x: number) {
        const way = x < this.burro.at().x ? 1 : -1
        this.hooks.sound('whiff', 0, 0.4)
        void this.burro.dodge(way)
        void this.clock.wait(380).then(() => this.hooks.sound('giggle', 0, 0.3))
    }

    // --- every frame ------------------------------------------------------------------------------

    private tick(ms: number) {
        if (this.dead) return
        this.time += ms / 1000
        this.clock.tick(ms)
        const ease = 1 - Math.exp(-ms / 260)
        this.drift.x += (this.pointer.x - this.drift.x) * ease
        this.drift.y += (this.pointer.y - this.drift.y) * ease
        const drift = this.quiet ? { x: 0, y: 0 } : this.drift
        this.sky.tick(ms, drift)
        this.reels.tick(ms)
        this.reels.nightfall = this.sky.night
        this.lanterns.tick(ms)
        this.burro.tick(ms)
        this.candy.tick(ms)
        this.fx.tick(ms * Math.min(this.clock.rate, 2))
        this.fxFar.tick(ms)
        this.fxTop.tick(ms)

        const { night, dusk } = this.sky
        const lit = this.lanterns.lit / SPN_TRACK_CAP
        // By night the lanterns are the lamps: every one of them warms the paper a little.
        const mood = (r: number, g: number, b: number) => this.art.P.Color.shared.setValue([lerp(1, r, night), lerp(1 - dusk * 0.05, g, night), lerp(1 - dusk * 0.12, b, night)]).toNumber()
        this.frame.tint = mood(0.66 + lit * 0.3, 0.52 + lit * 0.3, 0.9 - lit * 0.1)
        this.burro.puppet.tint = mood(0.9 + lit * 0.1, 0.82 + lit * 0.14, 1)
        this.halo.position.copyFrom(this.burro.at())
        this.halo.scale.set(this.burro.scale * 9)
        this.halo.alpha += ((this.burro.whole ? night * (0.1 + lit * 0.3) : 0) - this.halo.alpha) * ease

        this.logo.position.set(this.logoAt.x + drift.x * -3, this.logoAt.y - this.logoAway * (this.logoAt.y + 160))
        this.logo.scale.set(this.logoAt.size)
        this.logo.rotation = this.quiet ? 0 : Math.sin(this.time * 0.9) * 0.012
        this.logo.visible = this.logoAway < 0.99

        this.shake = Math.max(0, this.shake - ms / 420 * Math.max(0.35, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 2 * 14
        this.root.scale.set(this.zoom)
        this.root.position.set(this.width / 2 * (1 - this.zoom) + Math.sin(this.time * 91) * jolt, this.height * 0.4 * (1 - this.zoom) + Math.cos(this.time * 83) * jolt)
    }

    jolt(power: number) {
        this.shake = Math.min(1.5, Math.max(this.shake, power))
    }

    blink(alpha: number, ms = 260, color = 0xffffff) {
        this.flash.tint = color
        const a = this.quiet ? alpha * 0.3 : alpha
        return this.clock.tween(ms, k => (this.flash.alpha = a * (1 - k)), easeOut, 0, this.flash)
    }

    darken(alpha: number, ms = 300) {
        const from = this.dim.alpha
        return this.clock.tween(ms, k => (this.dim.alpha = lerp(from, alpha, k)), easeInOut, 0, this.dim)
    }

    push(zoom: number, ms = 500) {
        const from = this.zoom
        return this.clock.tween(ms, k => (this.zoom = lerp(from, this.quiet ? 1 : zoom, k)), easeInOut, 0, this.root)
    }

    confetti(x: number, y: number, count: number, power = 1) {
        const v = 420 * power * Math.max(0.6, this.scale)
        this.fxTop.spray({ texture: this.art.get('bit'), count: this.quiet ? Math.ceil(count / 3) : count, x, y, spread: 30, speed: [v * 0.4, v * 1.7], angle: [-2.9, -0.24], scale: [0.4, 0.85], gravity: 760, drag: 1.2, spin: 6, flip: true, life: [1.2, 2.6], tint: CONFETTI })
    }

    // --- reels -------------------------------------------------------------------------------------

    startReels() {
        if (this.candy.count) this.candy.clear()
        this.reels.start()
    }

    /** Stop on `grid`. Stars pull the sun down as they land; the burro keeps an eye on his own kind. */
    async land(grid: readonly (readonly SpinSymbol[])[], slow: ReadonlySet<number>, landed: (col: number) => void, evening = true) {
        let stars = 0
        let kin = 0
        await this.reels.land(grid, slow, (col) => {
            const reel = grid[col]!
            const before = stars
            reel.forEach((symbol, row) => {
                if (symbol !== 'scatter' && symbol !== 'bonus' && symbol !== 'wild') return
                const { x, y } = cellAt(col, row)
                if (symbol === 'scatter') {
                    stars++
                    this.hooks.sound('star', stars, this.pan(x))
                    this.puff(x, y, 0xffe3a0)
                } else if (symbol === 'bonus') {
                    kin++
                    this.hooks.sound('bray', kin, this.pan(x))
                    if (kin >= 2) this.burro.show('panic', 1500)
                    else this.burro.show('worried', 900)
                } else {
                    this.hooks.sound('wild', 0, this.pan(x))
                }
            })
            if (evening && stars !== before) void this.sky.sink(stars >= 3 ? 1 : stars === 2 ? 0.62 : 0.26, 700)
            landed(col)
        }, (col) => {
            this.hooks.sound('riser', 0.85)
            this.burro.look(this.screen(cellAt(col, 1).x, cellAt(col, 1).y))
            this.burro.tremble = kin >= 2 ? 0.8 : 0.3
        })
        this.burro.tremble = 0
        this.burro.look(null)
    }

    private puff(x: number, y: number, tint: number) {
        const at = this.screen(x, y)
        this.fx.spray({ texture: this.art.get('bit'), count: 9, x: at.x, y: at.y, spread: 30 * this.scale, speed: [60, 260], scale: [0.25, 0.5], life: [0.4, 0.9], gravity: 420, flip: true, spin: 6, tint: [tint, ...CONFETTI] })
    }

    clearWins() {
        this.reels.clear()
    }

    /** All winning cells at once, with the best few lines woven through. */
    showWins(lines: readonly LineWin[], grid: readonly (readonly SpinSymbol[])[], big: boolean) {
        this.reels.clear()
        this.reels.light(lines.flatMap(l => l.cells), grid, 0xffb52e, big)
        lines.toSorted((a, b) => b.pay - a.pay).slice(0, 3).forEach((line, i) => this.reels.streamer(line, LINE_DYES[line.line % LINE_DYES.length]!).alpha = i ? 0.85 : 1)
    }

    showLine(line: LineWin, grid: readonly (readonly SpinSymbol[])[]) {
        const dye = LINE_DYES[line.line % LINE_DYES.length]!
        this.reels.clear()
        this.reels.light(line.cells, grid, dye)
        this.reels.streamer(line, dye)
    }

    showCells(cells: readonly Cell[], grid: readonly (readonly SpinSymbol[])[], tint: number) {
        this.reels.clear()
        this.reels.light(cells, grid, tint, true)
    }

    // --- the fiesta ------------------------------------------------------------------------------------

    /** The sun is down: the sign goes up, the lanterns come down. */
    async nightfall() {
        this.hooks.sound('night')
        const from = this.logoAway
        void this.clock.tween(600, k => (this.logoAway = lerp(from, 1, k)), easeIn, 0, this.logo)
        void this.sky.sink(1, 500)
        void this.sky.setNight(1, 1500)
        await this.clock.wait(500)
        await this.lanterns.show(true, 900)
    }

    async daybreak() {
        void this.setMultiplier(0)
        void this.lanterns.show(false, 700)
        void this.sky.setNight(0, 1300)
        void this.sky.sink(0, 1500)
        await this.clock.wait(450)
        const from = this.logoAway
        await this.clock.tween(700, k => (this.logoAway = lerp(from, 0, k)), backOut(1), 0, this.logo)
    }

    /** The rosette on his side; 0 takes it off. */
    async setMultiplier(level: number) {
        const from = this.badge.scale.x
        if (!level) return this.clock.tween(260, k => this.badge.scale.set(from * (1 - k)), easeIn, 0, this.badge)
        this.number.set(`×${level}`)
        this.number.view.scale.set(Math.min(0.78, 146 / this.number.width))
        this.burro.full = level / SPN_TRACK_CAP
        const size = this.wide ? 0.92 : 1
        await this.clock.tween(620, k => this.badge.scale.set(lerp(Math.max(from, size * 0.4) * 1.5, size, k)), elastic(2.2, 5), 0, this.badge)
    }

    /** A wild leaves its thread and lights the next lantern. */
    async feedWild(cell: Cell, level: number) {
        const from = this.cell(cell)
        const { P } = this.art
        const s = new P.Sprite(this.art.get('wild'))
        s.anchor.set(0.5)
        s.position.set(from.x, from.y)
        this.over.addChild(s)
        const unit = this.scale * 0.5
        const to = this.lanterns.at(level)
        this.hooks.sound('whiff', 1, this.pan(cellAt(cell.col, 0).x))
        try {
            await this.clock.tween(200, k => s.scale.set(unit * lerp(1.1, 1.4, k)), backOut(2))
            await this.clock.tween(440, (k) => {
                s.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 60 * this.scale)
                s.scale.set(unit * lerp(1.4, 0.34, k))
                s.rotation = Math.sin(k * 9) * 0.2
                if (Math.random() < 0.7) this.fx.spray({ texture: this.art.get('soft'), count: 1, x: s.x, y: s.y, speed: [5, 40], scale: [0.08, 0.2], life: [0.3, 0.6], add: true, tint: 0xffc95e })
            }, easeInOut)
        } finally {
            s.destroy()
        }
        this.lanterns.light(level)
        this.hooks.sound('lantern', level)
        this.fx.spray({ texture: this.art.get('bit'), count: 8, x: to.x, y: to.y, speed: [60, 220], scale: [0.2, 0.42], life: [0.4, 0.9], gravity: 300, flip: true, spin: 6, tint: CONFETTI })
        void this.setMultiplier(level)
        this.burro.hop(18 * this.scale)
        // He can count, and he knows how this ends.
        this.burro.show(level >= 16 ? 'panic' : level >= 9 ? 'worried' : 'happy', 1100)
    }

    /** A piñata on the reels pops: its candy goes to the burro, who has no idea what for. */
    async feedCandy(cell: Cell, text: string, order: number) {
        const from = this.cell(cell)
        const { P } = this.art
        await this.clock.wait(order * 160)
        this.reels.ghost(cell.col, cell.row, 0.25)
        this.hooks.sound('pop', order, this.pan(cellAt(cell.col, 0).x))
        this.puff(cellAt(cell.col, cell.row).x, cellAt(cell.col, cell.row).y, 0xff5c96)
        const label = new DigitLine(this.art)
        label.set(text)
        const size = Math.min(0.62, CELL_LABEL / label.width) * this.scale
        label.view.position.set(from.x, from.y)
        this.over.addChild(label.view)
        void this.clock.tween(300, k => label.view.scale.set(size * k), backOut(2)).then(() => this.clock.wait(620)).then(() => this.clock.tween(240, (k) => {
            label.view.alpha = 1 - k
            label.view.y = from.y - k * 26 * this.scale
        }, easeIn)).then(() => label.view.destroy({ children: true }))
        await Promise.all(Array.from({ length: 5 }, async (_, i) => {
            const s = new P.Sprite(this.art.get(CANDIES[(i + cell.col + cell.row) % CANDIES.length]!))
            s.anchor.set(0.5)
            s.position.set(from.x, from.y)
            s.visible = false
            this.over.addChild(s)
            const bend = { x: rand(-90, 90) * this.scale, y: rand(-150, -40) * this.scale }
            const unit = this.scale * 0.62
            await this.clock.tween(560, (k) => {
                const to = this.burro.mouth
                s.visible = true
                s.position.set(lerp(from.x, to.x, k) + Math.sin(k * Math.PI) * bend.x, lerp(from.y, to.y, k) + Math.sin(k * Math.PI) * bend.y)
                s.rotation = k * 7
                s.scale.set(unit * lerp(1, 0.5, k * k))
            }, easeInOut, i * 65)
            s.destroy()
        }))
        this.hooks.sound('gulp')
        await this.burro.eat()
    }

    fireworks(count: number, spread = 1400) {
        for (let i = 0; i < count; i++) {
            const at = fireworkAt(this.width, this.height)
            void this.clock.wait(rand(0, spread)).then(() => {
                this.hooks.sound('boom', at.size / 90, clamp(at.x / this.width * 2 - 1, -0.7, 0.7))
                return this.sky.firework(at.x, at.y, at.size)
            })
        }
    }

    // --- the stick ---------------------------------------------------------------------------------------

    /** He comes to the middle, big. */
    star(ms = 700) {
        this.starring = true
        const size = Math.min(this.height * 0.56 / 793, this.width * 0.66 / 560)
        const x = this.width * (this.wide ? 0.4 : 0.5) + 20 * size
        const y = Math.min(this.floor * 0.52, this.height * (this.wide ? 0.45 : 0.4))
        if (!ms) return this.burro.place(x, y, size, -90)
        return this.burro.moveTo(x, y, size, ms)
    }

    unstar(ms = 0) {
        this.starring = false
        const { x, y, size } = this.burroHome
        if (!ms) return this.burro.place(x, y, size, -90)
        return this.burro.moveTo(x, y, size, ms)
    }

    /** Raise the stick next to him. */
    async raise(way: number, ms = 260) {
        const at = this.burro.rest
        const size = this.burro.scale
        const s = this.stick
        s.visible = true
        s.scale.set(size * 1.7, size * 1.35)
        const x = at.x + way * (this.wide ? 330 : 225) * size
        const y = at.y + 250 * size
        await this.clock.tween(ms, (k) => {
            s.alpha = Math.min(1, k * 2)
            s.position.set(x + way * 160 * size * (1 - k), y + 120 * size * (1 - k))
            s.rotation = way * lerp(0.2, 0.75, k)
        }, backOut(1.4), 0, s)
    }

    /** Swing it. `way` is the side it comes from; a miss only finds air. */
    async swing(way: number, hits: boolean, power = 1) {
        const s = this.stick
        const { x, y } = s
        await this.clock.tween(110, (k) => {
            s.rotation = way * lerp(0.75, -0.62, k)
            s.position.set(x - way * 90 * this.burro.scale * k, y - 60 * this.burro.scale * k)
        }, easeIn, 0, s)
        if (hits) this.thwack(-way, power)
        else this.hooks.sound('whiff', 0)
        void this.clock.tween(260, (k) => {
            s.rotation = way * lerp(-0.62, -0.2, k)
            s.alpha = 1 - k
        }, easeOut, 60, s).then(() => (s.visible = false))
    }

    private thwack(way: number, power: number) {
        const at = this.burro.at()
        const size = this.burro.scale
        this.hooks.sound('whack', power)
        this.jolt(0.55 + power * 0.35)
        void this.blink(0.28, 160, 0xfff1d0)
        this.burro.hit(way, power)
        this.fxTop.spray({ texture: this.art.get('ring'), count: 1, x: at.x - way * 110 * size, y: at.y, speed: [0, 0], scale: [size, size], grow: 6, life: [0.3, 0.3] })
        this.scraps(at.x - way * 100 * size, at.y, 5 + Math.round(power * 3), size)
        this.candy.burst(at.x, at.y + 60 * size, Math.round(5 + power * 6), 520 * Math.max(0.7, this.scale))
        this.confetti(at.x, at.y, 16, 0.8)
    }

    private scraps(x: number, y: number, count: number, size: number) {
        this.fxTop.spray({ texture: [0, 1, 2, 3].map(i => this.art.get(`scrap-${i}`)), count, x, y, spread: 60 * size, speed: [260 * size + 80, 1250 * size + 160], angle: [-3.3, 0.16], scale: [size * 0.5, size * 1.15], gravity: 1100, drag: 0.6, spin: 8, flip: true, life: [0.9, 1.8] })
    }

    /** Everything he had. */
    async burst(candies: number, slow = true) {
        const at = this.burro.at()
        const size = this.burro.scale
        if (slow && !this.quiet) {
            // One held breath before he goes.
            this.burro.show('panic', 4000)
            this.burro.tremble = 1.3
            await this.clock.wait(260)
        }
        void this.setMultiplier(0)
        this.burro.vanish()
        this.hooks.sound('burst')
        this.jolt(1.4)
        void this.blink(0.9, 340, 0xfff3d8)
        this.scraps(at.x, at.y, 30, size)
        this.fxTop.spray({ texture: this.art.get('ring'), count: 1, x: at.x, y: at.y, speed: [0, 0], scale: [size * 2, size * 2], grow: 9, life: [0.5, 0.5], tint: 0xffe3a0 })
        this.fxTop.spray({ texture: this.art.get('puff'), count: 14, x: at.x, y: at.y, spread: 90 * size, speed: [80, 460], scale: [size, size * 2.4], grow: 2.2, drag: 3.2, life: [0.4, 0.9], alpha: 0.7, tint: 0xfff0dd })
        this.confetti(at.x, at.y, 70, 1.7)
        this.candy.burst(at.x, at.y, candies, 1050 * Math.max(0.62, this.scale))
        for (let i = 1; i <= 3; i++) void this.clock.wait(i * 130).then(() => this.confetti(at.x + rand(-160, 160) * size, at.y, 18, 1.2))
    }

    /** Titles and shows take the burro's eyes off the pointer. */
    hush(on: boolean) {
        this.show = Math.max(0, this.show + (on ? 1 : -1))
        if (on) this.burro.look(null)
    }

    mood(face: BurroFace, ms = 0) {
        if (this.burro.whole) this.burro.show(face, ms)
    }

    destroy() {
        this.dead = true
        this.clock.destroy()
        this.fx.clear()
        this.fxFar.clear()
        this.fxTop.clear()
        this.candy.destroy()
    }
}

/** Widest a prize gets over a cell, px of its digits. */
const CELL_LABEL = 190

// Candy Madness' stage: one full-bleed Pixi scene. The world at the back, Gob in the middle with the board in his mouth, his jar
// and his lollipop, and everything that flies in front. The show (candymadness-show.ts) decides what happens, the stage does it.
import type { Application, Container, Graphics, Sprite, Text } from 'pixi.js'
import { CM_COLS, CM_ROWS, type CandySymbol, type Cell, type MultSpot } from '#shared/games/candymadness'
import { CANDY_HOT, CANDY_JUICE, type CandyArt, candySpot, type GobMood } from './candymadness-art'
import { Gob, GOB_EYE } from './candymadness-gob'
import { CandyDigits, CandyJar } from './candymadness-jar'
import type { CandySound } from './candymadness-synth'
import { CandyWorld } from './candymadness-world'
import { backOut, clamp, Clock, type Ease, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'

/** Units: a cell is 100 high, x 0 the middle of the board, y 0 its top edge. How wide a cell is follows the screen. */
const CELL = 100
export const BOARD = CM_ROWS * CELL
/** A sweet sits a little high in its cell: the strip under it is for the square's number. */
export const cellY = (row: number) => (row + 0.41) * CELL
/** The sweets are rendered 256 px a cell. */
const SWEET = CELL / 256 * 0.87
/** A square's number: its scale, and how far under the sweet's middle. */
const TAG = 0.36
const LABEL = 45
const PROP = CELL / 170
/** The logo, his things: modest next to the board. */
const THINGS = 0.8

export type CandyGrid = CandySymbol[][]
export interface CandyInset { top: number, right: number, bottom: number, left: number }

export interface CandyHooks {
    sound: (name: CandySound, k?: number, pan?: number) => void
    /** Writes × bet as an amount. */
    amount: (multiple: number) => string
}

interface Piece {
    view: Container
    /** Squashes and turns round its own middle. */
    body: Container
    art: Sprite
    symbol: CandySymbol
    phase: number
    /** Googly eyes, once it opened them. */
    eyes: { view: Container, pupils: Sprite[], open: number } | null
}

interface Spot { view: Container, tile: Sprite, tag: Sprite, value: number }

/** The number of a square a group lies on, over its cut-out. */
interface Bonus { tag: Sprite, value: number }

/** Sweets that belong together: a win, or the lollipops. */
export interface Group { cells: readonly Cell[], symbol: CandySymbol }

/** Where a sweet's eyes sit, from its middle: half their distance, y, size. */
const EYES: Record<CandySymbol, [number, number, number]> = { grape: [17, -14, 13], blue: [15, -4, 14], banana: [13, 1, 13], green: [14, -3, 13], orange: [14, -5, 14], red: [16, -9, 14], scatter: [15, -9, 14] }
const key = (col: number, row: number) => col * CM_ROWS + row

/** A tween keyed by something that was destroyed meanwhile (a skipped show) runs out without touching it. */
class StageClock extends Clock {
    override tween(ms: number, step: (k: number) => void, ease?: Ease, delay?: number, key?: object) {
        return super.tween(ms, k => (key as Partial<Container> | undefined)?.destroyed || step(k), ease, delay, key)
    }
}

export class CandyStage {
    readonly clock: Clock = new StageClock()
    readonly gob: Gob
    readonly jar: CandyJar
    readonly world: CandyWorld
    readonly fx: PigFx
    readonly fxTop: PigFx
    /** Over the board, in units. */
    readonly over: Container
    /** Titles and big numbers, in CSS px. */
    readonly top: Container
    readonly pieces: (Piece | null)[] = Array(CM_COLS * CM_ROWS).fill(null)
    readonly spots = new Map<number, Spot>()
    private readonly bonuses = new Map<number, Bonus>()
    width = 1
    height = 1
    scale = 1
    /** The middle of what the console leaves free, CSS px. */
    middle = { x: 0, y: 0 }
    mood: GobMood = 'day'
    /** How wide a cell is now, units. */
    cell = 118

    private readonly root: Container
    private readonly set: Container
    private readonly inside: Container
    private readonly spotLayer: Container
    private readonly groupLayer: Container
    private readonly pane: Sprite
    private readonly lines: Graphics
    private readonly mask: Graphics
    private readonly pieceLayer: Container
    private readonly tagLayer: Container
    private readonly beam: Sprite
    private readonly logo: Sprite
    private readonly lolly: Sprite
    private readonly cookie: { view: Container, number: CandyDigits }
    private readonly note: Text
    private readonly dim: Graphics
    private readonly topBits: Container
    private readonly white: Graphics
    private inset: CandyInset = { top: 0, right: 0, bottom: 0, left: 0 }
    /** He holds his things; else they stand in the corners. */
    private holding = true
    private rushing = false
    private hunting = false
    private shake = 0
    private time = 0
    private peekIn = 1800
    private pointer: { x: number, y: number } | null = null
    private dead = false

    constructor(readonly app: Application, readonly art: CandyArt, readonly hooks: CandyHooks, readonly quiet: boolean) {
        const { P } = art
        const box = (parent: Container) => {
            const c = new P.Container()
            parent.addChild(c)
            return c
        }
        this.root = box(app.stage)
        this.world = new CandyWorld(art, this.clock, quiet)
        this.root.addChild(this.world.view)
        this.set = box(this.root)
        this.gob = new Gob(art, this.clock, quiet)
        const { left, right } = this.gob.arms.view
        this.lolly = new P.Sprite(art.get('lolly'))
        const biscuit = new P.Sprite(art.get('cookie'))
        for (const s of [this.lolly, biscuit]) {
            s.anchor.set(0.5, 1.2 / 3.5)
            s.scale.set(PROP)
        }
        const cookie = new P.Container({ children: [biscuit], visible: false })
        this.cookie = { view: cookie, number: new CandyDigits(art, cookie, 74, 96) }
        const sparks = new P.Container()
        this.fx = new PigFx(P, sparks)
        this.jar = new CandyJar(art, this.clock, this.fx, quiet)
        this.set.addChild(this.lolly, cookie, this.jar.view, left, right, this.gob.back)

        this.inside = box(this.set)
        this.mask = new P.Graphics()
        this.set.addChild(this.mask)
        this.inside.mask = this.mask
        this.pane = new P.Sprite(art.get('pane-day'))
        this.lines = new P.Graphics()
        this.inside.addChild(this.pane, this.lines)
        this.beam = new P.Sprite(art.get('streak'))
        this.beam.anchor.set(0.5, 0)
        this.beam.tint = 0xff8cc4
        this.beam.alpha = 0
        this.inside.addChild(this.beam)
        this.spotLayer = box(this.inside)
        this.tagLayer = box(this.inside)
        this.groupLayer = box(this.inside)
        this.pieceLayer = box(this.inside)
        this.inside.addChild(this.gob.teeth)
        this.set.addChild(this.gob.front)

        this.logo = art.piece('logo', this.set)
        this.note = new P.Text({ text: '', style: { fontFamily: 'Bagel Fat One', fontSize: 25, fill: 0xffffff, padding: 8 } })
        this.note.anchor.set(0.5)
        this.note.resolution = 2
        this.note.position.set(0, BOARD + 33)
        this.set.addChild(this.note)
        this.over = box(this.set)
        this.set.addChild(sparks)
        this.dim = new P.Graphics()
        this.dim.alpha = 0
        this.root.addChild(this.dim)
        this.topBits = box(this.root)
        this.fxTop = new PigFx(P, this.topBits)
        this.top = box(this.root)
        this.white = new P.Graphics()
        this.white.alpha = 0
        this.root.addChild(this.white)
        app.ticker.add(this.tick)
    }

    // --- layout ----------------------------------------------------------------------------------------------

    resize(width: number, height: number, inset: CandyInset) {
        this.width = width
        this.height = height
        this.inset = inset
        this.world.resize(width, height - inset.bottom * 0.6)
        this.dim.clear().rect(-60, -60, width + 120, height + 120).fill(0x25052e)
        this.white.clear().rect(-60, -60, width + 120, height + 120).fill(0xffffff)
        this.layout()
    }

    private layout() {
        const { width, height, inset } = this
        const w = width - inset.left - inset.right
        const h = height - inset.top - inset.bottom
        const wide = w > h * 1.12 && w >= 460
        const low = wide && h < 420
        // His eyes above the board, his lower lip under it. On a phone the logo and the jar need room next to them.
        const head = low ? 1.44 : wide ? 1.7 : 1.95
        const chin = low ? 0.4 : 0.64
        const rows = CM_ROWS + head + chin
        // Cells are wider than high when there is room for it; on a phone his rim runs to the edge of the screen.
        this.cell = wide ? 118 : clamp((w / h * rows - 0.5) / CM_COLS, 0.84, 1.18) * CELL
        const across = CM_COLS * this.cell / CELL
        const s = Math.min(h / rows, w / (across + (wide ? 1.1 : 0.5)))
        const u = s / CELL
        this.scale = u
        const spare = h / s - rows
        const y = inset.top + (head + spare * (wide ? 0.6 : 0.7)) * s
        const x = inset.left + w / 2
        const { x: oldX, y: oldY } = this.middle
        this.middle = { x, y: inset.top + h / 2 }
        // A title that is up stays in the middle.
        for (const title of this.top.children) title.position.set(title.x + x - oldX, title.y + this.middle.y - oldY)
        this.set.scale.set(u)
        this.set.position.set(x, y)
        this.gob.fit(this.cell)
        this.line()

        const side = w / 2 / u
        const rim = CM_COLS / 2 * this.cell + 56
        this.holding = wide && side >= rim + 330
        const things = [this.lolly, this.cookie.view, this.jar.view]
        if (this.holding) {
            things.forEach((t, i) => this.set.setChildIndex(t, i))
            this.jar.view.scale.set(THINGS)
            this.cookie.view.scale.set(THINGS)
            const room = side - rim
            this.logo.scale.set(Math.min(0.5, (room - 60) / 800))
            this.logo.position.set(-rim - room / 2 - 14, -20)
        } else {
            const over = this.set.getChildIndex(this.logo) - 1
            things.forEach(t => this.set.setChildIndex(t, over))
            const free = wide ? side - rim : 0
            const lift = Math.min(1.2, Math.max(0, spare * 0.7)) * CELL
            if (free > 120) {
                const at = rim + free / 2
                this.jar.view.scale.set(Math.min(0.8, free / 260))
                this.cookie.view.scale.set(Math.min(0.8, free / 260))
                this.jar.view.position.set(at, 420)
                this.cookie.view.position.set(-at, 300)
                this.logo.scale.set(Math.min(0.42, (free - 24) / 800))
                this.logo.position.set(-at, 90)
            } else {
                const at = Math.min(285, side - 70)
                this.jar.view.scale.set(0.46)
                this.cookie.view.scale.set(0.62)
                this.jar.view.position.set(at, -62 - lift * 0.4)
                this.cookie.view.position.set(-at, -130 - lift * 0.4)
                // Its stick goes down behind his rim.
                this.set.setChildIndex(this.cookie.view, 0)
                const above = lift > 95
                this.logo.scale.set(above ? 0.5 : 0.27)
                this.logo.position.set(above ? 0 : -at + 22, above ? -head * CELL - lift + 95 : -118 - lift * 0.4)
            }
        }
        this.dress()
        this.fit()
    }

    /** The pane under the sweets, a hair line between its columns, and everything on it back in its place. */
    private line() {
        const half = CM_COLS / 2 * this.cell
        this.mask.clear().roundRect(-half - 8, -8, half * 2 + 16, BOARD + 16, 55).fill(0xffffff)
        this.pane.position.set(-half - 10, -10)
        this.pane.setSize(half * 2 + 20, BOARD + 20)
        this.lines.clear()
        for (let col = 1; col < CM_COLS; col++) this.lines.rect(-half + col * this.cell - 1, -8, 2, BOARD + 16)
        this.lines.fill({ color: 0x8fa3d8, alpha: 0.3 })
        this.pieces.forEach((piece, at) => {
            if (!piece) return
            piece.view.x = this.cellX(Math.floor(at / CM_ROWS))
            piece.art.scale.set(this.sizeOf(piece.symbol))
        })
        for (const [at, spot] of this.spots) this.settle(at, spot)
    }

    /** Narrow columns on a phone get smaller sweets: there is always air between two. */
    private sizeOf(symbol: CandySymbol) {
        return SWEET * (symbol === 'scatter' ? 0.86 : 1) * Math.min(1, this.cell / 94)
    }

    /** The middle of a column. */
    cellX(col: number) {
        return (col - (CM_COLS - 1) / 2) * this.cell
    }

    /** Which of his things are out. */
    private dress() {
        // His left hand only comes up when it has something to show.
        this.lolly.visible = this.holding && this.hunting && !this.rushing
        this.gob.arms.view.left.visible = this.holding && (this.hunting || this.rushing)
        this.gob.arms.view.right.visible = this.holding
        this.cookie.view.visible = this.rushing
        this.logo.visible = this.holding || !this.rushing
    }

    /** Units → CSS px. */
    screen(x: number, y: number) {
        return { x: this.set.x + x * this.scale, y: this.set.y + y * this.scale }
    }

    pan(col: number) {
        return (col - 3) * 0.18
    }

    say(text: string) {
        if (this.note.text === text) return
        this.note.text = text
        this.fit()
        const size = this.note.scale.x
        void this.clock.tween(260, k => this.note.scale.set(size * lerp(1.14, 1, k)), backOut(2), 0, this.note)
    }

    private fit() {
        this.clock.cancel(this.note)
        this.note.scale.set(1)
        this.note.scale.set(Math.min(1, 640 / Math.max(1, this.note.width)))
        this.note.visible = this.height - this.inset.bottom - this.screen(0, BOARD + 40).y > 8
    }

    // --- every frame --------------------------------------------------------------------------------------------

    private readonly tick = (ticker: { deltaMS: number }) => {
        if (this.dead) return
        const ms = Math.min(ticker.deltaMS, 60)
        this.time += ms / 1000
        const t = this.time
        this.clock.tick(ms)
        const pace = Math.min(this.clock.rate, 2)
        this.fx.tick(ms * pace)
        this.fxTop.tick(ms * pace)
        this.world.tick(ms)
        this.gob.tick(ms)
        this.hold(t)
        for (const piece of this.pieces) if (piece) this.live(piece, t, ms)
        if (!this.quiet) this.idle(ms)
        this.shake = Math.max(0, this.shake - ms / 440 * Math.max(0.3, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 1.8 * 12
        this.root.position.set(Math.sin(t * 89) * jolt, Math.cos(t * 71) * jolt)
    }

    /** What he holds moves with his hands. */
    private hold(t: number) {
        if (this.holding) {
            const { left, right } = this.gob.arms.view
            const at = (arm: Container, x: number, y: number) => {
                const [c, s] = [Math.cos(arm.rotation), Math.sin(arm.rotation)]
                return { x: arm.x + x * c - y * s, y: arm.y + x * s + y * c }
            }
            const fist = at(left, -160 * THINGS, -250 * THINGS)
            for (const thing of [this.lolly, this.cookie.view]) {
                thing.position.set(fist.x, fist.y)
                thing.rotation = left.rotation * 1.4 + (this.quiet ? 0 : Math.sin(t * 1.1) * 0.03)
            }
            const palm = at(right, 196 * THINGS, 34 * THINGS)
            this.jar.view.position.set(palm.x, palm.y)
        } else this.cookie.view.rotation = this.quiet ? 0 : Math.sin(t * 1.3) * 0.05
        const glee = this.hunting && !this.quiet ? 0.07 * Math.sin(t * 5) : 0
        this.lolly.scale.set(PROP * THINGS * (1 + glee))
    }

    private live(piece: Piece, t: number, ms: number) {
        const { art, symbol, phase, eyes } = piece
        if (!this.quiet) {
            if (symbol === 'scatter') {
                art.rotation = Math.sin(t * 2.4 + phase) * 0.12
            } else art.rotation = Math.sin(t * 1.3 + phase) * 0.035
        }
        if (!eyes) return
        eyes.open -= ms
        const at = this.pointer ?? { x: 0, y: -100 }
        const dx = at.x - piece.view.x
        const dy = at.y - piece.view.y
        const far = Math.hypot(dx, dy) || 1
        const wild = eyes.open > 90_000
        for (const [i, pupil] of eyes.pupils.entries()) {
            const reach = pupil.scale.x * 30
            pupil.position.set(wild ? Math.sin(t * 31 + i * 2 + phase) * reach : dx / far * reach, wild ? Math.cos(t * 27 + i + phase) * reach : dy / far * reach)
        }
        if (eyes.open <= 0) {
            piece.eyes = null
            void this.clock.tween(140, k => (eyes.view.scale.y = 1 - k), easeIn, 0, eyes.view).then(() => !eyes.view.destroyed && eyes.view.destroy({ children: true }))
        }
    }

    private idle(ms: number) {
        this.peekIn -= ms
        if (this.peekIn < 0) {
            this.peekIn = rand(1600, 4200)
            const awake = this.pieces.filter(p => p && !p.eyes)
            const piece = awake[Math.floor(Math.random() * awake.length)]
            if (piece) this.openEyes(piece, rand(900, 2200))
        }
    }

    /** The pointer, CSS px from the canvas: he and the sweets that are awake look at it. */
    point(x: number, y: number) {
        this.pointer = { x: (x - this.set.x) / this.scale, y: (y - this.set.y) / this.scale }
        this.gob.look(this.pointer.x, this.pointer.y, 1400)
    }

    /** Is this CSS px on his face? */
    onFace(x: number, y: number) {
        const at = { x: (x - this.set.x) / this.scale, y: (y - this.set.y) / this.scale }
        return Math.abs(at.x) < 200 && Math.abs(at.y - GOB_EYE.y) < 95
    }

    // --- light and shake -----------------------------------------------------------------------------------------

    jolt(power: number) {
        this.shake = Math.min(1.6, Math.max(this.shake, power))
    }

    darken(alpha: number, ms = 300) {
        const from = this.dim.alpha
        return this.clock.tween(ms, k => (this.dim.alpha = lerp(from, alpha, k)), easeInOut, 0, this.dim)
    }

    flash(alpha: number, ms: number, tint = 0xffffff) {
        if (this.quiet) alpha *= 0.3
        this.white.tint = tint
        return this.clock.tween(ms, k => (this.white.alpha = alpha * (1 - k)), easeOut, 0, this.white)
    }

    stars(x: number, y: number, count: number, tint: number | number[] = 0xffffff, power = 1) {
        this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? Math.ceil(count / 3) : count, x, y, spread: 18, speed: [110 * power, 420 * power], scale: [0.1, 0.32], drag: 1.6, life: [0.35, 0.75], tint })
    }

    // --- sweets -------------------------------------------------------------------------------------------------------

    private make(symbol: CandySymbol): Piece {
        const { P } = this.art
        const view = new P.Container()
        const body = new P.Container()
        view.addChild(body)
        const art = this.art.piece(symbol, body, this.sizeOf(symbol))
        this.pieceLayer.addChild(view)
        return { view, body, art, symbol, phase: rand(0, 6), eyes: null }
    }

    /** It wakes up; `ms` over 90.000 is a panic that only ends with its owner. */
    private openEyes(piece: Piece, ms: number) {
        if (piece.eyes) {
            piece.eyes.open = Math.max(piece.eyes.open, ms)
            return
        }
        const { P } = this.art
        const [apart, y, r] = EYES[piece.symbol].map(v => v * 0.88 * Math.min(1, this.cell / 94)) as [number, number, number]
        const view = new P.Container()
        const pupils = [-1, 1].map((side) => {
            const eye = new P.Container()
            eye.position.set(side * apart, y)
            this.art.piece('shadow', eye, r / 46)
            this.art.piece('eyeball', eye, r / 104)
            const pupil = this.art.piece('iris-day', eye, r / 104)
            view.addChild(eye)
            return pupil
        })
        piece.body.addChild(view)
        piece.eyes = { view, pupils, open: ms }
        void this.clock.tween(230, k => view.scale.set(1, k), backOut(3), 0, view)
    }

    private lift(at: number) {
        const piece = this.pieces[at]
        this.pieces[at] = null
        if (piece) this.throwAway(piece)
    }

    private throwAway(piece: Piece) {
        for (const thing of [piece.view, piece.body, piece.eyes?.view]) if (thing) this.clock.cancel(thing)
        if (!piece.view.destroyed) piece.view.destroy({ children: true })
    }

    /** Put a board down as it is. */
    rest(grid: CandyGrid, spots: readonly MultSpot[] = []) {
        this.spotlight(null)
        for (let col = 0; col < CM_COLS; col++) {
            for (let row = 0; row < CM_ROWS; row++) {
                const at = key(col, row)
                this.lift(at)
                const piece = this.pieces[at] = this.make(grid[col]![row]!)
                piece.view.position.set(this.cellX(col), cellY(row))
            }
        }
        this.clearSpots()
        for (const spot of spots) this.setSpot(spot, true)
    }

    /** Whatever was going on: a calm Gob by day with this board. */
    async reset(grid: CandyGrid) {
        this.over.removeChildren().forEach(child => child.destroy({ children: true }))
        this.top.removeChildren().forEach(child => child.destroy({ children: true }))
        this.gob.fat = this.gob.dance = 0
        this.rushing = false
        this.dim.alpha = 0
        await this.turn('day', 200)
        this.rest(grid)
        this.layout()
    }

    /** Swallow: what is on the board falls down his throat. */
    async swallow() {
        this.hooks.sound('gulp')
        const old = this.pieces.map((piece, at) => ({ piece, at })).filter(o => o.piece)
        this.pieces.fill(null)
        void this.gob.chomp(260)
        void this.gob.gulp(0.22)
        await Promise.all(old.map(({ piece, at }) => {
            const { view } = piece!
            const row = at % CM_ROWS
            const col = Math.floor(at / CM_ROWS)
            const from = view.y
            const turn = rand(-0.7, 0.7)
            return this.clock.tween(215, (k) => {
                view.y = from + (BOARD + 120 - from) * k * k + (CM_ROWS - row) * 6 * k
                view.x = lerp(this.cellX(col), this.cellX(col) * 0.72, k * k)
                view.rotation = turn * k
            }, linear, Math.abs(col - 3) * 13 + (CM_ROWS - 1 - row) * 11, view).then(() => this.throwAway(piece!))
        }))
    }

    private land(piece: Piece, y: number, from: number, ms: number, delay: number, hit?: () => void) {
        const { view, body } = piece
        view.y = from
        return this.clock.tween(ms, k => (view.y = lerp(from, y, k)), t => t * t, delay, view).then(() => {
            if (view.destroyed) return
            hit?.()
            if (this.quiet) return
            void this.clock.tween(360, (k) => {
                const q = Math.sin(k * Math.PI * 2.4) * (1 - k) ** 1.6 * 0.24
                body.scale.set(1 + q, 1 - q)
                body.y = q * 42
            }, linear, 0, body)
        })
    }

    /** Fill his mouth, column by column. `tease(col)` is how long that column is held back. */
    async deal(grid: CandyGrid, tease: (col: number) => number, landed: (col: number) => void) {
        const jobs: Promise<void>[] = []
        let hold = 0
        for (let col = 0; col < CM_COLS; col++) {
            const extra = tease(col)
            hold += extra
            const wait = col * 44 + hold
            if (extra) void this.clock.wait(wait - extra).then(() => !this.dead && this.shine(col, extra))
            let last: Promise<void> = Promise.resolve()
            for (let row = CM_ROWS - 1; row >= 0; row--) {
                const at = key(col, row)
                const piece = this.pieces[at] = this.make(grid[col]![row]!)
                const up = CM_ROWS - 1 - row
                piece.view.x = this.cellX(col)
                last = this.land(piece, cellY(row), -120 - up * 30, 225, wait + up * 24, () => this.touch(piece, col, row))
            }
            jobs.push(last.then(() => landed(col)))
        }
        await Promise.all(jobs)
        void this.clock.tween(160, k => (this.beam.alpha = Math.min(this.beam.alpha, 1 - k)), easeOut, 0, this.beam)
    }

    /** A column everyone watches. */
    private shine(col: number, ms: number) {
        this.beam.position.set(this.cellX(col), -30)
        this.beam.setSize(this.cell * 1.5, BOARD + 60)
        this.gob.look(this.cellX(col), 240, ms + 300)
        void this.clock.tween(ms, k => (this.beam.alpha = 0.32 + 0.3 * Math.abs(Math.sin(k * Math.PI * 4))), linear, 0, this.beam)
    }

    private touch(piece: Piece, col: number, row: number) {
        if (row === CM_ROWS - 1) {
            this.hooks.sound('drop', col, this.pan(col))
            this.gob.boing(0.35)
            this.fx.spray({ texture: this.art.get('grain'), count: this.quiet ? 0 : 4, x: this.cellX(col), y: BOARD - 8, spread: 26, speed: [60, 200], angle: [-2.8, -0.35], scale: [0.25, 0.6], gravity: 700, spin: 6, life: [0.25, 0.45] })
        }
        if (piece.symbol === 'scatter') {
            void this.clock.tween(620, k => piece.art.scale.set(this.sizeOf('scatter') * lerp(1.7, 1, k)), elastic(2.4, 5), 0, piece.art)
            this.stars(this.cellX(col), cellY(row), 12, CANDY_HOT)
            this.wave(this.cellX(col), cellY(row), 0xff8ad0, 2.2)
            this.pieceLayer.addChild(piece.view)
            this.openEyes(piece, 2600)
        }
    }

    wave(x: number, y: number, tint: number, size: number, ms = 380) {
        const s = this.art.piece('wave', this.over, 0.2)
        s.position.set(x, y)
        s.tint = tint
        void this.clock.tween(ms, (k) => {
            s.scale.set(lerp(0.2, size, k))
            s.alpha = 1 - k
        }, easeOut, 0, s).then(() => s.destroy())
    }

    /** After cells were emptied: what is left drops, new sweets fall in. */
    async drop(grid: CandyGrid) {
        const jobs: Promise<void>[] = []
        for (let col = 0; col < CM_COLS; col++) {
            const kept: Piece[] = []
            for (let row = CM_ROWS - 1; row >= 0; row--) {
                const piece = this.pieces[key(col, row)]
                if (piece) kept.push(piece)
            }
            if (kept.length === CM_ROWS) continue
            let fresh = 0
            for (let i = 0; i < CM_ROWS; i++) {
                const row = CM_ROWS - 1 - i
                const at = key(col, row)
                const y = cellY(row)
                const old = kept[i]
                const piece = this.pieces[at] = old ?? this.make(grid[col]![row]!)
                if (old) {
                    if (old.view.y !== y) jobs.push(this.land(old, y, old.view.y, 110 + Math.abs(y - old.view.y) * 0.4, i * 10))
                } else {
                    piece.view.x = this.cellX(col)
                    const top = fresh === 0
                    jobs.push(this.land(piece, y, -90 - fresh * 62, 235, 40 + col * 14 + fresh * 32, () => {
                        if (top) this.hooks.sound('drop', col, this.pan(col))
                    }))
                    fresh++
                }
            }
        }
        await Promise.all(jobs)
        this.gob.boing(0.5)
    }

    // --- clusters ---------------------------------------------------------------------------------------------------------

    /**
     * Every group of a win lies on a white cut-out with one outline round all of it, and the numbers of its squares on that.
     * `big` pales everything else; null takes it all away.
     */
    spotlight(groups: readonly Group[] | null, big = false) {
        const on = new Set(groups?.flatMap(g => g.cells.map(c => key(c.col, c.row))))
        const pale = (thing: Container, to: number) => {
            const from = thing.alpha
            if (from !== to) void this.clock.tween(110, k => (thing.alpha = lerp(from, to, k)), linear, 0, thing)
        }
        const dim = !!groups && big
        this.pieces.forEach((piece, at) => {
            if (piece) pale(piece.view, !dim || on.has(at) ? 1 : 0.26)
        })
        pale(this.spotLayer, dim ? 0.3 : 1)
        pale(this.tagLayer, dim ? 0.22 : 1)
        this.groupLayer.removeChildren().forEach(child => child.destroy())
        this.bonuses.clear()
        for (const group of groups ?? []) this.outline(group)
    }

    private outline({ cells, symbol }: Group) {
        const on = new Set(cells.map(c => key(c.col, c.row)))
        const g = new this.art.P.Graphics()
        this.groupLayer.addChild(g)
        for (const [grow, color] of [[9, CANDY_JUICE[symbol]], [0, 0xffffff]] as const) {
            const [w, h] = [this.cell / 2 - 7 + grow, CELL / 2 - 6 + grow]
            for (const { col, row } of cells) {
                const [x, y] = [this.cellX(col), (row + 0.5) * CELL]
                g.roundRect(x - w, y - h, w * 2, h * 2, 26 + grow)
                // Grown together with its neighbours, and across the hole four of them would leave.
                const right = on.has(key(col + 1, row)) && col + 1 < CM_COLS
                const under = on.has(key(col, row + 1)) && row + 1 < CM_ROWS
                if (right) g.rect(x, y - h, this.cell, h * 2)
                if (under) g.rect(x - w, y, w * 2, CELL)
                if (right && under && on.has(key(col + 1, row + 1))) g.rect(x, y, this.cell, CELL)
            }
            g.fill(color)
        }
        const mid = this.centre(cells)
        g.pivot.set(mid.x, mid.y)
        g.position.set(mid.x, mid.y)
        void this.clock.tween(240, k => g.scale.set(lerp(0.9, 1, k)), backOut(2.4), 0, g)
        for (const { col, row } of cells) {
            const spot = this.spots.get(key(col, row))
            if (!spot) continue
            const { color, alpha } = candySpot(spot.value)
            g.roundRect(this.cellX(col) - this.cell / 2 + 9, row * CELL + 8, this.cell - 18, CELL - 16, 22).fill({ color, alpha })
            const tag = this.art.piece(`tag-${spot.value}`, this.groupLayer, TAG)
            tag.position.set(this.cellX(col), cellY(row) + LABEL)
            this.bonuses.set(key(col, row), { tag, value: spot.value })
        }
    }

    centre(cells: readonly Cell[]) {
        return {
            x: cells.reduce((sum, c) => sum + this.cellX(c.col), 0) / cells.length,
            y: cells.reduce((sum, c) => sum + cellY(c.row), 0) / cells.length
        }
    }

    /** Where the pays of groups that win together go: over each, or under one that reaches the top, clear of one another. */
    payAt(groups: readonly Group[]) {
        const taken: { x: number, y: number }[] = []
        for (const { cells } of groups) {
            const high = Math.min(...cells.map(c => c.row))
            const low = Math.max(...cells.map(c => c.row))
            const { x } = this.centre(cells)
            let y = high > 0 ? high * CELL - 32 : low < CM_ROWS - 1 ? (low + 1) * CELL + 34 : cellY(high)
            for (let i = 0; i < 8 && taken.some(t => Math.abs(t.x - x) < 230 && Math.abs(t.y - y) < 74); i++) y += y > BOARD - 110 ? -400 : 76
            taken.push({ x, y })
        }
        return taken
    }

    /**
     * What a group pays. On squares with a number those fly to it one by one, add up there, and multiply it. Resolves when
     * it is up; it floats off by itself.
     */
    async pay({ cells }: Group, at: { x: number, y: number }, text: { base: string, total: string }, size: number, quick: boolean, hit: (i: number) => void) {
        const digits = new CandyDigits(this.art, this.over, size)
        const { view } = digits
        const write = (value: string) => {
            digits.set(value)
            const edge = Math.max(0, CM_COLS / 2 * this.cell - digits.width / 2)
            view.position.set(clamp(at.x, -edge, edge), clamp(at.y, 34, BOARD - 34))
        }
        const bonuses = cells.flatMap(c => this.bonuses.get(key(c.col, c.row)) ?? [])
        write(text.base)
        await this.clock.tween(quick ? 150 : 230, k => view.scale.set(k), backOut(2.6), 0, view)
        if (bonuses.length) {
            const gap = Math.min(quick ? 45 : 85, 500 / bonuses.length)
            let sum = 0
            await Promise.all(bonuses.map(async ({ tag, value }, i) => {
                this.over.addChild(tag)
                const from = { x: tag.x, y: tag.y }
                await this.clock.tween(quick ? 170 : 260, (k) => {
                    tag.position.set(lerp(from.x, view.x, k), lerp(from.y, view.y, k) - Math.sin(k * Math.PI) * 34)
                    tag.scale.set(TAG * lerp(1, 1.8, Math.sin(k * Math.PI * 0.75)))
                }, easeIn, i * gap, tag)
                if (tag.destroyed || view.destroyed) return
                tag.destroy()
                sum += value
                write(`${text.base}×${sum}`)
                hit(i)
                void this.clock.tween(200, k => view.scale.set(lerp(1.22, 1, k)), backOut(2), 0, view)
            }))
            await this.clock.wait(quick ? 100 : 210)
            if (view.destroyed) return
            write(text.total)
            void this.clock.tween(420, k => view.scale.set(lerp(1.55, 1.12, k)), elastic(2, 5), 0, view)
        }
        void this.clock.wait(quick ? 330 : 560).then(() => {
            const from = view.y
            return this.clock.tween(240, (k) => {
                view.alpha = 1 - k
                view.y = from - 46 * k
            }, easeIn, 0, view)
        }).then(() => !view.destroyed && view.destroy({ children: true }))
    }

    /** The group wakes up: it jumps and sees what is coming. */
    cheer(cells: readonly Cell[]) {
        for (const [i, { col, row }] of cells.entries()) {
            const piece = this.pieces[key(col, row)]
            if (!piece) continue
            this.openEyes(piece, 1e6)
            void this.clock.tween(420, (k) => {
                piece.body.scale.set(1 + 0.16 * Math.sin(k * Math.PI), 1 + 0.12 * Math.sin(k * Math.PI))
                piece.body.rotation = Math.sin(k * Math.PI * 5) * 0.13 * (1 - k)
                piece.body.y = -10 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k)
            }, linear, i * 9, piece.body)
        }
    }

    /** Gone, with juice on the walls. `done` runs when the last one burst. */
    async pop(cells: readonly Cell[], chain: number, burst: (cell: Cell, i: number) => void) {
        const cx = cells.reduce((sum, c) => sum + c.col, 0) / cells.length
        const cy = cells.reduce((sum, c) => sum + c.row, 0) / cells.length
        const order = [...cells].sort((a, b) => Math.hypot(a.col - cx, a.row - cy) - Math.hypot(b.col - cx, b.row - cy))
        const gap = Math.min(24, 300 / cells.length)
        void this.gob.chomp(250)
        await Promise.all(order.map(async (cell, i) => {
            const at = key(cell.col, cell.row)
            const piece = this.pieces[at]
            if (!piece) return
            this.pieces[at] = null
            await this.clock.tween(95, (k) => {
                piece.body.scale.set(1 + 0.42 * k, 1 + 0.42 * k)
            }, easeOut, i * gap, piece.body)
            const { symbol } = piece
            this.throwAway(piece)
            if (this.dead) return
            this.splash(symbol, this.cellX(cell.col), cellY(cell.row), chain)
            burst(cell, i)
        }))
    }

    private splash(symbol: CandySymbol, x: number, y: number, chain: number) {
        const { art } = this
        const tint = CANDY_JUICE[symbol]
        const power = 1 + Math.min(chain, 8) * 0.09
        const splat = art.piece(`splat-${Math.random() < 0.5 ? 0 : 1}`, this.spotLayer, 0.2)
        splat.position.set(x, y)
        splat.rotation = rand(0, 6)
        splat.tint = tint
        const to = rand(0.62, 0.8) * power
        void this.clock.tween(460, (k) => {
            splat.scale.set(to * Math.min(1, 0.45 + k * 2.4))
            splat.alpha = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7
        }, linear, 0, splat).then(() => splat.destroy())
        const few = this.quiet ? 0.35 : 1
        this.fx.spray({ texture: [0, 1, 2].map(n => art.get(`bit-${symbol}-${n}`)), count: Math.ceil(6 * few), x, y, spread: 18, speed: [190 * power, 560 * power], scale: [0.24, 0.62], gravity: 1500, spin: 12, life: [0.45, 0.85] })
        this.fx.spray({ texture: art.get('grain'), count: Math.ceil(5 * few), x, y, spread: 22, speed: [120, 420], scale: [0.3, 0.8], gravity: 900, spin: 9, life: [0.35, 0.7], tint: [0xffffff, tint] })
            }

    // --- multiplier spots -------------------------------------------------------------------------------------------------------

    /** A square doubles (or starts at ×2). `still` puts it there without a show. */
    setSpot({ col, row, value }: MultSpot, still = false) {
        const { P } = this.art
        const at = key(col, row)
        let spot = this.spots.get(at)
        if (spot?.value === value) return
        const fresh = !spot
        if (!spot) {
            const view = new P.Container()
            this.spotLayer.addChild(view)
            spot = { view, tile: this.art.piece('square', view), tag: this.art.piece(`tag-${value}`, this.tagLayer), value }
            this.spots.set(at, spot)
        }
        const { view, tile, tag } = spot
        spot.value = value
        const { color, alpha } = candySpot(value)
        tile.tint = color
        tile.alpha = alpha
        tag.texture = this.art.get(`tag-${value}`)
        this.clock.cancel(tag)
        this.clock.cancel(view)
        this.settle(at, spot)
        if (still) return
        const [x, y] = [this.cellX(col), cellY(row)]
        void this.clock.tween(fresh ? 260 : 340, k => view.scale.set(lerp(fresh ? 0.4 : 1.16, 1, k)), fresh ? backOut(2) : elastic(2, 6), 0, view)
        // The number is big while its square is empty, then goes to its place under the next sweet.
        const level = Math.log2(value)
        void this.clock.tween(520, (k) => {
            const away = easeInOut(clamp((k - 0.62) / 0.38, 0, 1))
            tag.position.set(x, lerp(y, y + LABEL, away))
            tag.scale.set(TAG * lerp((1.55 + level * 0.03) * backOut(3)(Math.min(1, k * 3.4)), 1, away))
        }, linear, 0, tag)
    }

    /** A square and its number, at rest. */
    private settle(at: number, { view, tile, tag }: Spot) {
        const [x, row] = [this.cellX(Math.floor(at / CM_ROWS)), at % CM_ROWS]
        view.position.set(x, (row + 0.5) * CELL)
        view.scale.set(1)
        tile.setSize(this.cell, CELL)
        tag.position.set(x, cellY(row) + LABEL)
        tag.scale.set(TAG)
    }

    clearSpots() {
        for (const [at, spot] of this.spots) {
            this.clock.cancel(spot.view)
            this.clock.cancel(spot.tag)
            spot.view.destroy({ children: true })
            spot.tag.destroy()
            this.spots.delete(at)
        }
    }

    /** The spots melt away. */
    async melt() {
        const old = [...this.spots.values()]
        this.spots.clear()
        await Promise.all(old.map((spot, i) => this.clock.tween(180, (k) => {
            spot.view.scale.set(1 - k)
            spot.tag.alpha = 1 - k
        }, easeIn, i * Math.min(8, 160 / old.length), spot.view).then(() => {
            this.clock.cancel(spot.tag)
            spot.view.destroy({ children: true })
            spot.tag.destroy()
        })))
    }

    /** A drop of juice flies to the jar. */
    async send(from: { x: number, y: number }, tint: number, delay: number, ms: number, hit?: () => void) {
        const s = this.art.piece('soft', this.over, 0.8)
        const core = this.art.piece('spark', s, 0.8)
        s.tint = tint
        core.tint = 0xffffff
        s.position.set(from.x, from.y)
        s.visible = false
        const bend = rand(-140, 60)
        await this.clock.tween(ms, (k) => {
            const to = this.jar.mouth
            s.visible = true
            s.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * (130 - bend))
            s.scale.set(0.8 + 0.3 * Math.sin(k * Math.PI))
        }, t => t * t * (3 - 2 * t), delay, s)
        s.destroy({ children: true })
        hit?.()
    }

    // --- words and numbers ----------------------------------------------------------------------------------------------------------

    /** What a chain makes him shout. */
    async word(name: string, size: number) {
        const s = this.art.piece(`t-${name}`, this.over)
        const k0 = Math.min(size / s.texture.orig.width, 1.4)
        const tilt = rand(-0.12, 0.12)
        s.position.set(rand(-40, 40), rand(150, 260))
        this.jolt(0.35)
        this.stars(s.x, s.y, 14, CANDY_HOT, 1.4)
        await this.clock.tween(420, (k) => {
            s.scale.set(k0 * lerp(0.2, 1, k))
            s.rotation = lerp(tilt * 5, tilt, k)
        }, elastic(1.8, 5), 0, s)
        await this.clock.wait(260)
        await this.clock.tween(200, (k) => {
            s.alpha = 1 - k
            s.scale.set(k0 * (1 + 0.4 * k))
        }, easeIn, 0, s)
        s.destroy()
    }

    // --- the sugar rush ----------------------------------------------------------------------------------------------------------------

    /** Free spins left on the biscuit. */
    setSpins(left: number) {
        const { number } = this.cookie
        number.set(String(left))
        void this.clock.tween(480, k => number.view.scale.set(lerp(1.7, 1, k)), elastic(2, 5), 0, number)
    }

    /** The biscuit comes out, or goes. */
    async bakeCookie(on: boolean) {
        const { view } = this.cookie
        if (on) {
            this.rushing = true
            this.layout()
        }
        const size = view.scale.x
        await this.clock.tween(on ? 520 : 200, k => view.scale.set(size * (on ? k : 1 - k)), on ? elastic(2, 5) : easeIn, 0, view)
        if (!on) this.rushing = false
        this.layout()
    }

    /** The other world opens out of his mouth, and its flavour runs through him. */
    async turn(mood: GobMood, ms: number) {
        if (mood === 'rush') await this.art.rush()
        if (this.dead) return
        this.mood = mood
        const at = this.screen(0, BOARD / 2)
        void this.clock.wait(ms * 0.4).then(() => !this.dead && (this.pane.texture = this.art.get(`pane-${mood}`)))
        await Promise.all([this.world.turn(mood, at.x, at.y, ms), this.gob.flavour(mood, ms * 0.7)])
    }

    /** A lollipop leaves the board and goes into one of his eyes. */
    async feedEye(cell: Cell, eye: number, delay: number) {
        const at = key(cell.col, cell.row)
        const piece = this.pieces[at]
        if (!piece) return
        await this.clock.wait(delay)
        if (piece.view.destroyed) return
        this.pieces[at] = null
        const from = { x: piece.view.x, y: piece.view.y }
        this.over.addChild(piece.view)
        const to = { x: GOB_EYE.x * eye, y: eye ? GOB_EYE.y : BOARD * 0.45 }
        this.hooks.sound('whoosh', 0, eye * 0.4)
        await this.clock.tween(560, (k) => {
            piece.view.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 200)
            piece.view.rotation = k * 9
            piece.view.scale.set(lerp(1.35, eye ? 1.7 : 2.4, k))
        }, easeInOut, 0, piece.view)
        this.throwAway(piece)
        this.wave(to.x, to.y, 0xff8ad0, 3.4, 460)
        this.stars(to.x, to.y, 22, CANDY_HOT, 1.5)
        this.jolt(0.6)
        this.gob.boing(1.3)
    }

    /** Hunting for lollipops: he waves his own about. */
    hunt(on: boolean) {
        this.hunting = on
        this.dress()
        if (on) this.gob.feel('greedy', 1300)
    }

    /** The party is over: nothing that looks like a sweet falls over the next board. */
    async sweep() {
        await this.clock.tween(260, k => (this.topBits.alpha = 1 - k), linear, 0, this.topBits)
        this.fxTop.clear()
        this.topBits.alpha = 1
    }

    /** Sweets rain down, or shoot up from behind him. */
    rain(count: number, power = 1) {
        const n = this.quiet ? Math.ceil(count / 5) : count
        const s = Math.max(0.6, this.scale)
        const sweets = ['grape', 'blue', 'banana', 'green', 'orange', 'red'].map(name => this.art.get(name))
        this.fxTop.spray({ texture: sweets, count: n, x: this.middle.x, y: this.height - this.inset.bottom + 40, spread: this.width * 0.3, speed: [1000 * s * power, 1850 * s * power], angle: [-2.05, -1.1], scale: [0.15 * s, 0.34 * s], gravity: 1900 * s, spin: 5, life: [1.5, 2.3], stagger: 1 })
        this.fxTop.spray({ texture: this.art.get('sprinkle'), count: n, x: this.middle.x, y: this.height - this.inset.bottom, spread: this.width * 0.3, speed: [800 * s, 1800 * s], angle: [-2.3, -0.84], scale: [0.4 * s, 0.9 * s], gravity: 1300 * s, spin: 12, life: [1.1, 2], stagger: 1, tint: CANDY_HOT })
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
    }
}

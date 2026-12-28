// Candy Madness' stage: one full-bleed Pixi scene. The world at the back, Gob in the middle with the board in his mouth, his jar
// and his lollipop, and everything that flies in front. The show (candymadness-show.ts) decides what happens, the stage does it.
import type { Application, Container, Graphics, Sprite, Text } from 'pixi.js'
import { CM_COLS, CM_ROWS, type CandySymbol, type Cell, type MultSpot } from '#shared/games/candymadness'
import { CANDY_HOT, CANDY_JUICE, CANDY_SPOT, type CandyArt, type GobMood } from './candymadness-art'
import { Gob, GOB_EYE } from './candymadness-gob'
import { CandyDigits, CandyJar } from './candymadness-jar'
import type { CandySound } from './candymadness-synth'
import { CandyWorld } from './candymadness-world'
import { backOut, clamp, Clock, type Ease, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'

/** Units: a cell is 100 × 100, x 0 the middle of the board, y 0 its top edge. */
const CELL = 100
export const BOARD = CM_ROWS * CELL
export const cellX = (col: number) => (col - (CM_COLS - 1) / 2) * CELL
export const cellY = (row: number) => (row + 0.5) * CELL
/** Render px a cell of the sweets, and of the spots. */
const SWEET = CELL / 176
const SPOT = CELL / 150
const PROP = CELL / 116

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

interface Spot { view: Container, tile: Sprite, glow: Sprite, tag: Sprite, value: number, phase: number }

/** Where a sweet's eyes sit, from its middle: half their distance, y, size. */
const EYES: Record<CandySymbol, [number, number, number]> = { grape: [11, -32, 11], blue: [13, -1, 13], banana: [13, 10, 12], green: [15, -27, 12], orange: [12, 8, 12], red: [15, -5, 13], scatter: [16, -18, 14] }
const sizeOf = (symbol: CandySymbol) => SWEET * (symbol === 'scatter' ? 0.88 : 1)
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
    width = 1
    height = 1
    scale = 1
    /** The middle of what the console leaves free, CSS px. */
    middle = { x: 0, y: 0 }
    mood: GobMood = 'day'

    private readonly root: Container
    private readonly set: Container
    private readonly inside: Container
    private readonly spotLayer: Container
    private readonly glowLayer: Container
    private readonly pieceLayer: Container
    private readonly tagLayer: Container
    private readonly beam: Sprite
    private readonly logo: Sprite
    private readonly lolly: Sprite
    private readonly cookie: { view: Container, number: CandyDigits }
    private readonly note: Text
    private readonly dim: Graphics
    private readonly white: Graphics
    private inset: CandyInset = { top: 0, right: 0, bottom: 0, left: 0 }
    /** He holds his things; else they stand in the corners. */
    private holding = true
    private rushing = false
    private hunting = false
    private shake = 0
    private time = 0
    private peekIn = 1800
    private sparkIn = 0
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
        this.cookie = { view: cookie, number: new CandyDigits(art, cookie, 82, 118) }
        const sparks = new P.Container()
        this.fx = new PigFx(P, sparks)
        this.jar = new CandyJar(art, this.clock, this.fx, quiet)
        this.set.addChild(this.lolly, cookie, this.jar.view, left, right, this.gob.back)

        this.inside = box(this.set)
        const mask = new P.Graphics().roundRect(-377, -36, 754, 774, 78).fill(0xffffff)
        this.set.addChild(mask)
        this.inside.mask = mask
        this.beam = new P.Sprite(art.get('streak'))
        this.beam.anchor.set(0.5, 0)
        this.beam.tint = 0xffd9f4
        this.beam.blendMode = 'add'
        this.beam.alpha = 0
        this.inside.addChild(this.beam)
        this.spotLayer = box(this.inside)
        this.glowLayer = box(this.inside)
        this.pieceLayer = box(this.inside)
        this.tagLayer = box(this.inside)
        this.inside.addChild(this.gob.teeth)
        this.set.addChild(this.gob.front)

        this.logo = art.piece('logo', this.set)
        this.note = new P.Text({ text: '', style: { fontFamily: 'Bagel Fat One', fontSize: 27, fill: 0xffffff, stroke: { color: 0x7a0a4a, width: 7, join: 'round' }, padding: 8 } })
        this.note.anchor.set(0.5)
        this.note.resolution = 2
        this.note.position.set(0, BOARD + 60)
        this.set.addChild(this.note)
        this.over = box(this.set)
        this.set.addChild(sparks)
        this.dim = new P.Graphics()
        this.dim.alpha = 0
        this.root.addChild(this.dim)
        this.fxTop = new PigFx(P, box(this.root))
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
        // Head above the board, chin under it.
        const head = low ? 1.86 : 2.62
        const chin = low ? 0.36 : 0.86
        const s = wide ? Math.min(h / (CM_ROWS + head + chin), w / 9) : Math.min(w / 7.42, h / (CM_ROWS + head + chin))
        const u = s / CELL
        this.scale = u
        const spare = h / s - (CM_ROWS + head + chin)
        const y = inset.top + (head + spare * (wide ? 0.6 : 0.72)) * s
        const x = inset.left + w / 2
        const { x: oldX, y: oldY } = this.middle
        this.middle = { x, y: inset.top + h / 2 }
        // A title that is up stays in the middle.
        for (const title of this.top.children) title.position.set(title.x + x - oldX, title.y + this.middle.y - oldY)
        this.set.scale.set(u)
        this.set.position.set(x, y)

        const side = w / 2 / u
        this.holding = wide && side >= 772
        const { left, right } = this.gob.arms.view
        left.visible = right.visible = this.holding
        // In his hands they go behind him; in the corners before him.
        const things = [this.lolly, this.cookie.view, this.jar.view]
        if (this.holding) {
            things.forEach((t, i) => this.set.setChildIndex(t, i))
            this.jar.view.scale.set(1)
            this.lolly.scale.set(PROP)
            this.cookie.view.scale.set(1)
            const room = side - 505
            this.logo.scale.set(Math.min(0.62, (room - 30) / 800))
            this.logo.position.set(-505 - room / 2 - 6, -head * CELL + 118)
        } else {
            const over = this.set.getChildIndex(this.logo) - 1
            things.forEach(t => this.set.setChildIndex(t, over))
            const free = wide ? side - 480 : 0
            const beside = free > 130
            this.jar.view.scale.set(beside ? 0.82 : 0.6)
            this.cookie.view.scale.set(beside ? 0.8 : 0.62)
            const lift = Math.min(1.2, Math.max(0, spare * 0.72)) * CELL
            if (beside) {
                const at = Math.min(480 + free / 2, 640)
                this.jar.view.position.set(at, low ? 330 : 430)
                this.cookie.view.position.set(-at, 250)
                this.logo.scale.set(Math.min(0.42, (free - 16) / 800))
                this.logo.position.set(-Math.min(480 + free / 2, 700), low ? 40 : 60)
            } else {
                this.jar.view.position.set(282, -72 - lift * 0.4)
                this.cookie.view.position.set(-282, -178 - lift * 0.4)
                // Above him when there is room, else in the corner he leaves.
                const above = lift > 95
                this.logo.scale.set(above ? 0.55 : 0.33)
                this.logo.position.set(above ? 0 : -246, above ? -head * CELL - lift + 105 : -head * CELL + 78 - lift * 0.5)
            }
        }
        this.dress()
        this.fit()
    }

    /** Which of his things are out. */
    private dress() {
        this.lolly.visible = this.holding && !this.rushing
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
        for (const spot of this.spots.values()) {
            const hot = Math.max(0, Math.log2(spot.value) - 3) / 8
            spot.glow.alpha = hot ? (0.2 + hot * 0.65) * (this.quiet ? 0.8 : 0.75 + 0.25 * Math.sin(t * (3 + hot * 6) + spot.phase)) : 0
        }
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
            const fist = at(left, -160, -262)
            for (const thing of [this.lolly, this.cookie.view]) {
                thing.position.set(fist.x, fist.y)
                thing.rotation = left.rotation * 1.4 + (this.quiet ? 0 : Math.sin(t * 1.1) * 0.03)
            }
            const palm = at(right, 196, 34)
            this.jar.view.position.set(palm.x, palm.y)
        } else this.cookie.view.rotation = this.quiet ? 0 : Math.sin(t * 1.3) * 0.05
        const glee = this.hunting && !this.quiet ? 0.07 * Math.sin(t * 5) : 0
        this.lolly.scale.set(PROP * (this.hunting ? 1.1 : 1) * (1 + glee))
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
            this.peekIn = rand(900, 2600)
            const awake = this.pieces.filter(p => p && !p.eyes)
            const piece = awake[Math.floor(Math.random() * awake.length)]
            if (piece) this.openEyes(piece, rand(900, 2200))
        }
        this.sparkIn -= ms
        if (this.sparkIn < 0) {
            this.sparkIn = 170
            const hot = [...this.spots.entries()].filter(([, s]) => s.value >= 128)
            const pick = hot[Math.floor(Math.random() * hot.length)]
            if (pick) {
                const [at, spot] = pick
                this.fx.spray({ texture: this.art.get('spark'), count: 1, x: cellX(Math.floor(at / CM_ROWS)), y: cellY(at % CM_ROWS), spread: 46, speed: [10, 60], angle: [-2.2, -0.9], scale: [0.12, 0.34], life: [0.4, 0.8], add: true, tint: CANDY_SPOT[spot.value] })
            } else if (Math.random() < 0.3) {
                const at = { x: rand(-this.width / 2, this.width / 2) / this.scale, y: rand(-200, BOARD) }
                this.fx.spray({ texture: this.art.get('grain'), count: 1, x: at.x, y: at.y, speed: [8, 26], angle: [1.1, 2.1], scale: [0.25, 0.6], life: [2.5, 5], alpha: 0.7, spin: 2, tint: this.mood === 'day' ? 0xffffff : 0xffb8f0 })
            }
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
        return Math.abs(at.x) < 330 && Math.abs(at.y - GOB_EYE.y) < 110
    }

    // --- light and shake -----------------------------------------------------------------------------------------

    jolt(power: number) {
        this.shake = Math.min(1.6, Math.max(this.shake, power))
        this.world.thump(power * 0.7)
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
        this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? Math.ceil(count / 3) : count, x, y, spread: 18, speed: [110 * power, 420 * power], scale: [0.1, 0.32], drag: 1.6, life: [0.35, 0.75], add: true, tint })
    }

    // --- sweets -------------------------------------------------------------------------------------------------------

    private make(symbol: CandySymbol): Piece {
        const { P } = this.art
        const view = new P.Container()
        const body = new P.Container()
        view.addChild(body)
        const art = this.art.piece(symbol, body, sizeOf(symbol))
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
        const [apart, y, r] = EYES[piece.symbol]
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
                piece.view.position.set(cellX(col), cellY(row))
            }
        }
        this.clearSpots()
        for (const spot of spots) this.setSpot(spot, true)
    }

    /** Whatever was going on: a calm Gob by day with this board. */
    async reset(grid: CandyGrid) {
        this.over.removeChildren().forEach(child => child.destroy({ children: true }))
        this.top.removeChildren().forEach(child => child.destroy({ children: true }))
        this.gob.fat = this.gob.dance = this.world.heat = 0
        this.rushing = false
        this.dim.alpha = 0
        await this.turn('day', 200)
        this.rest(grid)
        this.layout()
    }

    /** The first drop comes back up, with the lollipops that started it all. */
    async show(grid: CandyGrid) {
        await Promise.all([this.swallow(), this.melt()])
        await this.deal(grid, () => 0, () => {})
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
                view.x = lerp(cellX(col), cellX(col) * 0.72, k * k)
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
                piece.view.x = cellX(col)
                last = this.land(piece, cellY(row), -120 - up * 30, 225, wait + up * 24, () => this.touch(piece, col, row))
            }
            jobs.push(last.then(() => landed(col)))
        }
        await Promise.all(jobs)
        void this.clock.tween(160, k => (this.beam.alpha = Math.min(this.beam.alpha, 1 - k)), easeOut, 0, this.beam)
    }

    /** A column everyone watches. */
    private shine(col: number, ms: number) {
        this.beam.position.set(cellX(col), -30)
        this.beam.setSize(210, BOARD + 60)
        this.gob.look(cellX(col), 240, ms + 300)
        void this.clock.tween(ms, k => (this.beam.alpha = 0.32 + 0.3 * Math.abs(Math.sin(k * Math.PI * 4))), linear, 0, this.beam)
    }

    private touch(piece: Piece, col: number, row: number) {
        if (row === CM_ROWS - 1) {
            this.hooks.sound('drop', col, this.pan(col))
            this.gob.boing(0.35)
            this.fx.spray({ texture: this.art.get('grain'), count: this.quiet ? 0 : 4, x: cellX(col), y: BOARD - 8, spread: 26, speed: [60, 200], angle: [-2.8, -0.35], scale: [0.25, 0.6], gravity: 700, spin: 6, life: [0.25, 0.45] })
        }
        if (piece.symbol === 'scatter') {
            void this.clock.tween(620, k => piece.art.scale.set(sizeOf('scatter') * lerp(1.7, 1, k)), elastic(2.4, 5), 0, piece.art)
            this.stars(cellX(col), cellY(row), 12, CANDY_HOT)
            this.wave(cellX(col), cellY(row), 0xff8ad0, 2.2)
            this.pieceLayer.addChild(piece.view)
            this.openEyes(piece, 2600)
        }
    }

    wave(x: number, y: number, tint: number, size: number, ms = 380) {
        const s = this.art.piece('wave', this.over, 0.2)
        s.position.set(x, y)
        s.tint = tint
        s.blendMode = 'add'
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
                    piece.view.x = cellX(col)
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

    /** The winners show off; the rest steps back. */
    spotlight(cells: readonly Cell[] | null) {
        const on = cells && new Set(cells.map(c => key(c.col, c.row)))
        this.pieces.forEach((piece, at) => {
            if (piece) piece.view.alpha = !on || on.has(at) ? 1 : 0.4
        })
        for (const child of this.glowLayer.removeChildren()) child.destroy()
    }

    /** A cluster wakes up: it glows, jumps and sees what is coming. */
    cheer(symbol: CandySymbol, cells: readonly Cell[], delay = 0) {
        for (const [i, { col, row }] of cells.entries()) {
            const piece = this.pieces[key(col, row)]
            if (!piece) continue
            const glow = this.art.piece('soft', this.glowLayer, 1.7)
            glow.position.set(cellX(col), cellY(row))
            glow.tint = CANDY_JUICE[symbol]
            glow.blendMode = 'add'
            glow.alpha = 0
            this.openEyes(piece, 1e6)
            void this.clock.tween(420, (k) => {
                if (!glow.destroyed) glow.alpha = Math.min(1, k * 3) * 0.75
                piece.body.scale.set(1 + 0.24 * Math.sin(k * Math.PI), 1 + 0.18 * Math.sin(k * Math.PI))
                piece.body.rotation = Math.sin(k * Math.PI * 5) * 0.13 * (1 - k)
                piece.body.y = -16 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k)
            }, linear, delay + i * 9, piece.body)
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
            this.splash(symbol, cellX(cell.col), cellY(cell.row), chain)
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
        this.fx.spray({ texture: [0, 1, 2].map(n => art.get(`bit-${symbol}-${n}`)), count: Math.ceil(6 * few), x, y, spread: 18, speed: [190 * power, 560 * power], scale: [0.35, 0.95], gravity: 1500, spin: 12, life: [0.45, 0.85] })
        this.fx.spray({ texture: art.get('grain'), count: Math.ceil(5 * few), x, y, spread: 22, speed: [120, 420], scale: [0.3, 0.8], gravity: 900, spin: 9, life: [0.35, 0.7], tint: [0xffffff, tint] })
        this.fx.spray({ texture: art.get('soft'), count: 1, x, y, speed: [0, 0], scale: [1.5, 1.7], grow: 0.4, life: [0.18, 0.22], add: true, tint })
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
            view.position.set(cellX(col), cellY(row))
            this.spotLayer.addChild(view)
            const glow = this.art.piece('soft', view, 1.6)
            glow.blendMode = 'add'
            const tile = this.art.piece(`tile-${value}`, view, SPOT)
            const tag = this.art.piece(`tag-${value}`, this.tagLayer, SPOT)
            spot = { view, tile, glow, tag, value, phase: rand(0, 6) }
            this.spots.set(at, spot)
        }
        const { view, tile, tag } = spot
        spot.value = value
        spot.glow.tint = CANDY_SPOT[value]!
        tile.texture = this.art.get(`tile-${value}`)
        tag.texture = this.art.get(`tag-${value}`)
        const [x, y] = [cellX(col), cellY(row)]
        const small = Math.min(0.84, 84 / tag.texture.trim!.width * 1.5)
        const rested = () => {
            tag.position.set(x, y + 35)
            tag.scale.set(SPOT * small)
        }
        if (still) {
            this.clock.cancel(tag)
            this.clock.cancel(view)
            view.scale.set(1)
            return rested()
        }
        const level = Math.log2(value)
        void this.clock.tween(fresh ? 300 : 380, k => view.scale.set(lerp(fresh ? 0.2 : 1.28, 1, k)), fresh ? backOut(2.6) : elastic(2, 5), 0, view)
        // The number is big while the square is empty, then steps aside for the next sweet.
        const big = 1.05 + Math.min(level, 9) * 0.05
        void this.clock.tween(520, (k) => {
            const grow = Math.min(1, k * 3.4)
            const away = easeInOut(clamp((k - 0.62) / 0.38, 0, 1))
            const pop = backOut(3)(grow)
            tag.position.set(x, lerp(y, y + 35, away))
            tag.scale.set(SPOT * lerp(big * pop, small, away))
        }, linear, 0, tag).then(() => !tag.destroyed && this.spots.get(at)?.tag === tag && rested())
        if (level >= 4) {
            this.wave(x, y, CANDY_SPOT[value]!, 0.9 + level * 0.12, 420)
            this.stars(x, y, 2 + level, CANDY_SPOT[value], 0.8 + level * 0.05)
        }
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

    /** A drop of light from a cell to the jar. */
    async send(cell: Cell, tint: number, delay: number, ms: number, hit?: () => void) {
        const from = { x: cellX(cell.col), y: cellY(cell.row) }
        const s = this.art.piece('soft', this.over, 0.42)
        const core = this.art.piece('spark', s, 0.8)
        s.tint = tint
        core.tint = 0xffffff
        s.blendMode = core.blendMode = 'add'
        s.position.set(from.x, from.y)
        s.visible = false
        const bend = rand(-140, 60)
        await this.clock.tween(ms, (k) => {
            const to = this.jar.mouth
            s.visible = true
            s.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * (130 - bend))
            s.scale.set(0.42 + 0.25 * Math.sin(k * Math.PI))
        }, t => t * t * (3 - 2 * t), delay, s)
        s.destroy({ children: true })
        hit?.()
    }

    /** Every tag hops: they are about to count. */
    stir() {
        let i = 0
        for (const [at, { view }] of this.spots) {
            const y = cellY(at % CM_ROWS)
            void this.clock.tween(340, k => (view.y = y - 14 * Math.sin(k * Math.PI)), linear, Math.min(i++ * 10, 220), view)
        }
    }

    // --- words and numbers ----------------------------------------------------------------------------------------------------------

    /** A number that pops up over the board and floats off. */
    async float(text: string, x: number, y: number, size = 58, hold = 420) {
        const digits = new CandyDigits(this.art, this.over, size)
        digits.set(text)
        const edge = Math.max(0, 372 - digits.width / 2)
        const at = { x: clamp(x, -edge, edge), y: clamp(y, 40, BOARD - 40) }
        const { view } = digits
        view.position.set(at.x, at.y)
        await this.clock.tween(240, k => view.scale.set(k), backOut(2.8), 0, view)
        await this.clock.wait(hold)
        await this.clock.tween(240, (k) => {
            view.alpha = 1 - k
            view.y = at.y - 46 * k
        }, easeIn, 0, view)
        view.destroy({ children: true })
    }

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
        const size = this.holding ? 1 : view.scale.x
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
        if (on) this.gob.feel('greedy', 1300)
    }

    /** Sweets rain down, or shoot up from behind him. */
    rain(count: number, power = 1) {
        const n = this.quiet ? Math.ceil(count / 5) : count
        const s = Math.max(0.6, this.scale)
        const sweets = ['grape', 'blue', 'banana', 'green', 'orange', 'red'].map(name => this.art.get(name))
        this.fxTop.spray({ texture: sweets, count: n, x: this.middle.x, y: this.height - this.inset.bottom + 40, spread: this.width * 0.3, speed: [1000 * s * power, 1850 * s * power], angle: [-2.05, -1.1], scale: [0.22 * s, 0.5 * s], gravity: 1900 * s, spin: 5, life: [1.5, 2.3], stagger: 1 })
        this.fxTop.spray({ texture: this.art.get('sprinkle'), count: n, x: this.middle.x, y: this.height - this.inset.bottom, spread: this.width * 0.3, speed: [800 * s, 1800 * s], angle: [-2.3, -0.84], scale: [0.4 * s, 0.9 * s], gravity: 1300 * s, spin: 12, life: [1.1, 2], stagger: 1, tint: CANDY_HOT })
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
        this.world.destroy()
    }
}

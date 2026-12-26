// Sticky Paws' stage: one full-bleed Pixi scene. The alley at the back, the crate with the loot in the middle, the raccoon next
// to it (or peeking over it on a phone), and everything that flies in front. The show (stickypaws-show.ts) decides what
// happens, the stage does it.
import type { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import { SP_CELLS, SP_COLS, SP_ROWS, type PawGrid, type PawLootKind, type PawSymbol, type PawTier } from '#shared/slots/stickypaws'
import { INK_SCENES, type InkArt, type InkCut } from './ink-art'
import { InkRaccoon } from './ink-raccoon'
import { backOut, bounce, clamp, Clock, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'
import type { PawSound } from './stickypaws-synth'

/** Units: a cell is 100 × 100, x 0 is the middle of the board, y 0 its top edge. */
export const CELL = 100
export const BOARD_W = SP_COLS * CELL
export const BOARD_H = SP_ROWS * CELL
const FRAME = 46
export const cellX = (cell: number) => (Math.floor(cell / SP_ROWS) - (SP_COLS - 1) / 2) * CELL
export const cellY = (cell: number) => (cell % SP_ROWS + 0.5) * CELL

export type PawPlace = 'dusk' | 'night' | 'score'

export interface PawHooks {
    sound: (name: PawSound, k?: number, pan?: number) => void
    amount: (multiple: number) => string
}

export interface PawPiece {
    view: Container
    art: Sprite
    symbol: PawSymbol
    phase: number
}

export interface PawFind {
    view: Container
    art: Sprite
    label: Text
    kind: PawLootKind
    cell: number
    value: number
}

const metal = (value: number) => (value >= 10 ? 3 : value >= 2 ? 2 : 1)
/** Symbols fill their cell; the special ones stand out of it. */
const sizeOf = (symbol: PawSymbol) => (symbol === 'wild' || symbol === 'torch' || symbol === 'siren' ? 0.56 : 0.5)

export class PawStage {
    readonly clock = new Clock()
    readonly raccoon: InkRaccoon
    readonly fx: PigFx
    readonly fxTop: PigFx
    /** Over everything on the board. */
    readonly over: Container
    /** Titles and big numbers, in CSS px. */
    readonly top: Container
    readonly pieces: (PawPiece | null)[] = Array(SP_CELLS).fill(null)
    readonly finds = new Map<number, PawFind>()
    readonly spinsPlate: Container
    readonly spinsText: Text
    width = 1
    height = 1
    scale = 1
    /** Where the console starts. */
    floor = 1
    cut: InkCut = 'wide'
    place: PawPlace = 'dusk'

    private readonly root: Container
    private readonly back: Sprite
    private readonly set: Container
    private readonly frame: Sprite
    private readonly logo: Sprite
    private readonly printLayer: Container
    private readonly pieceLayer: Container
    private readonly lootLayer: Container
    private readonly dim: Graphics
    private readonly boardDim: Graphics
    private readonly beam: Container
    private readonly beamCone: Graphics
    private readonly beamPool: Sprite
    private readonly police: [Sprite, Sprite]
    private readonly night: Graphics
    private readonly iris: Graphics
    private readonly plateName: Text
    private readonly spins: { view: Container }
    private readonly stolen: { view: Container, value: Text }
    private readonly note: Text
    private readonly prints: { view: Container, tier: PawTier, art: Sprite }[] = []
    private readonly scenes = new Map<string, Texture>()
    private inset = 0
    private shake = 0
    private time = 0
    private moteIn = 0
    private alarm = 0
    private hole = 1
    private dead = false
    private spot: { x: number, y: number } | null = null

    constructor(readonly app: Application, readonly art: InkArt, readonly hooks: PawHooks, readonly quiet: boolean) {
        const { P } = art
        const box = (parent: Container) => {
            const c = new P.Container()
            parent.addChild(c)
            return c
        }
        this.root = box(app.stage)
        this.back = new P.Sprite()
        this.back.anchor.set(0.5, 0)
        this.root.addChild(this.back)
        this.police = [0xff3a4a, 0x3a7bff].map((tint) => {
            const s = new P.Sprite(art.get('soft'))
            s.anchor.set(0.5)
            s.tint = tint
            s.blendMode = 'add'
            s.alpha = 0
            this.root.addChild(s)
            return s
        }) as [Sprite, Sprite]
        this.dim = new P.Graphics()
        this.dim.alpha = 0
        this.root.addChild(this.dim)
        this.set = box(this.root)
        this.raccoon = new InkRaccoon(art, this.clock, quiet)
        this.set.addChild(this.raccoon.view)
        this.frame = art.piece('frame', 'frame', this.set)
        this.frame.position.set(-BOARD_W / 2 - FRAME, -FRAME)
        this.logo = art.piece('letters', 'logo', this.set)
        this.logo.anchor.set(0.5)

        const inside = box(this.set)
        const mask = new P.Graphics().rect(-BOARD_W / 2 - 4, -5, BOARD_W + 8, BOARD_H + 10).fill(0xffffff)
        this.set.addChild(mask)
        inside.mask = mask
        this.printLayer = box(inside)
        this.pieceLayer = box(inside)
        this.boardDim = new P.Graphics().rect(-BOARD_W / 2 - 4, -5, BOARD_W + 8, BOARD_H + 10).fill(0x0b0714)
        this.boardDim.alpha = 0
        inside.addChildAt(this.boardDim, 0)
        for (let cell = 0; cell < SP_CELLS; cell++) {
            const view = box(this.printLayer)
            view.position.set(cellX(cell), cellY(cell))
            const s = new P.Sprite()
            s.anchor.set(0.5)
            s.scale.set(0.5)
            view.addChild(s)
            view.visible = false
            this.prints.push({ view, tier: 0, art: s })
        }

        this.beam = box(this.set)
        this.beam.alpha = 0
        this.beam.blendMode = 'add'
        this.beamCone = new P.Graphics()
        this.beam.addChild(this.beamCone)
        this.beamPool = new P.Sprite(art.get('soft'))
        this.beamPool.anchor.set(0.5)
        this.beamPool.tint = 0xffe9a0
        this.beam.addChild(this.beamPool)
        this.lootLayer = box(this.set)

        this.spinsPlate = box(this.set)
        const plate = (name: string, size: number, fill: number) => {
            const view = box(this.spinsPlate)
            art.piece('letters', 'plate', view).anchor.set(0.5, 0)
            const title = art.text(name, 21, 0xffe3ae, 0.22, view)
            title.position.set(0, 58)
            const value = art.text('0', size, fill, 0.2, view)
            value.position.set(0, 98)
            return { view, title, value }
        }
        // Stolen first: the spins hang in front of its chains.
        this.stolen = plate('Stolen', 46, 0xffe27a)
        const spins = this.spins = plate('Free spins', 54, 0xffffff)
        this.plateName = spins.title
        this.spinsText = spins.value
        this.spinsPlate.visible = false

        this.note = art.text('', 25, 0xffefcf, 0.24, this.set)
        this.note.position.set(0, BOARD_H + 25)

        this.over = box(this.set)
        this.fx = new PigFx(P, box(this.set))
        this.night = new P.Graphics()
        this.night.alpha = 0
        this.root.addChild(this.night)
        this.fxTop = new PigFx(P, box(this.root))
        this.top = box(this.root)
        this.iris = new P.Graphics()
        this.root.addChild(this.iris)
        app.ticker.add(this.tick)
    }

    // --- places and layout -------------------------------------------------------------------------------------

    private wants(width: number, floor: number): InkCut {
        return width >= 640 && width > floor * 1.12 ? 'wide' : 'tall'
    }

    async fetch(place: PawPlace, width = this.width, floor = this.floor) {
        const cut = this.wants(width, floor)
        this.scenes.set(`${place}-${cut}`, await this.art.scene(place, cut))
    }

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.floor = height - inset
        this.cut = this.wants(width, this.floor)
        for (const g of [this.dim, this.night]) g.clear().rect(-60, -60, width + 120, height + 120).fill(0x0d0716)
        this.dress()
        this.layout()
    }

    private dress() {
        const texture = this.scenes.get(`${this.place}-${this.cut}`)
        if (texture) this.back.texture = texture
        else {
            void this.fetch(this.place).then(() => {
                if (!this.dead) this.resize(this.width, this.height, this.inset)
            }).catch(() => {})
        }
    }

    private layout() {
        const { width, height, floor } = this
        const wide = this.cut === 'wide'
        const scene = INK_SCENES[this.cut]
        const r = this.raccoon.view
        this.logo.visible = true
        let s: number
        let y: number
        if (wide) {
            s = clamp(Math.min(floor / 702, width / 1230), floor / 900, 2)
            const room = floor / s
            y = Math.min(room - BOARD_H - FRAME - 12, 152)
            const side = Math.min(580, width / 2 / s - 152)
            this.logo.scale.set(1 / 1.15 * 0.36)
            this.logo.position.set(-6, -62)
            r.position.set(side, BOARD_H + 34)
            r.scale.set(-0.82, 0.82)
            this.spinsPlate.position.set(-Math.min(500, width / 2 / s - 140), 150)
            this.spinsPlate.scale.set(1)
            this.spins.view.position.set(0, 0)
            this.stolen.view.position.set(0, 122)
        } else {
            s = clamp(Math.min(width / 706, floor / 800), 0.2, 2)
            const room = floor / s
            // What is left goes over the board: that is where he looks out.
            y = clamp(room - BOARD_H - FRAME - 26, 60, 430)
            const free = y - FRAME
            const l = Math.min(0.5, free / 300)
            this.logo.scale.set(1 / 1.15 * l)
            this.logo.position.set(-128, -FRAME - free * 0.46)
            const k = clamp(free / 400, 0.4, 0.86)
            r.position.set(206, -FRAME + 640 * k - Math.min(free * 0.96, 470 * k))
            r.scale.set(-k, k)
            const under = room - y - BOARD_H - FRAME
            // Under the board there is no room on most phones: the plates hang where the logo was.
            if (this.spinsPlate.visible && under <= 130) this.logo.visible = false
            this.spins.view.position.set(under > 130 ? -140 : 0, 0)
            this.stolen.view.position.set(under > 130 ? 140 : 0, under > 130 ? 0 : -125)
            this.spinsPlate.position.set(under > 130 ? 0 : -210, under > 130 ? BOARD_H + FRAME - 12 : -FRAME - 150)
            this.spinsPlate.scale.set(under > 130 ? Math.min(1, under / 150) : 0.86)
        }
        // On a phone he looks over the crate, else he stands in front of it.
        this.set.setChildIndex(r, wide ? this.set.getChildIndex(this.beam) - 1 : 0)
        this.scale = s
        this.set.scale.set(s)
        this.set.position.set(width / 2, y * s)
        const k = Math.max(width / scene.w, height / scene.h) * 1.03
        this.back.scale.set(k)
        // The street runs away behind the board; the ground stays under his feet.
        this.back.position.set(width / 2, Math.min(0, height - scene.h * k) * (wide ? 0.7 : 0.35))
        this.police.forEach((p, i) => {
            p.position.set(i ? width : 0, floor * 0.35)
            p.scale.set(Math.max(width, height) / 70)
        })
        this.drawIris()
    }

    /** Units → CSS px. */
    screen(x: number, y: number) {
        return { x: this.set.x + x * this.scale, y: this.set.y + y * this.scale }
    }

    pan(cell: number) {
        return (Math.floor(cell / SP_ROWS) - 2.5) * 0.2
    }

    say(text: string) {
        if (this.note.text === text) return
        this.note.text = text
        this.note.scale.set(1)
        const size = Math.min(1, 540 / Math.max(1, this.note.width))
        void this.clock.tween(260, k => this.note.scale.set(size * lerp(1.12, 1, k)), backOut(2), 0, this.note)
    }

    private drawIris() {
        const { width, height, hole } = this
        this.iris.clear()
        if (hole >= 1) return
        const far = Math.hypot(width, height)
        const at = this.spot ?? { x: width / 2, y: height / 2 }
        const r = hole * far
        this.iris.rect(-60, -60, width + 120, height + 120).fill(0x140c18)
        if (r > 1) this.iris.circle(at.x, at.y, r).cut()
        if (r > 1) this.iris.circle(at.x, at.y, r + 7).stroke({ color: 0xffc531, width: 6 })
    }

    /** The picture closes round his face; `change` happens in the dark, and it opens again. */
    async wipe(place: PawPlace, change: () => void) {
        await Promise.all([this.fetch(place).catch(() => {}), (async () => {
            const face = this.set.toLocal({ x: 0, y: -400 }, this.raccoon.view)
            this.spot = this.screen(face.x, face.y)
            this.raccoon.feel('sly', 2400, 0.2)
            const near = 120 * this.scale / Math.hypot(this.width, this.height)
            await this.close(1, near, 620)
            await this.clock.wait(420)
            this.hooks.sound('laugh')
            await this.close(near, 0, 240)
        })()])
        if (this.dead) return
        this.place = place
        change()
        this.dress()
        this.layout()
        await this.clock.wait(140)
        this.spot = { x: this.width / 2, y: this.floor / 2 }
        await this.close(0, 1, 640)
    }

    private close(from: number, to: number, ms: number) {
        return this.clock.tween(ms, (k) => {
            this.hole = lerp(from, to, k)
            this.drawIris()
        }, easeInOut, 0, this.iris)
    }

    // --- every frame ----------------------------------------------------------------------------------------------

    private readonly tick = (ticker: { deltaMS: number }) => {
        if (this.dead) return
        const ms = Math.min(ticker.deltaMS, 60)
        this.time += ms / 1000
        const t = this.time
        this.clock.tick(ms)
        this.raccoon.tick(ms)
        const pace = Math.min(this.clock.rate, 2)
        this.fx.tick(ms * pace)
        this.fxTop.tick(ms * pace)
        if (!this.quiet) {
            for (const piece of this.pieces) {
                if (!piece) continue
                const { art, phase, symbol } = piece
                if (symbol === 'torch') art.rotation = Math.sin(t * 2.6 + phase) * 0.07
                else if (symbol === 'siren') {
                    art.rotation = Math.sin(t * 11 + phase) * 0.035
                    art.tint = Math.sin(t * 7 + phase) > 0 ? 0xffffff : 0xffc9c9
                } else if (symbol === 'wild') art.rotation = Math.sin(t * 1.7 + phase) * 0.045
            }
            for (const print of this.prints) if (print.tier === 3) print.art.alpha = 0.86 + 0.14 * Math.sin(t * 4 + print.view.x)
            for (const find of this.finds.values()) if (find.kind !== 'coin') find.art.rotation = Math.sin(t * 3 + find.cell) * 0.06
            this.moteIn -= ms
            if (this.moteIn < 0) {
                this.moteIn = 420
                const at = { x: rand(-this.width / 2, this.width / 2) / this.scale, y: rand(-60, BOARD_H) }
                this.fx.spray({ texture: this.art.get('dot'), count: 1, x: at.x, y: at.y, speed: [5, 22], angle: [-2.4, -0.7], scale: [0.06, 0.16], life: [3, 6], alpha: 0.4, tint: this.place === 'dusk' ? 0xffe2a8 : this.place === 'night' ? 0xbcd0ff : 0xffd0a0 })
            }
        }
        this.police.forEach((p, i) => {
            p.alpha = this.alarm * Math.max(0, Math.sin(t * 6 + i * Math.PI)) * 0.8
        })
        this.shake = Math.max(0, this.shake - ms / 460 * Math.max(0.3, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 1.8 * 13
        this.root.position.set(Math.sin(t * 89) * jolt, Math.cos(t * 71) * jolt)
    }

    jolt(power: number) {
        this.shake = Math.min(1.6, Math.max(this.shake, power))
    }

    /** Red and blue on the walls, 0 to 1. */
    lights(to: number, ms = 300) {
        const from = this.alarm
        return this.clock.tween(ms, k => (this.alarm = lerp(from, to * (this.quiet ? 0.4 : 1), k)), easeOut, 0, this.police)
    }

    darken(alpha: number, ms = 300) {
        const from = this.night.alpha
        return this.clock.tween(ms, k => (this.night.alpha = lerp(from, alpha, k)), easeInOut, 0, this.night)
    }

    // --- symbols ---------------------------------------------------------------------------------------------------------

    private make(symbol: PawSymbol): PawPiece {
        const view = new this.art.P.Container()
        const art = new this.art.P.Sprite(this.art.get(symbol))
        art.anchor.set(0.5)
        art.scale.set(sizeOf(symbol) / 1.15)
        view.addChild(art)
        this.pieceLayer.addChild(view)
        return { view, art, symbol, phase: rand(0, 6) }
    }

    private lift(cell: number) {
        const piece = this.pieces[cell]
        this.pieces[cell] = null
        if (piece) {
            this.clock.cancel(piece.view)
            piece.view.destroy({ children: true })
        }
    }

    /** Put a board down as it is. */
    rest(grid: PawGrid, prints?: readonly PawTier[]) {
        for (let cell = 0; cell < SP_CELLS; cell++) {
            this.lift(cell)
            const piece = this.pieces[cell] = this.make(grid[cell]!)
            piece.view.position.set(cellX(cell), cellY(cell))
        }
        this.clearFinds()
        if (prints) prints.forEach((tier, cell) => this.setPrint(cell, tier))
    }

    /** The old loot falls out of the crate. */
    async sweep() {
        this.hooks.sound('sweep')
        const old = this.pieces.map((piece, cell) => ({ piece, cell })).filter(o => o.piece)
        this.pieces.fill(null)
        await Promise.all(old.map(({ piece, cell }) => {
            const { view } = piece!
            const from = cellY(cell)
            const turn = rand(-0.5, 0.5)
            return this.clock.tween(250, (k) => {
                view.y = from + (BOARD_H + 130 - from + (cell % SP_ROWS) * 40) * k
                view.rotation = turn * k
            }, t => t * t, Math.floor(cell / SP_ROWS) * 26 + (SP_ROWS - 1 - cell % SP_ROWS) * 12, view).then(() => view.destroy({ children: true }))
        }))
    }

    private land(piece: PawPiece, y: number, from: number, ms: number, delay: number, hit: () => void) {
        const { view } = piece
        view.y = from
        return this.clock.tween(ms, k => (view.y = lerp(from, y, k)), t => t * t, delay, view).then(() => {
            if (view.destroyed) return
            hit()
            void this.clock.tween(300, (k) => {
                const sq = Math.sin(k * Math.PI) * (1 - k) * 0.32
                view.scale.set(1 + sq, 1 - sq)
                view.y = y + sq * 40
            }, linear, 0, view)
        })
    }

    /** Fill the crate, column by column. `tease(col)` tells how long to hold a column back. */
    async deal(grid: PawGrid, tease: (col: number) => number, landed: (col: number) => void) {
        const jobs: Promise<void>[] = []
        let hold = 0
        for (let col = 0; col < SP_COLS; col++) {
            hold += tease(col)
            const wait = col * 68 + hold
            let last: Promise<void> = Promise.resolve()
            for (let row = SP_ROWS - 1; row >= 0; row--) {
                const cell = col * SP_ROWS + row
                const piece = this.pieces[cell] = this.make(grid[cell]!)
                piece.view.x = cellX(cell)
                last = this.land(piece, cellY(cell), -110 - (SP_ROWS - 1 - row) * 34, 235, wait + (SP_ROWS - 1 - row) * 38, () => this.touch(piece, cell))
            }
            jobs.push(last.then(() => landed(col)))
        }
        await Promise.all(jobs)
        await this.clock.wait(130)
    }

    private touch(piece: PawPiece, cell: number) {
        const special = piece.symbol === 'torch' || piece.symbol === 'siren' || piece.symbol === 'wild'
        if (cell % SP_ROWS === SP_ROWS - 1) {
            this.hooks.sound('drop', Math.floor(cell / SP_ROWS), this.pan(cell))
            this.fx.spray({ texture: [this.art.get('puff-0'), this.art.get('puff-1')], count: this.quiet ? 0 : 2, x: cellX(cell), y: BOARD_H - 6, spread: 30, speed: [20, 90], angle: [-3, -0.14], scale: [0.12, 0.26], grow: 1.5, life: [0.25, 0.45], alpha: 0.5 })
        }
        if (piece.symbol === 'torch') this.hooks.sound('torch', 0, this.pan(cell))
        if (special) {
            void this.clock.tween(480, k => piece.art.scale.set(sizeOf(piece.symbol) / 1.15 * lerp(1.35, 1, k)), elastic(2, 5), 0, piece.art)
            this.stars(cellX(cell), cellY(cell), 6)
        }
    }

    /** After cells were emptied: what is left drops, new loot falls in. */
    async drop(grid: PawGrid) {
        const jobs: Promise<void>[] = []
        for (let col = 0; col < SP_COLS; col++) {
            const kept: PawPiece[] = []
            for (let row = SP_ROWS - 1; row >= 0; row--) {
                const piece = this.pieces[col * SP_ROWS + row]
                if (piece) kept.push(piece)
            }
            if (kept.length === SP_ROWS) continue
            let fresh = 0
            for (let i = 0; i < SP_ROWS; i++) {
                const row = SP_ROWS - 1 - i
                const cell = col * SP_ROWS + row
                const y = cellY(cell)
                const old = kept[i]
                const piece = this.pieces[cell] = old ?? this.make(grid[cell]!)
                if (old) {
                    if (old.view.y !== y) jobs.push(this.land(old, y, old.view.y, 120 + Math.abs(y - old.view.y) * 0.45, col * 22 + i * 14, () => {}))
                } else {
                    piece.view.x = cellX(cell)
                    jobs.push(this.land(piece, y, -80 - fresh * 70, 250, 70 + col * 26 + fresh * 40, () => this.touch(piece, cell)))
                    fresh++
                }
            }
        }
        await Promise.all(jobs)
        await this.clock.wait(150)
    }

    /** The winners show off; the rest steps back. */
    spotlight(cells: ReadonlySet<number> | null) {
        this.pieces.forEach((piece, cell) => {
            if (!piece) return
            piece.view.alpha = !cells || cells.has(cell) ? 1 : 0.34
        })
        this.printLayer.alpha = cells ? 0.6 : 1
    }

    async cheer(cells: readonly number[]) {
        await Promise.all(cells.map((cell, i) => {
            const piece = this.pieces[cell]
            if (!piece) return
            const base = sizeOf(piece.symbol) / 1.15
            return this.clock.tween(430, (k) => {
                piece.art.scale.set(base * (1 + 0.26 * Math.sin(k * Math.PI)))
                piece.art.rotation = Math.sin(k * Math.PI * 4) * 0.13 * (1 - k)
            }, linear, i * 16, piece.art)
        }))
    }

    /** Gone: a puff, a few stars, and nothing left but a paw print. */
    snatch(cell: number, i: number) {
        const piece = this.pieces[cell]
        if (!piece) return
        this.hooks.sound('snatch', i, this.pan(cell))
        this.pieces[cell] = null
        const { view } = piece
        void this.clock.tween(130, (k) => {
            view.scale.set(1 + 0.25 * k, 1 - 0.85 * k)
            view.y = cellY(cell) - 26 * k
        }, easeIn, 0, view).then(() => view.destroy({ children: true }))
        const [x, y] = [cellX(cell), cellY(cell)]
        this.fx.spray({ texture: [this.art.get('puff-0'), this.art.get('puff-1')], count: this.quiet ? 1 : 3, x, y, spread: 22, speed: [30, 150], scale: [0.24, 0.5], grow: 0.5, spin: 1.5, life: [0.28, 0.5] })
        this.stars(x, y, 3)
    }

    stars(x: number, y: number, count: number, tint: number | number[] = 0xffffff) {
        this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? Math.ceil(count / 3) : count, x, y, spread: 16, speed: [120, 420], scale: [0.09, 0.26], gravity: 500, spin: 5, life: [0.35, 0.75], tint })
    }

    // --- prints --------------------------------------------------------------------------------------------------------------

    setPrint(cell: number, tier: PawTier) {
        const print = this.prints[cell]!
        print.tier = tier
        print.view.visible = tier > 0
        print.view.scale.set(1)
        print.view.alpha = 1
        print.art.alpha = 1
        if (tier) print.art.texture = this.art.get(`print-${tier}`)
    }

    /** Slap. */
    stamp(cell: number, tier: PawTier, i: number) {
        this.setPrint(cell, tier)
        const { view } = this.prints[cell]!
        this.hooks.sound('print', tier, this.pan(cell))
        void this.clock.tween(260, (k) => {
            view.scale.set(lerp(1.9, 1, k))
            view.alpha = Math.min(1, k * 2.2)
            view.rotation = lerp(i % 2 ? 0.35 : -0.35, 0, k)
        }, backOut(1.6), 0, view)
        if (tier > 1) this.stars(cellX(cell), cellY(cell), tier === 3 ? 7 : 3, tier === 3 ? 0xffd75a : 0xdfe9ff)
    }

    get printed() {
        return this.prints.flatMap((print, cell) => (print.tier ? [cell] : []))
    }

    /** Every print hops: they feel it coming. */
    async stir() {
        await Promise.all(this.printed.map((cell, i) => this.clock.tween(320, k => this.prints[cell]!.view.scale.set(1 + 0.16 * Math.sin(k * Math.PI)), linear, i * 14, this.prints[cell]!)))
    }

    wipePrints() {
        for (let cell = 0; cell < SP_CELLS; cell++) if (this.prints[cell]!.tier) this.setPrint(cell, 0)
    }

    // --- the flashlight ----------------------------------------------------------------------------------------------------------

    /** Point the light at a spot on the board, `size` across. */
    private shine(x: number, y: number, size: number) {
        const from = this.set.toLocal(this.raccoon.lens(), this.raccoon.view.parent!)
        const dx = x - from.x
        const dy = y - from.y
        const far = Math.hypot(dx, dy) || 1
        const [nx, ny] = [-dy / far, dx / far]
        this.beamCone.clear()
            .poly([from.x + nx * 20, from.y + ny * 20, x + nx * size, y + ny * size, x - nx * size, y - ny * size, from.x - nx * 20, from.y - ny * 20]).fill({ color: 0xffe28a, alpha: 0.2 })
            .poly([from.x + nx * 12, from.y + ny * 12, x + nx * size * 0.6, y + ny * size * 0.6, x - nx * size * 0.6, y - ny * size * 0.6, from.x - nx * 12, from.y - ny * 12]).fill({ color: 0xfff3c4, alpha: 0.18 })
        this.beamPool.position.set(x, y)
        this.beamPool.scale.set(size / 34)
        this.beamPool.alpha = 0.26
    }

    async lightsOn() {
        const { clock, raccoon } = this
        const wide = this.cut === 'wide'
        raccoon.feel('oh', 700, 0.2)
        void raccoon.raise(wide ? -0.42 : 0.35, 340)
        await Promise.all([
            clock.tween(320, (k) => {
                this.dim.alpha = 0.62 * k
                this.boardDim.alpha = 0.72 * k
            }, easeOut, 0, this.dim),
            clock.wait(360)
        ])
        this.hooks.sound('switch')
        raccoon.feel('sly', 4000, 0.1)
        this.jolt(0.35)
        const seen = {}
        await clock.tween(this.quiet ? 300 : 900, (k) => {
            this.beam.alpha = Math.min(1, k * 6)
            const a = k * Math.PI * 1.5
            this.shine(Math.cos(a) * 190 * (1 - k), BOARD_H / 2 - Math.sin(a) * 150 * (1 - k), lerp(120, 330, easeInOut(k)))
        }, linear, 0, seen)
        // What is not on a print steps back into the dark.
        this.pieces.forEach((piece, cell) => {
            if (piece && !this.prints[cell]!.tier) void this.clock.tween(220, k => (piece.view.alpha = 1 - 0.62 * k), easeOut, 0, piece)
        })
        void this.stir()
    }

    async lightsOff() {
        void this.raccoon.raise(0, 420)
        const [a, b, c] = [this.beam.alpha, this.dim.alpha, this.boardDim.alpha]
        await this.clock.tween(260, (k) => {
            this.beam.alpha = a * (1 - k)
            this.dim.alpha = b * (1 - k)
            this.boardDim.alpha = c * (1 - k)
        }, easeOut, 0, this.dim)
    }

    // --- loot --------------------------------------------------------------------------------------------------------------------------

    private fit(find: PawFind) {
        const text = this.hooks.amount(find.value)
        find.label.text = find.kind === 'honey' || find.kind === 'royal' ? `×${find.value}` : find.value ? text : ''
        find.label.scale.set(Math.min(1, 82 / Math.max(1, find.label.width / find.label.scale.x)))
        if (find.kind === 'coin') find.art.texture = this.art.get(`coin-${metal(find.value)}`)
    }

    /** What lay under a print turns over. */
    open(cell: number, kind: PawLootKind, value: number, i: number) {
        const { P } = this.art
        const view = new P.Container()
        view.position.set(cellX(cell), cellY(cell))
        const art = new P.Sprite(this.art.get(kind === 'coin' ? `coin-${metal(value)}` : kind))
        art.anchor.set(0.5)
        art.scale.set((kind === 'coin' ? 0.49 : 0.53) / 1.15)
        view.addChild(art)
        const label = this.art.text('', kind === 'coin' ? 32 : 36, kind === 'honey' || kind === 'royal' ? 0xfff0a0 : 0xffffff, 0.24, view)
        label.position.set(0, kind === 'coin' ? -2 : kind === 'honey' ? 16 : 22)
        const find: PawFind = { view, art, label, kind, cell, value }
        this.fit(find)
        this.lootLayer.addChild(view)
        this.finds.set(cell, find)
        const old = this.pieces[cell]
        // A siren stays where it is, under the loot.
        if (old && old.symbol !== 'siren') this.lift(cell)
        else if (old) old.view.alpha = 0
        this.prints[cell]!.view.alpha = 0.5
        this.hooks.sound('open', i, this.pan(cell))
        void this.clock.tween(300, (k) => {
            view.scale.set(Math.max(0.02, k), 0.6 + 0.4 * k)
        }, backOut(2.4), 0, view)
        if (kind !== 'coin' || value >= 5) {
            this.stars(view.x, view.y, kind === 'coin' ? 8 : 10, 0xffe27a)
            this.hooks.sound('coin', kind === 'coin' ? metal(value) - 1 : 2, this.pan(cell))
        }
    }

    /** Honey runs over everything round it, and everything round it is worth more. */
    async pour(cell: number, times: number, hits: readonly { cell: number, value: number }[]) {
        const honey = this.finds.get(cell)
        if (!honey) return
        this.hooks.sound('honey', times, this.pan(cell))
        const royal = honey.kind === 'royal'
        if (royal) {
            this.raccoon.feel('rich', 1800, 1)
            this.jolt(0.8)
            this.stars(honey.view.x, honey.view.y, 24, [0xffd75a, 0xcf9bff])
        }
        this.lootLayer.addChild(honey.view)
        await this.clock.tween(royal ? 620 : 260, (k) => {
            honey.view.scale.set(1 + 0.3 * Math.sin(k * Math.PI))
            honey.view.rotation = Math.sin(k * Math.PI * 3) * 0.16 * (1 - k)
        }, linear, 0, honey.view)
        await Promise.all(hits.map(async (hit, i) => {
            const find = this.finds.get(hit.cell)
            if (!find) return
            const drop = this.art.piece('symbols', 'drop', this.over)
            drop.anchor.set(0.5)
            const from = honey.view
            const to = find.view
            await this.clock.tween(250, (k) => {
                drop.position.set(lerp(from.x, to.x, k), lerp(from.y - 20, to.y, k) - Math.sin(k * Math.PI) * 60)
                drop.scale.set((0.32 + 0.16 * Math.sin(k * Math.PI)) / 0.6)
                drop.rotation = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2
            }, linear, i * Math.min(55, 700 / hits.length), drop)
            drop.destroy()
            this.hooks.sound('times', times, this.pan(hit.cell))
            find.value = hit.value
            this.fit(find)
            this.fx.spray({ texture: this.art.get('drop'), count: this.quiet ? 2 : 7, x: to.x, y: to.y, spread: 14, speed: [90, 330], scale: [0.08, 0.22], gravity: 900, spin: 4, life: [0.35, 0.6] })
            await this.clock.tween(300, k => to.scale.set(lerp(1.4, 1, k)), backOut(2.4), 0, to)
        }))
        await this.clock.wait(90)
    }

    /** The sack takes every coin there is. */
    async stuff(cell: number, from: readonly number[], value: number) {
        const sack = this.finds.get(cell)
        if (!sack) return
        this.raccoon.feel('rich', 1800, 0.7)
        this.hooks.sound('sack', 0, this.pan(cell))
        this.lootLayer.addChild(sack.view)
        const start = sack.value
        const step = (value - start) / Math.max(1, from.length)
        let got = 0
        await Promise.all(from.map(async (at, i) => {
            const coin = this.finds.get(at)
            if (!coin) return
            this.finds.delete(at)
            const { view } = coin
            const [x, y] = [view.x, view.y]
            await this.clock.tween(330, (k) => {
                view.position.set(lerp(x, sack.view.x, k), lerp(y, sack.view.y - 26, k) - Math.sin(k * Math.PI) * 90)
                view.scale.set(1 - 0.55 * k)
                view.rotation = k * 3
            }, t => t * t * (3 - 2 * t), i * 34, view)
            view.destroy({ children: true })
            got++
            sack.value = got >= from.length ? value : Math.round((start + step * got) * 10) / 10
            this.fit(sack)
            sack.view.scale.set(1.16)
        }))
        sack.value = value
        this.fit(sack)
        this.hooks.sound('full', value >= 100 ? 3 : value >= 25 ? 2 : value >= 5 ? 1 : 0, this.pan(cell))
        this.jolt(0.4)
        this.stars(sack.view.x, sack.view.y, 14, 0xffd75a)
        await this.clock.tween(460, k => sack.view.scale.set(lerp(1.5, 1.12, k)), elastic(2, 5), 0, sack.view)
    }

    /** Everything found goes to the win. */
    async bank(got: (value: number, i: number) => void) {
        const all = [...this.finds.values()].filter(f => (f.kind === 'coin' || f.kind === 'sack') && f.value > 0)
        for (const find of this.finds.values()) if (!all.includes(find)) void this.clock.tween(220, k => find.view.scale.set(Math.max(0, 1 - k)), easeIn, 0, find.view)
        const gap = Math.min(80, 900 / Math.max(1, all.length))
        await Promise.all(all.map(async (find, i) => {
            const { view } = find
            await this.clock.wait(i * gap)
            if (view.destroyed) return
            got(find.value, i)
            this.hooks.sound('collect', i, this.pan(find.cell))
            this.lootLayer.addChild(view)
            this.stars(view.x, view.y, 4, 0xffe27a)
            const [x, y, s] = [view.x, view.y, view.scale.x]
            await this.clock.tween(160, k => view.scale.set(s * (1 + 0.24 * k)), easeOut, 0, view)
            await this.clock.tween(280, (k) => {
                view.position.set(lerp(x, x * 0.4, k), lerp(y, BOARD_H + 90, k))
                view.scale.set(s * lerp(1.24, 0.4, k))
                view.alpha = 1 - Math.max(0, k - 0.75) * 4
            }, easeIn, 0, view)
        }))
        this.clearFinds()
    }

    clearFinds() {
        for (const find of this.finds.values()) {
            this.clock.cancel(find.view)
            find.view.destroy({ children: true })
        }
        this.finds.clear()
        for (const piece of this.pieces) {
            if (!piece) continue
            this.clock.cancel(piece)
            piece.view.alpha = 1
        }
        for (const print of this.prints) print.view.alpha = 1
    }

    /** Take the used flashlights and whatever is left on these cells off the board. */
    clear(cells: readonly number[]) {
        for (const cell of cells) this.lift(cell)
    }

    // --- words --------------------------------------------------------------------------------------------------------------------------

    /** A number that pops up over the board and floats off. */
    async float(text: string, x: number, y: number, size = 58, fill = 0xffe27a, hold = 380) {
        const t = this.art.text(text, size, fill, 0.2, this.over)
        const edge = this.width / 2 / this.scale - t.width / 2 - 8
        t.position.set(clamp(x, -edge, edge), y)
        await this.clock.tween(260, k => t.scale.set(k), backOut(2.8), 0, t)
        await this.clock.wait(hold)
        await this.clock.tween(240, (k) => {
            t.alpha = 1 - k
            t.y = y - 40 * k
        }, easeIn, 0, t)
        t.destroy()
    }

    setSpins(left: number, name = 'Free spins') {
        this.plateName.text = name
        this.spinsText.text = String(left)
        void this.clock.tween(480, k => this.spinsText.scale.set(lerp(1.6, 1, k)), elastic(2, 5), 0, this.spinsText)
    }

    /** What the feature has brought in so far, × bet. */
    setStolen(multiple: number) {
        const { value } = this.stolen
        value.text = this.hooks.amount(multiple)
        const size = Math.min(1, 215 / Math.max(1, value.width / value.scale.x))
        if (multiple) void this.clock.tween(360, k => value.scale.set(size * lerp(1.35, 1, k)), backOut(2), 0, value)
        else value.scale.set(size)
    }

    async hangPlate(on: boolean) {
        this.spinsPlate.visible = true
        this.layout()
        const y = this.spinsPlate.y
        await this.clock.tween(on ? 620 : 260, k => (this.spinsPlate.y = on ? y - 500 * (1 - k) : y - 500 * k), on ? bounce : easeIn, 0, this.spinsPlate)
        this.spinsPlate.visible = on
        this.layout()
    }

    /** Money rains. */
    rain(count: number, power = 1) {
        const n = this.quiet ? Math.ceil(count / 5) : count
        const s = this.scale
        this.fxTop.spray({ texture: [this.art.get('coin-3'), this.art.get('coin-3'), this.art.get('note')], count: n, x: this.width / 2, y: this.floor + 30, spread: this.width * 0.3, speed: [900 * s * power, 1750 * s * power], angle: [-2.05, -1.1], scale: [0.14 * s, 0.34 * s], gravity: 1800 * s, flip: true, spin: 3, life: [1.4, 2.3], stagger: 1.1 })
        this.fxTop.spray({ texture: this.art.get('spark'), count: Math.ceil(n / 2), x: this.width / 2, y: this.floor, spread: this.width * 0.3, speed: [600 * s, 1500 * s], angle: [-2.3, -0.84], scale: [0.12 * s, 0.4 * s], gravity: 900 * s, spin: 4, life: [0.8, 1.5], stagger: 1, tint: [0xffffff, 0xffe27a] })
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
    }
}

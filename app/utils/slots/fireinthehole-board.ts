// What stands in the shaft: gems, dynamite, lanterns and coins that fall and break, and the closed rock below them.
// Everything in here is in design px (see fireinthehole-art) and clipped to the shaft.
import type { Container, Graphics, Sprite } from 'pixi.js'
import type { FireCell, FireCluster, FireGrid, FireSymbol } from '#shared/slots/fireinthehole'
import { FITH_COLS, FITH_ROWS, FITH_START_ROWS } from '#shared/slots/fireinthehole'
import { CELL_H, CELL_W, SHAFT_H, SHAFT_W, type FithArt, type FithScene, type RockRow } from './fireinthehole-art'
import { FithDigits } from './fireinthehole-digits'
import { type Clock, easeOut, elastic, lerp, rand } from './piggyriot-clock'

export const GEM_TINT: Record<string, number> = { quartz: 0xbfe8ff, amethyst: 0xa65cff, sapphire: 0x4a86ff, emerald: 0x3bea84, ruby: 0xff3b5c, coin: 0xffc23a, lantern: 0xffa83a, dynamite: 0xff5a2a }
/** Where the fuse of a stick ends, design px from the middle of its cell. */
export const FUSE_TIP = { x: 31, y: -28 }
const SIZE = 0.425

const fall = (t: number) => t * t

export const cellX = (col: number) => (col - (FITH_COLS - 1) / 2) * CELL_W
export const cellY = (row: number) => (row + 0.5) * CELL_H

export interface Piece {
    kind: string
    view: Container
    sprite: Sprite
    shadow: Sprite
    label: FithDigits | null
    value: number
    col: number
    row: number
}

export interface BoardHooks {
    /** Something landed. */
    clack: (col: number, piece: Piece, last: boolean) => void
    slab: (row: number) => void
}

export class FithBoard {
    readonly view: Container
    readonly pieces: (Piece | null)[][] = Array.from({ length: FITH_COLS }, () => Array<Piece | null>(FITH_ROWS).fill(null))
    /** Rows blasted open. */
    rows = FITH_START_ROWS
    /** How a coin's worth is written. */
    amount: (value: number) => string = String
    private readonly gems: Container
    private readonly glow: Container
    private readonly rock: Container
    private slabs: { sprite: Sprite, row: RockRow }[] = []
    private halos: Sprite[] = []
    private time = 0
    private glintIn = 900

    constructor(private readonly art: FithArt, private readonly clock: Clock, private readonly hooks: BoardHooks, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        const mask: Graphics = new P.Graphics().rect(-SHAFT_W / 2 - 4, -4, SHAFT_W + 8, SHAFT_H + 6).fill(0xffffff)
        this.view.addChild(mask)
        this.view.mask = mask
        this.glow = new P.Container()
        this.gems = new P.Container()
        this.rock = new P.Container()
        this.view.addChild(this.glow, this.gems, this.rock)
    }

    setScene(scene: FithScene) {
        this.rock.removeChildren().forEach(c => c.destroy())
        this.slabs = scene.rock.map((row, i) => {
            const sprite = new this.art.P.Sprite(row.slab)
            sprite.anchor.set(0.5)
            sprite.scale.set(this.slabScale(row))
            sprite.position.set(row.x, row.y)
            sprite.visible = i + FITH_START_ROWS >= this.rows
            this.rock.addChild(sprite)
            return { sprite, row }
        })
    }

    private slabScale(row: RockRow) {
        return 612 / row.slab.width
    }

    /** The pieces a closed row breaks into, and their scale. */
    rubble(row: number) {
        const slab = this.slabs[row - FITH_START_ROWS]
        return slab ? { row: slab.row, scale: this.slabScale(slab.row) } : null
    }

    open(row: number) {
        const slab = this.slabs[row - FITH_START_ROWS]
        if (slab) slab.sprite.visible = false
        this.rows = Math.max(this.rows, row + 1)
    }

    /** The mine closes up: every open row below the third falls shut again. */
    async close(ms = 260) {
        const open = this.slabs.filter(s => !s.sprite.visible)
        this.rows = FITH_START_ROWS
        if (!open.length) return
        await Promise.all(open.reverse().map(async (slab, i) => {
            const { sprite, row } = slab
            sprite.visible = true
            sprite.y = -240
            await this.clock.tween(ms, k => (sprite.y = lerp(-240, row.y, k)), fall, i * 90, sprite)
            this.hooks.slab(this.slabs.indexOf(slab) + FITH_START_ROWS)
            await this.clock.tween(160, k => (sprite.y = row.y + Math.sin(k * Math.PI) * -7), easeOut, 0, sprite)
        }))
    }

    setRows(rows: number) {
        this.rows = rows
        this.slabs.forEach((s, i) => {
            this.clock.cancel(s.sprite)
            s.sprite.visible = i + FITH_START_ROWS >= rows
            s.sprite.y = s.row.y
        })
    }

    // --- pieces ---------------------------------------------------------------------------------

    make(kind: string, col: number, row: number, value = 0): Piece {
        const { P } = this.art
        const view = new P.Container()
        const shadow = new P.Sprite(this.art.get('shade'))
        shadow.anchor.set(0.5)
        shadow.scale.set(0.92, 0.74)
        shadow.y = 9
        const sprite = new P.Sprite(this.art.get(`sym-${kind}`))
        sprite.anchor.set(0.5)
        sprite.scale.set(SIZE)
        view.addChild(shadow, sprite)
        view.position.set(cellX(col), cellY(row))
        this.gems.addChild(view)
        const piece: Piece = { kind, view, sprite, shadow, label: null, value, col, row }
        if (kind === 'coin') this.price(piece, value)
        return piece
    }

    /** Write what a coin is worth on it. */
    price(piece: Piece, value: number) {
        piece.value = value
        piece.label ??= new FithDigits(this.art)
        if (!piece.label.view.parent) piece.view.addChild(piece.label.view)
        piece.label.set(this.amount(value))
        piece.label.fit(38, 78)
        piece.label.view.y = 2
    }

    /** A tag under a tool: what it does. */
    tag(piece: Piece, text: string) {
        piece.label ??= new FithDigits(this.art)
        piece.view.addChild(piece.label.view)
        piece.label.set(text)
        piece.label.fit(34, 90)
        piece.label.view.y = 28
    }

    /** Loose rock pours through the open rows: the Glitterdeep's way of spinning. */
    async rain(ms: number) {
        const { P } = this.art
        const count = this.quiet ? 6 : 26
        const deep = this.rows * CELL_H + 40
        await Promise.all(Array.from({ length: count }, async (_, i) => {
            const s = new P.Sprite(this.art.get(`rock-${i % 6}`))
            s.anchor.set(0.5)
            s.scale.set(rand(0.14, 0.42))
            s.tint = 0x7a80b8
            s.position.set(rand(-285, 285), -60)
            this.gems.addChild(s)
            const spin = rand(-5, 5)
            await this.clock.tween(rand(300, 430), (k) => {
                s.y = lerp(-60, deep, k)
                s.rotation = spin * k
            }, fall, i / count * (ms - 200))
            s.destroy()
        }))
    }

    put(kind: string, col: number, row: number, value = 0) {
        this.remove(col, row)
        return this.pieces[col]![row] = this.make(kind, col, row, value)
    }

    at(cell: FireCell) {
        return this.pieces[cell.col]![cell.row]!
    }

    remove(col: number, row: number) {
        const piece = this.pieces[col]![row]
        if (piece) this.destroyPiece(piece)
        this.pieces[col]![row] = null
    }

    private destroyPiece(piece: Piece) {
        this.clock.cancel(piece.view)
        this.clock.cancel(piece.sprite)
        piece.view.destroy({ children: true })
    }

    /** Show `grid` as it is, nothing moving. */
    rest(grid: FireGrid, rows: number) {
        this.wipe()
        this.setRows(rows)
        for (let col = 0; col < FITH_COLS; col++) for (let row = 0; row < rows; row++) this.put(grid[col]![row]!, col, row)
    }

    wipe() {
        this.dark()
        for (let col = 0; col < FITH_COLS; col++) for (let row = 0; row < FITH_ROWS; row++) this.remove(col, row)
    }

    /** Everything falls out of the bottom. */
    async clear() {
        this.dark()
        const away: Promise<void>[] = []
        for (let col = 0; col < FITH_COLS; col++) {
            for (let row = 0; row < FITH_ROWS; row++) {
                const piece = this.pieces[col]![row]
                if (!piece) continue
                this.pieces[col]![row] = null
                this.clock.cancel(piece.sprite)
                const y = piece.view.y
                const spin = this.quiet ? 0 : rand(-0.5, 0.5)
                away.push(this.clock.tween(230 + (FITH_ROWS - row) * 14, (k) => {
                    piece.view.y = y + 620 * k
                    piece.view.rotation = spin * k
                }, fall, col * 14 + (this.rows - row) * 16, piece.view).then(() => this.destroyPiece(piece)))
            }
        }
        await Promise.all(away)
    }

    /** One piece falls to where it belongs and settles. */
    async drop(piece: Piece, row: number, delay: number, last: boolean) {
        piece.row = row
        const from = piece.view.y
        const to = cellY(row)
        const ms = 70 + Math.sqrt(Math.max(0, to - from)) * 11.5
        await this.clock.tween(ms, k => (piece.view.y = lerp(from, to, k)), fall, delay, piece.view)
        this.hooks.clack(piece.col, piece, last)
        const { sprite } = piece
        void this.clock.tween(360, (k) => {
            const s = 1 - k
            sprite.scale.set(SIZE * (1 + 0.13 * s), SIZE * (1 - 0.16 * s))
            sprite.y = 8 * s
        }, elastic(2.2, 5), 0, sprite)
    }

    /** A fresh shaft, column by column. `slow` columns keep you waiting. */
    async deal(grid: FireGrid, rows: number, slow: ReadonlySet<number>, landed: (col: number) => void, teasing: (col: number) => void) {
        let gate = Promise.resolve()
        const all: Promise<void>[] = []
        for (let col = 0; col < FITH_COLS; col++) {
            const wait = gate
            const run = (async () => {
                await wait
                if (slow.has(col)) {
                    teasing(col)
                    await this.clock.wait(560)
                }
                await Promise.all(Array.from({ length: rows }, (_, i) => {
                    const row = rows - 1 - i
                    this.remove(col, row)
                    const piece = this.pieces[col]![row] = this.make(grid[col]![row]!, col, row)
                    piece.view.y = -CELL_H * (0.6 + i * 1.12)
                    return this.drop(piece, row, i * 34, i === rows - 1)
                }))
                landed(col)
            })()
            all.push(run)
            gate = slow.has(col) || slow.has(col + 1) ? run : wait.then(() => this.clock.wait(52))
        }
        await Promise.all(all)
    }

    /** What is left drops, and new pieces come in from above. */
    async collapse(grid: FireGrid) {
        const falls: Promise<void>[] = []
        for (let col = 0; col < FITH_COLS; col++) {
            const kept: Piece[] = []
            for (let row = this.rows - 1; row >= 0; row--) {
                const piece = this.pieces[col]![row]
                if (piece) kept.push(piece)
                this.pieces[col]![row] = null
            }
            let fresh = 0
            for (let row = this.rows - 1, i = 0; row >= 0; row--, i++) {
                let piece = kept[i]
                if (!piece) {
                    piece = this.make(grid[col]![row]!, col, row)
                    piece.view.y = -CELL_H * (0.6 + fresh++ * 1.1)
                }
                this.pieces[col]![row] = piece
                if (Math.abs(piece.view.y - cellY(row)) > 1) falls.push(this.drop(piece, row, col * 26 + i * 22, row === 0))
            }
        }
        await Promise.all(falls)
    }

    /** What a blasted row had in it, in place. */
    reveal(row: number, symbols: readonly FireSymbol[], value: (col: number) => number) {
        for (let col = 0; col < FITH_COLS; col++) {
            const piece = this.put(symbols[col]!, col, row, symbols[col] === 'coin' ? value(col) : 0)
            void this.clock.tween(460, k => piece.view.scale.set(k), elastic(1.6, 5), 60 + col * 24, piece.sprite)
        }
    }

    // --- light ---------------------------------------------------------------------------------------

    /** Light up clusters and let the rest step back. */
    light(clusters: readonly Pick<FireCluster, 'gem' | 'cells'>[], strong: boolean) {
        this.dark()
        const on = new Set<Piece>()
        for (const { gem, cells } of clusters) {
            for (const cell of cells) {
                const piece = this.at(cell)
                if (!piece) continue
                on.add(piece)
                this.halo(piece, GEM_TINT[gem]!, strong ? 2.1 : 1.75)
                void this.clock.tween(560, k => piece.sprite.scale.set(SIZE * (1 + Math.sin(k * Math.PI) * (strong ? 0.26 : 0.17))), easeOut, 0, piece.sprite)
            }
        }
        for (const col of this.pieces) for (const piece of col) if (piece && !on.has(piece)) piece.view.tint = 0x776a66
    }

    halo(piece: Piece, tint: number, size: number) {
        const s = new this.art.P.Sprite(this.art.get('soft'))
        s.anchor.set(0.5)
        s.position.copyFrom(piece.view)
        s.scale.set(size)
        s.tint = tint
        s.blendMode = 'add'
        s.alpha = 0
        this.glow.addChild(s)
        this.halos.push(s)
        void this.clock.tween(160, k => (s.alpha = 0.95 * k), easeOut, 0, s)
        return s
    }

    dark() {
        for (const s of this.halos) {
            this.clock.cancel(s)
            s.destroy()
        }
        this.halos = []
        for (const col of this.pieces) for (const piece of col) if (piece) piece.view.tint = 0xffffff
    }

    /** Step back, except for one kind. */
    spotlight(kind: string | null) {
        for (const col of this.pieces) for (const piece of col) if (piece) piece.view.tint = !kind || piece.kind === kind ? 0xffffff : 0x5d5250
    }

    pop(piece: Piece, by = 0.3, ms = 420) {
        return this.clock.tween(ms, k => piece.view.scale.set(1 + by * (1 - k)), elastic(2, 5), 0, piece.sprite).then(() => {
            if (!piece.view.destroyed) piece.view.scale.set(1)
        })
    }

    /** Lift a piece out of the shaft: it is not the board's any more. */
    take(cell: FireCell): Piece | null {
        const piece = this.pieces[cell.col]![cell.row]
        this.pieces[cell.col]![cell.row] = null
        return piece ?? null
    }

    scrap(piece: Piece) {
        this.destroyPiece(piece)
    }

    // --- idle --------------------------------------------------------------------------------------------

    /** `glint` shows a sparkle at a spot in the shaft. */
    tick(ms: number, glint: (x: number, y: number) => void) {
        this.time += ms / 1000
        for (const col of this.pieces) {
            for (const piece of col) {
                if (!piece || this.quiet) continue
                if (piece.kind === 'lantern') piece.sprite.rotation = Math.sin(this.time * 2.1 + piece.col) * 0.07
                else if (piece.kind === 'dynamite') piece.sprite.rotation = Math.sin(this.time * 7 + piece.col) * 0.025
            }
        }
        this.glintIn -= ms
        if (this.glintIn > 0 || this.quiet) return
        this.glintIn = rand(260, 900)
        const piece = this.pieces[Math.floor(Math.random() * FITH_COLS)]![Math.floor(Math.random() * this.rows)]
        if (piece && piece.kind !== 'dynamite') glint(piece.view.x + rand(-26, 26), piece.view.y + rand(-26, 18))
        else if (this.rows < FITH_ROWS) glint(rand(-270, 270), rand(this.rows * CELL_H + 30, SHAFT_H - 20))
    }

    /** Coins on the board, with their pieces. */
    coins() {
        return this.pieces.flat().filter((p): p is Piece => p?.kind === 'coin')
    }
}

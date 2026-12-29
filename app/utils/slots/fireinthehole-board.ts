// What stands in the shaft: gems, dynamite, lanterns and coins that fall and break, and the boulders that close the rows
// below them. Everything in here is in design px (see fireinthehole-art) and clipped to the shaft.
//
// Whoever is made of stone sleeps, until a stick of dynamite lands next to it.
import type { Container, Graphics, Sprite } from 'pixi.js'
import type { FireCell, FireCluster, FireGrid, FireSymbol } from '#shared/slots/fireinthehole'
import { FITH_COLS, FITH_ROWS, FITH_START_ROWS } from '#shared/slots/fireinthehole'
import { CELL_H, CELL_W, type FithArt, type FithPlace, ROCK_K, SHAFT_H, SHAFT_W, SYM_K } from './fireinthehole-art'
import { FithDigits } from './fireinthehole-digits'
import { FithEyes } from './fireinthehole-eyes'
import { type Clock, easeOut, elastic, lerp, rand } from './piggyriot-clock'

export const GEM_TINT: Record<string, number> = { quartz: 0x35cfe6, amethyst: 0xa045f0, sapphire: 0x2c6bff, emerald: 0x16c25c, ruby: 0xf0207a, coin: 0xffc424, lantern: 0xffb21e, dynamite: 0xee2b2b }
/** The line round a winning group: deep enough to stand out from the light behind it. */
const LINE: Record<string, number> = { quartz: 0x0aa5c4, amethyst: 0x8a2be0, sapphire: 0x1f55e6, emerald: 0x0a9c46, ruby: 0xd8106a }
/** Where the eyes of a frightened gem are, half an eye and the gap between them. */
const EYES: Record<string, { x: number, y: number, r: number, gap: number }> = {
    quartz: { x: 1, y: -6, r: 9, gap: 16.5 }, amethyst: { x: 0, y: 9, r: 9.5, gap: 18 }, sapphire: { x: 0, y: -3, r: 10.5, gap: 20 }, emerald: { x: 0, y: -5, r: 10.5, gap: 20 }, ruby: { x: 0, y: -7, r: 10.5, gap: 20 }
}
/** The boulders of rows four, five and six, left to right, and the cells each of them fills. */
const ROCKS = [
    [['b', 1], ['hole', 2], ['gold', 1], ['crack', 2]],
    [['wide', 2], ['gold2', 1], ['c', 1], ['vein', 2]],
    [['gold', 1], ['vein2', 2], ['vein', 2], ['gold2', 1]]
] as const
/** The fuse of a stick, from its cap to its end. */
const FUSE = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12
    const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
    return [b * 0 + c * 26 + d * 33, a * -34 + b * -50 + c * -48 + d * -33] as const
})

const along = (t: number) => {
    const f = Math.max(0, Math.min(0.9999, t)) * (FUSE.length - 1)
    const i = Math.floor(f)
    const [a, b] = [FUSE[i]!, FUSE[i + 1]!]
    return { x: lerp(a[0], b[0], f - i), y: lerp(a[1], b[1], f - i) }
}

const fall = (t: number) => t * t

export const cellX = (col: number) => (col - (FITH_COLS - 1) / 2) * CELL_W
export const cellY = (row: number) => (row + 0.5) * CELL_H

/** What a stick of dynamite makes of it all. */
export type StickMood = 'smug' | 'worry' | 'panic'

export interface Piece {
    kind: string
    /** Falls and flies. */
    view: Container
    /** Squashes, turns and trembles in it. */
    body: Container
    eyes: FithEyes | null
    fuse: Graphics | null
    flash: Sprite | null
    mouth: Sprite | null
    mood: StickMood
    /** 1 whole, 0 burnt down. */
    burn: number
    lit: boolean
    /** How scared it is, and of what. */
    fear: number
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

interface RockRow {
    view: Container
    /** What shows between the boulders. */
    dark: Graphics
    stones: { sprite: Sprite, x: number, y: number, kind: string, phase: number }[]
    /** How much it shakes. */
    fear: number
}

export class FithBoard {
    readonly view: Container
    readonly pieces: (Piece | null)[][] = Array.from({ length: FITH_COLS }, () => Array<Piece | null>(FITH_ROWS).fill(null))
    /** Rows blasted open. */
    rows = FITH_START_ROWS
    /** How a coin's worth is written. */
    amount: (value: number) => string = String
    /** Somebody lives in row four. */
    readonly lurker: { eyes: FithEyes, x: number, y: number, up: number, hide: number }
    place: FithPlace = 'mine'
    private readonly gems: Container
    private readonly under: Container
    private readonly back: Sprite
    private readonly rock: RockRow[]
    private marks: Container[] = []
    private time = 0
    private glintIn = 900
    private wanderIn = 0

    constructor(private readonly art: FithArt, private readonly clock: Clock, private readonly hooks: BoardHooks, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        const mask: Graphics = new P.Graphics().rect(-SHAFT_W / 2, 0, SHAFT_W, SHAFT_H).fill(0xffffff)
        this.view.addChild(mask)
        this.view.mask = mask
        this.back = new P.Sprite(art.get('shaft-mine'))
        this.back.position.set(-SHAFT_W / 2, 0)
        this.under = new P.Container()
        this.gems = new P.Container()
        const rock = new P.Container()
        this.view.addChild(this.back, this.under, rock, this.gems)

        const eyes = new FithEyes(art, 19, 36, 0x4a4090)
        this.lurker = { eyes, x: 0, y: 0, up: 1, hide: 0 }
        this.rock = ROCKS.map((stones, i) => {
            const view = new P.Container()
            view.y = cellY(i + FITH_START_ROWS)
            const dark = new P.Graphics().rect(-SHAFT_W / 2, -CELL_H / 2, SHAFT_W, CELL_H).fill(0xffffff)
            view.addChild(dark)
            let at = -SHAFT_W / 2
            const row: RockRow = { view, dark, stones: [], fear: 0 }
            for (const [kind, cells] of stones) {
                const sprite = new P.Sprite(art.get(`rock-${kind}`))
                sprite.anchor.set(0.5)
                sprite.scale.set(ROCK_K)
                const x = at + cells * CELL_W / 2
                sprite.x = x
                at += cells * CELL_W
                view.addChild(sprite)
                row.stones.push({ sprite, x, y: 0, kind, phase: rand(0, 6) })
                if (kind !== 'hole') continue
                // Clipped to the burrow, so ducking looks like ducking.
                const den = new P.Container()
                den.position.set(x, -2.5)
                const lid = new P.Graphics().ellipse(0, 0, 41, 28).fill(0xffffff)
                den.addChild(lid, eyes.view)
                eyes.view.mask = lid
                view.addChild(den)
                Object.assign(this.lurker, { x, y: view.y })
            }
            rock.addChild(view)
            return row
        })
        this.dress('mine')
    }

    /** The colours of this place. */
    dress(place: FithPlace) {
        this.place = place
        this.back.texture = this.art.get(`shaft-${place}`)
        for (const row of this.rock) row.dark.tint = place === 'mine' ? 0x2b2459 : 0x0e2940
        for (const row of this.rock) for (const s of row.stones) s.sprite.texture = this.art.get(`${place === 'mine' ? 'rock' : 'cool'}-${s.kind}`)
    }

    // --- the closed rows ------------------------------------------------------------------------

    open(row: number) {
        const rock = this.rock[row - FITH_START_ROWS]
        if (rock) rock.view.visible = false
        this.rows = Math.max(this.rows, row + 1)
    }

    /** The lurker is home. */
    get lurking() {
        return this.rock[0]!.view.visible && this.place === 'mine'
    }

    /** The mine closes up: every open row below the third falls shut again. */
    async close(ms = 260) {
        const open = this.rock.filter(r => !r.view.visible)
        this.rows = FITH_START_ROWS
        if (!open.length) return
        await Promise.all(open.reverse().map(async (rock, i) => {
            const { view } = rock
            const row = this.rock.indexOf(rock) + FITH_START_ROWS
            const y = cellY(row)
            view.visible = true
            view.y = -CELL_H
            await this.clock.tween(ms, k => (view.y = lerp(-CELL_H, y, k)), fall, i * 90, view)
            this.hooks.slab(row)
            await this.clock.tween(160, k => (view.y = y + Math.sin(k * Math.PI) * -7), easeOut, 0, view)
        }))
    }

    setRows(rows: number) {
        this.rows = rows
        this.rock.forEach((r, i) => {
            this.clock.cancel(r.view)
            r.view.visible = i + FITH_START_ROWS >= rows
            r.view.y = cellY(i + FITH_START_ROWS)
            r.fear = 0
        })
    }

    // --- pieces ---------------------------------------------------------------------------------

    make(kind: string, col: number, row: number, value = 0): Piece {
        const { P } = this.art
        const view = new P.Container()
        const body = new P.Container()
        const texture = this.art.get(`sym-${kind}`)
        for (const shadow of [true, false]) {
            const s = new P.Sprite(texture)
            s.anchor.set(0.5)
            s.scale.set(SYM_K)
            if (shadow) {
                s.position.set(3.5, 5.5)
                s.tint = this.place === 'mine' ? 0x8a4a16 : 0x020a18
                s.alpha = this.place === 'mine' ? 0.3 : 0.5
            }
            body.addChild(s)
        }
        view.addChild(body)
        view.position.set(cellX(col), cellY(row))
        this.gems.addChild(view)
        const piece: Piece = { kind, view, body, eyes: null, fuse: null, flash: null, mouth: null, mood: 'smug', burn: 1, lit: false, fear: 0, label: null, value, col, row }
        if (kind === 'coin') this.price(piece, value)
        if (kind === 'dynamite') this.wake(piece)
        return piece
    }

    /** Give a stick its face and its fuse. */
    private wake(piece: Piece) {
        const { P } = this.art
        // A comic flash behind it: the one thing on the board that must be seen first.
        const flash = piece.flash = new P.Sprite(this.art.get('flash'))
        flash.anchor.set(0.5)
        flash.scale.set(0.5)
        piece.view.addChildAt(flash, 0)
        const fuse = piece.fuse = new P.Graphics()
        piece.body.addChildAt(fuse, 0)
        const mouth = piece.mouth = new P.Sprite()
        mouth.anchor.set(0.5)
        mouth.scale.set(0.15)
        mouth.position.set(0, 2)
        const eyes = piece.eyes = new FithEyes(this.art, 13.5, 25, 0xff5a48)
        eyes.view.y = -17
        piece.body.addChild(mouth, eyes.view)
        this.mood(piece, 'smug')
        this.burnTo(piece, 1)
    }

    mood(piece: Piece, mood: StickMood) {
        piece.mood = mood
        if (!piece.eyes || !piece.mouth) return
        piece.mouth.texture = this.art.get(`mouth-${{ smug: 'grin', worry: 'worry', panic: 'scream' }[mood]}`)
        piece.eyes.feel({ smug: { lid: 0.36, slant: 0.24 }, worry: { lid: 0.2, slant: -0.3, pupil: 0.8 }, panic: { pupil: 0.45 } }[mood])
        if (mood !== 'smug') piece.eyes.gaze(0.7, -0.9)
    }

    burnTo(piece: Piece, left: number) {
        piece.burn = left
        const g = piece.fuse
        if (!g) return
        g.clear()
        const end = along(left)
        if (left <= 0.02) return
        const n = Math.floor(left * (FUSE.length - 1))
        const path = () => {
            FUSE.slice(0, n + 1).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
            g.lineTo(end.x, end.y)
        }
        path()
        g.stroke({ width: 8.5, color: 0x8a5a2c, cap: 'round', join: 'round' })
        path()
        g.stroke({ width: 5, color: 0xffe9bd, cap: 'round', join: 'round' })
    }

    /** Where the fuse of a stick burns, in the shaft. */
    tip(piece: Piece) {
        const { x, y } = along(piece.burn)
        const r = piece.body.rotation
        return { x: piece.view.x + x * Math.cos(r) - y * Math.sin(r), y: piece.view.y + x * Math.sin(r) + y * Math.cos(r) }
    }

    /** Every stone next to a stick opens its eyes; the rest sleeps on. */
    fret() {
        for (let col = 0; col < FITH_COLS; col++) {
            for (let row = 0; row < this.rows; row++) {
                const piece = this.pieces[col]![row]
                const spot = piece && EYES[piece.kind]
                if (!piece || !spot) continue
                const stick = this.nearest(col, row)
                if (stick && !piece.eyes) {
                    const eyes = piece.eyes = new FithEyes(this.art, spot.r, spot.gap, GEM_TINT[piece.kind]!)
                    eyes.view.position.set(spot.x, spot.y)
                    eyes.feel({ pupil: 0.62, slant: -0.3 })
                    piece.body.addChild(eyes.view)
                    void this.clock.tween(300, k => eyes.view.scale.set(Math.max(0.01, k)), elastic(1.4, 5), rand(0, 140), eyes)
                }
                piece.fear = stick ? 1 : 0
                if (stick) piece.eyes!.gaze((stick.col - col) * 0.9, (stick.row - row) * 0.9)
                else if (piece.eyes) {
                    this.clock.cancel(piece.eyes)
                    piece.eyes.view.destroy({ children: true })
                    piece.eyes = null
                }
            }
        }
        const low = this.sticks().filter(p => p.row === this.rows - 1)
        this.rock.forEach((r, i) => (r.fear = low.length && i + FITH_START_ROWS === this.rows ? 1 : 0))
    }

    private nearest(col: number, row: number) {
        let best: Piece | null = null
        for (const stick of this.sticks()) {
            if (Math.abs(stick.col - col) > 1 || Math.abs(stick.row - row) > 1) continue
            if (!best || Math.hypot(stick.col - col, stick.row - row) < Math.hypot(best.col - col, best.row - row)) best = stick
        }
        return best
    }

    sticks() {
        return this.pieces.flat().filter((p): p is Piece => p?.kind === 'dynamite')
    }

    /** Write what a coin is worth on it. */
    price(piece: Piece, value: number) {
        piece.value = value
        piece.label ??= new FithDigits(this.art)
        if (!piece.label.view.parent) piece.body.addChild(piece.label.view)
        piece.label.set(this.amount(value))
        piece.label.fit(32, 66)
    }

    /** A tag under a tool: what it does. */
    tag(piece: Piece, text: string) {
        piece.label ??= new FithDigits(this.art)
        piece.view.addChild(piece.label.view)
        piece.label.set(text)
        piece.label.fit(34, 90)
        piece.label.view.y = 26
    }

    /** Loose rock pours through the open rows: the Glitterdeep's way of spinning. */
    async rain(ms: number) {
        const { P } = this.art
        const count = this.quiet ? 6 : 18
        const deep = this.rows * CELL_H + 40
        await Promise.all(Array.from({ length: count }, async (_, i) => {
            const s = new P.Sprite(this.art.get(`bit-${i % 3}`))
            s.anchor.set(0.5)
            s.scale.set(rand(0.14, 0.36))
            s.tint = 0x5f9fb5
            s.position.set(rand(-285, 285), -60)
            this.under.addChild(s)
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
        this.clock.cancel(piece.body)
        if (piece.eyes) this.clock.cancel(piece.eyes)
        piece.view.destroy({ children: true })
    }

    /** Show `grid` as it is, nothing moving. */
    rest(grid: FireGrid, rows: number) {
        this.wipe()
        this.setRows(rows)
        for (let col = 0; col < FITH_COLS; col++) for (let row = 0; row < rows; row++) this.put(grid[col]![row]!, col, row)
        this.fret()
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
                this.clock.cancel(piece.body)
                const y = piece.view.y
                const spin = this.quiet ? 0 : rand(-0.5, 0.5)
                // Behind the boulders, down the back of the shaft.
                this.under.addChild(piece.view)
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
        const { body } = piece
        void this.clock.tween(360, (k) => {
            const s = 1 - k
            body.scale.set(1 + 0.13 * s, 1 - 0.16 * s)
            body.y = 8 * s
        }, elastic(2.2, 5), 0, body)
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
        this.fret()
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
        this.fret()
    }

    /** What a blasted row had in it, in place. */
    reveal(row: number, symbols: readonly FireSymbol[], value: (col: number) => number) {
        for (let col = 0; col < FITH_COLS; col++) {
            const piece = this.put(symbols[col]!, col, row, symbols[col] === 'coin' ? value(col) : 0)
            void this.clock.tween(460, k => piece.view.scale.set(k), elastic(1.6, 5), 60 + col * 24, piece.view)
        }
    }

    // --- winning -------------------------------------------------------------------------------------

    /** One line round every winning group, all at once; the gems in it jump. The rest pales only for a `strong` win. */
    outline(clusters: readonly Pick<FireCluster, 'gem' | 'cells'>[], strong: boolean) {
        this.dark()
        if (strong) {
            const on = new Set(clusters.flatMap(c => c.cells.map(cell => this.at(cell))))
            for (const col of this.pieces) for (const piece of col) if (piece && !on.has(piece)) piece.view.alpha = 0.34
        }
        for (const { gem, cells } of clusters) {
            const g = new this.art.P.Graphics()
            const trace = () => {
                for (const loop of loops(cells)) {
                    const n = loop.length
                    for (let i = 0; i < n; i++) {
                        const [a, b, c] = [loop[(i + n - 1) % n]!, loop[i]!, loop[(i + 1) % n]!]
                        const r = 24
                        const p = { x: b.x + Math.sign(a.x - b.x) * r, y: b.y + Math.sign(a.y - b.y) * r }
                        const q = { x: b.x + Math.sign(c.x - b.x) * r, y: b.y + Math.sign(c.y - b.y) * r }
                        if (!i) g.moveTo(p.x, p.y)
                        else g.lineTo(p.x, p.y)
                        g.quadraticCurveTo(b.x, b.y, q.x, q.y)
                    }
                    g.closePath()
                }
            }
            trace()
            g.fill({ color: 0xffffff, alpha: 0.62 })
            trace()
            g.stroke({ width: 13, color: 0xffffff })
            trace()
            g.stroke({ width: 7, color: LINE[gem]! })
            this.under.addChild(g)
            this.marks.push(g)
            void this.clock.tween(160, k => (g.alpha = k), easeOut, 0, g)
            for (const [i, cell] of cells.entries()) {
                const piece = this.at(cell)
                if (piece) void this.clock.tween(430, (k) => {
                    const s = Math.sin(k * Math.PI)
                    piece.body.y = -(strong ? 17 : 11) * s
                    piece.body.scale.set(1 + 0.1 * s)
                    piece.body.rotation = Math.sin(k * Math.PI * 2) * 0.1
                }, t => t, i * 18, piece.body)
            }
        }
    }

    /** A burst of light behind a piece. */
    halo(piece: Piece, tint: number, size: number) {
        const s = new this.art.P.Sprite(this.art.get('soft'))
        s.anchor.set(0.5)
        s.position.copyFrom(piece.view)
        s.scale.set(size)
        s.tint = tint
        s.alpha = 0
        this.under.addChild(s)
        this.marks.push(s)
        void this.clock.tween(160, k => (s.alpha = 0.95 * k), easeOut, 0, s)
        return s
    }

    dark() {
        for (const s of this.marks) {
            this.clock.cancel(s)
            s.destroy()
        }
        this.marks = []
        for (const col of this.pieces) for (const piece of col) if (piece) piece.view.alpha = 1
    }

    /** Everything steps back, except for one kind: the lanterns, on the way down. */
    spotlight(kind: string) {
        for (const col of this.pieces) for (const piece of col) if (piece) piece.view.alpha = piece.kind === kind ? 1 : 0.32
    }

    pop(piece: Piece, by = 0.3, ms = 420) {
        return this.clock.tween(ms, k => piece.view.scale.set(1 + by * (1 - k)), elastic(2, 5), 0, piece.view).then(() => {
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

    // --- every frame --------------------------------------------------------------------------------------

    /** `glint` shows a sparkle at a spot in the shaft. `eye` is what everybody looks at, if anything. */
    tick(ms: number, eye: { x: number, y: number } | null, glint: (x: number, y: number) => void) {
        this.time += ms / 1000
        const t = this.time
        for (const col of this.pieces) {
            for (const piece of col) {
                if (!piece) continue
                piece.eyes?.tick(ms, !piece.fear && piece.mood === 'smug')
                if (piece.kind === 'dynamite' && piece.mood === 'smug' && eye) piece.eyes!.at(eye.x, eye.y, piece.view, 260)
                if (piece.flash) {
                    const heat = { smug: 0, worry: 0.06, panic: 0.16 }[piece.mood]
                    piece.flash.rotation = this.quiet ? 0 : t * (0.35 + heat * 14)
                    piece.flash.scale.set(0.54 * (1 + heat + (this.quiet ? 0 : Math.sin(t * (5 + heat * 90)) * (0.035 + heat * 0.3))))
                }
                if (this.quiet) continue
                const { body } = piece
                if (piece.kind === 'lantern') body.rotation = Math.sin(t * 2.1 + piece.col) * 0.07
                else if (piece.kind === 'dynamite') {
                    const shake = { smug: 0, worry: 1, panic: 2.6 }[piece.mood]
                    body.rotation = (piece.mood === 'smug' ? 0.06 + Math.sin(t * 2.4 + piece.col) * 0.05 : Math.sin(t * 34) * 0.03 * shake)
                    body.x = Math.sin(t * 61 + piece.col) * shake
                } else if (piece.fear) {
                    body.x = Math.sin(t * 47 + piece.col * 2 + piece.row) * 0.9 * piece.fear
                } else body.x = 0
            }
        }
        this.stones(ms, eye)
        this.glintIn -= ms
        if (this.glintIn > 0 || this.quiet) return
        this.glintIn = rand(500, 1300)
        if (Math.random() < 0.6 && this.rows < FITH_ROWS) {
            // Gold in the rock asks for attention.
            const row = Math.floor(rand(this.rows, FITH_ROWS))
            const gold = this.rock[row - FITH_START_ROWS]!.stones.filter(s => s.kind.startsWith('gold') || s.kind.startsWith('vein'))
            const stone = gold[Math.floor(Math.random() * gold.length)]
            if (stone) return glint(stone.x + (stone.kind.startsWith('vein') ? rand(-50, 45) : -12), cellY(row) + (stone.kind.startsWith('vein') ? -4 : -14))
        }
        const piece = this.pieces[Math.floor(Math.random() * FITH_COLS)]![Math.floor(Math.random() * this.rows)]
        if (piece && !piece.eyes && !piece.label) glint(piece.view.x - 14, piece.view.y - 18)
    }

    private stones(ms: number, eye: { x: number, y: number } | null) {
        const t = this.time
        for (const row of this.rock) {
            if (!row.view.visible) continue
            for (const s of row.stones) {
                const k = this.quiet ? 0 : row.fear
                s.sprite.position.set(s.x + Math.sin(t * 53 + s.phase) * 1.1 * k, s.y + Math.cos(t * 44 + s.phase * 2) * 0.8 * k)
            }
        }
        // Whoever is in the hole: curious by nature, gone when it matters.
        const l = this.lurker
        if (!this.rock[0]!.view.visible) return
        l.hide -= ms
        const scared = this.rock[0]!.fear > 0
        const stick = scared ? this.sticks().toSorted((a, b) => Math.hypot(a.view.x - l.x, a.view.y - l.y) - Math.hypot(b.view.x - l.x, b.view.y - l.y))[0] : undefined
        l.eyes.feel(scared ? { pupil: 0.5 } : { lid: 0.2 })
        if (stick) l.eyes.at(stick.view.x, stick.view.y, l, 90)
        else if (eye) l.eyes.at(eye.x, eye.y, l, 200)
        else {
            this.wanderIn -= ms
            if (this.wanderIn < 0) {
                this.wanderIn = rand(900, 2600)
                l.eyes.gaze(rand(-1, 1), rand(-0.9, 0.3))
            }
        }
        l.up += ((l.hide > 0 ? 0 : 1) - l.up) * (1 - Math.exp(-ms / 70))
        l.eyes.view.y = 2 + (1 - l.up) * 56
        l.eyes.tick(ms, !scared)
    }

    /** A bang or a poke: down it goes for a moment. */
    duck(ms = 1200) {
        this.lurker.hide = ms
    }

    /** Coins on the board, with their pieces. */
    coins() {
        return this.pieces.flat().filter((p): p is Piece => p?.kind === 'coin')
    }
}

/** The edges of a group of cells as closed loops of corners, pulled in a little so that two groups never share a line. */
function loops(cells: readonly FireCell[]): { x: number, y: number }[][] {
    const inset = 6
    const has = new Set(cells.map(c => `${c.col}:${c.row}`))
    const on = (c: number, r: number) => has.has(`${c}:${r}`)
    // Clockwise round every cell; edges between two cells fall away.
    const next = new Map<string, { x: number, y: number, dx: number, dy: number }[]>()
    const edge = (x: number, y: number, dx: number, dy: number) => {
        const key = `${x}:${y}`
        next.set(key, [...next.get(key) ?? [], { x, y, dx, dy }])
    }
    for (const { col: c, row: r } of cells) {
        if (!on(c, r - 1)) edge(c, r, 1, 0)
        if (!on(c + 1, r)) edge(c + 1, r, 0, 1)
        if (!on(c, r + 1)) edge(c + 1, r + 1, -1, 0)
        if (!on(c - 1, r)) edge(c, r + 1, 0, -1)
    }
    const out: { x: number, y: number }[][] = []
    for (;;) {
        const first = [...next.values()].find(list => list.length)?.[0]
        if (!first) return out
        const path: typeof first[] = []
        let at = first
        do {
            path.push(at)
            const list: typeof first[] = next.get(`${at.x + at.dx}:${at.y + at.dy}`)!
            // Where two cells only touch in a corner, stay with the cell we are going round.
            const turn = at
            at = list.find(e => e.dx === -turn.dy && e.dy === turn.dx) ?? list[0]!
            list.splice(list.indexOf(at), 1)
        } while (at !== first)
        const loop: { x: number, y: number }[] = []
        path.forEach((e, i) => {
            const before = path[(i + path.length - 1) % path.length]!
            if (before.dx === e.dx && before.dy === e.dy) return
            // Inwards is to the right of the way we go.
            loop.push({ x: cellX(e.x) - CELL_W / 2 + (-before.dy - e.dy) * inset, y: e.y * CELL_H + (before.dx + e.dx) * inset })
        })
        out.push(loop)
    }
}

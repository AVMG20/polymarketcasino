// Spiñata's reels: paper cut-outs on threads. They run down the crepe behind the window and
// swing a little when a reel stops. Winning lines are crepe streamers woven behind them.
import type { Container, Graphics, MeshRope, Point, Sprite } from 'pixi.js'
import { PAYLINES, SPN_COLS, SPN_ROWS, type Cell, type LineWin, type SpinSymbol } from '#shared/slots/spinata'
import { CELL_H, CELL_W, PAPER, type SpinataArt } from './spinata-art'
import { backOut, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand, type SpinataClock } from './spinata-clock'

export const WIN_W = CELL_W * SPN_COLS
export const WIN_H = CELL_H * SPN_ROWS
/** Rendered at twice the design size. */
const SIZE = 0.5
/** The thread's end, above the middle of a symbol. */
const HANG = CELL_H * 0.42

/** What rushes past between two results: mostly letters, like the real thing. */
const PASSING: readonly SpinSymbol[] = ['ten', 'jack', 'queen', 'king', 'ace', 'maracas', 'cactus', 'sombrero', 'flower', 'ten', 'queen', 'jack', 'bonus', 'scatter', 'wild']
export const LINE_DYES = [PAPER.pink, PAPER.teal, PAPER.orange, PAPER.purple, 0x1787dd, PAPER.lime, PAPER.yellow]

/** The middle of a cell; the window's floor is y 0, row 0 is on top. */
export const cellAt = (col: number, row: number) => ({ x: (col - (SPN_COLS - 1) / 2) * CELL_W, y: (row - SPN_ROWS + 0.5) * CELL_H })

class Reel {
    readonly view: Container
    readonly cells: Sprite[] = []
    pos = 0
    speed = 0
    spinning = false
    sway = 0
    swaySpeed = 0
    private readonly set = new Map<number, SpinSymbol>()

    constructor(private readonly art: SpinataArt, readonly col: number) {
        this.view = new art.P.Container()
        this.view.x = cellAt(col, 0).x
        for (let i = 0; i < SPN_ROWS + 2; i++) {
            const s = new art.P.Sprite()
            this.cells.push(s)
            this.view.addChild(s)
        }
    }

    symbol(index: number): SpinSymbol {
        let symbol = this.set.get(index)
        if (!symbol) {
            symbol = PASSING[Math.floor(Math.random() * PASSING.length)]!
            this.set.set(index, symbol)
        }
        return symbol
    }

    place(symbols: readonly SpinSymbol[]) {
        this.set.clear()
        this.pos = 0
        symbols.forEach((symbol, row) => this.set.set(row, symbol))
        this.speed = 0
        this.spinning = false
        this.draw()
    }

    /** Queue symbols `ahead` rows further on; returns the row index to stop at. */
    queue(symbols: readonly SpinSymbol[], ahead: number): number {
        const at = Math.floor(this.pos) - ahead
        for (const key of this.set.keys()) if (key < at - 1 || key > this.pos + 4) this.set.delete(key)
        symbols.forEach((symbol, row) => this.set.set(at + row, symbol))
        return at
    }

    draw() {
        const base = Math.floor(this.pos)
        const blur = Math.abs(this.speed) > 9
        this.cells.forEach((s, i) => {
            const index = base + i - 1
            const name = this.symbol(index)
            s.texture = this.art.get(blur ? `${name}~` : name)
            const h = blur ? 220 : s.texture.orig.height * SIZE
            s.anchor.set(0.5, (h / 2 - HANG) / h)
            s.position.set(0, cellAt(0, index - this.pos).y - HANG)
            s.scale.set(blur ? 1 : SIZE)
        })
    }

    at(row: number): Sprite {
        return this.cells[row + 1]!
    }
}

export class SpinataReels {
    readonly view: Container
    private readonly reels: Reel[] = []
    private readonly night: Sprite
    private readonly glow: Container
    private readonly ribbons: Container
    private readonly layer: Container
    private readonly shade: Sprite
    private readonly dark: Graphics
    private run = 0
    private time = 0

    constructor(private readonly art: SpinataArt, private readonly clock: SpinataClock, private readonly quiet: boolean, private readonly stopped: (col: number, x: number) => void) {
        const { P } = art
        this.view = new P.Container()
        const mask = new P.Graphics().rect(-WIN_W / 2, -WIN_H, WIN_W, WIN_H).fill(0xffffff)
        this.view.addChild(mask)
        this.view.mask = mask
        const sheet = (name: string) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(0.5, 1)
            s.width = WIN_W
            s.height = WIN_H
            this.view.addChild(s)
            return s
        }
        sheet('back-day')
        this.night = sheet('back-night')
        this.night.alpha = 0
        this.glow = new P.Container()
        this.ribbons = new P.Container()
        this.layer = new P.Container()
        this.dark = new P.Graphics().rect(-WIN_W / 2, -WIN_H, WIN_W, WIN_H).fill(0x2a0f38)
        this.dark.alpha = 0
        this.view.addChild(this.dark, this.glow, this.ribbons, this.layer)
        for (let col = 0; col < SPN_COLS; col++) {
            const reel = new Reel(art, col)
            this.reels.push(reel)
            this.layer.addChild(reel.view)
        }
        this.shade = sheet('shade')
    }

    set nightfall(k: number) {
        this.night.alpha = k
        this.shade.tint = k > 0.5 ? 0x4a3a90 : 0xffffff
    }

    tick(ms: number) {
        const dt = Math.min(ms, 40) / 1000
        this.time += dt
        for (const reel of this.reels) {
            if (reel.spinning) reel.pos += reel.speed * dt * Math.min(this.clock.rate, 1.6)
            if (reel.spinning || reel.speed) reel.draw()
            reel.swaySpeed += (-150 * reel.sway - 6.5 * reel.swaySpeed) * dt
            reel.sway += reel.swaySpeed * dt
            const idle = this.quiet || reel.spinning ? 0 : 0.008
            reel.cells.forEach((s, i) => {
                if (!this.clock.has(s)) s.rotation = reel.sway * (1 + i * 0.16) + idle * Math.sin(this.time * 1.5 + i * 1.7 + reel.col)
            })
        }
    }

    rest(grid: readonly (readonly SpinSymbol[])[]) {
        this.reels.forEach((reel, col) => reel.place(grid[col]!))
    }

    start() {
        this.clear()
        this.reels.forEach((reel, i) => {
            const from = reel.pos
            reel.spinning = false
            void this.clock.tween(130, (k) => {
                reel.pos = from + k * 0.28
                reel.draw()
            }, easeOut, i * 26, reel).then(() => {
                if (reel.spinning) return
                reel.spinning = true
                reel.speed = -13
                void this.clock.tween(150, k => (reel.speed = lerp(-13, -30, k)), easeIn, 0, reel.view)
            })
        })
    }

    /** Stop on `grid`, left to right. `slow` reels take their time; `landed` hears every stop. */
    async land(grid: readonly (readonly SpinSymbol[])[], slow: ReadonlySet<number>, landed: (col: number) => void, tease: (col: number) => void) {
        let at = 200
        await Promise.all(this.reels.map(async (reel, col) => {
            at += slow.has(col) ? 880 : col ? 140 : 0
            if (slow.has(col)) void this.clock.wait(at - 780).then(() => tease(col))
            await this.clock.wait(at)
            const v = Math.max(17, Math.abs(reel.speed))
            const stop = reel.queue(grid[col]!, 4)
            const from = reel.pos
            this.clock.cancel(reel.view)
            this.clock.cancel(reel)
            reel.spinning = false
            const ms = (from - stop) * 3.7 / v * 1000
            void this.clock.wait(ms * 0.44).then(() => {
                reel.swaySpeed = this.quiet ? 0 : (col % 2 ? -1 : 1) * rand(0.9, 1.3)
                this.stopped(col, reel.view.x)
                landed(col)
            })
            await this.clock.tween(ms, (k) => {
                const before = reel.pos
                reel.pos = lerp(from, stop, k)
                reel.speed = (reel.pos - before) * 60
                reel.draw()
            }, backOut(0.8), 0, reel)
            reel.place(grid[col]!)
        }))
    }

    /** A cell's sprite and where its middle is, window px. */
    cell(col: number, row: number) {
        return { sprite: this.reels[col]!.at(row), ...cellAt(col, row) }
    }

    // --- wins ------------------------------------------------------------------------------

    clear() {
        this.run++
        for (const box of [this.glow, this.ribbons]) box.removeChildren().forEach(c => c.destroy())
        this.clock.cancel(this.dark)
        this.dark.alpha = 0
        for (const reel of this.reels) {
            for (const cell of reel.cells) {
                this.clock.cancel(cell)
                cell.alpha = 1
            }
            reel.draw()
        }
    }

    /** These cells step forward, the rest falls back. */
    light(cells: readonly Cell[], grid: readonly (readonly SpinSymbol[])[], tint = 0xffb52e, big = false) {
        const keep = new Set(cells.map(c => c.col * SPN_ROWS + c.row))
        this.reels.forEach((reel, col) => {
            for (let row = 0; row < SPN_ROWS; row++) {
                const s = reel.at(row)
                if (keep.has(col * SPN_ROWS + row)) this.act(grid[col]![row]!, s, col, big)
                else s.alpha = 0.3
            }
        })
        for (const key of keep) {
            const { x, y } = cellAt(Math.floor(key / SPN_ROWS), key % SPN_ROWS)
            const g = new this.art.P.Sprite(this.art.get('soft'))
            g.anchor.set(0.5)
            g.tint = tint
            g.position.set(x, y)
            this.glow.addChild(g)
            void this.clock.tween(420, (k) => {
                if (g.destroyed) return
                g.scale.set(lerp(0.7, 1.7, k))
                g.alpha = 0.85
            }, backOut(1.2))
        }
    }

    /** Each symbol wins in its own way. */
    private act(name: SpinSymbol, s: Sprite, col: number, big: boolean) {
        const run = this.run
        const up = SIZE * (big ? 1.14 : 1.09)
        const y = s.y
        const go = (ms: number, f: (k: number) => void) => void this.clock.tween(ms, (k) => {
            if (run === this.run) f(k)
        }, linear, col * 45, s)
        if (name === 'maracas') {
            go(900, (k) => {
                s.rotation = Math.sin(k * Math.PI * 10) * 0.16 * (1 - k)
                s.scale.set(up)
            })
        } else if (name === 'sombrero') {
            go(860, (k) => {
                s.y = y - Math.sin(Math.min(1, k * 1.5) * Math.PI) * 24
                s.rotation = Math.sin(k * Math.PI * 2) * 0.3 * (1 - k)
                s.scale.set(up)
            })
        } else if (name === 'flower') {
            go(1000, (k) => {
                s.scale.set(up * (0.72 + 0.28 * elastic(1.6, 5)(k)))
                s.rotation = (1 - easeOut(k)) * -0.5
            })
        } else if (name === 'cactus') {
            go(820, (k) => {
                const beat = Math.sin(k * Math.PI * 4) * (1 - k)
                s.scale.set(up * (1 + beat * 0.07), up * (1 - beat * 0.1))
                s.rotation = Math.sin(k * Math.PI * 4) * 0.1 * (1 - k)
            })
        } else if (name === 'wild' || name === 'scatter' || name === 'bonus') {
            go(980, (k) => {
                s.scale.set(up * (1 + Math.sin(k * Math.PI) * 0.14))
                s.rotation = Math.sin(k * Math.PI * 6) * 0.13 * (1 - k)
            })
        } else {
            go(560, (k) => {
                s.scale.set(lerp(SIZE, up, Math.min(1, k * 3)) * (1 + Math.sin(k * Math.PI) * 0.08))
                s.rotation = Math.sin(k * Math.PI * 2) * 0.07 * (1 - k)
            })
        }
    }

    /** Pull a streamer along a payline, behind the symbols. */
    streamer(win: LineWin, dye: number) {
        const { P } = this.art
        const rows = PAYLINES[win.line]!
        const knots = [-0.62, ...rows.map((_, i) => i), 4.62].map((c, i) => ({ x: cellAt(c, 0).x, y: cellAt(0, rows[Math.max(0, Math.min(4, i - 1))]!).y }))
        const path: { x: number, y: number }[] = []
        for (let i = 0; i < knots.length - 1; i++) {
            for (let q = 0; q < 9; q++) {
                const t = q / 9
                path.push({ x: lerp(knots[i]!.x, knots[i + 1]!.x, t), y: lerp(knots[i]!.y, knots[i + 1]!.y, easeInOut(t)) })
            }
        }
        path.push(knots.at(-1)!)
        const points: Point[] = path.map(p => new P.Point(p.x, p.y))
        const rope: MeshRope = new P.MeshRope({ texture: this.art.get('streamer'), points })
        rope.tint = dye
        this.ribbons.addChild(rope)
        void this.clock.tween(360, (k) => {
            if (rope.destroyed) return
            const head = k * (path.length - 1)
            path.forEach((p, i) => {
                const j = Math.min(i, head)
                const a = path[Math.floor(j)]!
                const b = path[Math.min(path.length - 1, Math.floor(j) + 1)]!
                const wave = Math.sin(j * 0.9 + k * 8) * 9 * (1 - k)
                points[i]!.set(lerp(a.x, b.x, j % 1) + (i > head ? (i - head) * 0.01 : 0), lerp(a.y, b.y, j % 1) + wave)
            })
        }, easeOut)
        return rope
    }

    /** Hide or show one symbol (it left for the burro or the lanterns). */
    ghost(col: number, row: number, alpha: number) {
        const s = this.reels[col]!.at(row)
        this.clock.cancel(s)
        s.alpha = alpha
    }
}

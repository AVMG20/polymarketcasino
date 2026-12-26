// The reels: cells that take any height, strips that really run, and the
// falling and sliding of a tumble.
import { Container, NineSliceSprite, Sprite } from 'pixi.js'
import { KW_SCATTER, KW_WILD } from '#shared/slots/krakenways'
import { KW_INK_SYMBOL, type KwTextures } from './krakenways-assets'
import type { KwPace } from './krakenways-pace'

/** Tints of the chips a symbol bursts into. */
export const KW_TINTS = [0x35d69c, 0x35c8e6, 0x4d92ff, 0x8a78ff, 0xc56bff, 0xff9fb6, 0xffc845, 0xe9a452, 0x7a66ff, 0xf09050, 0xff8a4c, 0xff5a3c, 0x9a6bff]
export const kwIsPremium = (symbol: number) => symbol >= 5 && symbol < KW_WILD

export class KwCell extends Container {
    symbol = -1
    w = 0
    h = 0
    readonly plate: NineSliceSprite
    readonly hot: NineSliceSprite
    readonly icon = new Sprite()
    /** Multiplies the icon's fitted size (punches, squash). */
    readonly squash = { x: 1, y: 1, turn: 0 }
    private frame = 0
    private rate = 0
    private loops = 0
    blurred: 'x' | 'y' | null = null

    constructor(private readonly tex: KwTextures) {
        super()
        const slice = { leftWidth: 26, rightWidth: 26, topHeight: 26, bottomHeight: 26 }
        this.plate = new NineSliceSprite({ texture: tex.plates.low, ...slice })
        this.hot = new NineSliceSprite({ texture: tex.plates.hot, ...slice })
        this.hot.alpha = 0
        this.icon.anchor.set(0.5)
        this.addChild(this.plate, this.hot, this.icon)
    }

    setSymbol(symbol: number, blurred: 'x' | 'y' | null = null) {
        if (symbol === this.symbol && blurred === this.blurred) return
        this.symbol = symbol
        this.blurred = blurred
        const p = this.tex.plates
        this.plate.texture = symbol === KW_SCATTER ? p.scatter : symbol === KW_WILD ? p.wild : symbol === KW_INK_SYMBOL ? p.ink : kwIsPremium(symbol) ? p.high : p.low
        this.draw()
        this.fit()
    }

    private draw() {
        this.icon.texture = this.blurred === 'y'
            ? this.tex.blurY[this.symbol]!
            : this.blurred === 'x' ? this.tex.blurX[this.symbol]! : this.tex.symbols[this.symbol]![Math.floor(this.frame) % 16]!
    }

    setBox(w: number, h: number) {
        if (w === this.w && h === this.h) return
        this.w = w
        this.h = h
        for (const p of [this.plate, this.hot]) {
            // Slices are drawn at half the art's size, so corners stay the same at every height.
            p.scale.set(0.5)
            p.width = (w - 3) * 2
            p.height = (h - 3) * 2
            p.position.set(-(w - 3) / 2, -(h - 3) / 2)
        }
        this.fit()
    }

    /** The symbol fills its cell: bound by the width when two high, a little over the edge when seven. */
    fit() {
        const special = this.symbol >= KW_WILD
        const size = Math.min(this.w * (special ? 1.02 : 0.96), this.h * (special ? 1.2 : 1.05))
        const k = size / this.icon.texture.width
        this.icon.scale.set(k * this.squash.x, k * this.squash.y)
        this.icon.rotation = this.squash.turn
    }

    /** Run the symbol's own animation `loops` times. */
    play(rate: number, loops = 1) {
        this.rate = rate
        this.loops = loops
    }

    rest() {
        this.rate = 0
        this.frame = 0
        if (!this.blurred && this.symbol >= 0) this.draw()
    }

    get playing() {
        return this.rate > 0
    }

    update(dt: number) {
        if (this.rate > 0 && !this.blurred) {
            this.frame += this.rate * dt
            if (this.frame >= 16 * this.loops) {
                this.rest()
            } else {
                this.draw()
            }
        }
    }

    reset() {
        this.alpha = 1
        this.scale.set(1)
        this.rotation = 0
        this.hot.alpha = 0
        this.plate.alpha = 1
        this.squash.x = this.squash.y = 1
        this.squash.turn = 0
        this.icon.alpha = 1
        this.icon.tint = 0xffffff
        this.plate.tint = 0xffffff
        this.rest()
        this.blurred = null
        this.symbol = -1
        this.zIndex = 0
    }
}

/**
 * One strip of cells. The main reels run down, the top reel runs to the left;
 * both work with `p`, the distance travelled into the window.
 */
export class KwReel extends Container {
    cells: KwCell[] = []
    private pool: KwCell[] = []
    private loose: KwCell[] = []
    private places = new Map<KwCell, { p: number, size: number }>()
    private velocity = 0
    private target = 0
    private spinning = false
    /** Extra speed factor while the reel teases. */
    crawl = 1
    length = 100
    breadth = 100

    constructor(
        private readonly tex: KwTextures,
        private readonly axis: 'x' | 'y',
        private readonly pace: KwPace,
        private readonly heights: () => number,
        private readonly randomSymbol: () => number
    ) {
        super()
    }

    get axisIsY() {
        return this.axis === 'y'
    }

    get running() {
        return this.spinning
    }

    private make(symbol: number, size: number): KwCell {
        const cell = this.pool.pop() ?? new KwCell(this.tex)
        cell.reset()
        this.addChild(cell)
        this.box(cell, size)
        cell.setSymbol(symbol)
        return cell
    }

    private box(cell: KwCell, size: number) {
        if (this.axis === 'y') cell.setBox(this.breadth, size)
        else cell.setBox(size, this.breadth)
    }

    private put(cell: KwCell, p: number, size: number) {
        if (this.axis === 'y') cell.position.set(this.breadth / 2, p + size / 2)
        else cell.position.set(this.length - p - size / 2, this.breadth / 2)
    }

    private free(cell: KwCell) {
        this.removeChild(cell)
        this.places.delete(cell)
        this.pool.push(cell)
    }

    layout(length: number, breadth: number) {
        this.length = length
        this.breadth = breadth
        if (!this.spinning) this.settleBoxes()
    }

    /** Snap the resting cells to their places (after a resize). */
    private settleBoxes() {
        const size = this.length / Math.max(1, this.cells.length)
        this.cells.forEach((cell, i) => {
            this.box(cell, size)
            const at = this.center(i)
            cell.position.set(at.x, at.y)
        })
    }

    /** Centre of cell `i` (top to bottom, or left to right) of `n`. */
    center(i: number, n = this.cells.length) {
        const size = this.length / Math.max(1, n)
        return this.axis === 'y' ? { x: this.breadth / 2, y: (i + 0.5) * size } : { x: (i + 0.5) * size, y: this.breadth / 2 }
    }

    show(symbols: number[]) {
        for (const cell of [...this.cells, ...this.loose]) this.free(cell)
        this.loose = []
        this.spinning = false
        this.cells = symbols.map(symbol => this.make(symbol, this.length / symbols.length))
        this.settleBoxes()
    }

    start(speed: number, delay: number) {
        // The strip's own order: what is furthest in comes first.
        const cells = this.axis === 'y' ? this.cells : [...this.cells].reverse()
        const size = this.length / Math.max(1, cells.length)
        this.loose = cells
        this.cells = []
        cells.forEach((cell, i) => this.places.set(cell, { p: i * size, size }))
        this.crawl = 1
        this.velocity = 0
        this.target = speed
        this.spinning = false
        this.pace.after(delay, () => {
            this.spinning = true
            // A short pull back before it lets go.
            this.velocity = -speed * 0.09
        })
    }

    private run(dt: number) {
        const goal = this.target * this.crawl
        this.velocity += (goal - this.velocity) * Math.min(1, dt * 7)
        const step = this.velocity * dt * this.pace.speed ** 0.5
        const fast = this.velocity > this.target * 0.42
        let first = Infinity
        for (let i = this.loose.length - 1; i >= 0; i--) {
            const cell = this.loose[i]!
            const at = this.places.get(cell)!
            at.p += step
            if (at.p > this.length) {
                this.loose.splice(i, 1)
                this.free(cell)
                continue
            }
            if (fast !== (cell.blurred !== null)) cell.setSymbol(cell.symbol, fast ? this.axis : null)
            this.put(cell, at.p, at.size)
            first = Math.min(first, at.p)
        }
        if (first === Infinity) first = this.length
        while (first > -4) {
            const size = this.length / this.heights()
            const cell = this.make(this.randomSymbol(), size)
            cell.setSymbol(cell.symbol, fast ? this.axis : null)
            first -= size
            this.places.set(cell, { p: first, size })
            this.put(cell, first, size)
            this.loose.push(cell)
        }
    }

    /** Bring these symbols in behind what is running and come to rest on them. */
    stop(symbols: number[]): Promise<void> {
        this.spinning = false
        const order = this.axis === 'y' ? symbols : [...symbols].reverse()
        const size = this.length / symbols.length
        let first = Infinity
        for (const cell of this.loose) first = Math.min(first, this.places.get(cell)!.p)
        if (first === Infinity) first = 0
        const distance = this.length - first
        const incoming = order.map((symbol, i) => {
            const cell = this.make(symbol, size)
            this.places.set(cell, { p: i * size - distance, size })
            return cell
        })
        const all = [...this.loose, ...incoming]
        const from = all.map(cell => this.places.get(cell)!.p)
        const move = { d: 0 }
        const place = () => all.forEach((cell, i) => this.put(cell, from[i]! + move.d, this.places.get(cell)!.size))
        place()
        this.cells = this.axis === 'y' ? incoming : [...incoming].reverse()
        const leaving = this.loose
        this.loose = []
        const speed = Math.max(this.target * 0.35, Math.abs(this.velocity))
        return this.pace.run(move, { d: distance, duration: Math.min(0.62, 2.3 * distance / speed), ease: 'back.out(1.05)', onUpdate: place }).then(() => {
            for (const cell of leaving) this.free(cell)
            for (const cell of incoming) this.places.delete(cell)
            this.settleBoxes()
        })
    }

    /** Clear `removed`, keep `held` where they are, let the rest fall and bring in `drops`. */
    tumble(removed: ReadonlySet<number>, held: ReadonlySet<number>, drops: number[]): Promise<void>[] {
        const n = this.cells.length
        const old = this.cells
        const next: (KwCell | null)[] = Array.from({ length: n }, (_, i) => (held.has(i) ? old[i]! : null))
        const moves: Promise<void>[] = []
        const size = this.length / n
        // Main reels settle at the bottom, the top reel at the left.
        const order = Array.from({ length: n }, (_, i) => (this.axis === 'y' ? n - 1 - i : i)).filter(i => !held.has(i))
        const survivors = order.filter(i => !removed.has(i))
        const travel = (cell: KwCell, to: number, delay: number, far: number) => {
            const at = this.center(to, n)
            const vars = this.axis === 'y' ? { y: at.y } : { x: at.x }
            const time = 0.17 + 0.2 * Math.sqrt(Math.abs(far) / this.length)
            moves.push(this.pace.run(cell, { ...vars, delay, duration: time, ease: 'power2.in' }).then(() => {
                this.land(cell, Math.min(1, Math.abs(far) / (this.length * 0.5)))
            }))
        }
        survivors.forEach((from, k) => {
            const to = order[k]!
            next[to] = old[from]!
            if (to !== from) travel(old[from]!, to, 0.02 * k, (to - from) * size)
        })
        for (const i of removed) if (!held.has(i)) this.free(old[i]!)
        const open = order.slice(survivors.length)
        // Lowest gap first: it takes the last drop of the column, or the first on the top reel.
        open.forEach((to, k) => {
            const cell = this.make(this.axis === 'y' ? drops[drops.length - 1 - k]! : drops[k]!, size)
            next[to] = cell
            const at = this.center(to, n)
            const start = this.axis === 'y' ? -(k + 0.7) * size : this.length + (k + 0.7) * size
            cell.position.set(this.axis === 'y' ? at.x : start, this.axis === 'y' ? start : at.y)
            travel(cell, to, 0.05 + 0.045 * k, (this.axis === 'y' ? at.y : at.x) - start)
        })
        this.cells = next as KwCell[]
        return moves
    }

    /** Weight: the cell flattens on arrival and springs back. */
    land(cell: KwCell, force = 1) {
        const q = cell.squash
        const y = this.axis === 'y'
        this.pace.from(q, { x: 1 + (y ? 0.16 : -0.14) * force, y: 1 + (y ? -0.2 : 0.12) * force }, {
            x: 1, y: 1, duration: 0.42, ease: 'elastic.out(1.1,.45)', overwrite: true, onUpdate: () => cell.fit()
        })
    }

    /** Tear the reel open: `add` appears below while the rest is squeezed upwards. */
    grow(add: number[], seconds: number): Promise<void> {
        const before = this.cells.length
        const n = before + add.length
        const from = this.length / before
        const to = this.length / n
        const fresh = add.map((symbol) => {
            const cell = this.make(symbol, to)
            cell.position.set(this.breadth / 2, this.length + to)
            return cell
        })
        this.cells.push(...fresh)
        const f = { v: 0 }
        return this.pace.run(f, {
            v: 1, duration: seconds, ease: 'back.out(1.4)',
            onUpdate: () => {
                const size = from + (to - from) * f.v
                this.cells.forEach((cell, i) => {
                    cell.setBox(this.breadth, Math.max(8, size))
                    cell.y = (i + 0.5) * size
                })
            }
        }).then(() => this.settleBoxes())
    }

    update(dt: number) {
        if (this.spinning) this.run(dt)
        for (const cell of this.cells) cell.update(dt)
    }
}

// The five reels in the barn: crops that look around, blink and gasp, falling past in a blur and landing with weight.
import type { Container, Sprite } from 'pixi.js'
import { XS_COLS, XS_ROWS, type Cell, type XsSymbol } from '#shared/slots/xenoslot'
import { backOut, clamp, easeIn, elastic, lerp, linear, rand, type Clock } from './piggyriot-clock'
import { XENO_EYES, type XenoArt } from './xenoslot-art'

export const CELL_W = 200
export const BOARD_W = XS_COLS * CELL_W
export const colX = (col: number) => (col - (XS_COLS - 1) / 2) * CELL_W

type Mood = 'rest' | 'blink' | 'wow'
const FACES: Partial<Record<XsSymbol, readonly Mood[]>> = { wild: ['blink', 'wow'], bonus: ['wow'] }
const LOOSE: readonly XsSymbol[] = ['ten', 'jack', 'queen', 'king', 'ace', 'bell', 'seven', 'diamond', 'ten', 'jack', 'queen', 'king']

/** One thing on a reel, alive. */
export class Crop {
    readonly view: Container
    readonly body: Container
    private readonly art: Sprite
    private readonly face: Sprite
    private readonly irises: { sprite: Sprite, x: number, y: number, r: number }[] = []
    private readonly moods: readonly Mood[]
    private mood: Mood = 'rest'
    private hold = 0
    private blinkIn = rand(800, 6000)
    private wanderIn = 0
    private want = { x: 0, y: 0 }
    private look = { x: 0, y: 0 }
    private readonly phase = rand(0, 6)
    /** Showing off: the idle sway gets out of the way. */
    busy = false

    constructor(private readonly pics: XenoArt, readonly symbol: XsSymbol) {
        this.view = pics.box()
        this.body = pics.box(this.view)
        this.art = pics.sprite(symbol, this.body)
        this.face = new pics.P.Sprite()
        this.face.visible = false
        this.body.addChild(this.face)
        const eyes = XENO_EYES[symbol] ?? []
        this.moods = FACES[symbol] ?? (eyes.length ? ['blink', 'wow'] : [])
        for (const [x, y, r] of eyes) {
            const sprite = pics.sprite('iris', this.body)
            sprite.position.set(x, y)
            this.irises.push({ sprite, x, y, r })
        }
        this.set('rest')
    }

    private set(mood: Mood) {
        this.mood = mood
        this.face.visible = mood !== 'rest'
        if (mood !== 'rest') this.pics.wear(this.face, `${this.symbol}-${mood}`)
        // The gasp of a bonus cow is a whole other picture.
        this.art.visible = this.symbol !== 'bonus' || mood === 'rest'
        for (const { sprite, r } of this.irises) {
            sprite.visible = mood !== 'blink'
            sprite.scale.set(this.pics.unit('iris') * r / 100 * (mood === 'wow' ? 0.44 : 0.56))
        }
    }

    gasp(ms: number) {
        if (!this.moods.includes('wow')) return
        this.set('wow')
        this.hold = ms
    }

    blink(ms = 120) {
        if (!this.moods.includes('blink') || this.mood !== 'rest') return
        this.set('blink')
        this.hold = ms
    }

    /** `gaze` is a spot in this view's own space, or null to look around. */
    tick(ms: number, t: number, gaze: { x: number, y: number } | null, quiet: boolean) {
        if (this.hold > 0 && (this.hold -= ms) <= 0) this.set('rest')
        if (!quiet && this.mood === 'rest' && (this.blinkIn -= ms) < 0) {
            this.blinkIn = rand(2200, 7500)
            this.blink()
        }
        if (this.irises.length) {
            if (gaze) {
                const far = Math.hypot(gaze.x, gaze.y) || 1
                const k = Math.min(1, far / 160)
                this.want = { x: gaze.x / far * k, y: gaze.y / far * k }
            } else if ((this.wanderIn -= ms) < 0) {
                this.wanderIn = rand(700, 2600)
                this.want = { x: rand(-1, 1), y: rand(-0.7, 0.8) }
            }
            const ease = 1 - Math.exp(-ms / 70)
            this.look.x = lerp(this.look.x, this.want.x, ease)
            this.look.y = lerp(this.look.y, this.want.y, ease)
            for (const { sprite, x, y, r } of this.irises) sprite.position.set(x + this.look.x * r * 0.3, y + clamp(this.look.y, -0.45, 1) * r * 0.26)
        }
        if (quiet || this.busy) return
        const s = this.symbol
        if (s === 'bell') this.body.rotation = Math.sin(t * 2 + this.phase) * 0.05
        else if (s === 'seven') this.body.rotation = Math.sin(t * 1.4 + this.phase) * 0.035
        else if (s === 'bonus') this.body.position.set(0, Math.sin(t * 2.6 + this.phase) * 3.5)
        else if (s === 'wild') this.body.scale.set(1 + 0.018 * Math.sin(t * 3 + this.phase))
        else this.body.scale.set(1 - 0.008 * Math.sin(t * 1.9 + this.phase), 1 + 0.013 * Math.sin(t * 1.9 + this.phase))
    }
}

interface Reel {
    view: Container
    strip: Sprite[]
    crops: Crop[]
    speed: number
    turning: boolean
}

export interface ReelHooks {
    /** A reel hit the floor. */
    thud: (col: number) => void
}

export class XenoReels {
    readonly view: Container
    readonly reels: Reel[] = []
    cellH = 180
    private size = 1

    constructor(private readonly art: XenoArt, private readonly clock: Clock, private readonly hooks: ReelHooks, private readonly quiet: boolean) {
        this.view = art.box()
        for (let col = 0; col < XS_COLS; col++) {
            const view = art.box(this.view)
            view.x = colX(col)
            const strip = Array.from({ length: XS_ROWS + 2 }, () => {
                const s = new art.P.Sprite()
                s.visible = false
                view.addChild(s)
                return s
            })
            this.reels.push({ view, strip, crops: [], speed: 0, turning: false })
        }
    }

    rowY(row: number) {
        return (row + 0.5) * this.cellH
    }

    at(cell: Cell) {
        return { x: colX(cell.col), y: this.rowY(cell.row) }
    }

    crop(cell: Cell) {
        return this.reels[cell.col]!.crops[cell.row]
    }

    all() {
        return this.reels.flatMap(reel => reel.crops)
    }

    /** `size`: how much of a picture's own size fits a cell. */
    resize(cellH: number, size: number) {
        this.cellH = cellH
        this.size = size
        for (const reel of this.reels) {
            reel.crops.forEach((crop, row) => {
                crop.view.y = this.rowY(row)
                crop.view.scale.set(size)
            })
        }
    }

    private drop(crop: Crop) {
        this.clock.cancel(crop.view)
        this.clock.cancel(crop.body)
    }

    private clear(reel: Reel) {
        for (const crop of reel.crops.splice(0)) {
            this.drop(crop)
            crop.view.destroy({ children: true })
        }
    }

    rest(grid: readonly (readonly XsSymbol[])[]) {
        this.reels.forEach((reel, col) => {
            this.clock.cancel(reel)
            reel.turning = false
            for (const s of reel.strip) s.visible = false
            this.clear(reel)
            this.fill(reel, grid[col]!)
        })
    }

    private fill(reel: Reel, column: readonly XsSymbol[]) {
        column.forEach((symbol, row) => {
            const crop = new Crop(this.art, symbol)
            crop.view.y = this.rowY(row)
            crop.view.scale.set(this.size)
            reel.view.addChild(crop.view)
            reel.crops.push(crop)
        })
    }

    private smudge(s: Sprite) {
        this.art.wear(s, `${LOOSE[Math.floor(Math.random() * LOOSE.length)]!}-fast`)
        s.scale.set(s.scale.x * this.size)
    }

    /** A little hop up, then down they go. */
    start() {
        this.reels.forEach((reel, col) => {
            const old = reel.crops.splice(0)
            for (const crop of old) this.drop(crop)
            const from = old.map(crop => crop.view.y)
            const down = this.cellH * XS_ROWS + 130
            void this.clock.tween(this.quiet ? 120 : 250, (k) => {
                const dive = k < 0.32 ? -16 * Math.sin(k / 0.32 * Math.PI * 0.5) : -16 + (down + 16) * easeIn((k - 0.32) / 0.68)
                old.forEach((crop, i) => (crop.view.y = from[i]! + dive))
            }, linear, col * 34, reel).then(() => old.forEach(crop => crop.view.destroy({ children: true })))
            void this.clock.wait(col * 34 + 130).then(() => {
                if (reel.crops.length) return
                reel.turning = true
                reel.speed = 3.2
                reel.strip.forEach((s, i) => {
                    this.smudge(s)
                    s.visible = true
                    s.y = (i - XS_ROWS - 1.5) * this.cellH
                })
            })
        })
    }

    /** Bring one reel to a stop on its symbols. */
    async stop(col: number, column: readonly XsSymbol[]) {
        const reel = this.reels[col]!
        // The dive may still be on: it ends here.
        this.clock.cancel(reel)
        this.clear(reel)
        this.fill(reel, column)
        const far = this.cellH * XS_ROWS
        const goal = reel.crops.map(crop => crop.view.y)
        // The last of the blur leaves just ahead of them.
        reel.turning = false
        const put = (off: number) => {
            reel.crops.forEach((crop, row) => (crop.view.y = goal[row]! + off))
            reel.strip.forEach((s, i) => (s.y = this.rowY(i) + far + off))
        }
        reel.strip.forEach((s, i) => (s.visible = i < XS_ROWS))
        put(-far)
        await this.clock.tween(300, k => put(-far * (1 - k)), t => (t < 0.74 ? (t / 0.74) ** 1.15 : 1 + 0.045 * Math.sin((t - 0.74) / 0.26 * Math.PI)), 0, reel)
        for (const s of reel.strip) s.visible = false
        if (reel.view.destroyed) return
        this.hooks.thud(col)
        put(0)
        // Weight: they sink into their feet and spring back, the lowest first.
        reel.crops.forEach((crop, row) => {
            crop.busy = true
            void this.clock.tween(420, (k) => {
                const s = Math.sin(k * Math.PI * 2.4) * (1 - k) ** 2
                crop.body.scale.set(1 + s * 0.13, 1 - s * 0.17)
                crop.body.y = s * 12
            }, linear, (XS_ROWS - 1 - row) * 22, crop.body).then(() => {
                crop.busy = false
            })
        })
    }

    /** Heavier landings for the ones that matter. */
    pop(cell: Cell, power = 1) {
        const crop = this.crop(cell)
        if (!crop) return
        crop.busy = true
        void this.clock.tween(620, k => crop.body.scale.set(lerp(1 + 0.42 * power, 1, k)), elastic(2.2, 5), 0, crop.body).then(() => {
            crop.busy = false
        })
    }

    /** Winners jump out of the barn, the rest steps back. */
    cheer(cells: readonly Cell[], power = 1) {
        cells.forEach((cell, i) => {
            const crop = this.crop(cell)
            if (!crop) return
            crop.gasp(1100)
            crop.busy = true
            void this.clock.tween(760, (k) => {
                const up = Math.sin(Math.min(1, k * 1.35) * Math.PI)
                crop.body.scale.set(1 + 0.2 * power * up + 0.05 * Math.sin(k * Math.PI))
                crop.body.y = -16 * power * up
                crop.body.rotation = Math.sin(k * Math.PI * 5) * 0.1 * (1 - k)
            }, linear, i % 5 * 45, crop.body).then(() => {
                crop.busy = false
                crop.body.y = 0
            })
        })
    }

    fade(cells: ReadonlySet<string> | null) {
        this.reels.forEach((reel, col) => reel.crops.forEach((crop, row) => {
            const lit = !cells || cells.has(`${col}-${row}`)
            const from = crop.view.alpha
            void this.clock.tween(160, k => (crop.view.alpha = lerp(from, lit ? 1 : 0.34, k)), backOut(0), 0, crop.view)
        }))
    }

    tick(ms: number, t: number, gaze: { x: number, y: number } | null) {
        const bottom = (XS_ROWS + 0.5) * this.cellH
        for (const reel of this.reels) {
            if (reel.turning) {
                for (const s of reel.strip) {
                    s.y += reel.speed * ms
                    if (s.y < bottom) continue
                    s.y -= reel.strip.length * this.cellH
                    this.smudge(s)
                }
            }
            for (const crop of reel.crops) {
                crop.tick(ms, t + reel.view.x, gaze ? { x: gaze.x - reel.view.x, y: gaze.y - crop.view.y } : null, this.quiet)
            }
        }
    }
}

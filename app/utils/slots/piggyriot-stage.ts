// Piggy Riot's stage: one full-bleed Pixi scene. The bank hall (sky, wheel, hall, vault
// door, light) sits behind the cabinet (reels, columns, header, pigs); titles and coin
// showers go over both. The component decides what happens, the stage shows it. Units inside
// the cabinet are design px: a cell is 152 × 132, y = 0 is the floor of the reels, up is negative.
import type { Application, Container, Graphics, Sprite, Text } from 'pixi.js'
import {
    PIG_COLORS, PIG_COLS, PIG_JACKPOTS, PIG_REELS, PIG_ROWS,
    type PigCell, type PigColor, type PigFlyingCoin, type PigJackpot, type PigSymbol, type PigTantrum, type PigWayWin
} from '#shared/slots/piggyriot'
import { CELL_H, CELL_W, PigArt } from './piggyriot-art'
import { backOut, bounce, clamp, Clock, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'
import { Pig } from './piggyriot-pig'
import type { PigSound } from './piggyriot-synth'

type Pixi = typeof import('pixi.js')

export interface PigStageHooks {
    sound: (name: PigSound, k?: number, pan?: number) => void
    /** The layout changed: where the pigs stand and where the cabinet ends, in CSS px. */
    placed: (at: { pigs: Record<PigColor, { x: number, y: number, size: number }>, scale: number, side: number, floor: number }) => void
}

export interface PigMemory {
    fat: number
    smashed: number
}

const HALL_W = 1920
const HALL_H = 1080
const VAULT = { x: 960, y: 291 }
export const REELS_W = PIG_COLS * CELL_W
const HEAD_H = 118
const SYMBOL = CELL_W / 320
export const PIG_X: Record<PigColor, number> = { red: -292, blue: 0, gold: 292 }
export const PIG_TINTS: Record<PigColor, number> = { red: 0xff4a5e, blue: 0x5b93ff, gold: 0xffc43d }
export const FONT = '"Alfa Slab One", Georgia, serif'
const INK = 0x3a0a14

/** Smashes until each line of gold shows. */
export const mendLevel = (smashed: number) => (smashed >= 15 ? 3 : smashed >= 5 ? 2 : smashed >= 1 ? 1 : 0)

class Reel {
    readonly view: Container
    readonly cells: Sprite[] = []
    pos = 0
    speed = 0
    spinning = false
    private readonly set = new Map<number, PigSymbol>()

    constructor(P: Pixi, private readonly art: PigArt, readonly col: number) {
        this.view = new P.Container()
        this.view.x = (col - (PIG_COLS - 1) / 2) * CELL_W
        for (let i = 0; i < 5; i++) {
            const s = new P.Sprite()
            s.anchor.set(0.5)
            this.cells.push(s)
            this.view.addChild(s)
        }
    }

    symbol(index: number): PigSymbol {
        const strip = PIG_REELS[this.col]!
        return this.set.get(index) ?? strip[((index % strip.length) + strip.length) % strip.length]!
    }

    /** Put symbols at rest. */
    place(symbols: readonly PigSymbol[]) {
        this.set.clear()
        this.pos = Math.round(this.pos)
        symbols.forEach((symbol, row) => this.set.set(this.pos + row, symbol))
        this.speed = 0
        this.spinning = false
        this.draw()
    }

    /** Queue symbols to stop on, `ahead` rows further on. Returns the row index to stop at. */
    queue(symbols: readonly PigSymbol[], ahead: number): number {
        const at = Math.floor(this.pos) - ahead
        for (const key of this.set.keys()) if (key < at - 1 || key > this.pos + 4) this.set.delete(key)
        symbols.forEach((symbol, row) => this.set.set(at + row, symbol))
        return at
    }

    /** Where row `row` (may be fractional) sits on the drum: y from the reels' floor, and how foreshortened. */
    static drum(row: number): { y: number, k: number } {
        const a = (row - 1) * 0.3
        return { y: -1.5 * CELL_H + Math.sin(a) * 440, k: Math.cos(a) }
    }

    draw() {
        const base = Math.floor(this.pos)
        const blur = Math.abs(this.speed) > 9
        this.cells.forEach((s, i) => {
            const index = base + i - 1
            const { y, k } = Reel.drum(index - this.pos)
            const name = this.symbol(index)
            s.texture = this.art.get(blur ? `${name}~` : name)
            s.y = y
            s.scale.set(blur ? 0.95 : SYMBOL, (blur ? 0.95 : SYMBOL) * k)
        })
    }

    /** The sprite showing `row` at rest. */
    at(row: number): Sprite {
        return this.cells[row + 1]!
    }
}

export class PigStage {
    readonly clock = new Clock()
    readonly root: Container
    readonly cabinet: Container
    readonly head: Container
    readonly board: Container
    readonly over: Container
    readonly fx: PigFx
    readonly fxTop: PigFx
    /** Between the scene and the titles: a shower that never hides a word. */
    readonly fxMid: PigFx
    readonly pigs = {} as Record<PigColor, Pig>
    /** Open rows; fractional while the cabinet grows. */
    rows = PIG_ROWS
    width = 1
    height = 1
    scale = 1

    private readonly hall: Container
    private readonly day: Sprite
    private readonly nightHall: Sprite
    private readonly door: Sprite
    private readonly vaultGlow: Sprite
    private readonly wheel: Container
    private readonly outside: Sprite
    private readonly beams: Sprite[] = []
    private readonly alarms: Sprite[] = []
    private readonly reels: Reel[] = []
    private readonly reelLayer: Container
    private readonly window: Graphics
    private readonly strips: Container
    private readonly shade: Sprite
    private readonly posts: Sprite[][] = []
    private readonly plaques = {} as Record<PigJackpot, { view: Container, amount: Text, glow: Sprite }>
    private readonly logo: Sprite
    private readonly dim: Graphics
    private readonly flash: Graphics
    private readonly giant: Sprite
    private readonly winGlow: Container
    private readonly mallet: Sprite
    private readonly seat: Record<PigColor, Sprite> = {} as Record<PigColor, Sprite>
    private inset = 0
    private night = 0
    private doorFrame = 0
    private doorWant = 0
    private shake = 0
    private zoom = 1
    private pointer = { x: 0, y: 0 }
    private drift = { x: 0, y: 0 }
    private time = 0
    private dead = false
    private fly = 0
    private aiming = false
    private winRun = 0

    constructor(readonly P: Pixi, readonly app: Application, readonly art: PigArt, readonly hooks: PigStageHooks, readonly quiet: boolean, memory: Record<PigColor, PigMemory>) {
        const box = (parent?: Container) => {
            const c = new P.Container()
            parent?.addChild(c)
            return c
        }
        const sprite = (name: string, parent: Container, ax = 0.5, ay = 0.5) => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(ax, ay)
            parent.addChild(s)
            return s
        }
        this.root = box(app.stage)

        // The hall.
        this.hall = box(this.root)
        const fair = sprite('fair', this.hall, 0.5, 0)
        fair.position.set(960, -40)
        fair.scale.set(1960 / fair.texture.width)
        this.outside = fair
        this.wheel = box(this.hall)
        this.wheel.position.set(478, 330)
        this.wheel.scale.set(0.95)
        const rim = sprite('wheel', this.wheel)
        rim.label = 'rim'
        for (let i = 0; i < 8; i++) sprite('gondola', this.wheel).scale.set(0.62)
        this.day = sprite('day', this.hall, 0, 0)
        this.nightHall = sprite('night', this.hall, 0, 0)
        this.nightHall.alpha = 0
        for (const s of [this.day, this.nightHall]) s.scale.set(HALL_W / s.texture.width)
        this.vaultGlow = sprite('soft', this.hall)
        this.vaultGlow.position.set(VAULT.x, VAULT.y)
        this.vaultGlow.scale.set(9)
        this.vaultGlow.tint = 0xffb545
        this.vaultGlow.blendMode = 'add'
        this.vaultGlow.alpha = 0
        this.door = sprite('door-0', this.hall, 0, 0)
        this.door.position.set(300, 0)
        this.door.scale.set(1.25)
        for (const [x, turn, w] of [[180, -0.42, 2.6], [560, -0.36, 2.1], [1240, -0.46, 2.8]] as const) {
            const beam = sprite('beam', this.hall, 0.5, 0)
            beam.position.set(x, -90)
            beam.rotation = turn
            beam.scale.set(w, 2.3)
            beam.tint = 0xffdca8
            beam.blendMode = 'add'
            this.beams.push(beam)
        }
        for (const x of [120, 1800]) {
            const alarm = sprite('beam', this.hall, 0.5, 0)
            alarm.position.set(x, -40)
            alarm.scale.set(2.6, 3)
            alarm.tint = 0xff1838
            alarm.blendMode = 'add'
            alarm.alpha = 0
            this.alarms.push(alarm)
        }

        this.logo = sprite('logo', this.root)

        // The cabinet, back to front.
        this.cabinet = box(this.root)
        const back = new P.Graphics().rect(-REELS_W / 2 - 34, -CELL_H * 6 - 60, REELS_W + 68, CELL_H * 6 + 80).fill(INK)
        this.cabinet.addChild(back)
        back.label = 'back'
        this.window = new P.Graphics()
        this.cabinet.addChild(this.window)
        const inside = box(this.cabinet)
        inside.mask = this.window
        this.strips = box(inside)
        for (let col = 0; col < PIG_COLS; col++) {
            const strip = sprite('strip', this.strips, 0.5, 1)
            strip.x = (col - 2) * CELL_W
            strip.height = CELL_H * 3
        }
        this.reelLayer = box(inside)
        for (let col = 0; col < PIG_COLS; col++) {
            const reel = new Reel(P, art, col)
            this.reels.push(reel)
            this.reelLayer.addChild(reel.view)
        }
        const rods = new P.Graphics()
        for (let i = 1; i < PIG_COLS; i++) {
            const x = -REELS_W / 2 + i * CELL_W
            rods.rect(x - 3, -CELL_H * 3, 6, CELL_H * 3).fill(0x9a5a16).rect(x - 2, -CELL_H * 3, 3, CELL_H * 3).fill(0xffcf6e).rect(x - 1.4, -CELL_H * 3, 1, CELL_H * 3).fill(0xfff3cf)
        }
        this.strips.addChild(rods)
        this.winGlow = box(inside)
        inside.setChildIndex(this.winGlow, 1)
        this.board = box(inside)
        this.giant = sprite('giant-apple', inside)
        this.giant.visible = false
        this.shade = sprite('shade', inside, 0.5, 1)
        this.shade.width = REELS_W

        for (const side of [-1, 1]) {
            const stack: Sprite[] = []
            for (let i = 0; i < 7; i++) {
                const post = sprite('post', this.cabinet, 0.5, 1)
                post.position.set(side * (REELS_W / 2 + 27), 18 - i * CELL_H)
                post.scale.set(0.5, 0.503)
                stack.push(post)
            }
            this.posts.push(stack)
            sprite('foot', this.cabinet).position.set(side * (REELS_W / 2 + 27), -8)
            this.cabinet.children.at(-1)!.scale.set(0.5)
        }
        // Its body goes on down behind the console.
        const skirt = sprite('skirt', this.cabinet, 0.5, 0)
        skirt.y = 26
        skirt.width = 896
        skirt.height = 260
        const plinth = sprite('plinth', this.cabinet, 0.5, 0)
        plinth.scale.set(0.5)
        plinth.y = -4

        // The header rides up with the rows; the pigs stand on it.
        this.head = box(this.cabinet)
        const header = sprite('header', this.head, 0.5, 1)
        header.scale.set(0.5)
        header.y = 4
        for (const side of [-1, 1]) {
            const cap = sprite('cap', this.head)
            cap.scale.set(0.5)
            cap.position.set(side * (REELS_W / 2 + 27), 10)
        }
        let x = -434
        for (const kind of ['mini', 'minor', 'major', 'grand'] as const) {
            const w = kind === 'grand' ? 252 : 198
            const view = box(this.head)
            view.position.set(x + w / 2, -51)
            x += w + 7.3
            const glow = sprite('soft', view)
            glow.scale.set(w / 74, 0.95)
            glow.blendMode = 'add'
            glow.tint = 0xffd36a
            glow.alpha = 0
            sprite(`plaque-${kind}`, view).scale.set(0.5)
            const label = new P.Text({ text: kind.toUpperCase(), style: { fontFamily: FONT, fontSize: 14, fill: 0xffe9c4, letterSpacing: 2.5 }, resolution: 3 })
            label.anchor.set(0.5)
            label.y = -14.5
            const amount = new P.Text({ text: '', style: { fontFamily: FONT, fontSize: 28, fill: 0xffd873 }, resolution: 3 })
            amount.anchor.set(0.5)
            amount.y = 7
            view.addChild(label, amount)
            this.plaques[kind] = { view, amount, glow }
        }
        for (const color of PIG_COLORS) {
            const cushion = sprite(`cushion-${color}`, this.head)
            cushion.scale.set(0.47)
            cushion.position.set(PIG_X[color], -HEAD_H - 12)
            this.seat[color] = cushion
        }
        const fxLayer = box(this.cabinet)
        this.fx = new PigFx(P, fxLayer)
        for (const color of PIG_COLORS) {
            const pig = new Pig(P, art, this.clock, color, quiet)
            pig.setFat(memory[color].fat)
            pig.setMended(mendLevel(memory[color].smashed))
            pig.view.position.set(PIG_X[color], -HEAD_H - 17)
            this.head.addChild(pig.view)
            this.pigs[color] = pig
        }

        this.dim = new P.Graphics()
        this.dim.alpha = 0
        this.root.addChild(this.dim)
        this.fxMid = new PigFx(P, box(this.root))
        this.over = box(this.root)
        const topLayer = box(this.root)
        this.fxTop = new PigFx(P, topLayer)
        this.mallet = sprite('mallet', this.root, 0.32, 0.86)
        this.mallet.visible = false
        this.flash = new P.Graphics()
        this.flash.alpha = 0
        this.root.addChild(this.flash)

        app.ticker.add(t => this.tick(t.deltaMS))
    }

    // --- layout -----------------------------------------------------------------------

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.dim.clear().rect(0, 0, width, height).fill(0x1a0512)
        this.flash.clear().rect(0, 0, width, height).fill(0xffffff)
        this.layout()
    }

    layout() {
        const { width, height } = this
        const floor = height - this.inset
        const reels = this.rows * CELL_H
        const tall = reels + HEAD_H + 264
        const slim = width < 640
        this.scale = Math.min((width - (slim ? 0 : 24)) / (slim ? 842 : 950), (floor - 28) / (tall + 36), 1.32)
        const base = floor - 28 - 34 * this.scale
        this.cabinet.scale.set(this.scale)
        this.cabinet.position.set(width / 2, base)
        this.head.y = -reels
        this.window.clear().rect(-REELS_W / 2, -reels, REELS_W, reels).fill(0xffffff)
        this.shade.height = reels
        for (const stack of this.posts) stack.forEach((post, i) => {
            post.visible = i < Math.ceil(this.rows + 0.4)
        })
        this.cabinet.getChildByLabel('back')!.scale.y = (reels + 10) / (CELL_H * 6 + 60)

        // The vault's round door is the pigs' halo.
        const s = Math.max(width / HALL_W, height / HALL_H) * 1.06
        const three = base - (PIG_ROWS * CELL_H + HEAD_H + 96) * this.scale
        this.hall.scale.set(s)
        this.hall.position.set(width / 2 - VAULT.x * s, clamp(three - VAULT.y * s, height - HALL_H * s + 6, -6))

        // The sign hangs beside the cabinet, or over the pigs on a narrow screen.
        const side = (width - 950 * this.scale) / 2
        const logo = this.logo.texture
        if (side > 170) {
            const w = Math.min(side * 0.84, 340)
            this.logo.scale.set(w / logo.orig.width)
            this.logo.position.set(side / 2 + 6, 26 + w * logo.orig.height / logo.orig.width / 2)
            this.logo.alpha = 1
        } else {
            const room = base - tall * this.scale + (this.rows > PIG_ROWS ? 0 : 34 * this.scale)
            const h = Math.min(room - 10, width * 0.42)
            this.logo.scale.set(Math.max(0.01, h) / logo.orig.height)
            this.logo.position.set(width / 2, 6 + h / 2)
            this.logo.alpha = clamp((h - 46) / 20, 0, 1)
        }
        const pigs = {} as Record<PigColor, { x: number, y: number, size: number }>
        for (const color of PIG_COLORS) pigs[color] = { ...this.screen(PIG_X[color], this.head.y - HEAD_H - 90), size: 230 * this.scale }
        this.hooks.placed({ pigs, scale: this.scale, side, floor: base + 21 * this.scale })
    }

    /** Cabinet px → CSS px. */
    screen(x: number, y: number) {
        return { x: this.cabinet.x + x * this.scale, y: this.cabinet.y + y * this.scale }
    }

    /** The middle of a cell; `row` counts from the bottom. */
    static cell(col: number, row: number) {
        return { x: (col - (PIG_COLS - 1) / 2) * CELL_W, y: -(row + 0.5) * CELL_H }
    }

    point(x: number, y: number) {
        this.pointer = { x: x / this.width * 2 - 1, y: y / this.height * 2 - 1 }
        const local = { x: (x - this.cabinet.x) / this.scale, y: (y - this.cabinet.y) / this.scale - this.head.y }
        if (this.aiming) {
            this.mallet.visible = true
            this.mallet.position.set(x, y)
            for (const pig of Object.values(this.pigs)) pig.look(local)
        } else if (!this.fly) {
            for (const pig of Object.values(this.pigs)) pig.look(y < this.height - this.inset ? local : null)
        }
    }

    // --- every frame ------------------------------------------------------------------

    private tick(ms: number) {
        if (this.dead) return
        this.time += ms / 1000
        this.clock.tick(ms)
        const dt = Math.min(ms, 50) / 1000
        for (const reel of this.reels) {
            if (reel.spinning) reel.pos += reel.speed * dt * Math.min(this.clock.rate, 1.6)
            if (reel.spinning || reel.speed) reel.draw()
        }
        for (const pig of Object.values(this.pigs)) pig.tick(ms)
        this.fx.tick(ms * Math.min(this.clock.rate, 2))
        this.fxTop.tick(ms)
        this.fxMid.tick(ms)

        // The hall lives: the wheel turns, light breathes, alarms sweep, the door follows.
        this.wheel.children.forEach((child, i) => {
            if (!i) {
                child.rotation = this.time * 0.09
                return
            }
            const a = this.time * 0.09 + (i - 1) / 8 * Math.PI * 2
            child.position.set(Math.cos(a) * 156, Math.sin(a) * 156 + 20)
        })
        this.nightHall.alpha = this.night
        const dusk = this.P.Color.shared.setValue([1 - this.night * 0.72, 1 - this.night * 0.78, 1 - this.night * 0.42]).toNumber()
        this.outside.tint = dusk
        this.wheel.tint = dusk
        this.beams.forEach((beam, i) => {
            beam.alpha = (0.17 + 0.05 * Math.sin(this.time * 0.5 + i * 2)) * (1 - this.night)
        })
        this.alarms.forEach((alarm, i) => {
            alarm.rotation = Math.sin(this.time * 2.4 + i * Math.PI) * 0.9 + (i ? 0.5 : -0.5)
            alarm.alpha = this.night * 0.3
        })
        if (Math.abs(this.doorWant - this.doorFrame) > 0.01) {
            this.doorFrame += clamp(this.doorWant - this.doorFrame, -dt * 11, dt * 9)
            this.door.texture = this.art.get(`door-${Math.round(this.doorFrame)}`)
        }
        const open = this.doorFrame / 8
        this.vaultGlow.alpha = open * (0.5 + 0.1 * Math.sin(this.time * 5))
        this.door.tint = this.P.Color.shared.setValue([1 - this.night * 0.42, 1 - this.night * 0.6, 1 - this.night * 0.42]).toNumber()

        const ease = 1 - Math.exp(-ms / 260)
        this.drift.x += (this.pointer.x - this.drift.x) * ease
        this.drift.y += (this.pointer.y - this.drift.y) * ease
        const depth = this.quiet ? 0 : 1
        this.shake = Math.max(0, this.shake - ms / 420 * Math.max(0.35, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 2 * 16
        const jx = Math.sin(this.time * 91) * jolt
        const jy = Math.cos(this.time * 83) * jolt
        this.root.scale.set(this.zoom)
        this.root.position.set(this.width / 2 * (1 - this.zoom) + jx, this.height * 0.1 * (1 - this.zoom) + jy)
        this.hall.pivot.set(this.drift.x * 9 * depth, this.drift.y * 4 * depth)
        this.wheel.pivot.x = -this.drift.x * 8 * depth
        this.cabinet.pivot.set(-this.drift.x * 5 * depth, 0)
        this.logo.rotation = Math.sin(this.time * 0.9) * 0.012

        if (!this.quiet && Math.random() < dt * 7) {
            this.fxTop.spray({ texture: this.art.get('soft'), count: 1, x: rand(0, this.width), y: rand(0, this.height * 0.8), speed: [4, 16], scale: [0.02, 0.07], life: [3, 7], alpha: this.night > 0.5 ? 0.35 : 0.6, tint: 0xffe6b8, add: true })
        }
    }

    pan(x: number) {
        return clamp(x / 480, -1, 1) * 0.7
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

    /** Lights out in the bank (1) or back to golden hour (0). */
    setNight(night: number, ms = 700) {
        const from = this.night
        return this.clock.tween(ms, k => (this.night = lerp(from, night, k)), easeInOut, 0, this.nightHall)
    }

    /** Swing the vault open (1) or shut (0). */
    openVault(open: number) {
        if (this.doorWant !== open * 8) this.hooks.sound('door')
        this.doorWant = open * 8
    }

    setJackpots(text: (multiple: number) => string) {
        for (const [kind, plaque] of Object.entries(this.plaques)) {
            const amount = plaque.amount
            amount.text = text(PIG_JACKPOTS[kind as PigJackpot])
            amount.scale.set(1)
            amount.scale.set(Math.min(1, (kind === 'grand' ? 200 : 150) / amount.width))
        }
    }

    /** Light a jackpot's plaque up. */
    async ringPlaque(kind: PigJackpot) {
        const { view, glow } = this.plaques[kind]
        await this.clock.tween(1500, (k) => {
            glow.alpha = (1 - k) * (0.7 + 0.3 * Math.sin(k * 60))
            view.scale.set(1 + Math.sin(k * Math.PI * 7) * 0.09 * (1 - k))
        }, linear, 0, view)
    }

    plaqueAt(kind: PigJackpot) {
        const { view } = this.plaques[kind]
        return { x: view.x, y: this.head.y + view.y }
    }

    // --- the reels ----------------------------------------------------------------------

    /** Show a grid at rest (first load). */
    rest(grid: readonly (readonly PigSymbol[])[]) {
        this.reels.forEach((reel, col) => reel.place(grid[col]!))
    }

    startReels() {
        this.clearWins()
        this.giant.visible = false
        this.reels.forEach((reel, i) => {
            reel.view.visible = true
            const from = reel.pos
            reel.spinning = false
            void this.clock.tween(130, k => {
                reel.pos = from + k * 0.3
                reel.draw()
            }, easeOut, i * 28, reel).then(() => {
                if (reel.spinning) return
                reel.spinning = true
                reel.speed = -14
                void this.clock.tween(160, k => (reel.speed = lerp(-14, -31, k)), easeIn, 0, reel.view)
            })
        })
    }

    /**
     * Stop the reels on `grid`, left to right. `slow` reels take their time (a pig is about to
     * burst); `landed` hears every stop.
     */
    async land(grid: readonly (readonly PigSymbol[])[], slow: ReadonlySet<number>, landed: (col: number) => void) {
        let at = 240
        await Promise.all(this.reels.map(async (reel, col) => {
            at += slow.has(col) ? 900 : col ? 150 : 0
            await this.clock.wait(at)
            if (slow.has(col)) this.tease(col)
            const v = Math.max(18, Math.abs(reel.speed))
            const stop = reel.queue(grid[col]!, 4)
            const from = reel.pos
            this.clock.cancel(reel.view)
            this.clock.cancel(reel)
            reel.spinning = false
            const ms = (from - stop) * 3.95 / v * 1000
            void this.clock.wait(ms * 0.42).then(() => {
                this.hooks.sound('stop', col, this.pan(reel.view.x))
                landed(col)
            })
            await this.clock.tween(ms, (k) => {
                const before = reel.pos
                reel.pos = lerp(from, stop, k)
                reel.speed = (reel.pos - before) * 60
                reel.draw()
            }, backOut(0.95), 0, reel)
            reel.speed = 0
            reel.draw()
        }))
    }

    private tease(col: number) {
        const { x } = this.reels[col]!.view
        this.fx.spray({ texture: this.art.get('spark'), count: 10, x, y: -CELL_H * 1.5, spread: 90, speed: [20, 90], scale: [0.1, 0.3], life: [0.4, 0.9], add: true, tint: 0xffe09a })
    }

    // --- wins -----------------------------------------------------------------------------

    clearWins() {
        this.winRun++
        this.winGlow.removeChildren().forEach(c => c.destroy())
        for (const reel of this.reels) {
            for (const cell of reel.cells) {
                this.clock.cancel(cell)
                cell.tint = 0xffffff
                cell.rotation = 0
                cell.alpha = 1
            }
            reel.view.zIndex = 0
            reel.draw()
        }
    }

    private lightUp(cells: readonly PigCell[]) {
        for (const cell of cells) {
            const g = new this.P.Sprite(this.art.get('soft'))
            g.anchor.set(0.5)
            g.tint = 0xffa51f
            const reel = this.reels[cell.col]!
            g.position.set(reel.view.x, reel.at(cell.row).y)
            this.winGlow.addChild(g)
            void this.clock.tween(500, (k) => {
                if (g.destroyed) return
                g.scale.set(lerp(0.6, 1.75, k))
                g.alpha = 0.95
            }, backOut(1.4))
        }
    }

    /** Each symbol wins in its own way. */
    private act(name: PigSymbol, s: Sprite, big: boolean) {
        const w = SYMBOL * (big ? 1.13 : 1.07)
        const y = s.y
        const run = this.winRun
        const live = (f: (k: number) => void) => (k: number) => {
            if (run === this.winRun) f(k)
        }
        if (name === 'mallet') {
            void this.clock.tween(760, live((k) => {
                s.rotation = k < 0.35 ? -0.75 * easeOut(k / 0.35) : lerp(-0.75, 0, bounce((k - 0.35) / 0.65))
                s.scale.set(w)
            }), linear, 0, s)
        } else if (name === 'vault') {
            void this.clock.tween(820, live((k) => {
                s.rotation = Math.sin(k * Math.PI * 4) * 0.13 * (1 - k)
                s.scale.set(w * (1 + Math.sin(k * Math.PI) * 0.12))
            }), linear, 0, s)
        } else if (name === 'sack') {
            void this.clock.tween(720, live((k) => {
                const hop = Math.abs(Math.sin(k * Math.PI * 2))
                s.y = y - hop * 18 * (1 - k)
                s.scale.set(w * (1 + (1 - hop) * 0.09 * (1 - k)), w * (0.92 + hop * 0.12))
            }), linear, 0, s)
        } else if (name === 'apple') {
            void this.clock.tween(800, live((k) => {
                s.rotation = Math.sin(k * Math.PI * 5) * 0.2 * (1 - k)
                s.y = y - Math.sin(k * Math.PI) * 12
                s.scale.set(w)
            }), linear, 0, s)
        } else if (name === 'wild') {
            void this.clock.tween(900, live((k) => {
                s.scale.set(w * (1 + Math.sin(k * Math.PI * 3) * 0.1 * (1 - k)), w * (1 - Math.sin(k * Math.PI * 3) * 0.1 * (1 - k)))
            }), linear, 0, s)
        } else {
            void this.clock.tween(620, live(k => s.scale.set(SYMBOL * (1 + Math.sin(k * Math.PI) * 0.17))), linear, 0, s)
        }
    }

    /** Light the winning cells; everything else steps back. */
    showWins(wins: readonly PigWayWin[], grid: readonly (readonly PigSymbol[])[], big: boolean) {
        this.clearWins()
        const keep = new Set(wins.flatMap(win => win.cells.map(c => `${c.col}:${c.row}`)))
        this.reels.forEach((reel, col) => {
            for (let row = 0; row < PIG_ROWS; row++) {
                const s = reel.at(row)
                if (keep.has(`${col}:${row}`)) this.act(grid[col]![row]!, s, big)
                else s.alpha = 0.34
            }
        })
        this.lightUp([...keep].map((key) => {
            const [col, row] = key.split(':').map(Number)
            return { col: col!, row: row! }
        }))
        if (big) {
            for (const key of keep) {
                const [col, row] = key.split(':').map(Number)
                const reel = this.reels[col!]!
                this.fx.spray({ texture: this.art.get('spark'), count: 3, x: reel.view.x, y: reel.at(row!).y, spread: 50, speed: [30, 160], scale: [0.12, 0.34], life: [0.4, 1], add: true, spin: 4 })
            }
        }
    }

    // --- feeding the pigs --------------------------------------------------------------------

    /** The coin's flight from its cell to the pig's slot; the pig watches it come. */
    async feed(coin: PigFlyingCoin, order: number) {
        const reel = this.reels[coin.col]!
        const cell = reel.at(coin.row)
        const pig = this.pigs[coin.color]
        const from = { x: reel.view.x, y: cell.y }
        const s = new this.P.Sprite(this.art.get(coin.color))
        s.anchor.set(0.5)
        s.position.set(from.x, from.y)
        s.scale.set(SYMBOL)
        this.cabinet.addChild(s)
        cell.alpha = 0.32
        this.fly++
        this.hooks.sound('coin', order, this.pan(from.x))
        const trail = { at: 0 }
        try {
            await this.clock.tween(170, k => s.scale.set(SYMBOL * lerp(1, 1.3, k)), backOut(2), order * 70)
            if (pig.whole) pig.show('worried', 600)
            const arc = rand(60, 130)
            await this.clock.tween(430, (k) => {
                const to = { x: PIG_X[coin.color], y: this.head.y - HEAD_H - 17 - pig.height - 8 }
                s.x = lerp(from.x, to.x, k)
                s.y = lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * arc
                const size = SYMBOL * lerp(1.3, 0.42, k)
                s.scale.set(size * Math.cos(k * 15), size)
                if (pig.whole) pig.look({ x: s.x, y: s.y - this.head.y })
                if (k - trail.at > 0.07) {
                    trail.at = k
                    this.fx.spray({ texture: this.art.get('spark'), count: 1, x: s.x, y: s.y, spread: 14, speed: [5, 40], scale: [0.12, 0.26], life: [0.3, 0.6], add: true, tint: PIG_TINTS[coin.color] })
                }
            }, easeInOut)
        } finally {
            s.destroy()
            this.fly--
        }
        if (!pig.whole) return
        pig.look(null)
        this.hooks.sound('eat', pig.stage, this.pan(PIG_X[coin.color]))
        this.fx.spray({ texture: this.art.get('spark'), count: 7, x: PIG_X[coin.color], y: this.head.y - HEAD_H - 17 - pig.height, speed: [60, 190], angle: [-2.8, -0.3], scale: [0.1, 0.24], life: [0.3, 0.7], gravity: 260, add: true })
        // Thin pigs show every coin, fat ones hold out: it takes some fifty to look full.
        const cracked = pig.setFat(pig.fat + (4.05 - pig.fat) * 0.038)
        if (cracked) {
            this.hooks.sound('creak', pig.stage)
            this.jolt(0.18)
            this.dust(PIG_X[coin.color], this.head.y - HEAD_H - 60, 6)
        } else if (Math.random() < 0.35) this.hooks.sound('oink', PIG_COLORS.indexOf(coin.color))
        await pig.eat()
    }

    dust(x: number, y: number, count: number, tint = 0xfff1de) {
        this.fx.spray({ texture: this.art.get('puff'), count, x, y, spread: 40, speed: [30, 150], scale: [0.2, 0.6], grow: 2.2, drag: 2.4, life: [0.4, 0.9], alpha: 0.5, tint })
    }

    /**
     * The unbearable part: the pig swells, shakes and glows from the inside while the others
     * stare. It ends in a burst (the caller's) or in a sigh of relief.
     */
    async suspense(color: PigColor, bursts: boolean, ms = 1500) {
        const pig = this.pigs[color]
        const others = PIG_COLORS.filter(c => c !== color && this.pigs[c].whole).map(c => this.pigs[c])
        pig.show('panic', 60_000)
        this.hooks.sound('squeal', PIG_COLORS.indexOf(color))
        this.hooks.sound('riser', ms / 1000)
        for (const other of others) {
            other.show('worried', 60_000)
            other.look({ x: PIG_X[color], y: -HEAD_H - 90 })
        }
        void this.darken(0.34, 400)
        void this.push(1.045, ms)
        let sweat = 0
        void pig.swell(1.16, ms)
        await this.clock.tween(ms, (k) => {
            pig.tremble = 0.25 + k * 1.1
            pig.glow = k * k
            if (k - sweat > 0.09) {
                sweat = k
                this.fx.spray({ texture: this.art.get('drip'), count: 1, x: PIG_X[color] + rand(-80, 80), y: this.head.y - HEAD_H - pig.height * 0.8, speed: [60, 130], angle: [-2.6, -0.5], scale: [0.35, 0.6], life: [0.5, 0.8], gravity: 620 })
                if (Math.random() < 0.5) this.hooks.sound('creak', 1)
            }
        }, linear)
        if (bursts) return
        pig.tremble = 0
        pig.glow = 0
        pig.show('happy', 900)
        this.hooks.sound('giggle', PIG_COLORS.indexOf(color))
        this.dust(PIG_X[color], this.head.y - HEAD_H - 100, 8, 0xffffff)
        for (const other of others) {
            other.show('happy', 700)
            other.look(null)
        }
        void this.darken(0, 300)
        void this.push(1, 300)
        await pig.settle(420)
    }

    /** SMASH. The pig flies apart at (x, y), its cushion's place unless it jumped. */
    burst(color: PigColor, at?: { x: number, y: number }) {
        const pig = this.pigs[color]
        const x = at?.x ?? PIG_X[color]
        const y = at?.y ?? this.head.y - HEAD_H - 17 - pig.height * 0.5
        pig.vanish()
        this.hooks.sound('smash', 0, this.pan(x))
        this.jolt(1.1)
        void this.blink(0.85, 240, 0xfff3d8)
        const shards = Array.from({ length: 6 }, (_, i) => this.art.get(`shard-${color}-${i}`))
        this.fx.spray({ texture: shards, count: 34, x, y, spread: 60, speed: [240, 900], angle: [-3.4, 0.26], scale: [0.35, 0.95], gravity: 1500, spin: 13, flip: true, life: [0.9, 1.7], drag: 0.5 })
        this.fx.spray({ texture: this.art.get('money'), count: 22, x, y, spread: 40, speed: [260, 820], angle: [-2.7, -0.44], scale: [0.09, 0.17], gravity: 1500, flip: true, spin: 5, life: [0.9, 1.6] })
        this.fx.spray({ texture: this.art.get('puff'), count: 16, x, y, spread: 50, speed: [80, 380], scale: [0.6, 1.5], grow: 2.4, drag: 3.4, life: [0.5, 1.1], alpha: 0.75, tint: 0xfff0dd })
        this.fx.spray({ texture: this.art.get('ringwave'), count: 1, x, y, speed: [0, 0], scale: [0.6, 0.6], grow: 8, life: [0.42, 0.42], add: true, tint: PIG_TINTS[color] })
        this.fx.spray({ texture: this.art.get('spark'), count: 18, x, y, speed: [200, 700], scale: [0.2, 0.6], life: [0.3, 0.8], drag: 2, add: true, tint: [PIG_TINTS[color], 0xffffff] })
        for (const other of PIG_COLORS) {
            if (other === color || !this.pigs[other].whole) continue
            this.pigs[other].show('panic', 1200)
            void this.pigs[other].hop(34)
        }
    }

    /** The mallet comes down on a pig (a bought smash). */
    async swing(color: PigColor) {
        this.aiming = false
        const pig = this.pigs[color]
        const spot = this.screen(PIG_X[color], this.head.y - HEAD_H - pig.height * 0.7)
        const m = this.mallet
        m.visible = true
        m.tint = 0xffffff
        const size = 1.25 * this.scale
        pig.show('panic', 60_000)
        this.hooks.sound('mallet')
        const from = { x: m.x || spot.x + 160, y: m.y || spot.y - 40 }
        await this.clock.tween(300, (k) => {
            m.position.set(lerp(from.x, spot.x + 130 * this.scale, k), lerp(from.y, spot.y + 60 * this.scale, k))
            m.scale.set(-size, size)
            m.rotation = lerp(0, 1.05, k)
        }, easeOut)
        await this.clock.wait(260)
        await this.clock.tween(110, k => (m.rotation = lerp(1.05, -0.85, k)), easeIn)
        void this.clock.tween(420, (k) => {
            m.rotation = lerp(-0.85, -0.2, k)
            m.alpha = 1 - k
        }, easeOut).then(() => {
            m.visible = false
            m.alpha = 1
        })
    }

    /** Pick-a-pig: the pigs see the mallet. */
    aim(on: boolean) {
        this.aiming = on
        this.mallet.visible = false
        this.mallet.alpha = 1
        this.mallet.rotation = 0.2
        this.mallet.scale.set(0.62)
        void this.darken(on ? 0.4 : 0, 260)
        for (const pig of Object.values(this.pigs)) {
            pig.tremble = on ? 0.22 : 0
            pig.show(on ? 'worried' : 'calm', on ? 600_000 : 0)
            if (!on) pig.look(null)
        }
        if (on) this.hooks.sound('gasp')
    }

    /** The chosen pig (or all of them) knows. */
    pick(colors: readonly PigColor[]) {
        for (const color of PIG_COLORS) {
            const chosen = colors.includes(color)
            this.pigs[color].show(chosen ? 'panic' : 'happy', 600_000)
            this.pigs[color].tremble = chosen ? 0.75 : 0
        }
        if (colors.length) this.hooks.sound('squeal', PIG_COLORS.indexOf(colors[0]!))
    }

    cheer(ms = 900) {
        for (const color of PIG_COLORS) {
            const pig = this.pigs[color]
            if (!pig.whole) continue
            pig.show('happy', ms)
            void pig.hop(rand(16, 30), rand(320, 460))
        }
    }

    dance(on: number) {
        for (const pig of Object.values(this.pigs)) {
            pig.dance = on
            if (pig.whole) pig.show(on ? 'happy' : 'calm', on ? 600_000 : 0)
        }
    }

    // --- tantrums --------------------------------------------------------------------------------

    async tantrum(t: PigTantrum, after: readonly (readonly PigSymbol[])[]) {
        const pig = this.pigs[t.pig]
        pig.show('worried', 700)
        this.hooks.sound('oink', PIG_COLORS.indexOf(t.pig))
        for (let i = 0; i < 2; i++) await pig.hop(16, 190)
        if (t.pig === 'red') await this.cannonball(pig, t, after)
        else if (t.pig === 'blue') await this.huff(pig, t, after)
        else await this.stampede(pig, t, after)
        for (const other of Object.values(this.pigs)) if (other !== pig) other.show('happy', 900)
    }

    private async cannonball(pig: Pig, t: PigTantrum, after: readonly (readonly PigSymbol[])[]) {
        const { reels, symbol } = t.giant!
        const w = reels * CELL_W
        const cx = -REELS_W / 2 + w / 2
        const home = PIG_X.red
        await pig.swell(0.86, 200)
        this.hooks.sound('whistle')
        const top = -(this.cabinet.y / this.scale) - this.head.y + HEAD_H
        // Up and out of the picture…
        await this.clock.tween(420, (k) => {
            pig.offset(0, lerp(0, top - 260, k), k * 5)
        }, easeOut)
        // …and down, its shadow growing over the reels.
        const shadow = new this.P.Sprite(this.art.get('shadow'))
        shadow.anchor.set(0.5)
        shadow.position.set(cx, -CELL_H * 1.5)
        this.reelLayer.addChild(shadow)
        const drop = HEAD_H + 17 + CELL_H * 1.5 + 70
        this.cabinet.addChild(pig.view)
        pig.view.position.set(home, this.head.y - HEAD_H - 17)
        pig.show('happy', 60_000)
        await this.clock.tween(430, (k) => {
            pig.offset(cx - home, lerp(top - 260, drop, k), lerp(5, Math.PI * 4, k))
            shadow.scale.set(lerp(0.4, w / 105, k), lerp(0.3, 3.6, k))
            shadow.alpha = k
        }, easeIn)
        shadow.destroy()
        this.hooks.sound('slam')
        this.jolt(1.3)
        void this.blink(0.6, 220)
        this.dust(cx, -30, 22)
        this.fx.spray({ texture: this.art.get('spark'), count: 24, x: cx, y: -CELL_H * 1.5, spread: w / 3, speed: [160, 620], scale: [0.2, 0.5], life: [0.3, 0.8], drag: 2, add: true })
        after.forEach((cells, col) => this.reels[col]!.place(cells))
        for (let col = 0; col < reels; col++) this.reels[col]!.view.visible = false
        const g = this.giant
        g.texture = this.art.get(`giant-${symbol}`)
        g.visible = true
        g.position.set(cx, -CELL_H * 1.5)
        const size = Math.min((w - 24) / 600, CELL_H * 3 / 528) * 1.02
        // Four and five reels: squashed wide, as things under a pig are.
        const wide = Math.min((w - 24) / 600, size * 1.5)
        void this.clock.tween(700, k => g.scale.set(wide * lerp(1.35, 1, k), size * lerp(0.5, 1, k)), elastic(2.4, 5), 0, g)
        // It bounces back to its cushion, dizzy.
        await this.clock.tween(620, (k) => {
            pig.offset(lerp(cx - home, 0, k), lerp(drop, 0, k) - Math.sin(k * Math.PI) * 240, lerp(0, Math.PI * 2, k))
        }, easeInOut)
        this.head.addChild(pig.view)
        pig.view.position.set(home, -HEAD_H - 17)
        pig.offset(0, 0)
        pig.show('blink', 500)
        void pig.settle()
    }

    private async huff(pig: Pig, t: PigTantrum, after: readonly (readonly PigSymbol[])[]) {
        this.hooks.sound('huff')
        void pig.swell(1.34, 640)
        await this.clock.tween(640, (k) => {
            pig.offset(0, 0, Math.sin(k * 30) * 0.02 * k)
        }, linear)
        pig.show('panic', 900)
        const mouth = { x: PIG_X.blue, y: this.head.y - HEAD_H - 60 }
        const cells = t.cells!
        void pig.settle(500)
        this.jolt(0.4)
        for (let gust = 0; gust < 3; gust++) {
            this.fx.spray({ texture: this.art.get('streak'), count: 16, x: mouth.x, y: mouth.y + 60, spread: 70, speed: [700, 1500], angle: [0.2, Math.PI - 0.2], scale: [0.5, 1.1], life: [0.3, 0.55], alpha: 0.85, stagger: 0.16 })
            this.dust(mouth.x + rand(-140, 140), mouth.y + 140, 7, 0xe8f3ff)
        }
        await Promise.all(cells.map(async (cell, i) => {
            const reel = this.reels[cell.col]!
            const s = reel.at(cell.row)
            const { x, y } = s
            const way = cell.col < 2 ? -1 : cell.col > 2 ? 1 : i % 2 ? 1 : -1
            await this.clock.tween(480, (k) => {
                s.x = x + way * k * rand(560, 620)
                s.y = y + Math.sin(k * 3) * 50 + k * 120
                s.rotation = way * k * 5
                s.alpha = 1 - k * k
            }, easeIn, cell.row * 40 + i * 12)
        }))
        after.forEach((symbols, col) => this.reels[col]!.place(symbols))
        await Promise.all(cells.map((cell, i) => {
            const s = this.reels[cell.col]!.at(cell.row)
            const y = s.y
            s.x = 0
            s.rotation = 0
            s.alpha = 1
            s.y = y - 500
            return this.clock.tween(430, k => (s.y = lerp(y - 500, y, k)), bounce, i * 34).then(() => this.hooks.sound('drop', i % 6))
        }))
    }

    private async stampede(pig: Pig, t: PigTantrum, after: readonly (readonly PigSymbol[])[]) {
        this.hooks.sound('giggle', 2)
        pig.show('happy', 2600)
        void pig.hop(40, 420)
        const lanes = [...new Set(t.cells!.map(c => c.row))]
        await this.clock.wait(260)
        await Promise.all(lanes.map(async (row, lane) => {
            await this.clock.wait(lane * 260)
            const y = Reel.drum(row).y + 46
            const herd = Array.from({ length: 6 }, (_, i) => {
                const s = new this.P.Sprite(this.art.get('run-0'))
                s.anchor.set(0.5, 0.94)
                s.scale.set(rand(0.42, 0.56))
                s.position.set(-REELS_W / 2 - 120 - i * 105, y + rand(-9, 9))
                this.board.addChild(s)
                return s
            })
            const done = new Set<number>()
            let beat = 0
            const span = REELS_W + 860
            await this.clock.tween(1500, (k) => {
                const head = -REELS_W / 2 - 120 + k * span
                if (k - beat > 0.11) {
                    beat = k
                    this.hooks.sound('gallop', 0, this.pan(head))
                }
                herd.forEach((s, i) => {
                    s.x = head - i * 105
                    const phase = this.time * 11 + i * 1.3
                    s.texture = this.art.get(`run-${Math.floor(phase) % 4}`)
                    s.y = y - Math.abs(Math.sin(phase * 1.57)) * 15
                    if (Math.random() < 0.12) this.fx.spray({ texture: this.art.get('puff'), count: 1, x: s.x - 40, y, speed: [10, 50], scale: [0.12, 0.3], grow: 2, life: [0.25, 0.5], alpha: 0.6, tint: 0xf6dcc0 })
                })
                for (const cell of t.cells!) {
                    if (cell.row !== row || done.has(cell.col) || head < this.reels[cell.col]!.view.x + 30) continue
                    done.add(cell.col)
                    const reel = this.reels[cell.col]!
                    const symbols = [0, 1, 2].map(r => r === row || (lane && t.cells!.some(c => c.col === cell.col && c.row === r && lanes.indexOf(r) < lane)) ? after[cell.col]![r]! : reel.symbol(Math.round(reel.pos) + r))
                    reel.place(symbols)
                    const s = reel.at(row)
                    void this.clock.tween(520, q => s.scale.set(SYMBOL * lerp(0.2, 1, q)), backOut(2.4))
                    this.fx.spray({ texture: this.art.get('spark'), count: 12, x: reel.view.x, y: s.y, speed: [80, 320], scale: [0.15, 0.4], life: [0.3, 0.8], add: true, drag: 2 })
                    this.hooks.sound('lock', done.size * 2, this.pan(reel.view.x))
                }
            }, linear)
            for (const s of herd) s.destroy()
        }))
        after.forEach((symbols, col) => this.reels[col]!.place(symbols))
    }

    // --- between the games ------------------------------------------------------------------------

    /** Hide or show the reels for the hold & spin board. */
    showReels(on: boolean, ms = 360) {
        if (on) {
            this.reelLayer.visible = this.strips.visible = this.winGlow.visible = true
            this.giant.visible = false
            for (const reel of this.reels) reel.view.visible = true
        }
        const from = this.reelLayer.alpha
        return this.clock.tween(ms, (k) => {
            this.reelLayer.alpha = this.strips.alpha = this.winGlow.alpha = this.giant.alpha = lerp(from, on ? 1 : 0, k)
            this.shade.alpha = lerp(on ? 0.3 : 1, on ? 1 : 0.3, k)
        }, easeOut).then(() => {
            if (!on) this.reelLayer.visible = this.strips.visible = this.winGlow.visible = this.giant.visible = false
        })
    }

    /** The cabinet grows (or shrinks back) to `rows` rows; everything on top rides along. */
    growTo(rows: number, ms = 700) {
        const from = this.rows
        return this.clock.tween(ms, (k) => {
            this.rows = lerp(from, rows, k)
            this.layout()
        }, rows > from ? elastic(1.3, 5) : easeInOut, 0, this.window)
    }

    /** Where a pig's cushion is, in cabinet px. */
    cushion(color: PigColor) {
        return { x: PIG_X[color], y: this.head.y - HEAD_H - 20 }
    }

    /** The shards come home and gold sets in the seams. */
    async glue(color: PigColor, smashed: number) {
        const { x, y } = this.cushion(color)
        const shards = Array.from({ length: 16 }, (_, i) => {
            const s = new this.P.Sprite(this.art.get(`shard-${color}-${i % 6}`))
            s.anchor.set(0.5)
            const a = rand(0, 6.28)
            s.position.set(x + Math.cos(a) * rand(200, 420), y - 80 + Math.sin(a) * rand(160, 320))
            this.cabinet.addChild(s)
            return { s, fx: s.x, fy: s.y, tx: x + rand(-60, 60), ty: y - rand(20, 140), r: rand(-6, 6), size: rand(0.4, 0.8) }
        })
        this.hooks.sound('glue')
        await this.clock.tween(620, (k) => {
            for (const p of shards) {
                p.s.position.set(lerp(p.fx, p.tx, k), lerp(p.fy, p.ty, k))
                p.s.rotation = p.r * (1 - k)
                p.s.scale.set(p.size)
                p.s.alpha = Math.min(1, k * 3)
            }
        }, easeInOut)
        for (const p of shards) p.s.destroy()
        this.fx.spray({ texture: this.art.get('spark'), count: 26, x, y: y - 80, spread: 70, speed: [40, 260], scale: [0.15, 0.45], life: [0.4, 1.1], add: true, tint: 0xffd36a, drag: 1.6 })
        void this.blink(0.22, 260, 0xffd98a)
        await this.pigs[color].restore(mendLevel(smashed))
    }

    get fatness(): Record<PigColor, number> {
        return { red: this.pigs.red.fat, blue: this.pigs.blue.fat, gold: this.pigs.gold.fat }
    }

    destroy() {
        this.dead = true
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
        this.fxMid.clear()
    }
}


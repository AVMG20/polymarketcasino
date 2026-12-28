// Aether Gates' stage: one full-bleed Pixi scene. The sky at the back, the Gatekeeper behind its gate, the board in the gate and
// the seal that counts the storm. The show (aethergates-show.ts) decides what happens, the stage does it.
import type { Application, Container, Graphics, NineSliceSprite, Sprite, Text, Texture } from 'pixi.js'
import { AETHER_PAY_SYMBOLS, AG_COLS, AG_ROWS, type AetherSymbol, type Cell, type MultDrop } from '#shared/slots/aethergates'
import { type AgArt, type AgCut, AG_FONT, AG_FRAMES, AG_SCENES, AG_STORM, AG_TINTS, AgNumber, type AgPlace, agStorm } from './aethergates-art'
import { AgBolts, type Spot } from './aethergates-bolts'
import { AgOwl } from './aethergates-owl'
import type { AgSound } from './aethergates-synth'
import { backOut, clamp, Clock, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { PigFx } from './piggyriot-fx'

/** Units: a cell is 100 × 100, x 0 is the middle of the board, y 0 its top edge. */
const CELL = 100
export const BOARD_H = AG_ROWS * CELL
const HALF = AG_COLS * CELL / 2
export const cellX = (cell: Cell) => (cell.col - (AG_COLS - 1) / 2) * CELL
export const cellY = (cell: Cell) => (cell.row + 0.5) * CELL

export interface AgHooks {
    sound: (name: AgSound, k?: number, pan?: number) => void
}

interface Token {
    view: Container
    art: Sprite
    symbol: AetherSymbol
    /** An egg's multiplier. */
    value: number
    phase: number
    size: number
}

interface Drifter { sprite: Sprite, speed: number, depth: number, y: number, x: number }

export class AgStage {
    readonly clock = new Clock()
    readonly owl: AgOwl
    readonly fx: PigFx
    readonly fxTop: PigFx
    readonly bolts: AgBolts
    /** Over everything on the board. */
    readonly over: Container
    /** Behind the owl, over the sky: rays, in CSS px. */
    readonly behind: Container
    /** Titles and big numbers, in CSS px. */
    readonly top: Container
    width = 1
    height = 1
    scale = 1
    /** Where the console starts. */
    floor = 1
    cut: AgCut = 'wide'
    place: AgPlace = 'day'
    meter = 0
    /** Nothing is being played: the symbols may show off by themselves. */
    idle = false

    private readonly root: Container
    private readonly back: Sprite
    private readonly eye: Sprite
    private readonly sheet: [Sprite, Sprite]
    private readonly set: Container
    private readonly gate: Container
    private readonly nebula: Sprite[]
    private readonly frames: Record<'wide' | 'slim', Sprite>
    private readonly runes: Record<'wide' | 'slim', { view: Container, rows: Sprite[] }>
    private readonly logo: Sprite
    private readonly tiles: Sprite[]
    private readonly beams: Sprite[]
    private readonly tokenLayer: Container
    private readonly seal: Container
    private readonly sealGlow: Sprite
    private readonly sealWell: Sprite
    private readonly lamps: Sprite[] = []
    private readonly sealNumber: AgNumber
    private readonly plates: Container
    private readonly spinsPlate: ReturnType<AgStage['plate']>
    private readonly wonPlate: ReturnType<AgStage['plate']>
    private readonly note: Text
    private readonly drifters: Drifter[] = []
    private readonly farClouds: Container
    private readonly bankClouds: Container
    private readonly nearClouds: Container
    private readonly rain: { sprite: Sprite, speed: number }[] = []
    private readonly rainLayer: Container
    private readonly night: Graphics
    private readonly white: Graphics
    private readonly dusk: Graphics
    private readonly curtain: Container
    private readonly halves: [Container, Container]
    private readonly tokens: (Token | null)[] = Array(AG_COLS * AG_ROWS).fill(null)
    private readonly scenes = new Map<string, Texture>()
    private inset = 0
    private shake = 0
    private time = 0
    private featherIn = 2500
    private glintIn = 1500
    private flashIn = 3000
    private flash = 0
    private lit = 0
    private closed = 0
    private hero = 0
    private home = { x: 0, y: 0, scale: 0.74 }
    private dead = false

    constructor(readonly app: Application, readonly art: AgArt, readonly hooks: AgHooks, readonly quiet: boolean) {
        const { P } = art
        const box = (parent: Container) => {
            const c = new P.Container()
            parent.addChild(c)
            return c
        }
        const soft = (parent: Container, tint: number, name = 'soft') => {
            const s = new P.Sprite(art.get(name))
            s.anchor.set(0.5)
            s.tint = tint
            s.blendMode = 'add'
            s.alpha = 0
            parent.addChild(s)
            return s
        }
        this.root = box(app.stage)
        this.back = new P.Sprite()
        this.back.anchor.set(0.5)
        this.root.addChild(this.back)
        this.eye = soft(this.root, 0xb79cff)
        this.sheet = [soft(this.root, 0xdfe4ff), soft(this.root, 0xc9b2ff)]
        this.farClouds = box(this.root)
        this.bankClouds = box(this.root)
        this.dusk = new P.Graphics()
        this.dusk.alpha = 0
        this.root.addChild(this.dusk)
        this.behind = box(this.root)
        this.set = box(this.root)
        this.owl = new AgOwl(art, this.clock, quiet)
        this.set.addChild(this.owl.back)

        // --- the gate and what lies in it
        this.gate = box(this.set)
        const inside = box(this.gate)
        const mask = new P.Graphics().rect(-HALF - 7, -7, HALF * 2 + 14, BOARD_H + 14).fill(0xffffff)
        this.gate.addChild(mask)
        inside.mask = mask
        const night = new P.Sprite(art.get('night'))
        night.anchor.set(0.5)
        night.scale.set(0.5)
        night.position.set(0, BOARD_H / 2)
        inside.addChild(night)
        this.nebula = [0x5a4dff, 0x2f9dff, 0xc05aff].map((tint) => {
            const s = soft(inside, tint)
            s.scale.set(5.4)
            s.alpha = 0.2
            return s
        })
        this.beams = Array.from({ length: AG_COLS }, (_, col) => {
            const s = soft(inside, 0xffd98a, 'beam')
            s.anchor.set(0.5, 1)
            s.position.set(cellX({ col, row: 0 }), BOARD_H + 6)
            s.scale.set(0.82, 2)
            return s
        })
        this.tiles = this.tokens.map((_, i) => {
            const s = soft(inside, 0xffffff, 'tile')
            s.position.set(cellX(this.cell(i)), cellY(this.cell(i)))
            return s
        })
        this.tokenLayer = box(inside)
        this.frames = { wide: art.piece('frame', 'wide', this.gate), slim: art.piece('frame', 'slim', this.gate) }
        this.runes = { wide: this.runeRows('wide'), slim: this.runeRows('slim') }
        for (const s of [this.frames.wide, this.frames.slim, this.runes.wide.view, this.runes.slim.view]) s.position.set(0, BOARD_H / 2)
        this.note = new P.Text({ text: '', style: { fontFamily: AG_FONT, fontSize: 23, fill: 0x33265e }, resolution: 2 })
        this.note.anchor.set(0.5)
        this.note.position.set(0, BOARD_H + 29)
        this.gate.addChild(this.note)
        const arcs = new P.Graphics()
        this.gate.addChild(arcs)
        this.bolts = new AgBolts(arcs, quiet)

        this.set.addChild(this.owl.front)
        this.logo = art.piece('letters', 'logo', this.set)

        // --- the seal
        this.seal = box(this.set)
        this.sealGlow = soft(this.seal, AG_STORM[0].color)
        art.piece('owl', 'medallion', this.seal)
        this.sealWell = soft(this.seal, AG_STORM[0].color)
        for (let i = 0; i < 12; i++) {
            const a = (i + 0.5) / 12 * Math.PI * 2
            const s = soft(this.seal, AG_STORM[0].color)
            s.position.set(Math.sin(a) * 90, -Math.cos(a) * 90)
            s.scale.set(0.42)
            this.lamps.push(s)
        }
        this.sealNumber = new AgNumber(art, 'i', this.seal)

        this.plates = box(this.set)
        this.plates.visible = false
        this.wonPlate = this.plate('Won', 'g')
        this.spinsPlate = this.plate('Free spins', 'i')

        this.over = box(this.set)
        this.fx = new PigFx(P, box(this.set))
        this.nearClouds = box(this.root)
        this.rainLayer = box(this.root)
        this.rainLayer.alpha = 0
        for (let i = 0; i < (quiet ? 0 : 90); i++) {
            const sprite = new P.Sprite(art.get('rain'))
            sprite.anchor.set(0.5)
            sprite.rotation = 0.16
            const near = Math.random()
            sprite.alpha = 0.12 + near * 0.3
            sprite.scale.set(0.5 + near * 0.6, 0.4 + near * 0.8)
            sprite.tint = 0xbfd0ff
            sprite.position.set(Math.random() * 2000, Math.random() * 1200)
            this.rainLayer.addChild(sprite)
            this.rain.push({ sprite, speed: 1100 + near * 900 })
        }
        // From far to near: small, slow and pale to big and quick.
        for (const [layer, count, depth] of [[this.farClouds, 5, 0], [this.bankClouds, 6, 1], [this.nearClouds, 6, 2]] as const) {
            for (let i = 0; i < count; i++) {
                const sprite = art.piece('clouds', `cloud-${depth ? [2, 0, 2, 1, 2, 0][i]! : i % 3}`, layer)
                if (i % 2) sprite.scale.x *= -1
                this.drifters.push({ sprite, x: (i + 0.5 + rand(-0.2, 0.2)) / count, y: Math.random(), depth, speed: (0.0035 + depth * 0.0012) * rand(0.7, 1.2) * (i % 2 ? 1 : -1) })
            }
        }
        this.night = new P.Graphics()
        this.night.alpha = 0
        this.root.addChild(this.night)
        this.fxTop = new PigFx(P, box(this.root))
        this.top = box(this.root)
        this.curtain = box(this.root)
        this.halves = [box(this.curtain), box(this.curtain)]
        this.curtain.visible = false
        this.white = new P.Graphics()
        this.white.alpha = 0
        this.root.addChild(this.white)
        app.ticker.add(this.tick)
    }

    private readonly index = (cell: Cell) => cell.col * AG_ROWS + cell.row
    private readonly cell = (i: number): Cell => ({ col: Math.floor(i / AG_ROWS), row: i % AG_ROWS })

    /** The light the runes throw, cut in five so that it can climb the pillars. */
    private runeRows(kind: 'wide' | 'slim') {
        const { P } = this.art
        const whole = this.art.piece('frame', `${kind}-lit`)
        const view = new P.Container()
        const { frame } = whole.texture
        const rows = [4, 3, 2, 1, 0].map((row) => {
            // The pillars take the lower five sixths, the lintel goes with the last.
            const at = (z: number) => Math.round(clamp((0.5 + (z / 7.3)) * frame.height, 0, frame.height))
            const [y0, y1] = [row === 0 ? 0 : at(-2.05 + (row - 0.02) * 0.9 - 0.45), row === 4 ? frame.height : at(-2.05 + row * 0.9 + 0.43)]
            const s = new P.Sprite(new P.Texture({ source: whole.texture.source, frame: new P.Rectangle(frame.x, frame.y + y0, frame.width, y1 - y0) }))
            s.anchor.set(whole.anchor.x, 0)
            s.scale.copyFrom(whole.scale)
            s.y = (y0 - whole.anchor.y * frame.height) * whole.scale.y
            s.blendMode = 'add'
            s.alpha = 0
            view.addChild(s)
            return s
        })
        whole.destroy()
        this.gate.addChild(view)
        return { view, rows }
    }

    private plate(name: string, metal: 'g' | 'i') {
        const { P } = this.art
        const view = new P.Container()
        this.plates.addChild(view)
        const back: NineSliceSprite = new P.NineSliceSprite({ texture: this.art.get('well'), leftWidth: 40, rightWidth: 40, topHeight: 40, bottomHeight: 40, width: 440, height: 236 })
        back.scale.set(0.5)
        back.position.set(-110, -59)
        view.addChild(back)
        const title = new P.Text({ text: name, style: { fontFamily: AG_FONT, fontSize: 21, fill: 0xffe2a0 }, resolution: 2 })
        title.anchor.set(0.5)
        title.position.set(0, -31)
        view.addChild(title)
        const value = new AgNumber(this.art, metal, view)
        value.view.position.set(0, 14)
        return { view, title, value }
    }

    // --- places and layout -------------------------------------------------------------------------------------

    private wants(width: number, floor: number): AgCut {
        return width >= 640 && width > floor * 1.12 ? 'wide' : 'tall'
    }

    async fetch(place: AgPlace, width = this.width, floor = this.floor) {
        const cut = this.wants(width, floor)
        this.scenes.set(`${place}-${cut}`, await this.art.scene(place, cut))
    }

    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.inset = inset
        this.floor = height - inset
        this.cut = this.wants(width, this.floor)
        for (const g of [this.night, this.dusk]) g.clear().rect(-60, -60, width + 120, height + 120).fill(0x0b1048)
        this.white.clear().rect(-60, -60, width + 120, height + 120).fill(0xf4f2ff)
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
        const storm = this.place === 'storm'
        // The stone goes blue in the dark; its gold keeps some of the light.
        this.owl.back.tint = storm ? 0xb0b4f2 : 0xffffff
        this.owl.front.tint = storm ? 0xd2d4ff : 0xffffff
        for (const s of Object.values(this.frames)) s.tint = storm ? 0xcdcfff : 0xffffff
        for (const d of this.drifters) d.sprite.tint = storm ? 0x8c84ee : 0xffffff
        this.rainLayer.alpha = storm ? 1 : 0
        this.note.style.fill = storm ? 0x1d1650 : 0x33265e
    }

    private layout() {
        const { width, height, floor } = this
        const wide = this.cut === 'wide'
        const short = wide && floor < 340
        const scene = AG_SCENES[this.cut]
        let s: number
        let y: number
        if (wide) {
            const need = short ? 668 : 792
            s = clamp(Math.min(floor / need, width / 1180), 0.2, 2.2)
            const room = floor / s
            y = (short ? 146 : 226) + (room - need) * 0.6
            const side = Math.min(585, width / 2 / s - 128)
            this.home = short ? { x: 0, y: -64, scale: 0.52 } : { x: 0, y: -96, scale: 0.74 }
            this.owl.at.wing = 1.42
            this.seal.position.set(side, short ? 200 : 170)
            this.seal.scale.set(short ? 1.1 : 1)
            const logo = Math.min(0.46, (width / 2 / s - 300) / 800)
            this.logo.scale.set(logo * 100 / 110)
            this.logo.position.set(-Math.min(590, width / 2 / s - logo * 310 - 8), short ? 0 : -132)
            this.logo.visible = true
            this.note.visible = !short
            this.plates.position.set(-side, 0)
            this.spinsPlate.view.position.set(0, short ? 170 : 130)
            this.wonPlate.view.position.set(0, short ? 300 : 262)
            this.plates.scale.set(1)
        } else {
            s = clamp(Math.min(width / 716, floor / 912), 0.2, 2.2)
            const room = floor / s
            // What is left goes over the board: that is where the owl looks out.
            const above = room - BOARD_H - 66
            y = Math.min(above, 372 + (above - 372) * 0.62)
            this.home = { x: 0, y: -222, scale: 0.88 }
            this.owl.at.wing = 1.02
            this.seal.position.set(0, -84)
            this.seal.scale.set(0.76)
            const spare = above - 380
            const lift = spare > 190
            this.logo.scale.set((lift ? 0.42 : 0.3) * 100 / 110)
            this.logo.position.set(lift ? 0 : -226, lift ? -y + 86 : -y + 72)
            this.note.visible = true
            this.logo.visible = lift || !this.plates.visible
            this.plates.position.set(0, -104)
            this.spinsPlate.view.position.set(-236, 0)
            this.wonPlate.view.position.set(236, 0)
            this.plates.scale.set(1)
        }
        this.frames.wide.visible = this.runes.wide.view.visible = wide
        this.frames.slim.visible = this.runes.slim.view.visible = !wide
        if (!this.hero) Object.assign(this.owl.at, this.home)
        this.scale = s
        this.set.scale.set(s)
        this.set.position.set(width / 2, y * s)
        const k = Math.max(width / scene.w, (floor + 40) / scene.h) * 1.05
        this.back.scale.set(k)
        this.back.position.set(width / 2, Math.max((floor + 40) / 2, height - scene.h * k / 2 - this.inset * 0.6))
        this.eye.position.set(width / 2, floor * 0.36)
        this.eye.scale.set(Math.max(width, height) / 105)
        this.sheet[0].position.set(width * 0.16, floor * 0.3)
        this.sheet[1].position.set(width * 0.86, floor * 0.24)
        for (const sheet of this.sheet) sheet.scale.set(Math.max(width, height) / 120, Math.max(width, height) / 190)
        if (this.curtain.visible) this.drape()
    }

    /** Units → CSS px. */
    screen(x: number, y: number) {
        return { x: this.set.x + x * this.scale, y: this.set.y + y * this.scale }
    }

    private pan(cell: Cell) {
        return (cell.col - 2.5) * 0.2
    }

    say(text: string) {
        if (this.note.text === text) return
        this.note.text = text
        this.note.scale.set(1)
        const size = Math.min(1, 590 / Math.max(1, this.note.width))
        void this.clock.tween(260, k => this.note.scale.set(size * lerp(1.1, 1, k)), backOut(2), 0, this.note)
    }

    // --- every frame ----------------------------------------------------------------------------------------------

    private readonly tick = (ticker: { deltaMS: number }) => {
        if (this.dead) return
        const ms = Math.min(ticker.deltaMS, 60)
        this.time += ms / 1000
        const t = this.time
        this.clock.tick(ms)
        const pace = Math.min(this.clock.rate, 2)
        this.owl.tick(ms * Math.min(pace, 1.5))
        this.bolts.tick(ms * pace)
        this.fx.tick(ms * pace)
        this.fxTop.tick(ms * pace)
        const { width, floor } = this
        const storm = this.place === 'storm'
        const big = Math.max(width, 900) / 1440
        for (const d of this.drifters) {
            if (!this.quiet) d.x = ((d.x + d.speed * ms / 1000 * (storm ? 2.2 : 1) + 0.3) % 1.6 + 1.6) % 1.6 - 0.3
            const size = [0.5, 1, 0.9][d.depth]! * big
            const bob = Math.sin(t * 0.3 + d.y * 9) * 5
            const y = d.depth ? floor + ([0, -34, 74][d.depth]! + d.y * [0, 30, 16][d.depth]!) * big + bob : floor * (0.12 + d.y * 0.5)
            d.sprite.position.set(d.x * width, y)
            const want = size * 100 / 120
            if (Math.abs(Math.abs(d.sprite.scale.y) - want) > 0.001) d.sprite.scale.set(want * Math.sign(d.sprite.scale.x), want)
            d.sprite.alpha = d.depth ? 0.96 : storm ? 0.5 : 0.75
        }
        this.nebula.forEach((s, i) => s.position.set(Math.sin(t * 0.11 + i * 2.1) * 220, BOARD_H / 2 + Math.cos(t * 0.13 + i * 1.7) * 170))
        if (storm) {
            for (const r of this.rain) {
                r.sprite.y += r.speed * ms / 1000
                r.sprite.x -= r.speed * 0.16 * ms / 1000
                if (r.sprite.y > this.height + 80) r.sprite.position.set(rand(0, width * 1.2), -90)
            }
            if ((this.flashIn -= ms) < 0) {
                this.flashIn = rand(2600, 7000)
                this.sheetFlash(rand(0.35, 0.75))
            }
        }
        this.eye.alpha = storm ? 0.42 + (this.quiet ? 0 : Math.sin(t * 0.8) * 0.06) + this.flash * 0.2 : 0
        this.flash = Math.max(0, this.flash - ms / 420)
        const flicker = this.quiet ? this.flash * 0.3 : this.flash * (0.6 + 0.4 * Math.sin(t * 61))
        this.sheet.forEach(s => (s.alpha = flicker * (storm ? 0.75 : 0.35)))

        const color = AG_STORM[agStorm(this.meter)]!.color
        const share = this.meter > 1 ? clamp(Math.log(this.meter) / Math.log(250), 0.08, 1) : 0
        this.lit = lerp(this.lit, share, 1 - Math.exp(-ms / 160))
        const pulse = this.quiet ? 1 : 0.86 + 0.14 * Math.sin(t * 3.4)
        for (const { rows } of Object.values(this.runes)) {
            rows.forEach((row, i) => {
                row.tint = color
                row.alpha = clamp(this.lit * 5.2 - i, 0, 1) * pulse
            })
        }
        this.lamps.forEach((lamp, i) => {
            lamp.tint = color
            lamp.alpha = clamp(this.lit * 12.4 - i, 0, 1) * pulse
        })
        this.sealGlow.tint = this.sealWell.tint = color
        this.sealGlow.alpha = 0.12 + this.lit * 0.5
        this.sealGlow.scale.set((3.2 + this.lit * 1.6) * pulse)
        this.sealWell.alpha = this.meter > 0 ? 0.42 + this.lit * 0.3 : 0.18
        this.sealWell.scale.set(1.35)
        this.owl.storm(color, (storm ? 0.5 : 0.3) + this.lit * 0.5)

        if (!this.quiet) {
            this.tokens.forEach((token) => {
                if (!token) return
                if (token.symbol === 'multiplier') {
                    token.art.rotation = Math.sin(t * 2.1 + token.phase) * 0.05 + (Math.sin(t * 0.9 + token.phase) > 0.93 ? Math.sin(t * 46) * 0.05 : 0)
                } else if (token.symbol === 'scatter') token.art.y = Math.sin(t * 2.4 + token.phase) * 2.5
            })
            if ((this.glintIn -= ms) < 0) {
                this.glintIn = rand(700, 1700)
                const token = this.tokens[Math.floor(Math.random() * this.tokens.length)]
                if (token && this.idle) void this.turn(token, 1100)
            }
            if ((this.featherIn -= ms) < 0) {
                this.featherIn = rand(2600, 5200)
                this.moult(1)
            }
        }
        this.shake = Math.max(0, this.shake - ms / 460 * Math.max(0.3, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 1.8 * 13
        this.root.position.set(Math.sin(t * 89) * jolt, Math.cos(t * 71) * jolt)
    }

    jolt(power: number) {
        this.shake = Math.min(1.6, Math.max(this.shake, power))
    }

    /** Lightning somewhere in the clouds. */
    sheetFlash(power: number) {
        this.flash = Math.max(this.flash, power)
        if (this.place === 'storm' && power > 0.3) this.hooks.sound('thunder', power)
    }

    darken(alpha: number, ms = 300) {
        const from = this.night.alpha
        return this.clock.tween(ms, k => (this.night.alpha = lerp(from, alpha, k)), easeInOut, 0, this.night)
    }

    /** The whole screen goes white for a blink. */
    blind(power: number, ms = 380) {
        const to = this.quiet ? power * 0.3 : power
        return this.clock.tween(ms, k => (this.white.alpha = to * (1 - k)), easeOut, 0, this.white)
    }

    /** Feathers come loose. */
    moult(count: number, power = 0) {
        const s = this.scale
        const wide = this.cut === 'wide'
        this.fxTop.spray({ texture: this.art.get('owl/feather-scale'), count, x: this.width / 2 + rand(-1, 1) * this.width * (wide ? 0.32 : 0.4), y: this.floor * rand(0.06, 0.3), spread: 90, speed: [20 + power * 300, 70 + power * 900], angle: [0, 6.28], scale: [0.16 * s, 0.34 * s], gravity: 60, drag: 0.9, spin: 1.5, flip: true, life: [3.2, 5.6], alpha: 0.95, tint: this.place === 'storm' ? 0xb9bdf5 : 0xffffff })
    }

    // --- symbols ---------------------------------------------------------------------------------------------------------

    private make(symbol: AetherSymbol, value = 0): Token {
        const view = new this.art.P.Container()
        let art: Sprite
        if (symbol === 'multiplier') {
            art = this.art.piece('symbols', `egg-${agStorm(value)}`, view, 0.5)
            const number = new AgNumber(this.art, 'i', view)
            number.set(`×${value}`)
            number.view.scale.set(number.fit(37, 78))
            number.view.position.set(0, 2)
        } else {
            art = new this.art.P.Sprite(this.art.get(`${symbol}/0`))
            art.anchor.set(0.5)
            art.scale.set((symbol === 'scatter' ? 114 : 105) / 224)
            view.addChild(art)
        }
        this.tokenLayer.addChild(view)
        return { view, art, symbol, value, phase: rand(0, 6), size: art.scale.x }
    }

    private lift(i: number) {
        const token = this.tokens[i]
        this.tokens[i] = null
        if (token) this.drop1(token)
    }

    private drop1(token: Token) {
        this.clock.cancel(token.view)
        this.clock.cancel(token)
        if (!token.view.destroyed) token.view.destroy({ children: true })
    }

    /** Once round, as it was rendered. */
    private turn(token: Token, ms: number) {
        if (token.symbol === 'multiplier' || this.quiet) return Promise.resolve()
        return this.clock.tween(ms, (k) => {
            if (!token.art.destroyed) token.art.texture = this.art.get(`${token.symbol}/${Math.floor(k * AG_FRAMES) % AG_FRAMES}`)
        }, linear, 0, token)
    }

    /** Put a board down as it is. */
    rest(grid: AetherSymbol[][], mults: readonly MultDrop[] = []) {
        const values = new Map(mults.map(m => [this.index(m), m.value]))
        for (let i = 0; i < this.tokens.length; i++) {
            const cell = this.cell(i)
            this.lift(i)
            const token = this.tokens[i] = this.make(grid[cell.col]![cell.row]!, values.get(i) ?? 2)
            token.view.position.set(cellX(cell), cellY(cell))
        }
        this.glow(null)
    }

    /** Whatever was going on, back to a quiet gate by day with this board in it. */
    calm(grid: AetherSymbol[][], mults: readonly MultDrop[]) {
        this.place = 'day'
        this.plates.visible = false
        this.night.alpha = this.closed = 0
        this.curtain.visible = false
        for (const layer of [this.over, this.top, this.behind]) for (const child of layer.removeChildren()) child.destroy({ children: true })
        this.dress()
        this.rest(grid, mults)
        void this.rise(false, 10)
    }

    /** The bottom falls out of the gate, and the old board with it. */
    async sweep() {
        this.hooks.sound('sweep')
        const old = this.tokens.map((token, i) => ({ token, cell: this.cell(i) })).filter(o => o.token)
        this.tokens.fill(null)
        await Promise.all(old.map(({ token, cell }) => {
            const { view } = token!
            const from = cellY(cell)
            const turn = rand(-0.4, 0.4)
            return this.clock.tween(230, (k) => {
                view.y = from + (BOARD_H + 120 - from + cell.row * 34) * k
                view.rotation = turn * k
            }, t => t * t, cell.col * 24 + (AG_ROWS - 1 - cell.row) * 12, view).then(() => this.drop1(token!))
        }))
    }

    private land(token: Token, y: number, from: number, ms: number, delay: number, hit: () => void) {
        const { view } = token
        view.y = from
        return this.clock.tween(ms, k => (view.y = lerp(from, y, k)), t => t * t, delay, view).then(() => {
            if (view.destroyed) return
            hit()
            void this.clock.tween(280, (k) => {
                const sq = Math.sin(k * Math.PI) * (1 - k) * 0.3
                view.scale.set(1 + sq, 1 - sq)
                view.y = y + sq * 38
            }, linear, 0, view)
        })
    }

    /** Fill the gate, column by column. `hold(col)` tells how long to keep a column back. */
    async deal(grid: AetherSymbol[][], mults: readonly MultDrop[], hold: (col: number) => number, landed: (col: number) => void) {
        const values = new Map(mults.map(m => [this.index(m), m.value]))
        const jobs: Promise<void>[] = []
        let held = 0
        for (let col = 0; col < AG_COLS; col++) {
            held += hold(col)
            const wait = col * 62 + held
            let last: Promise<void> = Promise.resolve()
            for (let row = AG_ROWS - 1; row >= 0; row--) {
                const cell = { col, row }
                const i = this.index(cell)
                const token = this.tokens[i] = this.make(grid[col]![row]!, values.get(i))
                token.view.x = cellX(cell)
                last = this.land(token, cellY(cell), -110 - (AG_ROWS - 1 - row) * 34, 230, wait + (AG_ROWS - 1 - row) * 36, () => this.touch(token, cell))
            }
            jobs.push(last.then(() => landed(col)))
        }
        await Promise.all(jobs)
        await this.clock.wait(110)
    }

    private touch(token: Token, cell: Cell) {
        const [x, y] = [cellX(cell), cellY(cell)]
        if (cell.row === AG_ROWS - 1) {
            this.hooks.sound('land', cell.col, this.pan(cell))
            this.fx.spray({ texture: this.art.get('puff'), count: this.quiet ? 0 : 2, x, y: BOARD_H - 4, spread: 34, speed: [16, 80], angle: [-3, -0.14], scale: [0.16, 0.34], grow: 1.7, life: [0.3, 0.55], alpha: 0.3, tint: 0xc6d4ff })
        }
        if (token.symbol !== 'multiplier' && token.symbol !== 'scatter') return
        const egg = token.symbol === 'multiplier'
        if (egg) this.hooks.sound('egg', agStorm(token.value), this.pan(cell))
        const tint = egg ? AG_STORM[agStorm(token.value)]!.color : AG_TINTS.scatter
        void this.clock.tween(480, k => token.art.scale.set(token.size * lerp(1.34, 1, k)), elastic(2, 5), 0, token.art)
        this.ripple(x, y, tint, egg ? 0.6 : 0.95)
        this.sparks(x, y, egg ? 5 : 12, tint)
        if (egg && token.value >= 25) {
            this.jolt(0.4)
            this.owl.feel('wow', 900)
        }
    }

    /** After cells were emptied: what is left drops, new symbols fall in. */
    async tumble(grid: AetherSymbol[][], mults: readonly MultDrop[]) {
        const values = new Map(mults.map(m => [this.index(m), m.value]))
        const jobs: Promise<void>[] = []
        for (let col = 0; col < AG_COLS; col++) {
            const kept: Token[] = []
            for (let row = AG_ROWS - 1; row >= 0; row--) {
                const token = this.tokens[this.index({ col, row })]
                if (token) kept.push(token)
            }
            if (kept.length === AG_ROWS) continue
            let fresh = 0
            for (let n = 0; n < AG_ROWS; n++) {
                const cell = { col, row: AG_ROWS - 1 - n }
                const i = this.index(cell)
                const y = cellY(cell)
                const old = kept[n]
                const token = this.tokens[i] = old ?? this.make(grid[col]![cell.row]!, values.get(i))
                if (old) {
                    if (old.view.y !== y) jobs.push(this.land(old, y, old.view.y, 120 + Math.abs(y - old.view.y) * 0.42, col * 20 + n * 14, () => {}))
                } else {
                    token.view.x = cellX(cell)
                    jobs.push(this.land(token, y, -80 - fresh * 70, 240, 60 + col * 24 + fresh * 40, () => this.touch(token, cell)))
                    fresh++
                }
            }
        }
        this.hooks.sound('tumble')
        await Promise.all(jobs)
        await this.clock.wait(130)
    }

    /** The winners stand in the light; the rest steps back. */
    glow(cells: readonly Cell[] | null, tint: (cell: Cell) => number = () => 0xffffff) {
        const own = new Map(cells?.map(c => [this.index(c), c]))
        this.tokens.forEach((token, i) => {
            const cell = own.get(i)
            const tile = this.tiles[i]!
            if (cell) {
                tile.tint = tint(cell)
                void this.clock.tween(200, (k) => {
                    tile.alpha = 0.85 * k
                    tile.scale.set(0.75 * lerp(1.25, 1, k))
                }, easeOut, 0, tile)
            } else if (tile.alpha) {
                const from = tile.alpha
                void this.clock.tween(120, k => (tile.alpha = from * (1 - k)), easeOut, 0, tile)
            }
            if (token) token.view.alpha = !cells || cell || token.symbol === 'multiplier' ? 1 : 0.3
        })
    }

    /** They swell and turn once round. */
    async cheer(cells: readonly Cell[]) {
        await Promise.all(cells.map((cell, i) => {
            const token = this.tokens[this.index(cell)]
            if (!token) return
            void this.turn(token, 620)
            return this.clock.tween(460, k => token.art.scale.set(token.size * (1 + 0.2 * Math.sin(k * Math.PI))), linear, i * Math.min(14, 120 / cells.length), token.art)
        }))
    }

    /** Lightning runs through every cell, from one to the nearest next. */
    chain(cells: readonly Cell[], color: number, power = 1) {
        const left = cells.map(c => ({ x: cellX(c), y: cellY(c) }))
        const path: Spot[] = [left.sort((a, b) => a.x - b.x || a.y - b.y).shift()!]
        while (left.length) {
            const at = path.at(-1)!
            left.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
            path.push(left.shift()!)
        }
        this.bolts.strike(path, color, { width: 3.4 * power, life: 460, wild: 0.13 })
    }

    /** Gone: a burst of its own colour. */
    shatter(cell: Cell, i: number) {
        const token = this.tokens[this.index(cell)]
        if (!token) return
        const [x, y] = [cellX(cell), cellY(cell)]
        const tint = AG_TINTS[token.symbol]
        if (i % 2 === 0) this.hooks.sound('burst', i / 2, this.pan(cell))
        this.tokens[this.index(cell)] = null
        const { view } = token
        void this.clock.tween(130, (k) => {
            view.scale.set(1 + 0.45 * k)
            view.alpha = 1 - k * k
        }, easeOut, 0, view).then(() => this.drop1(token))
        const n = this.quiet ? 2 : 6
        this.fx.spray({ texture: this.art.get('shard'), count: n, x, y, spread: 20, speed: [120, 470], scale: [0.16, 0.44], gravity: 900, spin: 9, flip: true, life: [0.4, 0.8], tint: [tint, 0xffffff, 0xffd27a] })
        this.fx.spray({ texture: this.art.get('soft'), count: 1, x, y, speed: [0, 0], scale: [1.1, 1.1], grow: 1.9, life: [0.22, 0.22], alpha: 0.7, tint, add: true })
        this.sparks(x, y, 3, tint)
    }

    sparks(x: number, y: number, count: number, tint: number | number[] = 0xffffff) {
        this.fx.spray({ texture: this.art.get('spark'), count: this.quiet ? Math.ceil(count / 3) : count, x, y, spread: 14, speed: [110, 430], scale: [0.14, 0.42], gravity: 260, spin: 4, life: [0.35, 0.8], tint, add: true })
    }

    ripple(x: number, y: number, tint: number, size = 1) {
        this.fx.spray({ texture: this.art.get('ring'), count: 1, x, y, speed: [0, 0], scale: [0.2 * size, 0.2 * size], grow: 4.2, life: [0.42, 0.42], alpha: 0.8, tint, add: true })
    }

    // --- anticipation ------------------------------------------------------------------------------------------------------

    beam(col: number, on: boolean) {
        const s = this.beams[col]!
        const from = s.alpha
        void this.clock.tween(on ? 240 : 160, k => (s.alpha = lerp(from, on ? 0.75 : 0, k)), easeOut, 0, s)
    }

    // --- eggs and the seal ---------------------------------------------------------------------------------------------------

    /** Every egg on the board hatches; what comes out flies to the seal. `counted` runs as each one arrives. */
    async hatch(drops: readonly MultDrop[], counted: (value: number, i: number) => void) {
        await Promise.all(drops.map(async (drop, i) => {
            const token = this.tokens[this.index(drop)]
            if (!token) return
            const tier = agStorm(drop.value)
            const { color } = AG_STORM[tier]!
            const [x, y] = [cellX(drop), cellY(drop)]
            await this.clock.wait(i * Math.min(170, 900 / drops.length))
            if (token.view.destroyed) return
            this.tokenLayer.addChild(token.view)
            // It rocks, harder and harder.
            this.hooks.sound('crack', tier, this.pan(drop))
            await this.clock.tween(250, k => token.view.scale.set(1 + 0.12 * k + Math.sin(k * 40) * 0.05 * k, 1 + 0.12 * k - Math.sin(k * 40) * 0.05 * k), linear, 0, token.view)
            if (this.tokens[this.index(drop)] === token) this.tokens[this.index(drop)] = null
            this.drop1(token)
            this.hooks.sound('hatch', tier, this.pan(drop))
            this.ripple(x, y, color, 0.8 + tier * 0.14)
            this.sparks(x, y, 9 + tier * 4, [color, 0xffffff])
            if (tier >= 2) this.jolt(0.2 + tier * 0.12)
            for (const [name, vx, vy, turn] of [['shell-top', rand(-60, 60), -150, rand(-2, 2)], ['shell-bottom', 0, 26, 0.2]] as const) {
                const half = this.art.piece('symbols', name, this.over, 0.5)
                half.tint = color
                half.position.set(x, y)
                void this.clock.tween(name === 'shell-top' ? 560 : 380, (k) => {
                    half.position.set(x + vx * k, y + vy * k + 260 * k * k * (vy < 0 ? 1 : 0))
                    half.rotation = turn * k
                    half.alpha = 1 - k ** 3
                }, linear).then(() => half.destroy())
            }
            await this.fly(x, y, drop.value, color, tier)
            counted(drop.value, i)
            this.hooks.sound('seal', tier)
            this.jolt(0.18 + tier * 0.14)
            this.owl.bow(0.5 + tier * 0.15)
            this.owl.blaze(0.35 + tier * 0.2)
        }))
    }

    /** An owlet of light carries its number to the seal. */
    private async fly(x: number, y: number, value: number, color: number, tier: number) {
        const view = new this.art.P.Container()
        this.over.addChild(view)
        const halo = new this.art.P.Sprite(this.art.get('soft'))
        halo.anchor.set(0.5)
        halo.scale.set(1.9)
        halo.alpha = 0.6
        halo.tint = color
        halo.blendMode = 'add'
        view.addChild(halo)
        const bird = this.art.piece('symbols', 'chick-0', view, 0.42)
        bird.tint = this.pale(color)
        const number = new AgNumber(this.art, 'i', view)
        number.set(`×${value}`)
        number.view.position.set(0, 34)
        number.view.scale.set(number.fit(30))
        view.position.set(x, y)
        let beat = 0
        const wings = () => {
            bird.texture = this.art.get(`symbols/chick-${Math.floor(beat++ / 3) % 4}`)
        }
        await this.clock.tween(230, (k) => {
            view.y = y - 26 * k
            view.scale.set(lerp(0.4, 1.25, k))
            wings()
        }, backOut(2.4))
        if (this.dead) return
        const to = this.seal.position
        const [y0, side] = [view.y, to.x < x - 40 ? -1 : 1]
        const lift = 120 + Math.abs(to.x - x) * 0.14
        await this.clock.tween(400, (k) => {
            view.position.set(lerp(x, to.x, k) + Math.sin(k * Math.PI) * 40 * side, lerp(y0, to.y, k) - Math.sin(k * Math.PI) * lift)
            view.scale.set(lerp(1.25, 0.8, k) + tier * 0.05)
            bird.rotation = side * 0.35 * Math.sin(k * Math.PI)
            wings()
            if (!this.quiet) this.fx.spray({ texture: this.art.get('soft'), count: 1, x: view.x, y: view.y, spread: 8, speed: [0, 30], scale: [0.34, 0.6], grow: 0.1, life: [0.25, 0.5], alpha: 0.55, tint: color, add: true })
        }, t => t * t * (2.2 - 1.2 * t))
        view.destroy({ children: true })
        this.ripple(to.x, to.y, color, 1.4)
        this.sparks(to.x, to.y, 8 + tier * 3, [color, 0xffffff])
    }

    private pale(color: number) {
        const mixed = [16, 8, 0].map(s => Math.round(lerp(color >> s & 255, 255, 0.55)))
        return mixed[0]! << 16 | mixed[1]! << 8 | mixed[2]!
    }

    /** What the seal shows; a rise makes it jump. */
    setMeter(value: number) {
        const rise = value > this.meter
        const tier = agStorm(value) > agStorm(this.meter)
        this.meter = value
        const { view } = this.sealNumber
        this.sealNumber.set(`×${formatNumber(Math.max(1, value), false)}`)
        const size = this.sealNumber.fit(72, 128)
        view.alpha = value > 1 ? 1 : 0.62
        if (rise) {
            void this.clock.tween(420, k => view.scale.set(size * lerp(1.7, 1, k)), elastic(2, 5), 0, view)
            const base = this.cut === 'wide' ? (this.floor < 340 ? 1.1 : 1) : 0.76
            void this.clock.tween(360, k => this.seal.scale.set(base * (1 + 0.1 * Math.sin(k * Math.PI))), linear, 0, this.seal)
            if (tier) {
                const { color } = AG_STORM[agStorm(value)]!
                this.hooks.sound('charge', agStorm(value))
                this.sparks(this.seal.x, this.seal.y, 16, [color, 0xffffff])
                this.owl.flap(0.7)
            }
        } else {
            this.clock.cancel(view)
            view.scale.set(size)
        }
    }

    /** The seal lets go: the storm strikes what was won, and it is that much more. */
    async multiply(before: string, after: (k: number) => string, power: number, quick: boolean) {
        const { clock } = this
        const { color } = AG_STORM[agStorm(this.meter)]!
        const y = BOARD_H * 0.46
        const shade = this.shade(0.62)
        const pay = new AgNumber(this.art, 'g', this.over)
        pay.set(before)
        const size = pay.fit(92, 540)
        pay.view.position.set(0, y)
        await clock.tween(200, k => pay.view.scale.set(size * k), backOut(2.2), 0, pay.view)
        await clock.wait(quick ? 40 : 140)
        const times = new AgNumber(this.art, 'i', this.over)
        times.set(this.sealText)
        const from = { x: this.seal.x, y: this.seal.y }
        this.owl.feel('wrath', 1500)
        this.owl.flap(0.9)
        this.hooks.sound('launch', agStorm(this.meter))
        const near = times.fit(72, 128) * this.seal.scale.x
        const big = times.fit(104, 420)
        // Up out of the seal, a breath, and down on the number.
        await clock.tween(quick ? 240 : 330, (k) => {
            times.view.position.set(lerp(from.x, from.x * 0.42, k), lerp(from.y, y - 150, k))
            times.view.scale.set(lerp(near, big, k))
        }, backOut(1.3))
        const start = times.view.position.clone()
        await clock.tween(quick ? 130 : 190, (k) => {
            times.view.position.set(lerp(start.x, 0, k), lerp(start.y, y, k))
            times.view.scale.set(lerp(big, big * 0.7, k))
        }, easeIn)
        times.view.destroy({ children: true })
        for (const eye of [this.owl.eye(-1), this.owl.eye(1)]) this.bolts.strike([eye, { x: 0, y }], color, { width: 5 + power * 1.5, life: 420, branches: 2 + power })
        this.owl.blaze(1)
        this.hooks.sound('strike', power)
        this.jolt(0.45 + power * 0.22)
        this.sheetFlash(0.25)
        if (power >= 2) void this.blind(0.35)
        this.ripple(0, y, color, 2.6)
        this.sparks(0, y, 20 + power * 10, [color, 0xffffff, 0xffd27a])
        void clock.tween(520, k => shade.pop.scale.set(lerp(3, 5.4, k)), easeOut)
        const count = (quick ? 360 : 620) + power * (quick ? 90 : 220)
        const most = pay.fit(112, 580)
        let ticked = 0
        await clock.tween(count, (k) => {
            pay.set(after(k))
            pay.view.scale.set(Math.min(most, pay.fit(112, 580)) * (1 + 0.22 * (1 - k) + 0.03 * Math.sin(k * 60) * (1 - k)))
            if (k * 14 > ticked) this.hooks.sound('tick', ticked++)
        }, easeOut, 0, pay.view)
        await clock.wait(quick ? 200 : 460)
        await clock.tween(200, (k) => {
            pay.view.alpha = shade.view.alpha = 1 - k
            pay.view.y = y - 50 * k
        }, easeIn)
        pay.view.destroy({ children: true })
        shade.view.destroy({ children: true })
    }

    private get sealText() {
        return `×${formatNumber(Math.max(1, this.meter), false)}`
    }

    /** Night over the board, with a light in it to put a number on. */
    private shade(alpha: number) {
        const { P } = this.art
        const view = new P.Container()
        this.over.addChild(view)
        const dark = new P.Graphics().rect(-HALF - 6, -6, HALF * 2 + 12, BOARD_H + 12).fill(0x080b34)
        view.addChild(dark)
        const pop = new P.Sprite(this.art.get('soft'))
        pop.anchor.set(0.5)
        pop.blendMode = 'add'
        pop.tint = AG_STORM[agStorm(this.meter)]!.color
        pop.alpha = 0.5
        pop.scale.set(3)
        pop.position.set(0, BOARD_H * 0.46)
        view.addChild(pop)
        view.alpha = 0
        void this.clock.tween(180, k => (view.alpha = k), easeOut, 0, view)
        dark.alpha = alpha
        return { view, pop }
    }

    // --- words --------------------------------------------------------------------------------------------------------------------------

    /** A win that pops up where it was made and floats off. */
    async float(text: string, x: number, y: number, size: number, hold: number) {
        const n = new AgNumber(this.art, 'g', this.over)
        n.set(text)
        const k1 = n.fit(size, 560)
        const edge = Math.max(0, HALF - n.width * k1 / 2)
        n.view.position.set(clamp(x, -edge, edge), clamp(y, 40, BOARD_H - 40))
        const top = n.view.y
        await this.clock.tween(260, k => n.view.scale.set(k1 * k), backOut(2.6), 0, n.view)
        await this.clock.wait(hold)
        await this.clock.tween(220, (k) => {
            n.view.alpha = 1 - k
            n.view.y = top - 38 * k
        }, easeIn, 0, n.view)
        n.view.destroy({ children: true })
    }

    setSpins(left: number, name: string) {
        const { title, value } = this.spinsPlate
        title.text = name
        value.set(String(left))
        const size = value.fit(52)
        void this.clock.tween(480, k => value.view.scale.set(size * lerp(1.6, 1, k)), elastic(2, 5), 0, value.view)
    }

    setWon(text: string, pop: boolean) {
        const { value } = this.wonPlate
        value.set(text)
        const size = value.fit(46, 180)
        if (pop) void this.clock.tween(380, k => value.view.scale.set(size * lerp(1.35, 1, k)), backOut(2), 0, value.view)
        else value.view.scale.set(size)
    }

    hangPlates(on: boolean) {
        this.plates.visible = on
        this.layout()
        if (!on) return Promise.resolve()
        const y = this.plates.y
        return this.clock.tween(620, (k) => {
            this.plates.y = y - 60 * (1 - k)
            this.plates.alpha = Math.min(1, k * 1.5)
        }, backOut(1.6), 0, this.plates)
    }

    // --- the curtain of feathers -----------------------------------------------------------------------------------------------------------

    /** Lay both halves: rows of feathers, tips to the middle, big enough to cover half the picture each. */
    private drape() {
        const { width, height } = this
        const reach = width / 2 + Math.min(width, height) * 0.12
        const rows = 9
        this.halves.forEach((half, i) => {
            for (const child of half.removeChildren()) child.destroy()
            const side = i ? 1 : -1
            const columns = Math.max(3, Math.ceil(reach / (height * 0.24)))
            const long = Math.max(Math.min(height * 0.42, width * 0.42), reach / columns * 1.9)
            for (let c = 0; c <= columns; c++) {
                for (let r = -1; r <= rows; r++) {
                    const s = this.art.piece('owl', c === 0 ? 'feather-secondary' : 'feather-covert', half, long / (c === 0 ? 300 : 170))
                    // From the middle outwards, each row over the tips of the one before.
                    s.position.set(side * (c + 0.92) * reach / (columns + 0.55), (r + 0.5 + (c % 2) * 0.5) / rows * height - height * 0.06)
                    s.rotation = side * 1.24
                    s.scale.x *= 0.72 * (height / rows) / (long * (c === 0 ? 0.33 : 0.56)) * 1.9
                    s.tint = [0x8f97cf, 0xb4bbe2, 0xd3d8ee, 0xe9ebf6, 0xf6f4f4][Math.min(4, c)]!
                }
            }
        })
        this.hangCurtain()
    }

    private hangCurtain() {
        const { width, height, closed } = this
        this.halves.forEach((half, i) => {
            const side = i ? 1 : -1
            half.pivot.set(side * width / 2, height * 1.1)
            half.position.set(width / 2 + side * (width / 2 + (1 - closed) * width * 0.62), height * 1.1)
            half.rotation = side * (1 - closed) * 0.62
        })
    }

    /** The wings close over the picture; `change` happens behind them, and they open again. */
    async wingsOver(place: AgPlace, change: () => void) {
        const loading = this.fetch(place).catch(() => {})
        this.closed = 0
        this.curtain.visible = true
        this.drape()
        this.hooks.sound('wings')
        this.owl.flap(1.4, 700)
        this.moult(this.quiet ? 2 : 10, 0.5)
        const swing = (from: number, to: number, ms: number, ease = easeInOut) => this.clock.tween(ms, (k) => {
            this.closed = lerp(from, to, k)
            this.hangCurtain()
        }, ease, 0, this.curtain)
        await swing(0, 1, 620, t => t * t * (3 - 2 * t))
        this.jolt(0.5)
        await Promise.all([loading, this.clock.wait(260)])
        if (this.dead) return
        this.place = place
        change()
        this.dress()
        this.layout()
        await this.clock.wait(160)
        this.hooks.sound(place === 'storm' ? 'burstopen' : 'wings')
        if (place === 'storm') {
            void this.blind(0.7, 520)
            this.sheetFlash(1)
            this.jolt(1)
        }
        this.owl.flap(1.2, 760)
        this.moult(this.quiet ? 2 : 14, 0.8)
        await swing(1, 0, 640, easeInOut)
        this.curtain.visible = false
        for (const half of this.halves) for (const child of half.removeChildren()) child.destroy()
    }

    // --- the owl takes the stage ------------------------------------------------------------------------------------------------------------

    /** The gate sinks into the clouds and the Gatekeeper comes forward, for a win that deserves it. Or back again. */
    async rise(on: boolean, ms = 520) {
        const from = this.hero
        const wide = this.cut === 'wide'
        const mid = (this.floor / this.scale - this.set.y / this.scale) / 2
        const to = on
            ? { x: 0, y: mid - (wide ? 188 : 300), scale: wide ? Math.min(1.15, this.floor / this.scale / 690) : 1.16 }
            : this.home
        if (on) this.owl.settle('joy')
        else this.owl.settle(this.place === 'storm' ? 'watch' : 'calm')
        void this.owl.spread(on ? 1.08 : this.wingsAt, ms)
        void this.owl.move(to, ms)
        await this.clock.tween(ms, (k) => {
            this.hero = lerp(from, on ? 1 : 0, k)
            const h = this.hero
            for (const part of [this.gate, this.seal, this.plates, this.logo]) part.alpha = 1 - h
            this.gate.y = h * 260
            this.dusk.alpha = h * 0.66
            this.nearClouds.alpha = 1 - h * 0.45
        }, easeInOut, 0, this.gate)
        if (!on) this.hero = 0
    }

    /** How far the wings stand open when nothing is going on. */
    get wingsAt() {
        return this.place === 'storm' ? 0.82 : 0.5
    }

    /** Gold and feathers from below. */
    fountain(count: number, power = 1) {
        const n = this.quiet ? Math.ceil(count / 5) : count
        const s = this.scale
        const coins = Array.from({ length: 4 }, (_, i) => this.art.get(`${AETHER_PAY_SYMBOLS[0]}/${i}`))
        this.fxTop.spray({ texture: coins, count: n, x: this.width / 2, y: this.floor + 30, spread: this.width * 0.34, speed: [900 * s * power, 1800 * s * power], angle: [-2.05, -1.1], scale: [0.16 * s, 0.34 * s], gravity: 1800 * s, flip: true, spin: 3, life: [1.4, 2.3], stagger: 1.1, tint: [0xffffff, 0xffe9a8] })
        this.fxTop.spray({ texture: this.art.get('spark'), count: n, x: this.width / 2, y: this.floor, spread: this.width * 0.36, speed: [600 * s, 1500 * s], angle: [-2.3, -0.84], scale: [0.3 * s, 0.9 * s], gravity: 800 * s, spin: 4, life: [0.8, 1.6], stagger: 1, tint: [0xffffff, 0xffe27a, AG_STORM[agStorm(this.meter)]!.color], add: true })
        this.moult(Math.ceil(n / 5), 0.7)
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
        this.fx.clear()
        this.fxTop.clear()
        this.bolts.clear()
    }
}

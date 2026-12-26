// Kraken Ways on screen: the sea, the Kraken, the bathysphere with its reels
// and everything that hits it. The component runs a round by calling these
// in order; the big set pieces are in krakenways-show.ts.
import gsap from 'gsap'
import { Container, Graphics, NineSliceSprite, Sprite, Text, TilingSprite, type Application } from 'pixi.js'
import {
    KW_PAY_SYMBOLS, KW_REELS, KW_SCATTER, KW_TOP_CELLS, krakenCell, krakenCellReel, krakenCellRow, krakenWaysOf, krakenWinCells,
    type KrakenBoard, type KrakenCell, type KrakenStep
} from '#shared/slots/krakenways'
import type { KwTextures } from './krakenways-assets'
import { KwBits, KwNumber } from './krakenways-fx'
import { kwPlacement, type KwPlacement } from './krakenways-layout'
import { KwPace } from './krakenways-pace'
import { KW_TINTS, KwCell, kwIsPremium, KwReel } from './krakenways-reels'
import { KwKraken, KwSea, KW_LIGHT, kwIdleArm } from './krakenways-sea'
import { kwInk, kwRays, kwShock, type KwSurface } from './krakenways-shaders'
import type { KwTentacle } from './krakenways-tentacle'
import type { KwSoundEvent } from './krakenways-synth'

export interface KwHooks {
    sound: (event: KwSoundEvent, options?: { reel?: number, step?: number }) => void
    /** Where the bell's top left corner is now, and its scale: the console sits on it. */
    view: (x: number, y: number, scale: number, alpha: number) => void
    amount: (value: number) => string
}

const BRASS = 0xe0a25a
const SPIN_SPEED = 5.6
const rgb = (color: number) => ({ r: (color >> 16) / 255, g: ((color >> 8) & 255) / 255, b: (color & 255) / 255 })

export class KwStage {
    readonly pace = new KwPace()
    readonly world = new Container()
    readonly sea: KwSea
    readonly rays: KwSurface
    /** The Kraken in the dark behind the bell. */
    readonly kraken: KwKraken
    readonly krakenRest = { x: 0, y: 0, k: 1 }
    readonly backArms: KwTentacle[] = []
    private readonly plankton: KwBits
    readonly bell = new Container()
    readonly frame = new Container()
    readonly glow = new Container()
    private readonly glass = new Graphics()
    private readonly rods = new Graphics()
    /** The eye that opens behind the reels. */
    readonly eye = new Container()
    private readonly eyeMask = new Graphics()
    readonly eyeOpen = { v: 0 }
    readonly reels: KwReel[] = []
    readonly topReel: KwReel
    private readonly reelLayer = new Container()
    private readonly topLayer = new Container()
    private readonly reelMask = new Graphics()
    private readonly topMask = new Graphics()
    readonly ink: KwSurface
    /** Arms holding wilds, under the frame so they come out from behind it. */
    readonly holds = new Container()
    readonly heldBy = new Map<KrakenCell, KwTentacle>()
    readonly bits: KwBits
    /** Arms and effects in front of the bell, in design px. */
    readonly front = new Container()
    private readonly beams: Sprite[] = []
    readonly logo = new Container()
    private readonly chain: TilingSprite
    readonly multiplierNumber: Text
    readonly waysNumber: Text
    private readonly multiplierLabel: Text
    private readonly waysLabel: Text
    readonly stripLayer = new Container()
    readonly message: Text
    /** Above everything, in CSS px. */
    readonly overlay = new Container()
    readonly overBits: KwBits
    /** Set pieces that must follow a resize. */
    readonly resized = new Set<() => void>()
    readonly tick: ((dt: number, time: number) => void)[] = []

    placement: KwPlacement
    width = 1
    height = 1
    time = 0
    board: KrakenBoard
    held: ReadonlySet<KrakenCell> = new Set()
    ways = 0
    private waysShown = { v: 0 }
    multiplier = 1
    reduced = false
    /** The bell can shrink and move for a set piece. */
    readonly view = { k: 1, x: 0, y: 0, alpha: 1 }
    private readonly shakeState = { power: 0, x: 0, y: 0 }
    private readonly light = { v: 0.3, rest: 0.3 }
    private readonly tint = { r: 1, g: 0.71, b: 0.37 }
    private restTint: number = KW_LIGHT.lamp
    private idleTimer = 2
    private dead = false
    private readonly update: () => void

    constructor(readonly app: Application, readonly tex: KwTextures, board: KrakenBoard, readonly hooks: KwHooks) {
        this.board = board
        this.placement = kwPlacement(1040, 880)
        const gone = () => this.dead
        this.sea = new KwSea(this.pace, tex.fade, gone)
        this.rays = kwRays()
        this.kraken = new KwKraken(tex)
        this.plankton = new KwBits(tex, 90)
        this.bits = new KwBits(tex)
        this.overBits = new KwBits(tex, 260)

        app.stage.addChild(this.world, this.overlay)
        const arms = new Container()
        this.world.addChild(this.sea, this.kraken, arms, this.plankton, this.rays.mesh, this.bell)
        for (let i = 0; i < 4; i++) {
            const arm = kwIdleArm(tex, 74, 0x54787e)
            arm.flipped = i % 2 === 1
            this.backArms.push(arm)
            arms.addChild(arm)
        }
        for (let i = 0; i < 2; i++) {
            const beam = new Sprite(tex.beam)
            beam.anchor.set(0.02, 0.5)
            beam.blendMode = 'add'
            this.beams.push(beam)
        }

        this.chain = new TilingSprite({ texture: tex.chain, width: 40, height: 60 })
        this.chain.anchor.set(0.5, 1)
        this.bell.addChild(this.chain, ...this.beams)

        const eyeball = new Sprite(tex.eye)
        eyeball.anchor.set(0.5)
        eyeball.width = eyeball.height = 400
        const slit = new Graphics().roundRect(-104, -30, 208, 60, 30).fill(0x07030a).ellipse(-52, -14, 20, 8).fill({ color: 0xffffff, alpha: 0.55 })
        this.eye.addChild(eyeball, slit, this.eyeMask)
        this.eye.mask = this.eyeMask
        this.eye.alpha = 0

        const random = () => {
            const r = Math.random()
            return r < 0.03 ? KW_SCATTER : Math.floor(Math.random() ** 1.25 * KW_PAY_SYMBOLS)
        }
        for (let reel = 0; reel < KW_REELS; reel++) {
            const outer = reel === 0 || reel === KW_REELS - 1
            const strip = new KwReel(tex, 'y', this.pace, () => (outer ? 2 : 1) + Math.floor(Math.random() * 5.99), random)
            strip.sortableChildren = true
            this.reels.push(strip)
            this.reelLayer.addChild(strip)
        }
        this.topReel = new KwReel(tex, 'x', this.pace, () => KW_TOP_CELLS, random)
        this.topReel.sortableChildren = true
        this.topLayer.addChild(this.topReel)
        this.reelLayer.addChild(this.reelMask)
        this.reelLayer.mask = this.reelMask
        this.topLayer.addChild(this.topMask)
        this.topLayer.mask = this.topMask
        this.ink = kwInk()
        this.ink.mesh.visible = false
        this.glow.blendMode = 'add'

        const logo = new Sprite(tex.logo)
        logo.anchor.set(0.5)
        this.logo.addChild(logo)
        const figures = () => {
            const t = new Text({
                text: '', resolution: 3,
                style: { fontFamily: 'Alfa Slab One', fontSize: 40, fill: 0xffe2b4, padding: 14, dropShadow: { color: 0xff7a18, blur: 14, distance: 0, alpha: 0.9, angle: 0 } }
            })
            t.anchor.set(0.5)
            return t
        }
        this.multiplierNumber = figures()
        this.waysNumber = figures()
        const label = (text: string) => {
            const t = new Text({ text, style: { fontFamily: 'Cinzel', fontWeight: '900', fontSize: 22, fill: 0xf0c893, letterSpacing: 3 } })
            t.anchor.set(0.5)
            return t
        }
        this.multiplierLabel = label('WIN')
        this.waysLabel = label('WAYS')
        this.message = new Text({ text: '', style: { fontFamily: 'Cinzel', fontWeight: '700', fontSize: 32, fill: 0xffdba6, letterSpacing: 2 } })
        this.message.anchor.set(0.5)
        this.stripLayer.addChild(this.message)

        this.bell.addChild(
            this.glass, this.eye, this.reelLayer, this.topLayer, this.rods, this.ink.mesh, this.holds, this.frame, this.glow, this.logo,
            this.multiplierLabel, this.waysLabel, this.multiplierNumber, this.waysNumber, this.stripLayer, this.bits, this.front
        )
        this.overlay.addChild(this.overBits)
        this.setBoard(board)
        this.setMultiplier(1, false)
        this.update = () => this.step(Math.min(0.05, app.ticker.deltaMS / 1000))
        app.ticker.add(this.update)
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.update)
        this.pace.kill()
        gsap.killTweensOf([this.light, this.tint, this.view, this.shakeState])
    }

    get gone() {
        return this.dead
    }

    // ------------------------------------------------------------ layout

    resize(width: number, height: number): KwPlacement {
        this.width = width
        this.height = height
        const p = this.placement = kwPlacement(width, height)
        const d = p.design
        this.sea.resize(width, height)
        // A little larger than the view, so a shake never shows its edge.
        this.rays.mesh.position.set(-50, -50)
        this.rays.mesh.scale.set(width + 100, height + 100)
        this.rays.values.uAspect = width / height

        const pane = (g: Graphics, r: { x: number, y: number, w: number, h: number }) => {
            g.clear().roundRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6, d.kind === 'wide' ? 18 : 11).fill(0xffffff)
        }
        pane(this.reelMask, d.reels)
        pane(this.topMask, d.top)
        this.drawGlass()
        const cw = d.reels.w / KW_REELS
        this.reels.forEach((reel, i) => {
            reel.position.set(d.reels.x + i * cw, d.reels.y)
            reel.layout(d.reels.h, cw)
        })
        this.topReel.position.set(d.top.x, d.top.y)
        this.topReel.layout(d.top.w, d.top.h)

        for (const [layer, texture] of [[this.frame, this.tex.frame[d.kind].base], [this.glow, this.tex.frame[d.kind].glow]] as const) {
            for (const child of layer.removeChildren()) child.destroy()
            const k = d.w / texture.width
            const native = d.h - p.stretch
            const slice = new NineSliceSprite({
                texture, leftWidth: 0, rightWidth: 0,
                topHeight: d.band[0] / k, bottomHeight: (native - d.band[1]) / k
            })
            slice.width = texture.width
            slice.height = d.h / k
            slice.scale.set(k)
            layer.addChild(slice)
        }

        this.ink.mesh.position.set(d.reels.x, d.top.y)
        this.ink.mesh.scale.set(d.reels.w, d.reels.y + d.reels.h - d.top.y)
        this.ink.values.uAspect = d.reels.w / (d.reels.y + d.reels.h - d.top.y)
        this.eye.position.set(d.reels.x + d.reels.w / 2, d.reels.y + d.reels.h / 2)
        this.eye.scale.set(d.reels.w / 560)

        const logo = this.logo.children[0] as Sprite
        logo.scale.set(d.logo.w / logo.texture.width)
        this.logo.position.set(d.logo.x + d.logo.w / 2, d.logo.y + d.logo.h / 2)
        const small = d.kind === 'tall'
        const dialText = (n: Text, l: Text, at: { x: number, y: number, r: number }) => {
            n.position.set(at.x, at.y + at.r * (small ? 0.12 : 0.14))
            l.position.set(at.x, at.y - at.r * 0.52)
            l.scale.set(at.r / 48 * 0.5)
        }
        dialText(this.multiplierNumber, this.multiplierLabel, d.multiplier)
        dialText(this.waysNumber, this.waysLabel, d.ways)
        this.fitDials()
        this.stripLayer.position.set(d.strip.x, d.strip.y)
        this.message.position.set(d.strip.w / 2, d.strip.h / 2)
        this.fitMessage()

        this.chain.visible = d.kind === 'wide'
        this.chain.tileScale.set(0.62)
        this.chain.height = 400
        this.chain.position.set(d.w / 2, 0)
        this.beams.forEach((beam, i) => {
            beam.visible = d.kind === 'wide'
            beam.position.set(i ? 974 : 66, 238)
            beam.scale.set(1.5, 1.5)
        })
        // The Kraken peers past the bell's right shoulder; on a phone over its top.
        const side = d.kind === 'wide'
        // Its arms run out of the picture below, never cut off in it.
        this.krakenRest.k = side ? Math.max(height * 1.04 / 1140, Math.min(1.15, (width - d.w * p.scale) / 760)) : width / 760
        this.krakenRest.x = side ? width / 2 + d.w * p.scale * 0.36 : width / 2
        this.krakenRest.y = side ? height - this.krakenRest.k * 1140 * 0.47 : height * 0.24
        this.restKraken()
        const arms = side
            ? [[-30, height * 0.72, -0.5, 0.5], [width + 30, height * 0.9, -2.2, -1.1], [-40, height * 1.02, -0.9, 1.4], [width + 40, height * 0.5, -2.75, 0.9]]
            : [[-20, height * 0.2, -0.4, 0.8], [width + 20, height * 0.16, -2.7, -0.8], [-20, height * 0.55, -0.6, 0.6], [width + 20, height * 0.5, -2.6, -0.6]]
        this.backArms.forEach((arm, i) => {
            const [x, y, angle, bend] = arms[i]!
            arm.thickness = side ? 84 : 46
            arm.reach = { x: x!, y: y!, angle: angle!, bend: bend!, curl: bend! * 1.9, length: side ? height * 0.62 : width * 0.5, sway: 0.3, rate: 0.5 + i * 0.08, phase: i * 1.9 }
        })
        this.applyView()
        for (const fn of this.resized) fn()
        return p
    }

    restKraken() {
        this.kraken.position.set(this.krakenRest.x, this.krakenRest.y)
        this.kraken.scale.set(this.krakenRest.k)
        this.kraken.tint = 0x3f6a78
        this.kraken.alpha = 1
    }

    private drawGlass() {
        const { reels, top, kind } = this.placement.design
        const g = this.glass.clear()
        const r = kind === 'wide' ? 18 : 11
        g.roundRect(reels.x - 6, reels.y - 6, reels.w + 12, reels.h + 12, r).fill({ color: 0x03141d, alpha: 0.8 })
        g.roundRect(top.x - 6, top.y - 6, top.w + 12, top.h + 12, r).fill({ color: 0x03141d, alpha: 0.86 })
        const cw = reels.w / KW_REELS
        for (let i = 0; i < KW_REELS; i += 2) g.rect(reels.x + i * cw, reels.y, cw, reels.h).fill({ color: 0x0b3a48, alpha: 0.35 })
        // Brass rods between the reels, lit from the left.
        const rods = this.rods.clear()
        const w = kind === 'wide' ? 4 : 2
        for (let i = 1; i < KW_REELS; i++) {
            const x = reels.x + i * cw
            rods.rect(x - w / 2, reels.y - 4, w, reels.h + 8).fill(0x4a2f1c)
            rods.rect(x - w / 2, reels.y - 4, w * 0.42, reels.h + 8).fill({ color: BRASS, alpha: 0.75 })
        }
    }

    private applyView() {
        const { scale, x, y, design } = this.placement
        const v = this.view
        const s = scale * v.k
        // Scaled about the middle of the bell.
        const cx = x + design.w * scale / 2
        const cy = y + design.h * scale / 2
        this.bell.scale.set(s)
        this.bell.position.set(cx - design.w * s / 2 + v.x, cy - design.h * s / 2 + v.y)
        this.hooks.view(this.shakeState.x + this.bell.x, this.shakeState.y + this.bell.y, s, v.alpha)
    }

    /** A design point on the stage, CSS px. */
    toStage(x: number, y: number) {
        return { x: this.bell.x + x * this.bell.scale.x, y: this.bell.y + y * this.bell.scale.y }
    }

    // ------------------------------------------------------------ frame loop

    private step(dt: number) {
        this.time += dt
        const t = this.time
        const lamp = this.light.v * (0.93 + 0.07 * Math.sin(t * 9.1) * Math.sin(t * 5.3))
        const tint = (Math.round(this.tint.r * 255) << 16) | (Math.round(this.tint.g * 255) << 8) | Math.round(this.tint.b * 255)
        // On rock and wood in this water lamp light reads best a little redder.
        const warm = (Math.round(this.tint.r * 255) << 16) | (Math.round(this.tint.g * 205) << 8) | Math.round(this.tint.b * 215)
        this.sea.update(dt, t, Math.min(1, lamp * 0.8), warm)
        this.glow.alpha = Math.min(1, lamp)
        this.glow.tint = tint
        this.rays.values.uTime = t
        this.beams.forEach((beam, i) => {
            beam.tint = tint
            beam.alpha = 0.25 + Math.min(0.75, lamp * 0.8)
            const sway = Math.sin(t * 0.4 + i * 2) * 0.12
            beam.rotation = i ? 0.42 + sway : Math.PI - 0.42 - sway
        })
        this.kraken.update(dt, t)
        for (const arm of this.backArms) arm.update(t)
        for (const child of this.holds.children) (child as KwTentacle).update(t)
        for (const child of this.front.children) if ('reach' in child) (child as KwTentacle).update(t)
        this.topReel.update(dt)
        for (const reel of this.reels) reel.update(dt)
        this.bits.update(dt * this.pace.speed ** 0.5)
        this.overBits.update(dt)
        this.plankton.update(dt)
        if (this.ink.mesh.visible) this.ink.values.uTime = t
        if (this.eyeOpen.v > 0) {
            this.eyeMask.clear().ellipse(0, 0, 214, Math.max(1, 150 * this.eyeOpen.v)).fill(0xffffff)
            const slit = this.eye.children[1]!
            slit.position.set(Math.sin(t * 0.9) * 26, Math.sin(t * 0.7) * 8)
        }

        if (!this.reduced && Math.random() < dt * 9) this.drift()
        this.idleTimer -= dt
        if (this.idleTimer <= 0) {
            this.idleTimer = 1.1 + Math.random() * 1.6
            this.idle()
        }

        const q = this.shakeState
        if (q.power > 0.05) {
            q.power *= Math.exp(-dt * 5.5)
            q.x = Math.sin(t * 61) * q.power
            q.y = Math.cos(t * 47) * q.power
        } else {
            q.x = q.y = q.power = 0
        }
        this.world.position.set(q.x, q.y)
        this.applyView()
        for (const fn of this.tick) fn(dt, t)
    }

    /** Marine snow and the odd bubble. */
    private drift() {
        const bubble = Math.random() < 0.22
        this.plankton.spawn({
            texture: bubble ? this.tex.bubble : this.tex.glow,
            x: Math.random() * this.width, y: bubble ? this.height + 10 : Math.random() * this.height,
            vx: (Math.random() - 0.5) * 14, vy: bubble ? -60 - Math.random() * 60 : 6 + Math.random() * 10,
            life: 5 + Math.random() * 5, size: bubble ? 5 + Math.random() * 12 : 2 + Math.random() * 5,
            sway: 10, alpha: bubble ? 0.7 : 0.4, tint: bubble ? 0xffffff : 0xbff5ee, add: !bubble
        })
    }

    /** One premium symbol stirs. */
    private idle() {
        if (this.reduced || this.reels.some(reel => reel.running) || this.topReel.running) return
        const alive = [...this.reels, this.topReel].flatMap(reel => reel.cells).filter(cell => cell.symbol >= 5 && !cell.playing && cell.alpha > 0.9)
        alive[Math.floor(Math.random() * alive.length)]?.play(13)
    }

    // ------------------------------------------------------------ light, shake, words

    /** Every lamp jumps to `strength` in this colour and sinks back. */
    flare(strength: number, color: number = KW_LIGHT.lamp, seconds = 0.9) {
        gsap.killTweensOf(this.light)
        gsap.killTweensOf(this.tint)
        Object.assign(this.tint, rgb(color))
        this.light.v = Math.max(this.light.v, strength)
        gsap.to(this.light, { v: this.light.rest, duration: seconds, ease: 'power2.out' })
        gsap.to(this.tint, { ...rgb(this.restTint), duration: seconds, ease: 'power2.in' })
    }

    /** Where the lamps sit between flares. */
    dim(level: number, seconds = 0.5, color: number = KW_LIGHT.lamp) {
        this.light.rest = level
        this.restTint = color
        gsap.killTweensOf(this.light)
        gsap.killTweensOf(this.tint)
        gsap.to(this.light, { v: level, duration: seconds })
        gsap.to(this.tint, { ...rgb(color), duration: seconds })
    }

    shake(power: number) {
        if (this.reduced) power *= 0.25
        this.shakeState.power = Math.max(this.shakeState.power, power)
    }

    say(text: string) {
        if (this.message.text === text) return
        this.message.text = text
        this.fitMessage()
        gsap.fromTo(this.message, { alpha: 0 }, { alpha: 1, duration: 0.25 })
    }

    private fitMessage() {
        const { strip } = this.placement.design
        this.message.scale.set(1)
        this.message.scale.set(Math.min(strip.h * 0.62 / 40, (strip.w - 24) / Math.max(1, this.message.width)))
    }

    /** The figures fill their dials: ×2 as large as it goes, 117.649 just inside the rim. */
    private fitDials() {
        const { multiplier, ways } = this.placement.design
        for (const [t, r, most] of [[this.multiplierNumber, multiplier.r, 0.021], [this.waysNumber, ways.r, 0.0165]] as const) {
            t.scale.set(1)
            t.scale.set(Math.min(r * most, r * 1.5 / Math.max(1, t.width - 28)))
        }
    }

    setMultiplier(value: number, punch = true) {
        this.multiplier = value
        this.multiplierNumber.text = `×${value}`
        this.fitDials()
        if (!punch) return
        const at = this.placement.design.multiplier
        const base = this.multiplierNumber.scale.x
        this.pace.from(this.multiplierNumber.scale, { x: base * 1.7, y: base * 1.7 }, { x: base, y: base, duration: 0.5, ease: 'elastic.out(1,.5)', overwrite: true })
        this.bits.sparks(at.x, at.y, 9, KW_LIGHT.gold, 0.6)
    }

    setWays(value: number, roll = true) {
        this.ways = value
        const show = () => {
            const text = formatNumber(Math.round(this.waysShown.v), false)
            if (this.waysNumber.text === text) return
            this.waysNumber.text = text
            this.fitDials()
        }
        if (!roll) {
            this.waysShown.v = value
            show()
            return
        }
        this.pace.to(this.waysShown, { v: value, duration: 0.45, ease: 'power2.out', overwrite: true, onUpdate: show, onComplete: show })
    }

    // ------------------------------------------------------------ the board

    setBoard(board: KrakenBoard) {
        this.board = board
        this.reels.forEach((reel, i) => reel.show(board.reels[i]!))
        this.topReel.show(board.top)
        this.setWays(krakenWaysOf(board), false)
    }

    cellAt(cell: KrakenCell): KwCell {
        const reel = krakenCellReel(cell)
        const row = krakenCellRow(cell)
        return row === 0 ? this.topReel.cells[reel - 1]! : this.reels[reel]!.cells[row - 1]!
    }

    /** Centre and size of a cell in design px. */
    cellBox(cell: KrakenCell) {
        const reel = krakenCellReel(cell)
        const row = krakenCellRow(cell)
        const strip = row === 0 ? this.topReel : this.reels[reel]!
        const at = strip.center(row === 0 ? reel - 1 : row - 1)
        const view = this.cellAt(cell)
        return { x: strip.x + at.x, y: strip.y + at.y, w: view.w, h: view.h }
    }

    allCells(): KrakenCell[] {
        const out: KrakenCell[] = []
        for (let reel = 0; reel < KW_REELS; reel++) {
            if (reel > 0 && reel < KW_REELS - 1) out.push(krakenCell(reel, 0))
            for (let row = 1; row <= this.reels[reel]!.cells.length; row++) out.push(krakenCell(reel, row))
        }
        return out
    }

    startSpin(turbo: boolean) {
        this.bits.clear()
        this.topReel.start(this.topReel.length * SPIN_SPEED * 0.8, 0)
        this.reels.forEach((reel, i) => reel.start(reel.length * SPIN_SPEED, turbo ? 0 : 0.05 * i))
        this.hooks.sound('spin')
    }

    /**
     * Stop the reels one by one on this board. Once three scatters show, every
     * reel left takes its time: lamps on it, the rest in the dark.
     */
    async land(board: KrakenBoard, options: { turbo: boolean, tease: boolean }) {
        this.board = board
        const { turbo } = options
        const count = (symbols: number[]) => symbols.filter(s => s === KW_SCATTER).length
        let scatters = 0
        let ways = 1
        const settle = (reel: KwReel, symbols: number[], index: number, step: number) => reel.stop(symbols).then(() => {
            this.hooks.sound('stop', { reel: index })
            if (!turbo) this.shake(1.6)
            reel.cells.forEach((cell) => {
                if (cell.symbol === KW_SCATTER) {
                    const at = { x: reel.x + cell.x, y: reel.y + cell.y }
                    cell.play(22)
                    this.bits.sparks(at.x, at.y, 14, 0xff8a4a)
                    this.bits.spawn({ texture: this.tex.glow, x: at.x, y: at.y, size: cell.w * 2, life: 0.6, grow: 0.7, tint: 0xff7a3a, add: true })
                    this.flare(0.75, KW_LIGHT.kraken, 0.6)
                    this.hooks.sound('scatter', { step })
                }
                reel.land(cell, 0.8)
            })
            const base = reel.length
            for (let i = 0; i < 3; i++) this.bits.bubbles(reel.x + reel.breadth * (0.2 + 0.3 * i), reel.axisIsY ? reel.y + base - 4 : reel.y + reel.breadth, 1, 8, 0.5)
        })

        await this.pace.wait(turbo ? 0.05 : 0.28)
        const landings: Promise<void>[] = [settle(this.topReel, board.top, 2, scatters)]
        scatters += count(board.top)
        await this.pace.wait(turbo ? 0.02 : 0.16)
        for (let i = 0; i < KW_REELS; i++) {
            const symbols = board.reels[i]!
            const tease = options.tease && scatters >= 3 && i > 0
            if (tease) await this.teaseReel(i, scatters)
            const n = count(symbols)
            landings.push(settle(this.reels[i]!, symbols, i, scatters))
            scatters += n
            ways *= symbols.length + (i > 0 && i < KW_REELS - 1 ? 1 : 0)
            this.setWays(ways)
            if (tease) await landings[landings.length - 1]
            await this.pace.wait(turbo ? 0.025 : 0.13)
        }
        await Promise.all(landings)
        this.lightAll()
        this.setWays(krakenWaysOf(board))
    }

    private async teaseReel(index: number, scatters: number) {
        const reel = this.reels[index]!
        this.hooks.sound('tease', { step: scatters })
        this.reels.forEach((other, i) => {
            if (i < index) for (const cell of other.cells) this.pace.to(cell, { alpha: cell.symbol === KW_SCATTER ? 1 : 0.32, duration: 0.25 })
        })
        this.dim(0.95, 0.3, KW_LIGHT.kraken)
        this.eyeOpen.v = Math.max(0.01, this.eyeOpen.v)
        this.pace.to(this.eyeOpen, { v: 0.45, duration: 0.8, ease: 'power2.out', overwrite: true })
        this.pace.to(this.eye, { alpha: 0.5, duration: 0.5, overwrite: true })
        const x = reel.x + reel.breadth / 2
        const rush = () => {
            this.bits.spawn({ texture: this.tex.bubble, x: x + (Math.random() - 0.5) * reel.breadth, y: reel.y + reel.length, vy: -480 - Math.random() * 320, life: 1, size: 6 + Math.random() * 14 })
            this.bits.spawn({ texture: this.tex.glow, x: x + (Math.random() < 0.5 ? -1 : 1) * reel.breadth / 2, y: reel.y + Math.random() * reel.length, vy: -160, life: 0.4, size: 16, tint: 0xffa04a, add: true })
        }
        this.tick.push(rush)
        this.pace.to(reel, { crawl: 0.42, duration: 1.1, ease: 'power2.out' })
        await this.pace.wait(1.7)
        this.tick.splice(this.tick.indexOf(rush), 1)
    }

    /** Every cell back to full light, the eye shut. */
    lightAll() {
        for (const cell of [...this.reels, this.topReel].flatMap(reel => reel.cells)) if (cell.alpha < 1) this.pace.to(cell, { alpha: 1, duration: 0.2 })
        this.dim(0.3, 0.6)
        this.closeEye()
    }

    closeEye() {
        this.pace.to(this.eyeOpen, { v: 0, duration: 0.4, ease: 'power2.in', overwrite: true })
        this.pace.to(this.eye, { alpha: 0, duration: 0.45, overwrite: true })
    }

    /** Winners light up, everything else sinks into the dark; the amount rises off the board. */
    async win(step: KrakenStep, amount: number, index: number, turbo: boolean) {
        const cells = krakenWinCells(this.board, step.wins)
        const winning = new Set(cells)
        for (const id of this.allCells()) {
            const cell = this.cellAt(id)
            if (winning.has(id)) {
                cell.zIndex = 2
                cell.play(30, 3)
                this.pace.to(cell.hot, { alpha: 1, duration: 0.12 })
                this.pace.from(cell.squash, { x: 0.86, y: 0.86 }, { x: 1.14, y: 1.14, duration: 0.42, ease: 'elastic.out(1.2,.42)', overwrite: true, onUpdate: () => cell.fit() })
            } else {
                this.pace.to(cell, { alpha: 0.3, duration: 0.14 })
            }
        }
        const big = Math.min(1, step.pay / 12)
        this.flare(0.62 + big * 0.38, KW_LIGHT.lamp, 1.1)
        this.hooks.sound('win', { step: index })
        if (step.pay >= 8) this.shake(4 + big * 5)
        this.popAmount(amount, step.pay)
        await this.pace.wait(turbo ? 0.4 : 0.72 + Math.min(0.35, big * 0.5))
    }

    private popAmount(amount: number, multiple: number) {
        const { reels, kind } = this.placement.design
        const n = new KwNumber(this.tex, (kind === 'wide' ? 58 : 40) * (1 + Math.min(0.7, multiple / 40)), reels.w * 0.9)
        n.set(this.hooks.amount(amount))
        n.position.set(reels.x + reels.w / 2, reels.y + reels.h * 0.5)
        this.front.addChild(n)
        this.pace.from(n.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2.4)' })
        void this.pace.run(n, { y: reels.y + reels.h * 0.4, alpha: 0, delay: 0.75, duration: 0.45, ease: 'power2.in' }).then(() => n.destroy({ children: true }))
    }

    /** Winners burst, the rest falls and slides in. `next` is the board that results. */
    async tumble(step: KrakenStep, next: KrakenBoard, held: ReadonlySet<KrakenCell>, index: number) {
        const cells = krakenWinCells(this.board, step.wins).filter(cell => !held.has(cell))
        const removed = new Set(cells)
        const dial = this.placement.design.multiplier
        let i = 0
        for (const id of cells) {
            const cell = this.cellAt(id)
            const box = this.cellBox(id)
            const rich = kwIsPremium(cell.symbol)
            this.pace.to(cell.squash, { x: 1.3, y: 1.3, turn: (i % 2 ? 1 : -1) * 0.16, duration: 0.09, overwrite: true, onUpdate: () => cell.fit() })
            this.pace.after(0.08 + 0.006 * i, () => {
                cell.alpha = 0
                this.bits.burst(box.x, box.y, Math.min(box.w, box.h * 1.4), KW_TINTS[cell.symbol]!, rich)
            })
            // The light in it goes to the multiplier.
            if (i % 3 === 0) {
                this.bits.spawn({
                    texture: this.tex.glow, x: box.x, y: box.y, to: { x: dial.x, y: dial.y }, vx: (Math.random() - 0.5) * 160, vy: -40 - Math.random() * 90,
                    life: 0.55 + Math.random() * 0.15, size: 26, tint: KW_LIGHT.gold, add: true
                })
            }
            i++
        }
        this.hooks.sound('burst', { step: index })
        await this.pace.wait(0.16)
        for (const id of this.allCells()) {
            const cell = this.cellAt(id)
            if (!removed.has(id)) {
                this.pace.to(cell, { alpha: 1, duration: 0.16 })
                this.pace.to(cell.hot, { alpha: 0, duration: 0.16 })
                cell.zIndex = 0
                cell.squash.x = cell.squash.y = 1
                cell.squash.turn = 0
                cell.fit()
            }
        }
        const falls: Promise<void>[] = []
        this.reels.forEach((reel, r) => {
            const pick = (set: ReadonlySet<number>) => new Set([...set].filter(id => krakenCellReel(id) === r && krakenCellRow(id) > 0).map(id => krakenCellRow(id) - 1))
            const gone = pick(removed)
            if (gone.size === 0) return
            const moves = reel.tumble(gone, pick(held), step.drops.reels[r]!)
            falls.push(...moves)
            void Promise.all(moves).then(() => this.hooks.sound('thud', { reel: r }))
        })
        const pickTop = (set: ReadonlySet<number>) => new Set([...set].filter(id => krakenCellRow(id) === 0).map(id => krakenCellReel(id) - 1))
        const topGone = pickTop(removed)
        if (topGone.size > 0) falls.push(...this.topReel.tumble(topGone, pickTop(held), step.drops.top))
        this.pace.after(0.34, () => this.setMultiplier(step.multiplier + 1))
        await Promise.all([...falls, this.pace.wait(0.4)])
        this.board = next
        this.setWays(krakenWaysOf(next), false)
        for (const cell of [...this.reels, this.topReel].flatMap(reel => reel.cells)) {
            if (cell.symbol === KW_SCATTER && !cell.playing) cell.play(16)
        }
        await this.pace.wait(0.07)
    }

    shock(x: number, y: number, size: number, color: [number, number, number] = [1, 0.8, 0.5]) {
        const s = kwShock()
        s.mesh.scale.set(size)
        s.mesh.position.set(x - size / 2, y - size / 2)
        s.values.uTone = new Float32Array(color)
        this.front.addChild(s.mesh)
        const p = { v: 0 }
        void this.pace.run(p, { v: 1, duration: 0.7, ease: 'power2.out', onUpdate: () => { s.values.uProgress = p.v } }).then(() => s.mesh.destroy())
    }
}

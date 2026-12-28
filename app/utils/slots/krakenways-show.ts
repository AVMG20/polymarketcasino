// The Kraken's moves, the dive and the big wins.
import gsap from 'gsap'
import { Container, FillGradient, Graphics, NineSliceSprite, Sprite, Text } from 'pixi.js'
import {
    applyKrakenMove, KW_MARKS, krakenCellReel, krakenCellRow, krakenDepth, krakenWaysOf,
    type KrakenCell, type KrakenMove
} from '#shared/slots/krakenways'
import { KW_INK_SYMBOL, loadKwTitle, type KwTitle } from './krakenways-assets'
import { KwNumber } from './krakenways-fx'
import { KW_LIGHT, kwIdleArm } from './krakenways-sea'
import type { KwStage } from './krakenways-stage'
import { kwCoil, kwPath, type KwPoint, type KwTentacle } from './krakenways-tentacle'

/** The hide in the lamp light, a shade under the render. */
const KW_FLESH = 0xdab4c4

type SlamMove = Extract<KrakenMove, { kind: 'slam' }>
type InkMove = Extract<KrakenMove, { kind: 'ink' }>
type GrabMove = Extract<KrakenMove, { kind: 'grab' }>

/** Something stirs: the lamps die down and an eye opens behind the reels. */
export async function kwWake(s: KwStage, turbo: boolean) {
    s.hooks.sound('wake')
    s.dim(0.14, 0.3, KW_LIGHT.kraken)
    s.shake(3)
    s.pace.to(s.eye, { alpha: 0.95, duration: 0.25, overwrite: true })
    s.pace.to(s.eyeOpen, { v: 1, duration: 0.55, ease: 'back.out(1.6)', overwrite: true })
    for (const id of s.allCells()) s.pace.to(s.cellAt(id), { alpha: 0.4, duration: 0.25 })
    s.pace.to(s.kraken, { open: 1, duration: 0.5 })
    await s.pace.wait(turbo ? 0.45 : 0.95)
}

export async function kwSettle(s: KwStage) {
    s.lightAll()
    s.pace.to(s.kraken, { open: 0.45, duration: 1.4 })
    await s.pace.wait(0.12)
}

/** A title in rendered brass, thrown at the glass. */
export async function kwTitle(s: KwStage, name: KwTitle, options: { y?: number, width?: number, hold?: number, wait?: boolean } = {}) {
    const texture = await loadKwTitle(name)
    if (s.gone) return
    const { reels } = s.placement.design
    const t = new Sprite(texture)
    t.anchor.set(0.5)
    const k = Math.min((options.width ?? reels.w * 0.62) / texture.width, reels.h * 0.3 / texture.height)
    t.position.set(reels.x + reels.w / 2, reels.y + reels.h * (options.y ?? 0.42))
    s.front.addChild(t)
    s.pace.from(t.scale, { x: k * 2.6, y: k * 2.6 }, { x: k, y: k, duration: 0.3, ease: 'power3.in' })
    s.pace.from(t, { alpha: 0, rotation: -0.07 }, { alpha: 1, rotation: 0, duration: 0.3 })
    s.pace.after(0.3, () => {
        s.shake(7)
        s.bits.sparks(t.x, t.y, 26, KW_LIGHT.gold)
    })
    const hold = options.hold ?? 0.55
    const out = s.pace.run(t, { alpha: 0, y: t.y - 26, delay: 0.3 + hold, duration: 0.28, ease: 'power2.in' }).then(() => t.destroy())
    await (options.wait === false ? s.pace.wait(0.45) : out)
}

/** Tentacle Slam: an arm bursts up in front of each reel, hooks its top and tears it open to seven. */
export async function kwSlam(s: KwStage, move: SlamMove, turbo: boolean) {
    void kwTitle(s, 'slam', { wait: false })
    await s.pace.wait(turbo ? 0.12 : 0.34)
    const { design } = s.placement
    const next = applyKrakenMove(s.board, move)
    const jobs = move.reels.map(async ({ reel, add }, i) => {
        await s.pace.wait(i * (turbo ? 0.07 : 0.17))
        const strip = s.reels[reel]!
        const cx = strip.x + strip.breadth / 2
        const right = reel >= 3
        const lean = right ? 1 : -1
        const arm = kwIdleArm(s.tex, strip.breadth * (design.kind === 'wide' ? 1.9 : 1.55), KW_FLESH)
        arm.flipped = !right
        // Long enough that the hook closes over the top of the reel.
        const reach = design.h * 1.14 - design.reels.y
        arm.reach = { x: cx + lean * strip.breadth * 0.9, y: design.h * 2.4, angle: -Math.PI / 2 - lean * 0.09, bend: 0, curl: 0, from: 0.6, length: reach * 1.62, sway: 0.07, rate: 3.2, phase: i * 2 }
        s.front.addChildAt(arm, 0)
        s.hooks.sound('slam', { reel })
        s.bits.bubbles(cx, design.reels.y + design.reels.h, 22, strip.breadth * 0.5, 2.4)
        // Up it comes, past the top, then the tip folds over the reel's head.
        s.pace.to(arm.reach, { y: design.h * 1.14, duration: 0.3, ease: 'power3.out' })
        await s.pace.wait(0.2)
        s.pace.to(arm.reach, { curl: -lean * 5, bend: -lean * 0.05, duration: 0.26, ease: 'back.out(1.7)' })
        await s.pace.wait(0.18)
        s.shake(13)
        s.flare(1, KW_LIGHT.kraken, 1)
        s.shock(cx, design.reels.y + design.reels.h * 0.4, design.reels.h * 1.3, [1, 0.5, 0.35])
        s.hooks.sound('impact', { reel })
        // The pull: the arm heaves down and the reel rips open under it.
        s.pace.to(arm.reach, { y: design.h * 1.14 + design.reels.h * 0.2, duration: 0.42, ease: 'back.inOut(1.8)' })
        s.pace.from(strip, { x: strip.x }, { x: strip.x + lean * 7, duration: 0.05, repeat: 7, yoyo: true })
        for (const cell of strip.cells) cell.alpha = 1
        for (let q = 0; q < 16; q++) {
            s.bits.spawn({
                texture: s.tex.shard, x: cx + (Math.random() - 0.5) * strip.breadth, y: design.reels.y + design.reels.h - 8, vx: (Math.random() - 0.5) * 420, vy: -200 - Math.random() * 420,
                gravity: 900, spin: 8, life: 0.9, size: 8 + Math.random() * 16, tint: q % 2 ? 0xd08a45 : 0x3b6f7c
            })
        }
        const torn = strip.grow(add, 0.5)
        await torn
        for (const cell of strip.cells) strip.land(cell, 0.7)
        s.setWays(krakenWaysOf({ reels: s.reels.map(r => r.cells.map(c => c.symbol)), top: next.top }))
        await s.pace.wait(0.12)
        s.pace.to(arm.reach, { curl: 0, duration: 0.34 })
        await s.pace.run(arm.reach, { y: design.h * 2.6, duration: 0.45, ease: 'power2.in' })
        arm.destroy({ children: true })
    })
    await Promise.all(jobs)
    s.board = next
    s.setWays(krakenWaysOf(next))
}

/** Ink: the board drowns in black, and what was hidden comes back as one symbol. */
export async function kwInkMove(s: KwStage, move: InkMove, turbo: boolean) {
    const { ink } = s
    s.hooks.sound('ink')
    void kwTitle(s, 'ink', { wait: false })
    s.dim(0.4, 0.4, KW_LIGHT.ink)
    ink.mesh.visible = true
    ink.values.uSeed = Math.random() * 50
    const amount = { v: 0 }
    const show = () => { ink.values.uAmount = amount.v }
    await s.pace.run(amount, { v: 1, duration: turbo ? 0.45 : 0.85, ease: 'power1.inOut', onUpdate: show })
    for (const id of s.allCells()) s.cellAt(id).alpha = 1
    for (const id of move.cells) {
        const cell = s.cellAt(id)
        cell.setSymbol(KW_INK_SYMBOL)
        cell.zIndex = 1
    }
    await s.pace.wait(0.12)
    void s.pace.run(amount, { v: 0, duration: turbo ? 0.4 : 0.8, ease: 'power2.inOut', onUpdate: show }).then(() => { ink.mesh.visible = false })
    await s.pace.wait(turbo ? 0.25 : 0.5)
    // They tremble together, then turn at the same instant.
    for (const id of move.cells) {
        const cell = s.cellAt(id)
        cell.play(26, 2)
        s.pace.to(cell.squash, { turn: 0.09, duration: 0.05, yoyo: true, repeat: turbo ? 5 : 11, onUpdate: () => cell.fit() })
    }
    s.hooks.sound('mystery')
    await s.pace.wait(turbo ? 0.3 : 0.62)
    s.board = applyKrakenMove(s.board, move)
    s.flare(0.9, KW_LIGHT.ink, 1)
    s.shake(5)
    s.hooks.sound('reveal')
    for (const id of move.cells) {
        const cell = s.cellAt(id)
        const box = s.cellBox(id)
        cell.squash.turn = 0
        cell.setSymbol(move.symbol)
        cell.play(26)
        s.bits.sparks(box.x, box.y, 7, 0xa777ff, 0.8)
        s.pace.from(cell.squash, { x: 0.15, y: 1.25 }, { x: 1, y: 1, duration: 0.45, ease: 'elastic.out(1,.55)', onUpdate: () => cell.fit(), overwrite: true })
    }
    await s.pace.wait(turbo ? 0.25 : 0.5)
}

/** The way an arm creeps to a cell: down (or up) the seam beside its reel, then round it. */
function gripPath(s: KwStage, cell: KrakenCell): { path: KwPoint[], flipped: boolean } {
    const { reels, top } = s.placement.design
    const box = s.cellBox(cell)
    const reel = krakenCellReel(cell)
    const fromLeft = reel <= 2
    const edge = { x: box.x - box.w / 2, y: box.y - box.h / 2, w: box.w, h: box.h }
    const side = fromLeft ? edge.x + 2 : edge.x + edge.w - 2
    const ring = { x: edge.x + 3, y: edge.y + 2, w: edge.w - 6, h: edge.h - 4 }
    if (krakenCellRow(cell) === 0) {
        const lead = [{ x: side, y: top.y - 60 }, { x: side, y: top.y - 10 }, { x: side, y: edge.y + edge.h * 0.3 }]
        return { path: kwCoil(lead, ring, fromLeft ? Math.PI : 0, 1.05, !fromLeft), flipped: !fromLeft }
    }
    const bottom = reels.y + reels.h
    const lead = [{ x: side, y: bottom + 60 }, { x: side, y: bottom }, { x: side, y: edge.y + edge.h * 0.7 }]
    return { path: kwCoil(lead, ring, fromLeft ? Math.PI : 0, 1.05, fromLeft), flipped: fromLeft }
}

/** Grab: arms creep in along the seams, close round a cell and leave a wild in their grip. */
export async function kwGrab(s: KwStage, move: GrabMove, turbo: boolean) {
    void kwTitle(s, 'grab', { wait: false })
    s.hooks.sound('grab')
    await s.pace.wait(turbo ? 0.15 : 0.4)
    const next = applyKrakenMove(s.board, move)
    await Promise.all(move.cells.map(async (id, i) => {
        await s.pace.wait(i * (turbo ? 0.08 : 0.24))
        const cell = s.cellAt(id)
        const box = s.cellBox(id)
        const { path, flipped } = gripPath(s, id)
        const arm = kwIdleArm(s.tex, Math.min(box.w * 0.52, 62), KW_FLESH)
        arm.follow(path)
        arm.flipped = flipped
        arm.ripple = 1.6
        s.holds.addChild(arm)
        s.heldBy.set(id, arm)
        const follow = () => arm.follow(gripPath(s, id).path)
        s.resized.add(follow)
        arm.on('destroyed', () => s.resized.delete(follow))
        await s.pace.run(arm, { progress: 1, duration: turbo ? 0.4 : 0.8, ease: 'power2.inOut' })
        s.hooks.sound('squeeze', { reel: krakenCellReel(id) })
        s.shake(5)
        s.flare(0.8, KW_LIGHT.kraken, 0.7)
        s.bits.burst(box.x, box.y, box.w, 0xff7a5a, true)
        cell.setSymbol(10)
        cell.alpha = 1
        cell.zIndex = 1
        cell.play(16, 2)
        s.pace.from(cell.squash, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: 0.5, ease: 'elastic.out(1,.5)', onUpdate: () => cell.fit(), overwrite: true })
        // It tightens once more, for good measure.
        s.pace.to(arm, { thickness: arm.thickness * 1.18, duration: 0.12, yoyo: true, repeat: 1 })
    }))
    s.board = next
    s.held = new Set(move.cells)
    await s.pace.wait(turbo ? 0.1 : 0.25)
}

/** The arms let go and slide back out. */
export async function kwRelease(s: KwStage, fast = false) {
    if (s.heldBy.size === 0) return
    const arms = [...s.heldBy.values()]
    s.heldBy.clear()
    s.held = new Set()
    await Promise.all(arms.map(async (arm) => {
        await s.pace.run(arm, { progress: 0, duration: fast ? 0.3 : 0.55, ease: 'power2.in' })
        arm.destroy({ children: true })
    }))
}

export async function kwMove(s: KwStage, move: KrakenMove, turbo: boolean) {
    if (move.kind === 'slam') await kwSlam(s, move, turbo)
    else if (move.kind === 'ink') await kwInkMove(s, move, turbo)
    else await kwGrab(s, move, turbo)
}

// ---------------------------------------------------------------- The Deep

/** The depth gauge on the strip and the spins on the dome while a dive runs. */
export class KwDive {
    private readonly gauge = new Container()
    private readonly fill = new Graphics()
    private readonly scale = new Graphics()
    private readonly bell: Sprite
    private readonly labels: Text[] = []
    private readonly board = new Container()
    private readonly sign: NineSliceSprite
    private readonly spins: KwNumber
    private readonly metres: KwNumber
    private readonly captions: Text[]
    private readonly at = { tumbles: 0 }
    private readonly arms = new Map<number, KwTentacle>()
    private end: number

    constructor(private readonly s: KwStage, start: number, spins: number) {
        this.end = KW_MARKS[KW_MARKS.length - 1]!.tumbles
        this.at.tumbles = start
        this.bell = new Sprite(s.tex.symbols[11]![0]!)
        this.bell.anchor.set(0.5)
        this.gauge.addChild(this.fill, this.scale)
        for (const mark of KW_MARKS) {
            const t = new Text({ text: formatNumber(mark.metres, false), style: { fontFamily: 'Cinzel', fontWeight: '900', fontSize: 28, fill: 0xffe2b4, letterSpacing: 1 } })
            t.anchor.set(1, 0.5)
            this.labels.push(t)
            this.gauge.addChild(t)
        }
        this.gauge.addChild(this.bell)
        s.stripLayer.addChild(this.gauge)
        this.spins = new KwNumber(s.tex, 40, 130)
        this.metres = new KwNumber(s.tex, 40, 230)
        this.captions = ['SPINS LEFT', 'METRES DOWN'].map((text) => {
            const t = new Text({ text, style: { fontFamily: 'Cinzel', fontWeight: '900', fontSize: 24, fill: 0xf0c893, letterSpacing: 3 } })
            t.anchor.set(0.5)
            return t
        })
        this.sign = new NineSliceSprite({ texture: s.tex.sign, leftWidth: 60, rightWidth: 60, topHeight: 50, bottomHeight: 50 })
        this.board.addChild(this.sign, this.spins, this.metres, ...this.captions)
        s.bell.addChildAt(this.board, s.bell.getChildIndex(s.logo) + 1)
        this.setSpins(spins)
        this.layout()
        s.resized.add(this.relayout)
        s.message.visible = false
        s.logo.visible = false
    }

    private readonly relayout = () => {
        this.layout()
        for (const [reel, arm] of this.arms) arm.follow(this.hook(reel))
    }

    /** Up the seam beside a reel and over its top edge. */
    private hook(reel: number): KwPoint[] {
        const strip = this.s.reels[reel]!
        const left = reel <= 2
        const side = left ? strip.x + 2 : strip.x + strip.breadth - 2
        const dir = left ? 1 : -1
        const w = strip.breadth
        return kwPath([
            { x: side, y: strip.y + strip.length + 60 }, { x: side, y: strip.y + strip.length * 0.5 }, { x: side, y: strip.y + w * 0.3 },
            { x: side + dir * w * 0.12, y: strip.y + 7 }, { x: side + dir * w * 0.5, y: strip.y + 3 }, { x: side + dir * w * 0.86, y: strip.y + 9 }, { x: side + dir * w * 0.93, y: strip.y + w * 0.3 }
        ])
    }

    layout() {
        const { strip, logo, kind } = this.s.placement.design
        const k = kind === 'wide' ? 1 : 0.62
        const cx = logo.x + logo.w / 2
        const dx = kind === 'wide' ? 104 : 66
        const y = kind === 'wide' ? 66 : 35
        this.sign.scale.set(0.42 * (k + 0.1))
        this.sign.width = (kind === 'wide' ? 440 : 272) / this.sign.scale.x
        this.sign.height = (kind === 'wide' ? 92 : 58) / this.sign.scale.y
        this.sign.position.set(cx - (kind === 'wide' ? 220 : 136), y - (kind === 'wide' ? 46 : 29))
        this.spins.position.set(cx - dx, y + 13 * k)
        this.metres.position.set(cx + dx, y + 13 * k)
        this.spins.scale.set(k)
        this.metres.scale.set(k)
        this.captions.forEach((t, i) => {
            t.position.set(cx + (i ? dx : -dx), y - 24 * k)
            t.scale.set(k * 0.52)
        })
        this.bell.scale.set(strip.h * 1.75 / this.bell.texture.width)
        this.draw()
    }

    private x(tumbles: number) {
        const { strip } = this.s.placement.design
        const pad = strip.h * 0.8
        return pad + (strip.w - pad * 2) * Math.min(1, tumbles / this.end)
    }

    private draw() {
        const { strip } = this.s.placement.design
        const h = strip.h
        const x = this.x(this.at.tumbles)
        this.fill.clear().roundRect(3, 3, Math.max(h - 6, x), h - 6, (h - 6) / 2).fill({ color: 0xff8b2c, alpha: 0.32 })
        const g = this.scale.clear()
        for (let i = 0; i <= this.end; i++) {
            const px = this.x(i)
            const mark = KW_MARKS.some(m => m.tumbles === i)
            g.rect(px - 0.75, mark ? 2 : h * 0.62, mark ? 2 : 1.5, mark ? h - 4 : h * 0.26).fill({ color: mark ? 0xffc06a : 0xbb8a5a, alpha: mark ? 1 : 0.6 })
        }
        KW_MARKS.forEach((mark, i) => {
            const t = this.labels[i]!
            t.scale.set(h * 0.44 / 34)
            t.position.set(this.x(mark.tumbles) - 5, h / 2)
            t.tint = this.at.tumbles >= mark.tumbles ? 0xffffff : 0x9a8262
        })
        this.bell.position.set(x, h / 2)
        this.metres.set(formatNumber(krakenDepth(Math.floor(this.at.tumbles)), false))
    }

    /** An arm stays on every reel it wrenched open: up the seam, hooked over the top. */
    lock(reels: readonly number[]) {
        const { s } = this
        for (const reel of reels) {
            const arm = kwIdleArm(s.tex, s.reels[reel]!.breadth * 0.4, KW_FLESH)
            arm.follow(this.hook(reel))
            arm.flipped = reel <= 2
            arm.ripple = 1.2
            s.holds.addChild(arm)
            this.arms.set(reel, arm)
            void s.pace.run(arm, { progress: 1, duration: 0.9, ease: 'power2.inOut' }).then(() => {
                s.shake(6)
                s.hooks.sound('squeeze', { reel })
            })
        }
    }

    setSpins(n: number) {
        this.spins.set(String(n))
    }

    sink(tumbles: number) {
        this.s.pace.to(this.at, { tumbles, duration: 0.6, ease: 'power2.inOut', overwrite: true, onUpdate: () => this.draw() })
        this.s.pace.from(this.bell, { rotation: 0.35 }, { rotation: 0, duration: 0.9, ease: 'elastic.out(1,.3)' })
        // The scene slips by a little with every step down.
        gsap.to(this.s.sea.drift, { y: -(tumbles % 6) * 5, duration: 0.8, ease: 'sine.inOut' })
    }

    destroy() {
        this.s.resized.delete(this.relayout)
        for (const arm of this.arms.values()) void this.s.pace.run(arm, { progress: 0, duration: 0.6, ease: 'power2.in' }).then(() => arm.destroy({ children: true }))
        this.gauge.destroy({ children: true })
        this.board.destroy({ children: true })
        this.s.message.visible = true
        this.s.logo.visible = true
    }
}

const SCENE_OF = { 0: 'twilight', 1: 'midnight', 2: 'abyss', 3: 'trench' } as const
export const kwSceneAt = (tumbles: number) => {
    const passed = KW_MARKS.filter(mark => tumbles >= mark.tumbles).length
    return passed === 0 ? 'drop' : SCENE_OF[(passed - 1) as 0 | 1 | 2 | 3]
}

/** Bubbles and streaks rush upwards past the glass: the whole picture falls. */
export function kwPlunge(s: KwStage, seconds: number) {
    let left = seconds
    const rush = (dt: number) => {
        left -= dt * s.pace.speed
        for (let i = 0; i < (s.reduced ? 1 : 4); i++) {
            const streak = Math.random() < 0.4
            s.overBits.spawn({
                texture: streak ? s.tex.glow : s.tex.bubble, x: Math.random() * s.width, y: s.height + 30,
                vy: -(900 + Math.random() * 1500), life: 1.1, size: streak ? 5 : 8 + Math.random() * 34, alpha: streak ? 0.5 : 0.85, add: streak, tint: streak ? 0x9ff5ee : 0xffffff
            })
        }
        if (left <= 0) s.tick.splice(s.tick.indexOf(rush), 1)
    }
    s.tick.push(rush)
}

/** The chain rattles, slips, and the bell goes down into the dark. */
export async function kwDescend(s: KwStage, title: KwTitle, scene: ReturnType<typeof kwSceneAt>, depthColor: number = KW_LIGHT.deep) {
    s.hooks.sound('chain')
    for (let i = 0; i < 4; i++) {
        s.shake(5 + i * 3)
        s.pace.to(s.view, { y: 10 + i * 7, duration: 0.08, ease: 'power3.in' })
        s.flare(0.8, KW_LIGHT.lamp, 0.3)
        await s.pace.wait(0.2 - i * 0.02)
    }
    s.hooks.sound('dive')
    kwPlunge(s, 2.1)
    s.dim(0.08, 0.5, depthColor)
    s.pace.to(s.view, { k: s.placement.design.kind === 'wide' ? 0.6 : 0.8, y: -s.height * 0.04, duration: 0.75, ease: 'power3.inOut', overwrite: true })
    s.pace.to(s.view, { alpha: 0, duration: 0.3 })
    s.pace.to(s.kraken, { alpha: 0, duration: 0.5 })
    // The place we know slides up and away; the next one rises out of the dark below.
    void s.pace.run(s.sea.drift, { y: -s.height * 1.12, duration: 0.85, ease: 'power2.in', overwrite: true }).then(async () => {
        await s.sea.show(scene)
        s.sea.drift.y = s.height * 1.12
        s.pace.to(s.sea.drift, { y: 0, duration: 1.15, ease: 'power3.out' })
        s.pace.to(s.kraken, { alpha: 1, duration: 1.2 })
    })
    await s.pace.wait(0.5)
    await kwBanner(s, title, 1.35)
    s.pace.to(s.view, { alpha: 1, duration: 0.4 })
    s.dim(0.34, 0.6)
    await s.pace.run(s.view, { k: 1, x: 0, y: 0, duration: 0.7, ease: 'back.out(1.3)', overwrite: false })
    s.shake(8)
    s.hooks.sound('impact', { reel: 2 })
}

/** A title across the whole stage, with an optional line underneath. */
export async function kwBanner(s: KwStage, title: KwTitle, hold: number, line = '') {
    const texture = await loadKwTitle(title)
    if (s.gone) return
    const box = new Container()
    const t = new Sprite(texture)
    t.anchor.set(0.5)
    t.scale.set(Math.min(s.width * 0.84 / texture.width, s.height * 0.24 / texture.height))
    const halo = new Sprite(s.tex.smoke)
    halo.anchor.set(0.5)
    halo.tint = 0x01080d
    halo.width = t.width * 1.6
    halo.height = t.height * 4.4
    box.addChild(halo, t)
    if (line) {
        const l = new Text({ text: line, style: { fontFamily: 'Cinzel', fontWeight: '900', fontSize: Math.max(16, Math.min(34, s.width * 0.042)), fill: 0xffe6bf, letterSpacing: 2, align: 'center', wordWrap: true, wordWrapWidth: s.width * 0.88, stroke: { color: 0x04141c, width: 6 } } })
        l.anchor.set(0.5, 0)
        l.position.set(0, t.height * 0.5)
        box.addChild(l)
    }
    box.position.set(s.width / 2, s.height * 0.4)
    s.overlay.addChild(box)
    s.pace.from(box, { alpha: 0 }, { alpha: 1, duration: 0.25 })
    s.pace.from(box.scale, { x: 1.7, y: 1.7 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(1.5)' })
    s.overBits.sparks(s.width / 2, s.height * 0.4, 40, KW_LIGHT.gold, 1.6)
    await s.pace.wait(hold)
    await s.pace.run(box, { alpha: 0, y: box.y - 40, duration: 0.35, ease: 'power2.in' })
    box.destroy({ children: true })
}

/** The Trench: the bell is nothing in front of it. */
export async function kwFaceToFace(s: KwStage) {
    s.hooks.sound('wake')
    s.dim(0.02, 0.5, KW_LIGHT.kraken)
    s.pace.to(s.view, { alpha: 0, duration: 0.3 })
    s.pace.to(s.view, { k: 0.42, y: s.height * 0.3, duration: 0.9, ease: 'power3.inOut', overwrite: false })
    kwPlunge(s, 0.8)
    s.kraken.open = 0
    const k = Math.min(s.width / 900, s.height / 1000) * 1.12
    s.pace.to(s.kraken, { x: s.width / 2, y: s.height * 0.43, alpha: 1, duration: 1, ease: 'power2.inOut' })
    s.pace.to(s.kraken.scale, { x: k, y: k, duration: 1.1, ease: 'power2.inOut' })
    await s.pace.wait(1.15)
    const shade = { v: 0 }
    const dark = 0x3f6a78
    const mix = (v: number) => [16, 8, 0].reduce((sum, bit) => sum | (Math.round(((dark >> bit) & 255) + (255 - ((dark >> bit) & 255)) * v) << bit), 0)
    s.pace.to(shade, { v: 1, duration: 0.5, onUpdate: () => { s.kraken.tint = mix(shade.v) } })
    s.flare(1, KW_LIGHT.kraken, 2.6)
    await s.pace.run(s.kraken, { open: 1, duration: 0.5, ease: 'back.out(1.4)' })
    s.hooks.sound('roar')
    s.shake(26)
    const at = { x: s.width / 2, y: s.height * 0.5 }
    for (let i = 0; i < 46; i++) {
        const a = Math.random() * Math.PI * 2
        const v = 300 + Math.random() * 900
        s.overBits.spawn({ texture: s.tex.bubble, x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1, life: 1.6, size: 8 + Math.random() * 40, grow: 1.4 })
    }
    s.pace.to(s.kraken.scale, { x: k * 1.12, y: k * 1.12, duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out' })
    await kwBanner(s, 'trench', 1.5, 'One last spin. All 117.649 ways.')
    // Then the bell swings back in front of its face.
    const small = s.placement.design.kind === 'tall'
    const bk = small ? s.width / 470 : Math.max(s.krakenRest.k, s.width / 1180)
    s.pace.to(s.kraken, { y: small ? s.height * 0.2 : s.height * 0.42, duration: 0.8, ease: 'power2.inOut' })
    s.pace.to(s.kraken.scale, { x: bk, y: bk, duration: 0.8, ease: 'power2.inOut' })
    s.pace.to(s.view, { alpha: 1, duration: 0.5 })
    await s.pace.run(s.view, { k: small ? 0.86 : 0.8, y: small ? s.height * 0.07 : s.height * 0.08, duration: 0.8, ease: 'back.out(1.2)', overwrite: false })
    // Arms close round the bell from both sides.
    const { design } = s.placement
    for (let i = 0; i < 4; i++) {
        const left = i % 2 === 0
        const arm = kwIdleArm(s.tex, design.kind === 'wide' ? 130 : 62, KW_FLESH)
        arm.flipped = !left
        const y = design.h * (i < 2 ? 0.16 : 0.92)
        const dir = left ? 1 : -1
        arm.reach = {
            x: design.w / 2 - dir * design.w * 1.25, y, angle: left ? 0.12 * (i < 2 ? 1 : -1) : Math.PI - 0.12 * (i < 2 ? 1 : -1),
            bend: 0, curl: dir * (i < 2 ? 1 : -1) * 2.2, length: design.w * 0.98, sway: 0.12, rate: 1.4, phase: i * 1.7
        }
        arm.label = 'grip'
        s.front.addChildAt(arm, 0)
        s.pace.to(arm.reach, { x: design.w / 2 - dir * design.w * 0.98, duration: 0.6 + i * 0.08, ease: 'back.out(1.3)' })
    }
    s.shake(12)
    s.hooks.sound('impact', { reel: 3 })
    s.dim(0.5, 0.5, KW_LIGHT.kraken)
    await s.pace.wait(0.6)
}

/** Back up: the scene, the Kraken and the bell where they belong. */
export async function kwSurface(s: KwStage) {
    for (const arm of s.front.children.filter(c => c.label === 'grip') as KwTentacle[]) {
        const out = arm.reach.x < s.placement.design.w / 2 ? -1.6 : 2.6
        void s.pace.run(arm.reach, { x: s.placement.design.w * out, duration: 0.7, ease: 'power2.in' }).then(() => arm.destroy({ children: true }))
    }
    s.pace.to(s.view, { k: 1, x: 0, y: 0, alpha: 1, duration: 0.8, ease: 'power2.inOut', overwrite: true })
    s.pace.to(s.kraken, { x: s.krakenRest.x, y: s.krakenRest.y, open: 0.45, duration: 1.2, ease: 'power2.inOut' })
    s.pace.to(s.kraken.scale, { x: s.krakenRest.k, y: s.krakenRest.k, duration: 1.2, ease: 'power2.inOut' })
    gsap.to(s.sea.drift, { y: 0, duration: 1 })
    s.dim(0.3, 1)
    void s.sea.show('wreck', 1.4)
    await s.pace.wait(0.9)
    s.restKraken()
}

// ---------------------------------------------------------------- big wins

export interface KwTier { id: KwTitle, from: number, seconds: number }
export const KW_WIN_TIERS: readonly KwTier[] = [
    { id: 'big', from: 15, seconds: 3 }, { id: 'mega', from: 40, seconds: 4.4 }, { id: 'titanic', from: 150, seconds: 6 }, { id: 'kraken', from: 600, seconds: 8 }
]
export const kwTierOf = (multiple: number) => KW_WIN_TIERS.findLastIndex(tier => multiple >= tier.from)

export interface KwBigWin { done: Promise<void>, skip: () => void }

/**
 * The sea comes in: water climbs the screen with the count, gold sinks through
 * it, arms rise to hold the number up. At the top tier the Kraken puts its
 * weight on the glass and it cracks; then it all drains away.
 */
export function kwBigWin(s: KwStage, amount: number, bet: number, max: boolean, turbo: boolean): KwBigWin {
    const multiple = amount / bet
    const top = Math.max(0, kwTierOf(multiple))
    const layer = new Container()
    // Figures stay in front of the coins that rain between them and the water.
    const words = new Container()
    const veil = new Graphics().rect(0, 0, 100, 100).fill({ color: 0x010a10, alpha: 0.72 })
    const back = new Graphics()
    const water = new Graphics()
    const arms = new Container()
    const crack = new Graphics()
    const number = new KwNumber(s.tex, Math.min(118, s.width * 0.13), s.width * 0.8)
    const title = new Sprite()
    title.anchor.set(0.5)
    layer.addChild(veil, back, arms, water)
    words.addChild(crack, title, number)
    const depths = new FillGradient({
        type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local',
        colorStops: [{ offset: 0, color: 0x3fd0c6 }, { offset: 0.1, color: 0x15909a }, { offset: 0.5, color: 0x085062 }, { offset: 1, color: 0x021a26 }]
    })
    s.overlay.addChildAt(layer, 0)
    s.overlay.addChild(words)
    layer.alpha = 0
    const count = { v: 0 }
    const level = { v: 0 }
    const tide = { v: 0 }
    let tier = -1
    let counting = true
    let closed = false
    let finish!: () => void
    const done = new Promise<void>((resolve) => { finish = resolve })
    number.position.set(s.width / 2, s.height * 0.56)
    number.set(s.hooks.amount(0))

    const surface = (x: number, t: number, phase: number) => s.height * (1 - tide.v * 0.62) + Math.sin(x * 0.011 + t * 2 + phase) * 11 + Math.sin(x * 0.023 - t * 2.7 + phase) * 6
    const paint = (dt: number, t: number) => {
        const draw = (g: Graphics, phase: number, alpha: number, edge: number) => {
            g.clear()
            if (tide.v <= 0) return
            g.moveTo(0, s.height)
            for (let x = 0; x <= s.width + 24; x += 24) g.lineTo(x, surface(x, t, phase))
            g.lineTo(s.width, s.height).fill({ fill: depths, alpha })
            g.moveTo(0, surface(0, t, phase))
            for (let x = 0; x <= s.width + 24; x += 24) g.lineTo(x, surface(x, t, phase))
            g.stroke({ color: 0xbffff4, alpha: edge, width: 3 })
        }
        veil.scale.set(s.width / 100, s.height / 100)
        draw(back, 0, 0.86, 0.25)
        draw(water, 1.9, 0.36, 0.8)
        for (const arm of arms.children) (arm as KwTentacle).update(t)
        if (s.reduced) return
        const rate = (counting ? 14 : 5) * (1 + tier * 0.8)
        if (Math.random() < dt * rate) s.overBits.coin(Math.random() * s.width, -40, (Math.random() - 0.5) * 80, 60 + Math.random() * 160, (30 + Math.random() * 44) * Math.min(1, 0.45 + s.width / 2200))
        if (tide.v > 0.05 && Math.random() < dt * 16) {
            const x = Math.random() * s.width
            s.overBits.spawn({ texture: s.tex.bubble, x, y: s.height, vy: -120 - Math.random() * 220, life: 1.4, size: 6 + Math.random() * 20, sway: 40 })
        }
    }
    s.tick.push(paint)

    const raise = (index: number) => {
        // One more pair of arms per tier, closing on the number.
        for (const left of [true, false]) {
            const arm = kwIdleArm(s.tex, Math.min(150, s.width * 0.17) * (1 - index * 0.1), KW_FLESH)
            arm.flipped = left
            const dir = left ? -1 : 1
            const spread = Math.min(s.width * 0.42, 210 + index * 120)
            arm.reach = {
                x: s.width / 2 + dir * spread, y: s.height * 1.75, angle: -Math.PI / 2 + dir * 0.06, bend: -dir * (0.5 - index * 0.12),
                curl: -dir * (2.6 + index * 0.5), length: s.height * (0.7 + index * 0.05), sway: 0.16, rate: 1.1, phase: index * 2 + (left ? 0 : 1)
            }
            arms.addChildAt(arm, 0)
            gsap.to(arm.reach, { y: s.height * 1.06, duration: 0.9, ease: 'back.out(1.3)' })
        }
    }

    const setTier = async (index: number) => {
        if (index <= tier) return
        tier = index
        s.hooks.sound('tier', { step: index })
        s.shake(8 + index * 6)
        s.flare(1, index === 3 ? KW_LIGHT.kraken : KW_LIGHT.gold, 1.6)
        raise(index)
        gsap.to(tide, { v: 0.3 + index * 0.24, duration: 1.4, ease: 'power2.out', overwrite: true })
        const texture = await loadKwTitle(max && index === top ? 'max' : KW_WIN_TIERS[index]!.id)
        if (closed || s.gone) return
        title.texture = texture
        title.position.set(s.width / 2, s.height * 0.32)
        const k = Math.min(s.width * 0.88 / texture.width, s.height * 0.26 / texture.height)
        gsap.killTweensOf(title.scale)
        gsap.fromTo(title.scale, { x: k * 2.4, y: k * 2.4 }, { x: k, y: k, duration: 0.42, ease: 'back.out(1.8)' })
        s.overBits.sparks(s.width / 2, s.height * 0.32, 46, KW_LIGHT.gold, 1.7)
        if (index === 3) smash()
    }

    const smash = () => {
        // The glass: spokes and rings out from where the arm lands.
        const cx = s.width * 0.5
        const cy = s.height * 0.46
        const spokes = 17
        for (let i = 0; i < spokes; i++) {
            const a = i / spokes * Math.PI * 2 + Math.random() * 0.2
            let r = 24
            crack.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
            let bend = a
            while (r < s.width * 0.7) {
                r += 40 + Math.random() * 70
                bend += (Math.random() - 0.5) * 0.16
                crack.lineTo(cx + Math.cos(bend) * r, cy + Math.sin(bend) * r)
                if (Math.random() < 0.42) crack.lineTo(cx + Math.cos(bend + 0.24) * (r - 16), cy + Math.sin(bend + 0.24) * (r - 16)).moveTo(cx + Math.cos(bend) * r, cy + Math.sin(bend) * r)
            }
        }
        crack.stroke({ color: 0xe8ffff, alpha: 0.6, width: 2 })
        gsap.fromTo(crack, { alpha: 1 }, { alpha: 0.4, duration: 1.4 })
        s.shake(30)
        s.hooks.sound('crack')
    }

    const land = () => {
        if (!counting) return
        counting = false
        count.v = amount
        number.set(s.hooks.amount(amount))
        void setTier(top)
        gsap.fromTo(number.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1,.45)' })
        s.hooks.sound('landed')
        closing = gsap.delayedCall(turbo ? 1.9 : 2.6, close)
    }
    let closing: gsap.core.Tween | null = null

    const close = () => {
        if (closed) return
        closed = true
        s.hooks.sound('drain')
        gsap.to(tide, { v: 0, duration: 0.7, ease: 'power2.in', overwrite: true })
        for (const arm of arms.children as KwTentacle[]) gsap.to(arm.reach, { y: s.height * 1.9, duration: 0.6, ease: 'power2.in', overwrite: true })
        gsap.to([title, number, crack], { alpha: 0, duration: 0.3 })
        gsap.to(layer, {
            alpha: 0, delay: 0.42, duration: 0.35, onComplete: () => {
                s.tick.splice(s.tick.indexOf(paint), 1)
                if (!s.gone) {
                    layer.destroy({ children: true })
                    words.destroy({ children: true })
                    depths.destroy()
                }
                finish()
            }
        })
    }

    gsap.to(layer, { alpha: 1, duration: 0.25 })
    void setTier(0)
    const seconds = KW_WIN_TIERS[top]!.seconds * (turbo ? 0.75 : 1)
    let beat = 0
    const tween = gsap.to(level, {
        v: 1, duration: seconds, ease: 'power1.inOut', onUpdate: () => {
            if (s.gone) {
                tween.kill()
                return
            }
            count.v = amount * level.v
            number.set(s.hooks.amount(count.v))
            const now = kwTierOf(count.v / bet)
            if (now > tier) void setTier(now)
            if (s.time - beat > 0.07) {
                beat = s.time
                s.hooks.sound('count', { step: level.v })
            }
        }, onComplete: land
    })
    return {
        done,
        skip: () => {
            if (counting) {
                tween.kill()
                land()
            } else {
                closing?.kill()
                close()
            }
        }
    }
}

import gsap from 'gsap'
import type { Application, Container, Graphics, Mesh, MeshGeometry, Sprite, Texture } from 'pixi.js'
import type { Card, Rank, Suit } from '#shared/tables/cards'
import { chipStack } from '#shared/tables/chips'
import atlasData from './atlas.json'
import { cam, CARD_L, LAYOUT, project, type Point, type TableSlug, type ViewName } from './camera'
import { drawBack, drawFace, newCard } from './card-canvas'
import { TableDealer } from './dealer'

/**
 * The moving half of a live table: cards that slide out of the shoe, turn over and settle, chips that arc and
 * stack, the dealer, and the lights on the cloth. It is told what lies on the table (`syncCards`, `syncPiles`)
 * and works out what changed; what a card is and what a chip is worth it never decides.
 *
 * Everything is placed in felt units and projected through the plate's camera (camera.ts). A card is a small
 * grid of points in that space, so it can bend, peel and turn in real perspective. DOM labels wait for the
 * picture: `cardState(id)` says whether a card has landed and shows its face, and `onChange` fires when it does.
 */
type Pixi = typeof import('pixi.js')

export interface CardSpec {
    card: Card
    x: number
    y: number
    s: number
    yaw?: number
    /** Dealing order, and who lies on top within a hand. */
    order: number
    /** Known, but not to be turned yet (`turn` does that). */
    hold?: boolean
    dim?: boolean
    /** Raised off the cloth, for the hand that is playing. */
    lift?: number
}

export interface PileSpec {
    x: number
    y: number
    amount: number
    s: number
    /** Where its new chips come from: the player's side of the table. */
    from?: Point
}

export type TableSoundHook = (effect: 'slide' | 'land' | 'flip' | 'chip' | 'stack' | 'sweep' | 'peel', strength?: number) => void

interface AtlasEntry { scale: number, frames: Record<string, number[]> }
const atlas = atlasData as unknown as Record<string, AtlasEntry>

const NX = 4
const NY = 10
const VERTS = (NX + 1) * (NY + 1)
const CHIP_T = LAYOUT.chip.t
const CHIP_REF = project('wide', 0, -1.18)
const MAX_CHIPS = 8

interface Pose { x: number, y: number, z: number, yaw: number, flip: number, curl: number, peel: number, tilt: number, s: number, alpha: number, dim: number }

/** One card: two meshes on one bent grid (the side you see is worked out per cell) and its shadow. */
class CardSprite {
    readonly pose: Pose
    readonly node: Container
    readonly shadow: Mesh
    private face: Mesh
    private back: Mesh
    private faceGeo: MeshGeometry
    private backGeo: MeshGeometry
    private shadowGeo: MeshGeometry
    private xs = new Float32Array(VERTS)
    private ys = new Float32Array(VERTS)
    /** Landed and at rest. */
    landed = false
    faceUp = false
    turning = false
    known = false
    /** Its face is known but it waits for `turn`. */
    held = false
    order = 0
    /** Where it lies when nothing moves it. */
    home: { x: number, y: number, s: number, yaw: number, lift: number } = { x: 0, y: 0, s: 1, yaw: 0, lift: 0 }

    constructor(private stage: TableStage, PIXI: Pixi, pose: Partial<Pose>) {
        this.pose = { x: 0, y: 0, z: 0, yaw: 0, flip: Math.PI, curl: 0, peel: -1, tilt: 0, s: 1, alpha: 1, dim: 0, ...pose }
        const uv = new Float32Array(VERTS * 2)
        const uvBack = new Float32Array(VERTS * 2)
        for (let j = 0; j <= NY; j++) {
            for (let i = 0; i <= NX; i++) {
                const k = (j * (NX + 1) + i) * 2
                uv[k] = i / NX
                uv[k + 1] = 1 - j / NY
                uvBack[k] = 1 - i / NX
                uvBack[k + 1] = 1 - j / NY
            }
        }
        const geo = (uvs: Float32Array) => {
            const g = new PIXI.MeshGeometry({ positions: new Float32Array(VERTS * 2), uvs, indices: new Uint32Array(NX * NY * 6) })
            g.batchMode = 'no-batch'
            return g
        }
        this.faceGeo = geo(uv)
        this.backGeo = geo(uvBack)
        this.face = new PIXI.Mesh({ geometry: this.faceGeo, texture: stage.backTexture })
        this.back = new PIXI.Mesh({ geometry: this.backGeo, texture: stage.backTexture })
        this.node = new PIXI.Container()
        this.node.addChild(this.back, this.face)
        this.shadowGeo = new PIXI.MeshGeometry({ positions: new Float32Array(8), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) })
        this.shadowGeo.batchMode = 'no-batch'
        this.shadow = new PIXI.Mesh({ geometry: this.shadowGeo, texture: stage.shadowTexture })
    }

    setFace(rank: Rank, suit: Suit) {
        this.known = true
        this.face.texture = this.stage.faceTexture(rank, suit)
    }

    draw() {
        const p = this.pose
        const view = this.stage.view
        const cf = Math.cos(p.flip)
        const sf = Math.sin(p.flip)
        const ct = Math.cos(p.tilt)
        const st = Math.sin(p.tilt)
        const yaw = -p.yaw * Math.PI / 180
        const cy = Math.cos(yaw)
        const sy = Math.sin(yaw)
        const lift = Math.abs(sf) * 0.5
        const half = CARD_L / 2
        const R = 0.17
        const pos = this.faceGeo.positions
        const posBack = this.backGeo.positions
        let n = 0
        for (let j = 0; j <= NY; j++) {
            for (let i = 0; i <= NX; i++, n++) {
                const u = i / NX - 0.5
                let v = (j / NY - 0.5) * CARD_L
                const bend = p.curl * (v / half) ** 2
                let x = u * cf + bend * sf
                let z = lift - u * sf + bend * Math.abs(cf)
                // The near edge rolled up over a cylinder: a player peeling a face-down card.
                const over = p.peel * half - v
                if (over > 0) {
                    const a = over / R
                    if (a < Math.PI) {
                        z += R * (1 - Math.cos(a))
                        v = p.peel * half - R * Math.sin(a)
                    } else {
                        z += 2 * R
                        v = p.peel * half + (over - Math.PI * R)
                    }
                }
                const v2 = v * ct - z * st
                z = v * st + z * ct
                x *= p.s
                const y = v2 * p.s
                const at = project(view, p.x + x * cy - y * sy, p.y + x * sy + y * cy, Math.max(0, p.z + z * p.s) + (this.order % 20) * 0.001)
                this.xs[n] = at.x
                this.ys[n] = at.y
                pos[n * 2] = posBack[n * 2] = at.x
                pos[n * 2 + 1] = posBack[n * 2 + 1] = at.y
            }
        }
        const front = this.faceGeo.indices
        const rear = this.backGeo.indices
        let f = 0
        let b = 0
        for (let j = 0; j < NY; j++) {
            for (let i = 0; i < NX; i++) {
                const a = j * (NX + 1) + i
                const c = a + NX + 2
                const d = a + NX + 1
                const area = (this.xs[a + 1]! - this.xs[a]!) * (this.ys[d]! - this.ys[a]!) - (this.xs[d]! - this.xs[a]!) * (this.ys[a + 1]! - this.ys[a]!)
                const list = area < 0 ? front : rear
                let k = area < 0 ? f : b
                list[k++] = a
                list[k++] = a + 1
                list[k++] = c
                list[k++] = a
                list[k++] = c
                list[k++] = d
                if (area < 0) f = k
                else b = k
            }
        }
        front.fill(0, f)
        rear.fill(0, b)
        for (const geo of [this.faceGeo, this.backGeo]) {
            geo.getBuffer('aPosition').update()
            geo.indexBuffer.update()
        }
        // Edge-on a card catches less light; a dimmed one sinks into the cloth.
        const light = Math.round(255 * (0.62 + 0.38 * Math.abs(cf)) * (1 - 0.5 * p.dim))
        this.face.tint = this.back.tint = light << 16 | light << 8 | Math.min(255, light + 6 + Math.round(p.dim * 14))
        this.node.alpha = p.alpha
        // The shadow falls away from the lamp as the card rises, and softens.
        const high = Math.max(0, p.z) + lift * p.s
        const grow = 0.13 + high * 0.1
        const wide = (0.5 * Math.max(Math.abs(cf), 0.12) + grow) * p.s
        const tall = (half * Math.max(Math.abs(ct), 0.2) + grow) * p.s
        const sx = p.x + high * 0.28 + 0.03
        const syy = p.y - high * 0.34 - 0.05
        const sp = this.shadowGeo.positions
        const corners = [[-wide, tall], [wide, tall], [wide, -tall], [-wide, -tall]] as const
        corners.forEach(([x, y], i) => {
            const at = project(view, sx + x * cy - y * sy, syy + x * sy + y * cy, 0)
            sp[i * 2] = at.x
            sp[i * 2 + 1] = at.y
        })
        this.shadowGeo.getBuffer('aPosition').update()
        this.shadow.alpha = p.alpha * (0.5 / (1 + high * 0.9))
    }

    destroy() {
        gsap.killTweensOf(this.pose)
        this.node.destroy({ children: true })
        this.shadow.destroy()
        for (const geo of [this.faceGeo, this.backGeo, this.shadowGeo]) geo.destroy(true)
    }
}

interface ChipSprite { sprite: Sprite, value: number }
interface Pile { spec: PileSpec, node: Container, shadow: Sprite, chips: ChipSprite[], amount: number, held: boolean, incoming: number, finish: (() => void) | null }

export class TableStage {
    readonly root: Container
    readonly dealer: TableDealer
    view: ViewName = 'wide'
    readonly backTexture: Texture
    readonly shadowTexture: Texture
    /** Motion turned down: things still happen in order, without the journey. */
    calm = false
    private readonly glows: Container
    private readonly ground: Container
    private readonly things: Container
    private readonly air: Container
    private readonly timer: Graphics
    private readonly light: Graphics
    private readonly roundShadow: Texture
    private readonly spark: Texture
    private readonly faces = new Map<string, Texture>()
    private readonly chipTextures = new Map<string, Texture>()
    private readonly cards = new Map<string, CardSprite>()
    private readonly leaving = new Set<CardSprite>()
    private readonly piles = new Map<string, Pile>()
    private readonly dirty = new Set<CardSprite>()
    private readonly timers = new Set<gsap.core.Tween>()
    private readonly waiters: (() => void)[] = []
    private ghost: CardSprite | null = null
    private ghostTimer: gsap.core.Tween | null = null
    private nextDeal = 0
    private synced = false
    private destroyed = false
    private busy = 0
    private countdown: { x: number, y: number, r: number, endsAt: number, duration: number } | null = null
    private spots: { x: number, y: number, r: number, color: number }[] = []

    constructor(
        readonly PIXI: Pixi,
        private app: Application,
        readonly slug: TableSlug,
        private textures: { chips: Texture, dealer: Texture },
        private hooks: { sound: TableSoundHook, onChange: () => void }
    ) {
        this.root = new PIXI.Container()
        this.glows = new PIXI.Container()
        this.ground = new PIXI.Container()
        this.things = new PIXI.Container()
        this.things.sortableChildren = true
        this.air = new PIXI.Container()
        this.timer = new PIXI.Graphics()
        this.light = new PIXI.Graphics()
        this.light.blendMode = 'add'
        this.dealer = new TableDealer(PIXI, textures.dealer, atlas[`dealer.${slug}`]!)
        this.glows.addChild(this.light, this.timer)
        this.root.addChild(this.dealer.behind, this.glows, this.dealer.arms, this.ground, this.things, this.air)
        app.stage.addChild(this.root)
        this.backTexture = this.canvasTexture(newCard(), drawBack)
        this.shadowTexture = this.softBox()
        this.roundShadow = this.disc([[0, 'rgb(6 2 18 / 0.75)'], [0.55, 'rgb(6 2 18 / 0.5)'], [1, 'rgb(6 2 18 / 0)']])
        this.spark = this.disc([[0, 'rgb(255 255 255 / 1)'], [0.25, 'rgb(255 236 170 / 0.9)'], [1, 'rgb(255 200 60 / 0)']])
        app.ticker.add(this.tick)
    }

    // ─── textures ─────────────────────────────────────────────────────────────

    private canvasTexture(canvas: HTMLCanvasElement, draw?: (canvas: HTMLCanvasElement) => void): Texture {
        draw?.(canvas)
        const source = new this.PIXI.CanvasSource({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear' })
        return new this.PIXI.Texture({ source })
    }

    faceTexture(rank: Rank, suit: Suit): Texture {
        const key = rank + suit
        let texture = this.faces.get(key)
        if (!texture) this.faces.set(key, texture = this.canvasTexture(newCard(), canvas => drawFace(canvas, rank, suit)))
        return texture
    }

    private softBox(): Texture {
        const canvas = document.createElement('canvas')
        canvas.width = 128
        canvas.height = 176
        const ctx = canvas.getContext('2d')!
        ctx.filter = 'blur(7px)'
        ctx.fillStyle = 'rgb(6 2 18)'
        ctx.beginPath()
        ctx.roundRect(18, 18, 92, 140, 12)
        ctx.fill()
        return this.canvasTexture(canvas)
    }

    private disc(stops: [number, string][]): Texture {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64
        const ctx = canvas.getContext('2d')!
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        for (const [at, color] of stops) g.addColorStop(at, color)
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 64, 64)
        return this.canvasTexture(canvas)
    }

    private chipTexture(value: number, turn: number): { texture: Texture, dx: number, dy: number, scale: number } {
        const data = atlas.chips!
        const key = `${value}-${turn}`
        const [x, y, w, h, dx, dy] = data.frames[key] ?? data.frames['100-0']!
        let texture = this.chipTextures.get(key)
        if (!texture) this.chipTextures.set(key, texture = new this.PIXI.Texture({ source: this.textures.chips.source, frame: new this.PIXI.Rectangle(x, y, w, h) }))
        return { texture, dx: dx!, dy: dy!, scale: data.scale }
    }

    // ─── time ─────────────────────────────────────────────────────────────────

    private now = () => performance.now() / 1000
    private after(seconds: number, run: () => void) {
        const tween = gsap.delayedCall(Math.max(0, seconds), () => {
            this.timers.delete(tween)
            if (!this.destroyed) run()
        })
        this.timers.add(tween)
        return tween
    }

    /** Counts a motion, so `settled` knows when the table is still. */
    private begin() {
        this.busy++
        this.app.ticker.maxFPS = 0
    }

    private end() {
        this.busy--
        if (this.busy > 0) return
        this.busy = 0
        // Nothing but the dealer breathing: half the frames do.
        this.app.ticker.maxFPS = 30
        for (const done of this.waiters.splice(0)) done()
    }

    /** Resolves when every card has landed and turned, and every chip lies still. */
    settled(): Promise<void> {
        return this.busy ? new Promise(resolve => this.waiters.push(resolve)) : Promise.resolve()
    }

    private tick = () => {
        this.dealer.tick(this.app.ticker.deltaMS / 1000)
        for (const card of this.dirty) if (!card.node.destroyed) card.draw()
        this.dirty.clear()
        this.drawLights()
    }

    resize(view: ViewName, scale: number, x: number, y: number) {
        const turned = view !== this.view
        this.view = view
        this.root.scale.set(scale)
        this.root.position.set(x, y)
        this.dealer.setView(view)
        if (turned) for (const card of this.cards.values()) this.dirty.add(card)
        return turned
    }

    // ─── cards ────────────────────────────────────────────────────────────────

    cardState(id: string): 'coming' | 'down' | 'up' {
        const card = this.cards.get(id)
        if (!card?.landed) return 'coming'
        return card.faceUp ? 'up' : 'down'
    }

    private addCard(id: string, pose: Partial<Pose>): CardSprite {
        const card = new CardSprite(this, this.PIXI, pose)
        this.cards.set(id, card)
        this.ground.addChild(card.shadow)
        this.things.addChild(card.node)
        return card
    }

    private fromShoe(): Partial<Pose> {
        const shoe = LAYOUT.shoe[this.view]
        return { x: shoe.x, y: shoe.y, z: 0.12, yaw: shoe.yaw, flip: Math.PI, s: 0.96 }
    }

    /** What lies on the table now. New cards are dealt in order, moved ones slide, turned ones flip, the rest is swept up. */
    syncCards(specs: CardSpec[], gap = 0.2) {
        const seen = new Set<string>()
        const first = !this.synced
        let turns = 0
        this.synced = true
        for (const spec of [...specs].sort((a, b) => a.order - b.order)) {
            const { id, rank, suit } = spec.card
            seen.add(id)
            let card = this.cards.get(id)
            const home = { x: spec.x, y: spec.y, s: spec.s, yaw: spec.yaw ?? 0, lift: spec.lift ?? 0 }
            if (!card) {
                if (first) {
                    // Sitting down mid-hand: the cards are simply there.
                    card = this.addCard(id, { ...home, z: 0, flip: rank && !spec.hold ? 0 : Math.PI })
                    card.landed = true
                    if (rank && suit) card.setFace(rank, suit)
                    card.faceUp = !!rank && !spec.hold
                } else {
                    card = this.ghost ?? undefined
                    if (card) {
                        this.ghost = null
                        this.ghostTimer?.kill()
                        // Its slow slide out of the shoe gives way to the real throw.
                        gsap.killTweensOf(card.pose)
                        this.cards.set(id, card)
                    } else {
                        card = this.addCard(id, { ...this.fromShoe(), alpha: 0 })
                    }
                    if (rank && suit) card.setFace(rank, suit)
                    this.deal(card, home, !!rank && !spec.hold, gap)
                }
            } else {
                if (rank && suit && !card.known) card.setFace(rank, suit)
                if (card.landed && !card.turning && !same(card.home, home)) this.slide(card, home)
                else if (!card.landed) Object.assign(card.home, home)
                if (rank && !spec.hold && !card.faceUp && card.landed && !card.turning) this.turnLater(card, turns++ * 0.2)
            }
            card.home = home
            card.order = spec.order
            card.held = !!spec.hold
            if (card.landed) card.node.zIndex = this.depth(home, spec.order)
            if (spec.dim !== undefined && !!spec.dim !== card.pose.dim > 0.5) this.tween(card, { dim: spec.dim ? 1 : 0 }, 0.35)
            this.dirty.add(card)
        }
        const gone = [...this.cards].filter(([id]) => !seen.has(id))
        if (gone.length) this.sweepCards(gone)
        // Cards that were already lying there can be read at once.
        if (first && seen.size) this.hooks.onChange()
    }

    private depth(at: { y: number }, order: number) {
        return 1000 - at.y * 100 + order * 0.05
    }

    private tween(card: CardSprite, to: gsap.TweenVars, duration: number, ease = 'power2.out', delay = 0): gsap.core.Tween {
        this.begin()
        const tween = gsap.to(card.pose, {
            ...to,
            duration: this.calm ? Math.min(duration, 0.12) : duration,
            delay,
            ease,
            onUpdate: () => void this.dirty.add(card),
            onComplete: () => this.end(),
            onInterrupt: () => this.end()
        })
        return tween
    }

    private deal(card: CardSprite, home: CardSprite['home'], up: boolean, gap: number) {
        const at = Math.max(this.now(), this.nextDeal)
        this.nextDeal = at + (this.calm ? 0.06 : gap)
        const wait = at - this.now()
        const flight = this.calm ? 0.12 : 0.42
        card.landed = false
        card.faceUp = false
        this.begin()
        this.after(wait, () => {
            if (card.node.destroyed) return this.end()
            this.dealer.deal(gap)
            this.hooks.sound('slide')
            card.pose.alpha = 1
            card.node.zIndex = 5000 + card.order
            const p = card.pose
            const dx = home.x - p.x
            const dy = home.y - p.y
            // A low skim over the cloth: out of the shoe with a snap, spinning as it goes, easing down.
            gsap.to(p, { x: home.x, y: home.y, s: home.s, duration: flight, ease: 'power2.out' })
            gsap.fromTo(p, { yaw: p.yaw }, { yaw: home.yaw, duration: flight, ease: 'power3.out' })
            const top = 0.35 + Math.hypot(dx, dy) * 0.1
            gsap.timeline()
                .to(p, { z: top, curl: 0.16, duration: flight * 0.42, ease: 'power2.out' })
                .to(p, { z: home.lift, duration: flight * 0.58, ease: 'power2.in' })
                .to(p, { curl: 0, duration: 0.16, ease: 'back.out(3)' }, '<70%')
            if (up) gsap.to(p, { flip: 0, duration: flight * 0.62, delay: flight * 0.36, ease: 'power1.inOut' })
            gsap.to({}, {
                duration: flight * 1.02,
                onUpdate: () => void this.dirty.add(card),
                onComplete: () => {
                    if (card.node.destroyed) return this.end()
                    card.landed = true
                    card.faceUp = up
                    card.node.zIndex = this.depth(card.home, card.order)
                    this.hooks.sound('land')
                    if (!same(card.home, home)) this.slide(card, card.home)
                    this.dust(card.home)
                    this.hooks.onChange()
                    this.end()
                    // Told to turn while it flew.
                    if (!up && card.known && !card.held) this.turnCard(card)
                }
            })
        })
    }

    private slide(card: CardSprite, home: CardSprite['home']) {
        this.tween(card, { x: home.x, y: home.y, s: home.s, yaw: home.yaw, z: home.lift, peel: -1 }, 0.36, 'power3.out')
    }

    /** Turn a card that lies face down: it lifts, rolls over its long side in perspective and slaps down. */
    private turnCard(card: CardSprite, slow = 1) {
        card.turning = true
        this.begin()
        const p = card.pose
        const t = this.calm ? 0.12 : 0.44 * slow
        card.node.zIndex = 4000 + card.order
        this.hooks.sound('flip')
        gsap.timeline({ onUpdate: () => void this.dirty.add(card) })
            .to(p, { flip: 0, peel: -1, duration: t, ease: 'power2.inOut' })
            .to(p, { z: 0.34, duration: t * 0.45, ease: 'power2.out' }, 0)
            .to(p, { z: card.home.lift, duration: t * 0.45, ease: 'power2.in' }, t * 0.52)
            .add(() => {
                if (card.node.destroyed) return this.end()
                card.turning = false
                card.faceUp = true
                card.node.zIndex = this.depth(card.home, card.order)
                this.hooks.sound('land')
                this.hooks.onChange()
                this.end()
            }, t)
    }

    /** Several cards turned at once go one after the other. */
    private turnLater(card: CardSprite, delay: number) {
        if (!delay || this.calm) return this.turnCard(card)
        card.turning = true
        this.begin()
        this.after(delay, () => {
            this.end()
            if (!card.node.destroyed) this.turnCard(card)
        })
    }

    /** Turn a held card (baccarat's reveal). */
    turn(id: string) {
        const card = this.cards.get(id)
        if (card && !card.faceUp && !card.turning) this.turnCard(card)
    }

    /** The slow reveal: the near edge peels up, sinks, peels further, then the card goes over. */
    squeeze(id: string, seconds: number) {
        const card = this.cards.get(id)
        if (!card || card.faceUp || card.turning) return
        if (this.calm) return this.turnCard(card)
        card.turning = true
        card.node.zIndex = 4000
        this.begin()
        this.hooks.sound('peel')
        const p = card.pose
        const flip = 0.4
        gsap.timeline({ onUpdate: () => void this.dirty.add(card) })
            .to(p, { peel: -0.42, z: 0.1, duration: (seconds - flip) * 0.36, ease: 'power2.out' })
            .to(p, { peel: -0.58, duration: (seconds - flip) * 0.18, ease: 'sine.inOut' })
            .add(() => this.hooks.sound('peel'))
            .to(p, { peel: 0.02, duration: (seconds - flip) * 0.46, ease: 'power1.inOut' })
            .add(() => {
                card.turning = false
                this.end()
                if (!card.node.destroyed) this.turnCard(card)
            })
    }

    /** A decision was made: the next card starts out of the shoe before the server has answered. */
    anticipate(to: { x: number, y: number }) {
        if (this.ghost || this.calm) return
        const card = this.addCard('ghost', { ...this.fromShoe() })
        this.cards.delete('ghost')
        this.ghost = card
        card.node.zIndex = 5000
        const shoe = LAYOUT.shoe[this.view]
        this.dealer.deal(0.3)
        this.tween(card, { x: shoe.x + (to.x - shoe.x) * 0.22, y: shoe.y + (to.y - shoe.y) * 0.22, z: 0.3, curl: 0.1 }, 0.5, 'power3.out')
        this.ghostTimer = this.after(1.6, () => this.dropGhost())
    }

    private dropGhost() {
        const card = this.ghost
        this.ghost = null
        this.ghostTimer?.kill()
        if (!card) return
        this.tween(card, { ...this.fromShoe(), curl: 0 }, 0.25, 'power2.in').then(() => card.destroy())
    }

    private sweepCards(gone: [string, CardSprite][]) {
        const own = LAYOUT.games[this.slug] as { discard?: Partial<Record<ViewName, { x: number, y: number, yaw: number }>> }
        const tray = own.discard?.[this.view] ?? LAYOUT.discard[this.view]
        this.hooks.sound('sweep')
        this.dealer.sweep()
        gone.sort((a, b) => a[1].pose.x - b[1].pose.x).forEach(([id, card], i) => {
            this.cards.delete(id)
            this.leaving.add(card)
            gsap.killTweensOf(card.pose)
            card.node.zIndex = 3000 + i
            const p = card.pose
            const delay = this.calm ? 0 : Math.min(i * 0.035, 0.4)
            const t = this.calm ? 0.1 : 0.42
            this.begin()
            gsap.timeline({ delay, onUpdate: () => void this.dirty.add(card), onComplete: () => {
                this.leaving.delete(card)
                card.destroy()
                this.end()
            } })
                .to(p, { x: tray.x, y: tray.y, yaw: tray.yaw, s: 0.96, dim: 0, peel: -1, duration: t, ease: 'power2.inOut' }, 0)
                .to(p, { z: 0.55, curl: 0.12, duration: t * 0.5, ease: 'power2.out' }, 0)
                .to(p, { z: 0.36, curl: 0, duration: t * 0.5, ease: 'power2.in' }, t * 0.5)
                .to(p, { flip: Math.PI, duration: t * 0.7 }, 0.05)
                .to(p, { alpha: 0, duration: 0.12 }, t)
        })
    }

    // ─── chips ────────────────────────────────────────────────────────────────

    private chipSprite(value: number, turn: number): Sprite {
        const { texture, dx, dy, scale } = this.chipTexture(value, turn % 2)
        const sprite = new this.PIXI.Sprite(texture)
        sprite.pivot.set(-dx * scale, -dy * scale)
        return sprite
    }

    /** Puts a chip's middle at a felt position; the tilt of its face follows from how it is seen there. */
    private placeChip(sprite: Sprite, x: number, y: number, z: number, s: number) {
        const at = project(this.view, x, y, z)
        const k = at.unit / CHIP_REF.unit / atlas.chips!.scale * s
        sprite.position.set(at.x, at.y)
        sprite.scale.set(k, k * (0.4 + 0.6 * at.flat / CHIP_REF.flat))
    }

    private wobble(key: string, i: number): [number, number] {
        // Steady per chip, so a pile doesn't shimmer when it is drawn again.
        let h = 7 + i * 31
        for (let k = 0; k < key.length; k++) h = (h * 33 + key.charCodeAt(k)) | 0
        return [((h & 15) - 7.5) / 260, (((h >> 4) & 15) - 7.5) / 300]
    }

    private stackPile(key: string, pile: Pile) {
        // Chips still in the air land after their pile was cleared off the table.
        if (pile.node.destroyed) return
        const values = pile.amount > 0 ? chipStack(pile.amount, MAX_CHIPS).map(chip => chip.value) : []
        for (const chip of pile.chips.splice(0)) {
            gsap.killTweensOf(chip.sprite)
            chip.sprite.destroy()
        }
        const { x, y, s } = pile.spec
        values.forEach((value, i) => {
            const sprite = this.chipSprite(value, i)
            const [ox, oy] = this.wobble(key, i)
            this.placeChip(sprite, x + ox * s, y + oy * s, i * CHIP_T * s, s)
            pile.node.addChild(sprite)
            pile.chips.push({ sprite, value })
        })
        const at = project(this.view, x + 0.05, y - 0.07)
        pile.shadow.position.set(at.x, at.y)
        const w = at.unit * s * 1.08
        pile.shadow.width = w
        pile.shadow.height = w * at.flat
        pile.shadow.visible = values.length > 0
        pile.node.zIndex = this.depth({ y }, 0) + 5
    }

    private pile(key: string, spec: PileSpec): Pile {
        let pile = this.piles.get(key)
        if (!pile) {
            const shadow = new this.PIXI.Sprite(this.roundShadow)
            shadow.anchor.set(0.5)
            shadow.visible = false
            this.ground.addChild(shadow)
            const node = new this.PIXI.Container()
            this.things.addChild(node)
            this.piles.set(key, pile = { spec, node, shadow, chips: [], amount: 0, held: false, incoming: 0, finish: null })
        }
        return pile
    }

    /** The bets on the cloth. A pile that grew gets its new chips thrown in from `from`. */
    syncPiles(specs: Record<string, PileSpec>) {
        for (const [key, spec] of Object.entries(specs)) {
            const pile = this.pile(key, spec)
            if (pile.held) continue
            const moved = pile.spec.x !== spec.x || pile.spec.y !== spec.y || pile.spec.s !== spec.s
            pile.spec = spec
            const target = spec.amount
            if (Math.abs(target - pile.amount - pile.incoming) < 1e-6) {
                if (moved) this.stackPile(key, pile)
                continue
            }
            const extra = target - pile.amount - pile.incoming
            if (extra > 0 && spec.from && this.synced && !this.calm) {
                pile.incoming += extra
                this.throwChips(spec.from, spec, extra, spec.s, {
                    max: 4,
                    top: () => pile.chips.length,
                    land: () => {
                        pile.incoming = Math.max(0, pile.incoming - extra)
                        if (pile.held) return
                        pile.amount = pile.spec.amount - pile.incoming
                        this.stackPile(key, pile)
                        this.squash(pile)
                    }
                })
            } else {
                pile.incoming = 0
                pile.amount = target
                this.stackPile(key, pile)
                if (target > 0) this.squash(pile)
            }
        }
        for (const [key, pile] of this.piles) {
            if (specs[key] || pile.held) continue
            this.dropPile(key, pile)
        }
    }

    private dropPile(key: string, pile: Pile) {
        this.piles.delete(key)
        gsap.killTweensOf(pile.chips.splice(0).map(chip => chip.sprite))
        pile.node.destroy({ children: true })
        pile.shadow.destroy()
    }

    private squash(pile: Pile) {
        const top = pile.chips[pile.chips.length - 1]
        if (!top || this.calm) return
        const y = top.sprite.y
        gsap.fromTo(top.sprite, { y: y - 5 }, { y, duration: 0.16, ease: 'bounce.out' })
    }

    /** Chips in the air from one felt position to another, one after the other, stacking as they land. */
    throwChips(from: Point, to: Point, amount: number, s: number, options: { max?: number, top?: () => number, land?: () => void, delay?: number, keep?: boolean, high?: number } = {}): Sprite[] {
        const values = chipStack(amount, options.max ?? 6).map(chip => chip.value)
        const sprites: Sprite[] = []
        values.forEach((value, i) => {
            const sprite = this.chipSprite(value, i)
            sprites.push(sprite)
            sprite.visible = false
            this.air.addChild(sprite)
            const level = (options.top?.() ?? 0) + i
            const run = { t: 0 }
            const reach = Math.hypot(to.x - from.x, to.y - from.y)
            const high = options.high ?? 0.7 + reach * 0.16
            const [ox, oy] = this.wobble('air', i)
            this.begin()
            gsap.to(run, {
                t: 1,
                duration: this.calm ? 0.08 : 0.3 + reach * 0.03,
                delay: (options.delay ?? 0) + i * (this.calm ? 0 : 0.055),
                ease: 'power1.inOut',
                onStart: () => void (sprite.destroyed || (sprite.visible = true)),
                onUpdate: () => {
                    if (sprite.destroyed) return
                    const { t } = run
                    const z = 4 * high * t * (1 - t) + level * CHIP_T * s * t
                    this.placeChip(sprite, from.x + (to.x + ox * s - from.x) * t, from.y + (to.y + oy * s - from.y) * t, z, s)
                    sprite.rotation = Math.sin(t * Math.PI) * (i % 2 ? 0.35 : -0.35)
                },
                onComplete: () => {
                    if (!sprite.destroyed) this.hooks.sound('chip', Math.min(1, 0.5 + value / 100_000))
                    if (!options.keep) sprite.destroy()
                    if (i === values.length - 1) options.land?.()
                    this.end()
                }
            })
        })
        return sprites
    }

    /**
     * A bet is decided. Lost: the dealer sweeps it into the tray. Paid: the winnings come out of the tray next to
     * the bet, then both slide to their owner. Pushed: it slides back. The pile stays out of `syncPiles` until `release`.
     */
    settlePile(key: string, back: number, owner: Point, delay = 0) {
        const pile = this.piles.get(key)
        if (!pile || pile.held || pile.amount <= 0) return
        pile.held = true
        const stake = pile.amount
        const { x, y, s } = pile.spec
        const tray = { x: LAYOUT.tray[this.view].x + Math.max(-1.6, Math.min(1.6, x * 0.3)), y: LAYOUT.tray[this.view].y - 0.1 }
        const won = back - stake
        const side = { x: x + 0.86 * s, y: y + 0.12 * s }
        let extra: Sprite[] = []
        this.begin()
        // Everything leaves the cloth: on its own time, or at once when the next round is already here.
        pile.finish = () => {
            pile.finish = null
            pile.amount = 0
            this.stackPile(key, pile)
            for (const sprite of extra) sprite.destroy()
            if (back <= 0) {
                this.dealer.sweep()
                this.hooks.sound('sweep')
                this.throwChips({ x, y }, tray, stake, s, { high: 0.35 })
            } else {
                this.hooks.sound('stack')
                this.throwChips({ x, y }, owner, stake, s, { high: 0.3 })
                if (won > 0) this.throwChips(side, owner, won, s, { high: 0.3, max: 8 })
            }
            this.end()
        }
        this.after(delay, () => {
            if (back <= 0 || !pile.finish) return pile.finish?.()
            if (won > 0) {
                this.dealer.pay()
                extra = this.throwChips(tray, side, won, s, { keep: true, max: 8 })
                this.ring({ x, y }, 0.62 * s, 0xffd65a)
            }
            this.after(this.calm ? 0.5 : won > 0 ? 1.35 : 0.5, () => pile.finish?.())
        })
    }

    /** The next round: what is still being paid or swept leaves now, and piles follow the snapshots again. */
    release() {
        for (const [key, pile] of this.piles) {
            if (!pile.held) continue
            pile.finish?.()
            this.dropPile(key, pile)
        }
    }

    // ─── lights on the cloth ──────────────────────────────────────────────────

    /** The clock as a ring of light round a place on the felt, draining; null puts it out. */
    setCountdown(next: { x: number, y: number, r: number, endsAt: number, duration: number } | null) {
        this.countdown = next
        if (!next) this.timer.clear()
    }

    /** Places that are lit from below: the seat to act, the bets that won. */
    setSpots(spots: { x: number, y: number, r: number, color: number }[]) {
        this.spots = spots
        if (!spots.length) this.light.clear()
    }

    private arcPoints(x: number, y: number, r: number, from: number, to: number): number[] {
        const steps = Math.max(3, Math.ceil(Math.abs(to - from) / 0.09))
        const out: number[] = []
        for (let i = 0; i <= steps; i++) {
            const a = from + (to - from) * i / steps
            const at = project(this.view, x + Math.cos(a) * r, y + Math.sin(a) * r)
            out.push(at.x, at.y)
        }
        return out
    }

    private path(g: Graphics, points: number[]) {
        g.moveTo(points[0]!, points[1]!)
        for (let i = 2; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!)
        return g
    }

    private drawLights() {
        const now = performance.now() / 1000
        if (this.spots.length) {
            const pulse = this.calm ? 0.8 : 0.72 + 0.28 * Math.sin(now * 4.4)
            this.light.clear()
            for (const spot of this.spots) {
                for (const [grow, alpha] of [[1.5, 0.05], [1.32, 0.08], [1.16, 0.12], [1, 0.16]] as const) {
                    this.light.poly(this.arcPoints(spot.x, spot.y, spot.r * grow, 0, Math.PI * 2)).fill({ color: spot.color, alpha: alpha * pulse })
                }
            }
        }
        const c = this.countdown
        if (!c) return
        const left = c.endsAt - Date.now()
        const part = Math.max(0, Math.min(1, left / c.duration))
        const last = left < 5_000
        const beat = last && !this.calm ? 1 + 0.07 * Math.max(0, Math.sin(now * Math.PI * 2)) : 1
        const at = project(this.view, c.x, c.y)
        const color = last ? 0xff4866 : 0xffd65a
        const full = this.arcPoints(c.x, c.y, c.r * beat, 0, Math.PI * 2)
        const run = this.arcPoints(c.x, c.y, c.r * beat, Math.PI / 2, Math.PI / 2 + Math.PI * 2 * part)
        this.timer.clear()
        this.path(this.timer, full).stroke({ color: 0x07140d, alpha: 0.45, width: at.unit * 0.1, cap: 'round', join: 'round' })
        if (part > 0) {
            this.path(this.timer, run).stroke({ color, alpha: 0.25, width: at.unit * 0.2, cap: 'round', join: 'round' })
            this.path(this.timer, run).stroke({ color, alpha: 1, width: at.unit * 0.085, cap: 'round', join: 'round' })
        }
    }

    /** A ring running outwards over the cloth. */
    ring(at: Point, r: number, color: number) {
        if (this.calm) return
        const g = new this.PIXI.Graphics()
        g.blendMode = 'add'
        this.glows.addChild(g)
        const run = { t: 0 }
        this.begin()
        gsap.to(run, { t: 1, duration: 0.6, ease: 'power2.out', onUpdate: () => {
            g.clear()
            this.path(g, this.arcPoints(at.x, at.y, r * (0.8 + run.t * 0.9), 0, Math.PI * 2)).stroke({ color, alpha: (1 - run.t) * 0.9, width: 12 * (1 - run.t) + 1 })
        }, onComplete: () => {
            g.destroy()
            this.end()
        } })
    }

    private dust(at: Point) {
        if (this.calm) return
        const p = project(this.view, at.x, at.y)
        const puff = new this.PIXI.Sprite(this.spark)
        puff.anchor.set(0.5)
        puff.position.set(p.x, p.y)
        puff.blendMode = 'add'
        puff.alpha = 0.16
        puff.setSize(p.unit * 1.3, p.unit * 1.5)
        this.glows.addChild(puff)
        gsap.to(puff, { width: p.unit * 2, height: p.unit * 2, alpha: 0, duration: 0.3, ease: 'power2.out', onComplete: () => puff.destroy() })
    }

    /** Sparks and chips thrown up from a place on the table: a win worth looking at. */
    celebrate(at: Point, size: 'win' | 'big' | 'huge') {
        if (this.calm) return
        const count = { win: 14, big: 34, huge: 64 }[size]
        const from = project(this.view, at.x, at.y, 0.3)
        this.ring(at, 1.1, 0xffd65a)
        for (let i = 0; i < count; i++) {
            const chip = size !== 'win' && i % 3 === 0
            const node = chip ? this.chipSprite([500, 5_000, 25_000, 100_000, 1_000][i % 5]!, i) : new this.PIXI.Sprite(this.spark)
            if (!chip) {
                node.anchor.set(0.5)
                node.blendMode = 'add'
                node.tint = [0xffffff, 0xffe08a, 0xffb93a][i % 3]!
            }
            // Only for show: nothing rides on where a spark flies.
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
            const speed = 300 + Math.random() * (size === 'huge' ? 620 : size === 'big' ? 480 : 260)
            const scale = chip ? 0.12 + Math.random() * 0.16 : 0.18 + Math.random() * 0.4
            const spin = (Math.random() - 0.5) * 12
            const run = { t: 0 }
            const life = 0.8 + Math.random() * 0.7
            node.scale.set(scale)
            node.position.set(from.x, from.y)
            node.alpha = 0
            this.air.addChild(node)
            this.begin()
            gsap.to(run, { t: life, duration: life, ease: 'none', delay: Math.random() * 0.12, onUpdate: () => {
                node.position.set(from.x + Math.cos(angle) * speed * run.t, from.y + Math.sin(angle) * speed * run.t + 560 * run.t * run.t)
                node.rotation = spin * run.t
                node.alpha = Math.min(1, (life - run.t) * 3)
            }, onComplete: () => {
                node.destroy()
                this.end()
            } })
        }
    }

    /** Every card and pile where the table's camera now sees it (after a turn of the phone). */
    redraw() {
        for (const [key, pile] of this.piles) this.stackPile(key, pile)
        for (const card of this.cards.values()) {
            if (card.landed && !card.turning) {
                gsap.killTweensOf(card.pose)
                Object.assign(card.pose, { x: card.home.x, y: card.home.y, s: card.home.s, yaw: card.home.yaw, z: card.home.lift })
            }
            this.dirty.add(card)
        }
    }

    destroy() {
        this.destroyed = true
        this.app.ticker.remove(this.tick)
        for (const tween of this.timers) tween.kill()
        for (const card of [...this.cards.values(), ...this.leaving, ...(this.ghost ? [this.ghost] : [])]) card.destroy()
        this.cards.clear()
        gsap.killTweensOf([...this.piles.values()].flatMap(pile => pile.chips.map(chip => chip.sprite)))
        this.dealer.destroy()
        for (const done of this.waiters.splice(0)) done()
        for (const texture of [...this.faces.values(), this.backTexture, this.shadowTexture, this.roundShadow, this.spark]) texture.destroy(true)
        for (const texture of this.chipTextures.values()) texture.destroy()
    }
}

function same(a: CardSprite['home'], b: CardSprite['home']) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.s - b.s) + Math.abs(a.yaw - b.yaw) * 0.01 + Math.abs(a.lift - b.lift) < 0.004
}

/** The part of a table's design frame a scene of this size shows: scale and offset in CSS px. `covered` is the height the controls take off its foot. */
export function fitStage(width: number, height: number, covered: number): { view: ViewName, scale: number, x: number, y: number } {
    const free = Math.max(120, height - covered)
    const view: ViewName = width / free < 1.02 ? 'tall' : 'wide'
    const c = cam(view)
    const tall = c.h - c.top
    const scale = Math.min(width / (view === 'wide' ? 1680 : c.w), free / tall)
    // Spare height goes above the dealer first, so the table stands on the controls.
    const spare = free - tall * scale
    return { view, scale, x: width / 2 - c.cx * scale, y: -c.top * scale + spare * 0.55 }
}

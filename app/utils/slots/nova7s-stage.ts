// Supernova 7s: the whole picture above the console. A tunnel of light, the
// machine standing in it, and a camera that can ride up to the wheel. The game
// component says what happens; this makes it look, move and shake.
import { Application, Assets, Container, Filter, GlProgram, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js'
import { gsap } from 'gsap'
import type { NovaPayKind, NovaSymbol } from '#shared/slots/nova7s'
import { NOVA_FEATURE_STRIPS, NOVA_PAYS, NOVA_STRIPS } from '#shared/slots/nova7s'
import { ATLAS_COLS, ATLAS_ROWS, NOVA_ATLAS, NovaDrum } from './nova7s-drum'
import {
    GLASS,
    LEVER_REST_Y,
    LEVER_WHEEL_Y,
    LEVER_X,
    LOGO,
    MACHINE,
    NOVA_ART,
    PRINT,
    REEL_XS,
    reelView,
    WHEEL_R,
    WHEEL_Y,
    wheelView,
    WINDOW_H,
    WINDOW_W,
    isCompact,
    type NovaScreen,
    type NovaView
} from './nova7s-geometry'
import { drawLed, LED_RED } from './nova7s-led'
import { NovaCoins } from './nova7s-coins'
import { NovaLever } from './nova7s-lever'
import { NovaTunnel } from './nova7s-tunnel'
import { NovaWheelRig } from './nova7s-wheel'
import { WARP_FRAGMENT, WARP_VERTEX } from './nova7s-shaders'

const PICTURES = [
    'symbols', 'machine', 'light-a', 'light-b', 'light-neon', 'rib', 'rib-light', 'ring-0', 'ring-1', 'ring-2', 'hub', 'flapper',
    'logo', 'logo-light', 'sign', 'sign-light', 'glass', 'glass-light', 'lever-base', 'lever-arm', 'lever-knob', 'jaw', 'coin'
] as const
type Picture = typeof PICTURES[number]
/** Pictures that turn or shrink. */
const MIPPED: ReadonlySet<Picture> = new Set<Picture>(['symbols', 'machine', 'ring-0', 'ring-1', 'ring-2', 'hub', 'logo', 'glass', 'rib'])

/** The last stage letting go of its pictures: the next one loads them after that. */
let unloading: Promise<unknown> = Promise.resolve()

/** How the machine's own lights behave. */
export type NovaLights = 'idle' | 'spin' | 'win' | 'party' | 'wheel' | 'feature' | 'alarm' | 'dark'

/** What the badge over the reels shows. */
export type NovaSign =
    | { kind: 'logo' }
    | { kind: 'text', text: string }
    | { kind: 'amount', text: string, tag?: string }
    | { kind: 'feature', text: string, spin: string, heat: number, need: number }

/** Paytable rows on the glass, best first. */
const GLASS_ROWS: [NovaPayKind, NovaSymbol[]][] = [
    ['blaze3', ['blaze', 'blaze', 'blaze']],
    ['seven3', ['seven', 'seven', 'seven']],
    ['bell3', ['bell', 'bell', 'bell']],
    ['sevens', ['seven', 'blaze', 'seven']],
    ['bar33', ['bar3', 'bar3', 'bar3']],
    ['cherry3', ['cherry', 'cherry', 'cherry']],
    ['bar23', ['bar2', 'bar2', 'bar2']],
    ['bar13', ['bar1', 'bar1', 'bar1']],
    ['bars', ['bar1', 'bar3', 'bar2']],
    ['cherry2', ['cherry', 'cherry']],
    ['cherry1', ['cherry']]
]

interface Spark {
    sprite: Sprite
    vx: number
    vy: number
    life: number
    age: number
    size: number
}

const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x))

function canvas(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const el = document.createElement('canvas')
    el.width = width
    el.height = height
    draw(el.getContext('2d')!)
    return el
}

export class NovaStage {
    app: Application | null = null
    readonly drums: NovaDrum[] = []
    wheel!: NovaWheelRig
    lever!: NovaLever
    coins!: NovaCoins
    tunnel!: NovaTunnel
    screen: NovaScreen = { width: 1, height: 1, deck: 0 }
    /** No shaking, flashing or flying. */
    calm = false
    fast = false
    /** The badge turns over. */
    onFlip: () => void = () => {}

    private art = {} as Record<Picture, Texture>
    private readonly own: Texture[] = []
    private readonly cuts = new Map<NovaSymbol, Texture>()
    private room = new Container()
    private shade!: Sprite
    private world = new Container()
    private behind = new Container()
    private front = new Container()
    private fx = new Container()
    private overlay = new Container()
    private lights: Record<'a' | 'b' | 'neon', Sprite> | null = null
    private readonly glowing = { a: 0.6, b: 0.6, neon: 0.5, logo: 0.8, glass: 0.6 }
    private mode: NovaLights = 'idle'
    private tint = { r: 255, g: 255, b: 255 }
    private sign = new Container()
    private logoSprite!: Sprite
    private logoGlow!: Sprite
    private signBack = new Container()
    private signGlow!: Sprite
    private signFace!: Sprite
    private signCanvas!: HTMLCanvasElement
    private signState: NovaSign = { kind: 'logo' }
    private glass = new Container()
    private glassGlow!: Sprite
    private readonly glassRows = new Map<NovaPayKind, { lit: Sprite, row: Container }>()
    private glassHit: NovaPayKind | null = null
    private payline!: Sprite
    private readonly clamps: { view: Container, reel: number }[] = []
    private arcs = new Graphics()
    private arcing: [number, number] | null = null
    private readonly pops: Container[] = []
    private readonly sparks: Spark[] = []
    private readonly sparePool: Sprite[] = []
    private flashSprite!: Sprite
    private warp: Filter | null = null
    private readonly wave = { x: 0, y: 0, radius: 0, push: 0, haze: 0, fringe: 0 }
    private camera: NovaView = { x: 0, y: 0, zoom: 1 }
    private at: 'reels' | 'wheel' = 'reels'
    private traveling = false
    private readonly quake = { power: 0, hum: 0 }
    private readonly pointer = { x: 0, y: 0, sx: 0, sy: 0 }
    private time = 0
    private hint: Container | null = null
    private hinting = false
    private pageGlow!: Texture
    private pageRay!: Texture
    private pageSpark!: Texture
    private readonly tweens = new Set<gsap.core.Animation>()
    private destroyed = false

    async init(host: HTMLElement, screen: NovaScreen): Promise<boolean> {
        const app = new Application()
        await app.init({
            width: Math.max(1, screen.width),
            height: Math.max(1, screen.height),
            preference: 'webgl',
            background: 0x120305,
            antialias: false,
            autoDensity: true,
            resolution: clamp(window.devicePixelRatio || 1, 1, 2)
        })
        if (this.destroyed) {
            app.destroy({ removeView: true })
            return false
        }
        this.app = app
        host.appendChild(app.canvas)
        await unloading
        const loaded = await Promise.all(PICTURES.map(name => Assets.load<Texture>({
            src: `${NOVA_ART}/${name}.webp`,
            data: { autoGenerateMipmaps: MIPPED.has(name) }
        })))
        if (this.destroyed) return false
        PICTURES.forEach((name, i) => (this.art[name] = loaded[i]!))
        this.build()
        this.resize(screen)
        this.camera = { ...reelView(this.screen) }
        app.ticker.add(this.tick)
        return true
    }

    // ── building ─────────────────────────────────────────────────────────

    private texture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
        const texture = Texture.from(canvas(width, height, draw), true)
        this.own.push(texture)
        return texture
    }

    private build() {
        this.pageGlow = this.texture(256, 256, (ctx) => {
            const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
            for (const [at, a] of [[0, 1], [0.12, 0.72], [0.3, 0.32], [0.55, 0.1], [0.8, 0.02], [1, 0]] as const) g.addColorStop(at, `rgba(255,255,255,${a})`)
            ctx.fillStyle = g
            ctx.fillRect(0, 0, 256, 256)
        })
        this.pageRay = this.texture(512, 512, (ctx) => {
            ctx.translate(256, 256)
            for (let i = 0; i < 28; i++) {
                const long = 250 * (0.42 + 0.58 * ((i * 7919) % 13) / 12)
                const wide = 3 + ((i * 31) % 7) * 1.5
                ctx.save()
                ctx.rotate(i / 28 * Math.PI * 2 + ((i * 37) % 10) * 0.012)
                const g = ctx.createLinearGradient(0, 0, long, 0)
                g.addColorStop(0, 'rgba(255,255,255,0.75)')
                g.addColorStop(0.4, 'rgba(255,255,255,0.22)')
                g.addColorStop(1, 'rgba(255,255,255,0)')
                ctx.fillStyle = g
                ctx.beginPath()
                ctx.moveTo(0, -1)
                ctx.lineTo(long, -wide)
                ctx.lineTo(long, wide)
                ctx.lineTo(0, 1)
                ctx.fill()
                ctx.restore()
            }
        })
        this.pageSpark = this.texture(64, 64, (ctx) => {
            const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
            g.addColorStop(0, 'rgba(255,255,255,1)')
            g.addColorStop(0.2, 'rgba(255,240,210,0.9)')
            g.addColorStop(0.5, 'rgba(255,170,80,0.25)')
            g.addColorStop(1, 'rgba(255,120,40,0)')
            ctx.fillStyle = g
            ctx.fillRect(0, 0, 64, 64)
        })

        const shade = new Sprite(this.texture(256, 256, (ctx) => {
            const g = ctx.createRadialGradient(128, 128, 20, 128, 128, 160)
            g.addColorStop(0, 'rgba(14,1,3,0)')
            g.addColorStop(0.55, 'rgba(14,1,3,0.22)')
            g.addColorStop(1, 'rgba(8,0,2,0.86)')
            ctx.fillStyle = g
            ctx.fillRect(0, 0, 256, 256)
        }))
        shade.anchor.set(0.5)
        this.shade = shade
        this.tunnel = new NovaTunnel(this.art.rib, this.art['rib-light'], this.pageGlow, this.pageRay)
        this.room.addChild(this.tunnel.view, shade)

        // Behind the machine's front: the drums and the wheel.
        const back = new Graphics().rect(-330, -225, 660, 450).fill(0x050102)
        this.behind.addChild(back)
        REEL_XS.forEach((x, i) => {
            const strip = NOVA_STRIPS[i]!
            const drum = new NovaDrum(this.art.symbols, x, strip, strip.findIndex((symbol, at) => at > 20 && symbol === ['seven', 'nova10', 'blaze'][i]))
            this.drums.push(drum)
            this.behind.addChild(drum.mesh)
        })
        this.wheel = new NovaWheelRig({ rings: [this.art['ring-0'], this.art['ring-1'], this.art['ring-2']], hub: this.art.hub, flapper: this.art.flapper })
        this.behind.addChild(this.wheel.view)

        const body = this.place(this.art.machine)
        this.lights = { a: this.place(this.art['light-a'], true), b: this.place(this.art['light-b'], true), neon: this.place(this.art['light-neon'], true) }
        this.front.addChild(this.buildGlass(), body, this.lights.neon, this.lights.a, this.lights.b, this.wheel.flapper)
        this.buildSign()
        this.front.addChild(this.sign)

        this.payline = new Sprite(this.pageGlow)
        this.payline.anchor.set(0.5)
        this.payline.width = 720
        this.payline.height = 16
        this.payline.blendMode = 'add'
        this.payline.tint = 0xff5a1c
        this.payline.alpha = 0
        this.arcs.blendMode = 'add'
        // A curved pane over the drums: two soft reflections of the room.
        const pane = new Sprite(this.texture(330, 214, (ctx) => {
            const g = ctx.createLinearGradient(0, 0, 0, 214)
            g.addColorStop(0, 'rgba(255,236,214,0.20)')
            g.addColorStop(0.16, 'rgba(255,230,200,0.05)')
            g.addColorStop(0.2, 'rgba(255,230,200,0)')
            ctx.fillStyle = g
            ctx.fillRect(0, 0, 330, 214)
            ctx.globalCompositeOperation = 'lighter'
            ctx.transform(1, 0, -0.42, 1, 0, 0)
            for (const [x, w, a] of [[96, 34, 0.085], [142, 9, 0.06], [330, 48, 0.06]] as const) {
                const s = ctx.createLinearGradient(x, 0, x + w, 0)
                s.addColorStop(0, 'rgba(255,240,224,0)')
                s.addColorStop(0.5, `rgba(255,240,224,${a})`)
                s.addColorStop(1, 'rgba(255,240,224,0)')
                ctx.fillStyle = s
                ctx.fillRect(x, 0, w, 214)
            }
        }))
        pane.anchor.set(0.5)
        pane.width = 640
        pane.height = 418
        pane.blendMode = 'add'
        this.fx.addChild(this.payline, pane, this.arcs)

        this.lever = new NovaLever({ base: this.art['lever-base'], arm: this.art['lever-arm'], knob: this.art['lever-knob'] })
        this.world.addChild(this.behind, this.front, this.fx, this.lever.view)

        this.coins = new NovaCoins(this.art.coin, 420)
        this.flashSprite = new Sprite(Texture.WHITE)
        this.flashSprite.alpha = 0
        this.flashSprite.blendMode = 'add'
        this.overlay.addChild(this.coins.view, this.flashSprite)
        this.app!.stage.addChild(this.room, this.world, this.overlay)
        // The page handles the lever itself (see overLever); pixi needs no pointer.
        this.app!.stage.eventMode = 'none'

        this.warp = new Filter({
            glProgram: GlProgram.from({ vertex: WARP_VERTEX, fragment: WARP_FRAGMENT, name: 'nova-warp' }),
            resources: {
                warp: {
                    uCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                    uRadius: { value: 0, type: 'f32' },
                    uPush: { value: 0, type: 'f32' },
                    uHaze: { value: 0, type: 'f32' },
                    uFringe: { value: 0, type: 'f32' },
                    uClock: { value: 0, type: 'f32' }
                }
            },
            resolution: 'inherit'
        })
    }

    private place(texture: Texture, light = false): Sprite {
        const sprite = new Sprite(texture)
        sprite.position.set(MACHINE.x, MACHINE.y)
        sprite.width = MACHINE.w
        sprite.height = MACHINE.h
        if (light) sprite.blendMode = 'add'
        return sprite
    }

    private symbolTexture(symbol: NovaSymbol): Texture {
        const known = this.cuts.get(symbol)
        if (known) return known
        const i = NOVA_ATLAS.indexOf(symbol)
        const sheet = this.art.symbols
        const w = sheet.width / ATLAS_COLS
        const h = sheet.height / ATLAS_ROWS
        const texture = new Texture({ source: sheet.source, frame: new Rectangle((i % ATLAS_COLS) * w, Math.floor(i / ATLAS_COLS) * h, w, h) })
        this.cuts.set(symbol, texture)
        return texture
    }

    private buildGlass(): Container {
        const frame = new Sprite(this.art.glass)
        this.glassGlow = new Sprite(this.art['glass-light'])
        for (const sprite of [frame, this.glassGlow]) {
            sprite.anchor.set((2.1 - 0.3) / 4.2, 0.5)
            sprite.width = 420
            sprite.height = 580
        }
        this.glassGlow.blendMode = 'add'
        this.glass.addChild(frame, this.glassGlow)
        const top = -222
        const pitch = 41
        const title = new Text({ text: '× BET', style: { fontFamily: 'Audiowide', fontSize: 34, fill: 0xffb765 }, resolution: 2 })
        title.anchor.set(1, 0.5)
        title.scale.set(0.42)
        title.position.set(118, top - 6)
        this.glass.addChild(title)
        GLASS_ROWS.forEach(([kind, symbols], i) => {
            const row = new Container()
            row.y = top + 26 + i * pitch
            const lit = new Sprite(this.pageGlow)
            lit.anchor.set(0.5)
            lit.width = 380
            lit.height = 92
            lit.tint = 0xff6a1c
            lit.blendMode = 'add'
            lit.alpha = 0
            row.addChild(lit)
            symbols.forEach((symbol, k) => {
                const icon = new Sprite(this.symbolTexture(symbol))
                icon.anchor.set(0.5)
                icon.width = 50
                icon.height = 37.5
                icon.x = -108 + k * 48
                row.addChild(icon)
            })
            const pay = new Text({ text: String(NOVA_PAYS[kind]).replace('.', ','), style: { fontFamily: 'Audiowide', fontSize: 52, fill: 0xffe9c4 }, resolution: 2 })
            pay.anchor.set(1, 0.5)
            pay.scale.set(0.5)
            pay.x = 118
            row.addChild(pay)
            this.glass.addChild(row)
            this.glassRows.set(kind, { lit, row })
        })
        this.glass.position.set(GLASS.x, GLASS.y)
        return this.glass
    }

    private buildSign() {
        this.logoSprite = new Sprite(this.art.logo)
        this.logoGlow = new Sprite(this.art['logo-light'])
        for (const sprite of [this.logoSprite, this.logoGlow]) {
            sprite.anchor.set(0.5)
            sprite.width = LOGO.w
            sprite.height = LOGO.h
        }
        this.logoGlow.blendMode = 'add'
        const back = new Sprite(this.art.sign)
        this.signGlow = new Sprite(this.art['sign-light'])
        for (const sprite of [back, this.signGlow]) {
            sprite.anchor.set(0.5)
            sprite.width = 820
            sprite.height = 170
        }
        this.signGlow.blendMode = 'add'
        this.signCanvas = canvas(1400, 190, () => {})
        const face = Texture.from(this.signCanvas, true)
        this.own.push(face)
        this.signFace = new Sprite(face)
        this.signFace.anchor.set(0.5)
        this.signFace.width = 700
        this.signFace.height = 95
        this.signFace.x = -5
        this.signBack.addChild(back, this.signGlow, this.signFace)
        this.signBack.visible = false
        this.sign.addChild(this.logoSprite, this.logoGlow, this.signBack)
        this.sign.position.set(LOGO.x, LOGO.y)
    }

    // ── the sign ─────────────────────────────────────────────────────────

    /** Show something on the badge; it flips over between its name and its display. */
    setSign(state: NovaSign) {
        const flip = (state.kind === 'logo') !== (this.signState.kind === 'logo')
        this.signState = state
        if (state.kind !== 'logo') this.drawSign(state)
        if (!flip) return
        this.onFlip()
        gsap.killTweensOf(this.sign.scale)
        const swap = () => {
            this.logoSprite.visible = this.logoGlow.visible = state.kind === 'logo'
            this.signBack.visible = state.kind !== 'logo'
        }
        this.track(gsap.timeline()
            .to(this.sign.scale, { y: 0.02, duration: 0.09, ease: 'power2.in' })
            .add(swap)
            .to(this.sign.scale, { y: 1, duration: 0.34, ease: 'back.out(2.6)' }))
    }

    private drawSign(state: Exclude<NovaSign, { kind: 'logo' }>) {
        const ctx = this.signCanvas.getContext('2d')!
        const w = this.signCanvas.width
        const h = this.signCanvas.height
        ctx.clearRect(0, 0, w, h)
        const word = (text: string, x: number, size: number, color: string, align: CanvasTextAlign) => {
            ctx.font = `400 ${size}px Audiowide, sans-serif`
            ctx.textAlign = align
            ctx.textBaseline = 'middle'
            ctx.fillStyle = color
            ctx.shadowColor = '#ff7a1c'
            ctx.shadowBlur = size * 0.35
            ctx.fillText(text, x, h / 2 + size * 0.04)
            ctx.shadowBlur = 0
        }
        if (state.kind === 'text') {
            let size = 118
            ctx.font = `400 ${size}px Audiowide, sans-serif`
            const width = ctx.measureText(state.text).width
            if (width > w - 120) size *= (w - 120) / width
            word(state.text, w / 2, size, '#ffe2b4', 'center')
        } else if (state.kind === 'amount') {
            if (state.tag) word(state.tag, 70, 62, '#ffb765', 'left')
            drawLed(ctx, state.text, state.tag ? { x: 380, y: 26, w: w - 450, h: h - 52 } : { x: 60, y: 24, w: w - 120, h: h - 48 }, LED_RED, { align: state.tag ? 'right' : 'center' })
        } else {
            word(state.spin, 64, 66, '#ffb765', 'left')
            drawLed(ctx, state.text, { x: 330, y: 34, w: 560, h: h - 68 }, LED_RED, { align: 'right' })
            // The core: one cell per Nova until it melts down.
            const cell = 74
            for (let i = 0; i < state.need; i++) {
                const x = w - 64 - (state.need - i) * (cell + 14) + 14
                const on = i < state.heat
                const heat = (i + 1) / state.need
                ctx.beginPath()
                ctx.roundRect(x, 34, cell, h - 68, 20)
                ctx.fillStyle = on ? `rgb(255, ${Math.round(190 - 150 * heat)}, ${Math.round(60 - 40 * heat)})` : 'rgba(120, 40, 20, 0.28)'
                ctx.shadowColor = '#ff5a1c'
                ctx.shadowBlur = on ? 40 : 0
                ctx.fill()
                ctx.shadowBlur = 0
                if (on) {
                    ctx.beginPath()
                    ctx.roundRect(x + cell * 0.32, 50, cell * 0.36, h - 100, 12)
                    ctx.fillStyle = 'rgba(255, 246, 220, 0.9)'
                    ctx.fill()
                }
            }
        }
        this.signFace.texture.source.update()
    }

    // ── camera, light and force ──────────────────────────────────────────

    resize(screen: NovaScreen) {
        this.screen = screen
        if (!this.app) return
        this.app.renderer.resize(Math.max(1, screen.width), Math.max(1, screen.height))
        const roomHeight = screen.height - screen.deck
        this.room.position.set(screen.width / 2, roomHeight * 0.52)
        this.tunnel.resize(screen.width, screen.height)
        this.shade.width = screen.width * 1.15
        this.shade.height = screen.height * 1.2
        this.coins.resize(screen.width, roomHeight + 10)
        this.flashSprite.width = screen.width
        this.flashSprite.height = screen.height
        if (!this.traveling) this.camera = { ...this.homeView() }
        this.glass.visible = !isCompact(screen) && (screen.width / 2) / reelView(screen).zoom > 800
    }

    private homeView(): NovaView {
        return this.at === 'reels' ? reelView(this.screen) : wheelView(this.screen)
    }

    /** Ride the machine up to the wheel, or back down. The lever comes along on its rack. */
    travel(to: 'reels' | 'wheel', seconds: number): Promise<void> {
        this.at = to
        const view = this.homeView()
        this.traveling = true
        const ease = this.fast ? 'power2.inOut' : 'power3.inOut'
        const tl = this.track(gsap.timeline())
        // Pull back a little on the way: the machine is taller than the picture.
        tl.to(this.camera, { y: view.y, duration: seconds, ease }, 0)
        tl.to(this.camera, { x: view.x, duration: seconds, ease }, 0)
        tl.to(this.camera, { zoom: Math.min(view.zoom, this.camera.zoom) * 0.86, duration: seconds * 0.5, ease: 'sine.inOut' }, 0)
        tl.to(this.camera, { zoom: view.zoom, duration: seconds * 0.5, ease: 'back.out(1.2)' }, seconds * 0.5)
        tl.to(this.lever.view, { y: to === 'wheel' ? LEVER_WHEEL_Y : LEVER_REST_Y, duration: seconds * 1.04, ease }, 0)
        tl.to(this.wheel, { light: to === 'wheel' ? 1 : 0.5, duration: seconds }, 0)
        if (!this.calm) {
            tl.to(this.tunnel, { speed: to === 'wheel' ? 5 : -4, duration: seconds * 0.4, ease: 'power2.in' }, 0)
            tl.to(this.tunnel, { speed: 0, duration: seconds * 0.9, ease: 'power2.out' }, seconds * 0.4)
        }
        return new Promise(resolve => tl.eventCallback('onComplete', () => {
            this.traveling = false
            resolve()
        }))
    }

    /** Lean the camera in (1 = home). */
    lean(zoom: number, seconds: number, y = 0) {
        if (this.calm || this.traveling) return
        const view = this.homeView()
        // A phone's picture is already full: lean in less.
        if (isCompact(this.screen)) zoom = 1 + (zoom - 1) * 0.35
        gsap.killTweensOf(this.camera)
        this.track(gsap.to(this.camera, { zoom: view.zoom * zoom, y: view.y + y, x: view.x, duration: seconds, ease: 'power2.out' }))
    }

    setLights(mode: NovaLights, tint = 0xffffff) {
        this.mode = mode
        gsap.to(this.tint, { r: tint >> 16 & 255, g: tint >> 8 & 255, b: tint & 255, duration: 0.5 })
    }

    /** Fly through the tunnel for a moment. */
    fly(speed: number, seconds: number) {
        if (this.calm) return
        this.track(gsap.timeline()
            .to(this.tunnel, { speed, duration: seconds * 0.3, ease: 'power2.in' })
            .to(this.tunnel, { speed: 0, duration: seconds * 0.7, ease: 'power2.out' }))
    }

    cruise(speed: number) {
        this.track(gsap.to(this.tunnel, { speed: this.calm ? 0 : speed, duration: 1.2 }))
    }

    flare(star: number, seconds: number, back = 0.5) {
        this.track(gsap.timeline().to(this.tunnel, { star, duration: seconds * 0.25, ease: 'power2.out' }).to(this.tunnel, { star: back, duration: seconds * 0.75, ease: 'power1.inOut' }))
    }

    shake(power: number) {
        if (!this.calm) this.quake.power = Math.max(this.quake.power, power)
    }

    /** A steady tremble (0 = still). */
    rumble(power: number) {
        this.quake.hum = this.calm ? 0 : power
    }

    haze(amount: number) {
        this.track(gsap.to(this.wave, { haze: this.calm ? 0 : amount, duration: 0.6 }))
    }

    flash(color: number, alpha: number, seconds: number) {
        this.flashSprite.tint = color
        gsap.killTweensOf(this.flashSprite)
        this.flashSprite.alpha = this.calm ? alpha * 0.25 : alpha
        this.track(gsap.to(this.flashSprite, { alpha: 0, duration: seconds, ease: 'power2.out' }))
    }

    /** A ring of bent light from a point on the machine. */
    shock(x: number, y: number, push: number, seconds = 0.7) {
        if (this.calm) return
        const p = this.toScreen(x, y)
        gsap.killTweensOf(this.wave, 'radius,push,fringe')
        Object.assign(this.wave, { x: p.x, y: p.y, radius: 10, push, fringe: push / 60 })
        this.track(gsap.to(this.wave, { radius: Math.max(this.screen.width, this.screen.height) * 0.75, push: 0, fringe: 0, duration: seconds, ease: 'power2.out' }))
    }

    toScreen(x: number, y: number): { x: number, y: number } {
        return {
            x: this.screen.width / 2 + (x - this.camera.x) * this.camera.zoom,
            y: (this.screen.height - this.screen.deck) / 2 + (y - this.camera.y) * this.camera.zoom
        }
    }

    /** Whether a pointer can take the lever: far more room than the knob, for thumbs. */
    overLever(clientX: number, clientY: number): boolean {
        if (!this.app || this.traveling) return false
        const rect = this.app.canvas.getBoundingClientRect()
        const x = (clientX - rect.left - this.screen.width / 2) / this.camera.zoom + this.camera.x - LEVER_X
        const y = this.leverPoint(clientY)
        return x > -84 && x < 170 && y > -380 && y < 300
    }

    /** Where a pointer is on the lever, in the lever's own units. */
    leverPoint(clientY: number): number {
        const rect = this.app!.canvas.getBoundingClientRect()
        const y = (clientY - rect.top - (this.screen.height - this.screen.deck) / 2) / this.camera.zoom + this.camera.y
        return y - this.lever.view.y
    }

    look(x: number, y: number) {
        this.pointer.x = clamp(x, -1, 1)
        this.pointer.y = clamp(y, -1, 1)
    }

    /** Chevrons that beg for a pull. */
    beg(on: boolean) {
        this.hinting = on
        if (!on || this.hint) return
        this.hint = new Container()
        for (let i = 0; i < 3; i++) {
            const g = new Graphics().poly([-30, -10, 0, 12, 30, -10, 30, 6, 0, 28, -30, 6]).fill(0xffd9a0)
            g.y = i * 40
            this.hint.addChild(g)
        }
        this.hint.position.set(0, -120)
        this.hint.blendMode = 'add'
        this.lever.view.addChild(this.hint)
    }

    // ── what the reels do ────────────────────────────────────────────────

    setFeatureDrums(on: boolean) {
        this.drums.forEach((drum, i) => drum.setStrip((on ? NOVA_FEATURE_STRIPS : NOVA_STRIPS)[i]!))
    }

    /** Night falls on the drums (1), or lifts (0). */
    deepen(to: number, seconds: number) {
        for (const drum of this.drums) this.track(gsap.to(drum, { deep: to, duration: seconds }))
    }

    /** How hot the core is: the drums and the room's star take its colour. */
    setHeat(heat: number) {
        for (const drum of this.drums) this.track(gsap.to(drum, { hot: heat > 1 ? 0.85 : heat * 0.16, duration: 0.6 }))
        this.track(gsap.to(this.tunnel, { star: 0.5 + heat * 0.8, duration: 0.8 }))
    }

    /** The ×10 is welded to the middle drum: the jaws shut on it and stay. */
    weld() {
        this.lock([1])
        this.drums[1]!.lamp = [0.2, 1.6, 0.2]
    }

    /** Light the paytable's row. */
    showPay(kind: NovaPayKind | null) {
        this.glassHit = kind
    }

    /** Lift the winning symbols off their drums, pulsing. */
    pop(line: readonly NovaSymbol[], reels: readonly number[]) {
        for (const reel of reels) {
            const symbol = line[reel]!
            if (symbol === 'blank') continue
            const view = new Container()
            view.position.set(REEL_XS[reel]!, 0)
            const glow = new Sprite(this.pageGlow)
            glow.anchor.set(0.5)
            glow.width = 330
            glow.height = 250
            glow.blendMode = 'add'
            glow.tint = symbol === 'seven' || symbol === 'cherry' || symbol === 'bar2' ? 0xff3a1c : 0xffa03a
            glow.alpha = 0.55
            const sprite = new Sprite(this.symbolTexture(symbol))
            sprite.anchor.set(0.5)
            sprite.width = PRINT.w
            sprite.height = PRINT.h
            const base = sprite.scale.x
            view.addChild(glow, sprite)
            this.fx.addChild(view)
            this.pops.push(view)
            this.track(gsap.timeline({ repeat: -1, delay: reel * 0.05 })
                .to(sprite.scale, { x: base * 1.17, y: base * 1.17, duration: 0.22, ease: 'back.out(3)' })
                .to(sprite, { rotation: 0.035, duration: 0.09, yoyo: true, repeat: 3 }, 0.1)
                .to(sprite.scale, { x: base * 1.04, y: base * 1.04, duration: 0.5, ease: 'sine.inOut' })
                .to({}, { duration: 0.35 }))
            this.track(gsap.to(glow, { alpha: 0.15, duration: 0.42, yoyo: true, repeat: -1 }))
        }
        for (const drum of this.drums) drum.lamp = [0.12, 0.45, 0.12]
        for (const reel of reels) this.drums[reel]!.lamp = [0.16, 1.5, 0.16]
        gsap.killTweensOf(this.payline)
        this.payline.alpha = 0
        this.track(gsap.to(this.payline, { alpha: 0.9, duration: 0.16, yoyo: true, repeat: 5 }))
    }

    /** Take every effect off the reels and put the lamps back. */
    clearReels() {
        for (const view of this.pops.splice(0)) {
            for (const child of view.children) gsap.killTweensOf([child, child.scale])
            view.destroy({ children: true })
        }
        gsap.killTweensOf(this.payline)
        this.payline.alpha = 0
        this.showPay(null)
        for (const drum of this.drums) drum.lamp = [0.5, 0.8, 0.5]
    }

    /** A Nova goes off: a star burst out of its window. */
    ignite(reel: number, mult: number) {
        const x = REEL_XS[reel]!
        const rays = new Sprite(this.pageRay)
        const heart = new Sprite(this.pageGlow)
        for (const sprite of [rays, heart]) {
            sprite.anchor.set(0.5)
            sprite.x = x
            sprite.blendMode = 'add'
            this.fx.addChild(sprite)
        }
        rays.tint = 0xffb04a
        heart.tint = 0xffe0b0
        const size = 380 + mult * 46
        rays.width = rays.height = 60
        heart.width = heart.height = size
        const done = () => {
            rays.destroy()
            heart.destroy()
        }
        this.track(gsap.timeline({ onComplete: done })
            .to(rays, { width: size * 1.7, height: size * 1.7, rotation: 1.1, duration: 0.7, ease: 'power3.out' }, 0)
            .to(rays, { alpha: 0, duration: 0.45 }, 0.35)
            .to(heart, { alpha: 0, width: size * 0.4, height: size * 0.4, duration: 0.6, ease: 'power2.out' }, 0))
        this.spray(x, 0, 14 + mult * 4, 520 + mult * 40)
        this.shock(x, 0, 8 + mult * 2.4)
        this.shake(3 + mult * 0.9)
    }

    /** Sparks from a point on the machine. */
    spray(x: number, y: number, count: number, speed: number, up = 0) {
        const n = this.calm ? Math.ceil(count / 4) : count
        for (let i = 0; i < n; i++) {
            const sprite = this.sparePool.pop() ?? new Sprite(this.pageSpark)
            sprite.anchor.set(0.5)
            sprite.blendMode = 'add'
            sprite.visible = true
            const a = Math.random() * Math.PI * 2
            const v = speed * (0.25 + Math.random() * 0.75)
            const size = 8 + Math.random() * 18
            sprite.position.set(x, y)
            this.fx.addChild(sprite)
            this.sparks.push({ sprite, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: 0.5 + Math.random() * 0.7, age: 0, size })
        }
    }

    /** The multipliers leave their Novas, meet over the middle drum and slam together. */
    async fuse(mults: { reel: number, mult: number }[], seconds: number): Promise<void> {
        const total = mults.reduce((product, m) => product * m.mult, 1)
        const label = (text: string, size: number) => {
            const t = new Text({
                text,
                style: {
                    fontFamily: 'Alfa Slab One', fontSize: 150, fill: 0xfff2d4, stroke: { color: 0x7a0710, width: 22, join: 'round' },
                    dropShadow: { color: 0xff7a1c, blur: 26, distance: 0, alpha: 1, angle: 0 }, padding: 60
                },
                resolution: 1
            })
            t.anchor.set(0.5)
            t.scale.set(size)
            this.fx.addChild(t)
            return t
        }
        const flying = mults.map((m) => {
            const t = label(`×${m.mult}`, 0.1)
            t.position.set(REEL_XS[m.reel]!, 0)
            return t
        })
        const tl = this.track(gsap.timeline())
        flying.forEach((t, i) => {
            tl.to(t.scale, { x: 0.8, y: 0.8, duration: seconds * 0.3, ease: 'back.out(2.4)' }, i * 0.05)
            tl.to(t, { y: -118, duration: seconds * 0.3, ease: 'power2.out' }, i * 0.05)
        })
        if (flying.length > 1) {
            flying.forEach((t) => {
                tl.to(t, { x: t.x * 1.12, duration: seconds * 0.18, ease: 'power2.out' }, seconds * 0.4)
                tl.to(t, { x: 0, y: -96, duration: seconds * 0.16, ease: 'power4.in' }, seconds * 0.58)
            })
        }
        await tl.then(() => {})
        if (this.destroyed) return
        let hero = flying[0]!
        if (flying.length > 1) {
            for (const t of flying) t.destroy()
            hero = label(`×${total}`, 0.6)
            hero.position.set(0, -96)
            this.spray(0, -96, 60, 900)
            this.shock(0, -96, 30 + Math.min(40, total * 0.4), 0.8)
            this.shake(16)
            this.flash(0xffc070, 0.36, 0.35)
        }
        const big = flying.length > 1 ? 1.35 : 1
        await this.track(gsap.timeline()
            .to(hero.scale, { x: big * 1.25, y: big * 1.25, duration: 0.1, ease: 'power3.out' })
            .to(hero.scale, { x: big, y: big, duration: 0.3, ease: 'elastic.out(1, 0.4)' })
            .to(hero, { y: LOGO.y, alpha: 0, duration: 0.26, ease: 'power2.in' }, `+=${seconds * 0.22}`)
            .to(hero.scale, { x: 0.4, y: 0.4, duration: 0.26, ease: 'power2.in' }, '<')).then(() => {})
        hero.destroy()
    }

    /** Steel jaws hold two drums while the third gets another go. */
    lock(reels: readonly number[]) {
        for (const reel of reels) {
            const view = new Container()
            const w = WINDOW_W / 2 + 4
            const jaw = (sign: 1 | -1) => {
                const sprite = new Sprite(this.art.jaw)
                sprite.anchor.set(0.5)
                sprite.width = 212
                sprite.height = 76
                sprite.scale.y *= -sign
                sprite.y = sign * 300
                this.track(gsap.to(sprite, { y: sign * 126, duration: 0.16, ease: 'power4.in', delay: reel * 0.05 }))
                return sprite
            }
            const mask = new Graphics().rect(-w, -WINDOW_H / 2, w * 2, WINDOW_H).fill(0xffffff)
            view.addChild(jaw(-1), jaw(1), mask)
            view.mask = mask
            view.x = REEL_XS[reel]!
            this.fx.addChildAt(view, 0)
            this.clamps.push({ view, reel })
        }
        this.arcing = reels.length === 2 ? [reels[0]!, reels[1]!] : null
    }

    unlock() {
        this.arcing = null
        this.arcs.clear()
        for (const { view } of this.clamps.splice(0)) {
            const [top, bottom] = view.children
            this.track(gsap.timeline({ onComplete: () => view.destroy({ children: true }) })
                .to(top!, { y: -300, duration: 0.2, ease: 'power2.in' }, 0)
                .to(bottom!, { y: 300, duration: 0.2, ease: 'power2.in' }, 0))
        }
    }

    /** Coins from the machine's mouth (or, in a supernova, from the wheel). */
    payOut(amount: number, rate: number, from: 'mouth' | 'wheel' | 'sky' = 'mouth') {
        const n = this.calm ? Math.min(40, amount) : amount
        this.coins.pour(n, rate, () => {
            const zoom = this.camera.zoom
            if (from === 'sky') {
                return { x: Math.random() * this.screen.width, y: -40 - Math.random() * 160, vx: (Math.random() - 0.5) * 120, vy: 200 + Math.random() * 500 }
            }
            if (from === 'wheel') {
                const p = this.toScreen(0, WHEEL_Y)
                const a = Math.random() * Math.PI * 2
                const v = 500 + Math.random() * 900
                return { x: p.x + Math.cos(a) * WHEEL_R * zoom * 0.4, y: p.y + Math.sin(a) * WHEEL_R * zoom * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 500 }
            }
            const p = this.toScreen((Math.random() - 0.5) * 560, 236)
            return { x: p.x, y: p.y, vx: (Math.random() - 0.5) * 620, vy: -260 - Math.random() * 640 }
        })
    }

    // ── every frame ──────────────────────────────────────────────────────

    private readonly tick = () => {
        const app = this.app
        if (!app || this.destroyed) return
        const dt = Math.min(0.05, app.ticker.deltaMS / 1000)
        this.time += dt
        const time = this.time

        for (const drum of this.drums) drum.update(dt, time)
        this.wheel.update(dt, time)
        this.lever.update(dt, this.fast)
        this.coins.update(dt)
        this.moveLights(dt, time)
        this.moveSparks(dt)
        if (this.arcing) this.drawArcs()
        if (this.hint) {
            const want = this.hinting && !this.lever.isHeld ? 1 : 0
            this.hint.alpha += (want - this.hint.alpha) * Math.min(1, dt * 8)
            this.hint.children.forEach((child, i) => (child.alpha = 0.15 + 0.85 * Math.max(0, Math.sin(time * 5 - i * 0.9)) ** 2))
        }

        // The camera breathes, follows the pointer a little and takes the hits.
        const ease = Math.min(1, dt * 4)
        this.pointer.sx += (this.pointer.x - this.pointer.sx) * ease
        this.pointer.sy += (this.pointer.y - this.pointer.sy) * ease
        const sway = this.calm ? 0 : 1
        const px = (this.pointer.sx * 9 + Math.sin(time * 0.43) * 3) * sway
        const py = (this.pointer.sy * 6 + Math.sin(time * 0.61) * 2.4) * sway
        this.quake.power *= Math.exp(-dt * 7)
        if (this.quake.power < 0.05) this.quake.power = 0
        const force = this.quake.power + this.quake.hum
        const jx = force ? (Math.sin(time * 91) + Math.sin(time * 57 + 1)) * 0.5 * force : 0
        const jy = force ? (Math.sin(time * 83 + 2) + Math.sin(time * 47)) * 0.5 * force : 0
        const cam = this.camera
        const mid = (this.screen.height - this.screen.deck) / 2
        this.world.scale.set(cam.zoom)
        this.world.position.set(this.screen.width / 2 - cam.x * cam.zoom - px + jx, mid - cam.y * cam.zoom - py + jy)
        this.world.rotation = jx * 0.0004
        // The room is far away: it moves less, and rises less when the camera does.
        const climb = (reelView(this.screen).y - cam.y) * cam.zoom
        this.tunnel.update(dt, time, px * -2.2 + jx * 1.4, py * -2.2 + jy * 1.4 + climb * 0.2)

        const wave = this.wave
        const active = wave.push > 0.3 || wave.haze > 0.05
        if (active !== !!app.stage.filters?.length) app.stage.filters = active ? [this.warp!] : []
        if (active) {
            const u = (this.warp!.resources.warp as { uniforms: Record<string, number | Float32Array> }).uniforms
            const k = app.renderer.resolution
            ;(u.uCenter as Float32Array)[0] = wave.x * k
            ;(u.uCenter as Float32Array)[1] = wave.y * k
            u.uRadius = wave.radius * k
            u.uPush = wave.push * k
            u.uHaze = wave.haze * k
            u.uFringe = wave.fringe
            u.uClock = time
        }
    }

    private moveLights(dt: number, time: number) {
        if (!this.lights) return
        const g = this.glowing
        const beat = (hz: number, phase = 0) => 0.5 + 0.5 * Math.sin((time * hz + phase) * Math.PI * 2)
        const square = (hz: number, phase = 0) => ((time * hz + phase) % 1 + 1) % 1 < 0.5 ? 1 : 0
        let a = 0
        let b = 0
        let neon = 0.4
        let logo = 0.85
        let light = 0.26
        let pulse = 0.4
        let pace = 0.22
        switch (this.mode) {
            case 'idle':
                a = 0.12 + 0.55 * beat(0.42)
                b = 0.12 + 0.55 * beat(0.42, 0.5)
                neon = 0.42 + 0.08 * beat(0.2)
                break
            case 'spin':
                a = 0.12 + 0.6 * square(2.4)
                b = 0.12 + 0.6 * square(2.4, 0.5)
                neon = 0.42
                pace = 0.6
                break
            case 'win':
                a = 0.2 + 0.8 * square(6)
                b = 0.2 + 0.8 * square(6, 0.5)
                neon = 0.6
                light = 0.5
                pulse = 0.8
                pace = 1.4
                break
            case 'party':
                a = 0.3 + 0.7 * square(8)
                b = 0.3 + 0.7 * square(8, 0.5)
                neon = 0.55 + 0.35 * square(4)
                logo = 0.6 + 0.4 * square(4)
                light = 0.75
                pulse = 1
                pace = 2.6
                break
            case 'wheel':
                a = 0.14 + 0.6 * square(1.3)
                b = 0.14 + 0.6 * square(1.3, 0.5)
                neon = 0.5
                light = 0.24
                pulse = 0.6
                pace = 0.5
                break
            case 'feature':
                a = 0.2 + 0.55 * beat(1.6)
                b = 0.2 + 0.55 * beat(1.6, 0.5)
                neon = 0.65
                light = 0.4
                pulse = 0.9
                pace = 1.1
                break
            case 'alarm':
                a = b = 0.1 + 0.9 * square(3.2)
                neon = 0.3 + 0.6 * beat(3.2)
                light = 0.2 + 0.7 * square(3.2)
                pulse = 0.4
                pace = 3
                break
            case 'dark':
                neon = 0.06
                logo = 0.1
                light = 0.05
                pulse = 0.05
                break
        }
        if (this.calm && (this.mode === 'win' || this.mode === 'party' || this.mode === 'alarm')) a = b = 0.7
        // Filaments heat fast and cool slowly.
        const move = (from: number, to: number) => from + (to - from) * Math.min(1, dt * (to > from ? 26 : 11))
        g.a = move(g.a, a)
        g.b = move(g.b, b)
        g.neon = move(g.neon, neon)
        g.logo = move(g.logo, logo)
        this.lights.a.alpha = g.a
        this.lights.b.alpha = g.b
        this.lights.neon.alpha = g.neon
        const { r, g: green, b: blue } = this.tint
        const tint = (Math.round(r) << 16) | (Math.round(green) << 8) | Math.round(blue)
        this.lights.a.tint = this.lights.b.tint = this.lights.neon.tint = tint
        this.logoGlow.alpha = g.logo
        this.signGlow.alpha = 0.5 + g.logo * 0.5
        this.tunnel.light += (light - this.tunnel.light) * Math.min(1, dt * 7)
        this.tunnel.pulse += (pulse - this.tunnel.pulse) * Math.min(1, dt * 5)
        this.tunnel.pace += (pace - this.tunnel.pace) * Math.min(1, dt * 3)
        this.tunnel.color = tint
        this.glassGlow.alpha = 0.6
        for (const [kind, { lit, row }] of this.glassRows) {
            const on = kind === this.glassHit
            lit.alpha += ((on ? 0.55 + 0.35 * square(4) : 0) - lit.alpha) * Math.min(1, dt * 20)
            row.alpha += ((this.glassHit && !on ? 0.4 : 0.95) - row.alpha) * Math.min(1, dt * 10)
        }
    }

    private moveSparks(dt: number) {
        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const s = this.sparks[i]!
            s.age += dt
            if (s.age >= s.life) {
                s.sprite.visible = false
                s.sprite.removeFromParent()
                this.sparePool.push(s.sprite)
                this.sparks.splice(i, 1)
                continue
            }
            s.vy += 900 * dt
            s.vx *= 1 - dt * 1.6
            s.sprite.x += s.vx * dt
            s.sprite.y += s.vy * dt
            const k = 1 - s.age / s.life
            // Sparks streak along their path.
            const speed = Math.hypot(s.vx, s.vy)
            s.sprite.rotation = Math.atan2(s.vy, s.vx)
            s.sprite.width = s.size * k * (1 + speed / 260)
            s.sprite.height = s.size * k
            s.sprite.alpha = k
        }
    }

    private drawArcs() {
        const [one, two] = this.arcing!
        const g = this.arcs
        g.clear()
        for (let bolt = 0; bolt < 3; bolt++) {
            const y = (bolt - 1) * 128 + (Math.random() - 0.5) * 30
            const x0 = REEL_XS[one]! + (WINDOW_W / 2 - 6)
            const x1 = REEL_XS[two]! - (WINDOW_W / 2 - 6)
            const n = Math.max(4, Math.round((x1 - x0) / 16))
            for (const [width, color, alpha] of [[9, 0xff6a1c, 0.25], [3, 0xffd49a, 0.9]] as const) {
                g.moveTo(x0, y)
                for (let i = 1; i <= n; i++) g.lineTo(x0 + (x1 - x0) * i / n, i === n ? y : y + (Math.random() - 0.5) * 30)
                g.stroke({ width, color, alpha })
            }
        }
    }

    private track<T extends gsap.core.Animation>(tween: T): T {
        this.tweens.add(tween)
        tween.eventCallback('onInterrupt', () => this.tweens.delete(tween))
        if (this.tweens.size > 60) {
            for (const old of this.tweens) if (!old.isActive() && old.progress() === 1) this.tweens.delete(old)
        }
        return tween
    }

    destroy() {
        this.destroyed = true
        for (const tween of this.tweens) tween.kill()
        this.tweens.clear()
        gsap.killTweensOf([this.camera, this.wave, this.tint, this.sign.scale])
        const app = this.app
        this.app = null
        if (!app) return
        app.ticker.remove(this.tick)
        this.wheel?.destroy()
        app.stage.filters = []
        app.destroy({ removeView: true }, { children: true })
        for (const texture of this.own) texture.destroy(true)
        for (const texture of this.cuts.values()) texture.destroy()
        unloading = Assets.unload(PICTURES.map(name => `${NOVA_ART}/${name}.webp`)).catch(() => {})
    }
}

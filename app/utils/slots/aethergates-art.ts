// Aether Gates' art: the sheets art/blender/slots/aethergates.py renders, as Pixi textures with a few glows painted here, and
// as CSS for the console and the menus.
import type { Container, Sprite, Texture } from 'pixi.js'
import type { AetherSymbol } from '#shared/slots/aethergates'
import atlas from './aethergates-atlas.json'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h] on the sheet, px per unit, and where the piece's own 0 0 is, in px from its corner. */
type Piece = [number, number, number, number, number, number, number]
export type AgSheet = keyof typeof atlas
export type AgCut = 'wide' | 'tall'
export type AgPlace = 'day' | 'storm'

/** Bump with the art: it breaks the browser cache. */
const VERSION = 1
export const AG_FONT = 'Marko One'
export const AG_FRAMES = 12
export const AG_ANIMATED = ['coin', 'ring', 'chalice', 'laurel', 'lyre', 'helm', 'sun', 'star', 'scatter'] as const
/** A backdrop's size, and the height of its horizon. */
export const AG_SCENES = { wide: { w: 2400, h: 1200 }, tall: { w: 1100, h: 1900 } } as const

export const AG_NAMES: Record<AetherSymbol, [one: string, many: string]> = {
    coin: ['Owl coin', 'Owl coins'], ring: ['Ruby ring', 'Ruby rings'], chalice: ['Chalice', 'Chalices'], laurel: ['Laurel', 'Laurels'], lyre: ['Lyre', 'Lyres'],
    helm: ['Helm', 'Helms'], sun: ['Sun', 'Suns'], star: ['North Star', 'North Stars'], scatter: ['Gate', 'Gates'], multiplier: ['Storm egg', 'Storm eggs']
}
/** The light each symbol gives off when it pays. */
export const AG_TINTS: Record<AetherSymbol, number> = {
    coin: 0xff8a4a, ring: 0xff4d8d, chalice: 0x3ff0ee, laurel: 0x4dff8a, lyre: 0xc07aff, helm: 0x5a90ff, sun: 0xffc93a, star: 0xcfe4ff, scatter: 0xd08aff, multiplier: 0x7fd4ff
}

/** The colours a storm goes through, by what it multiplies with. Eggs, the seal, the runes and the owl's eyes share them. */
export const AG_STORM = [
    { from: 0, color: 0x59c4ff, css: '#59c4ff' },
    { from: 5, color: 0xb488ff, css: '#b488ff' },
    { from: 10, color: 0xffc53d, css: '#ffc53d' },
    { from: 25, color: 0xff6a4d, css: '#ff6a4d' },
    { from: 100, color: 0xffa6ec, css: '#ffa6ec' }
] as const
export const agStorm = (value: number) => AG_STORM.findLastIndex(s => value >= s.from)

export const agAsset = (name: string) => `/slots/aethergates/${name}.webp?v=${VERSION}`
const pieceOf = (sheet: AgSheet, name: string) => (atlas[sheet] as unknown as Record<string, Piece>)[name]!

/** A piece as a background picture in a box of `size` px. */
export function agCss(sheet: AgSheet, name: string, size: number) {
    const [x, y, w, h] = pieceOf(sheet, name)
    const k = size / Math.max(w, h)
    const wide = Math.max(...Object.values(atlas[sheet] as unknown as Record<string, Piece>).map(p => p[0] + p[2]))
    return { width: `${w * k}px`, height: `${h * k}px`, backgroundImage: `url(${agAsset(sheet)})`, backgroundPosition: `${-x * k}px ${-y * k}px`, backgroundSize: `${wide * k}px auto`, backgroundRepeat: 'no-repeat' }
}
/** A symbol at rest, in a box of `size` px. */
export const agSymbolCss = (name: string, size: number) => ({ width: `${size}px`, height: `${size}px`, backgroundImage: `url(${agAsset(`sym-${name}`)})`, backgroundSize: '400% 300%', backgroundRepeat: 'no-repeat' })

const GLYPHS = '0123456789.,×KmBT+/'

/** Players of the game on screen: its files leave the GPU once there are none. */
let users = 0
const loaded = new Set<string>()

export class AgArt {
    private readonly map = new Map<string, Texture>()
    private readonly own: Texture[] = []

    private constructor(readonly P: Pixi) {}

    static async load(P: Pixi, progress: (done: number) => void): Promise<AgArt> {
        users++
        const art = new AgArt(P)
        const sheets = Object.keys(atlas) as AgSheet[]
        const names = [...sheets, ...AG_ANIMATED.map(name => `sym-${name}`), 'well', 'stone', 'lip', 'plate', 'button', 'button-on', 'spin']
        let done = 0
        const files = await Promise.all(names.map(async (name) => {
            const file = await art.file(name)
            progress(++done / names.length)
            return file
        }))
        const cut = (name: string, file: Texture, x: number, y: number, w: number, h: number) => art.map.set(name, new P.Texture({ source: file.source, frame: new P.Rectangle(x, y, w, h) }))
        sheets.forEach((sheet, i) => {
            for (const [name, f] of Object.entries(atlas[sheet])) cut(`${sheet}/${name}`, files[i]!, f[0]!, f[1]!, f[2]!, f[3]!)
        })
        AG_ANIMATED.forEach((name, i) => {
            const file = files[sheets.length + i]!
            const [w, h] = [file.width / 4, file.height / 3]
            for (let f = 0; f < AG_FRAMES; f++) cut(`${name}/${f}`, file, f % 4 * w, Math.floor(f / 4) * h, w, h)
        })
        art.map.set('well', files[sheets.length + AG_ANIMATED.length]!)
        art.paint()
        return art
    }

    private async file(name: string): Promise<Texture> {
        loaded.add(name)
        const texture = await this.P.Assets.load<Texture>(agAsset(name))
        texture.source.autoGenerateMipmaps = true
        texture.source.updateMipmaps()
        return texture
    }

    scene(place: AgPlace, cut: AgCut) {
        return this.file(`${place}-${cut}`)
    }

    get(name: string): Texture {
        const texture = this.map.get(name)
        if (!texture) throw new Error(`aethergates: no texture ${name}`)
        return texture
    }

    /** A sprite in the piece's own units (one is 100 stage units), its 0 0 on the piece's 0 0. */
    piece(sheet: AgSheet, name: string, parent?: Container, scale = 1): Sprite {
        const [, , w, h, k, ox, oy] = pieceOf(sheet, name)
        const s = new this.P.Sprite(this.get(`${sheet}/${name}`))
        s.anchor.set(ox / w, oy / h)
        s.scale.set(100 / k * scale)
        parent?.addChild(s)
        return s
    }

    /** The size of a glyph's advance at a height of 100. */
    glyph(metal: 'g' | 'i', char: string): { name: string, advance: number } | null {
        const i = GLYPHS.indexOf(char)
        if (i < 0) return null
        const name = `${metal}${String(i).padStart(2, '0')}`
        const [, , w, , k] = pieceOf('letters', name)
        return { name, advance: (w / k) * 100 - 15 }
    }

    /** A soft or plain shape painted here, white: tint it. */
    private keep(name: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
        const el = document.createElement('canvas')
        el.width = w
        el.height = h
        draw(el.getContext('2d')!)
        const texture = this.P.Texture.from(el, true)
        texture.source.autoGenerateMipmaps = true
        this.own.push(texture)
        this.map.set(name, texture)
    }

    private paint() {
        const radial = (c: CanvasRenderingContext2D, size: number, stops: [number, number][]) => {
            const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
            for (const [at, alpha] of stops) g.addColorStop(at, `rgba(255,255,255,${alpha})`)
            c.fillStyle = g
            c.fillRect(0, 0, size, size)
        }
        this.keep('soft', 128, 128, c => radial(c, 128, [[0, 1], [0.3, 0.45], [0.65, 0.1], [1, 0]]))
        this.keep('puff', 128, 128, c => radial(c, 128, [[0, 0.7], [0.5, 0.34], [1, 0]]))
        this.keep('ring', 256, 256, c => radial(c, 256, [[0, 0], [0.7, 0], [0.86, 0.85], [0.92, 1], [1, 0]]))
        this.keep('spark', 64, 64, (c) => {
            const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
            g.addColorStop(0, '#fff')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            for (const [w, h] of [[32, 3.4], [3.4, 32], [8, 8]] as const) {
                c.beginPath()
                c.ellipse(32, 32, w, h, 0, 0, 7)
                c.fill()
            }
        })
        this.keep('shard', 48, 48, (c) => {
            const g = c.createLinearGradient(6, 4, 40, 44)
            g.addColorStop(0, '#fff')
            g.addColorStop(0.45, '#d5d8ea')
            g.addColorStop(1, '#8288a8')
            c.fillStyle = g
            c.beginPath()
            for (const [x, y] of [[8, 5], [41, 15], [33, 43], [13, 33]] as const) c.lineTo(x, y)
            c.fill()
        })
        this.keep('rain', 8, 128, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 128)
            g.addColorStop(0, 'rgba(255,255,255,0)')
            g.addColorStop(1, 'rgba(255,255,255,0.9)')
            c.fillStyle = g
            c.fillRect(3, 0, 2, 128)
        })
        // A shaft of light, brightest at its foot.
        this.keep('beam', 128, 256, (c) => {
            for (let x = 0; x < 128; x++) {
                const side = Math.max(0, 1 - Math.abs(x - 64) / 62) ** 1.6
                const g = c.createLinearGradient(0, 0, 0, 256)
                g.addColorStop(0, 'rgba(255,255,255,0)')
                g.addColorStop(1, `rgba(255,255,255,${side * 0.95})`)
                c.fillStyle = g
                c.fillRect(x, 0, 1, 256)
            }
        })
        // The tile under a symbol that pays: a gold line round light.
        this.keep('tile', 128, 128, (c) => {
            const g = c.createRadialGradient(64, 64, 8, 64, 64, 74)
            g.addColorStop(0, 'rgba(255,255,255,0.62)')
            g.addColorStop(1, 'rgba(255,255,255,0.12)')
            c.fillStyle = g
            c.beginPath()
            c.roundRect(5, 5, 118, 118, 22)
            c.fill()
            c.lineWidth = 5
            c.strokeStyle = 'rgba(255,255,255,0.95)'
            c.stroke()
        })
        // What lies behind the gate: night, with far too many stars.
        this.keep('night', 1230, 1030, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 1030)
            g.addColorStop(0, '#1a1560')
            g.addColorStop(0.5, '#0f1a5c')
            g.addColorStop(1, '#0a2a66')
            c.fillStyle = g
            c.fillRect(0, 0, 1230, 1030)
            for (let i = 0; i < 9; i++) {
                const [x, y, r] = [Math.random() * 1230, Math.random() * 1030, 220 + Math.random() * 260]
                const q = c.createRadialGradient(x, y, 0, x, y, r)
                q.addColorStop(0, ['rgba(110,70,220,0.3)', 'rgba(40,110,230,0.26)', 'rgba(190,80,210,0.16)'][i % 3]!)
                q.addColorStop(1, 'rgba(0,0,0,0)')
                c.fillStyle = q
                c.fillRect(0, 0, 1230, 1030)
            }
            for (let i = 0; i < 420; i++) {
                c.fillStyle = `rgba(${Math.random() < 0.3 ? '255,226,170' : '214,228,255'},${0.15 + Math.random() ** 3 * 0.75})`
                c.beginPath()
                c.arc(Math.random() * 1230, Math.random() * 1030, 0.6 + Math.random() ** 4 * 2.6, 0, 7)
                c.fill()
            }
            // Each cell a pane, so the eye finds its rows.
            for (let i = 0; i < 30; i++) {
                const [x, y] = [15 + Math.floor(i / 5) * 200, 15 + i % 5 * 200]
                c.beginPath()
                c.roundRect(x + 7, y + 7, 186, 186, 26)
                c.fillStyle = 'rgba(130,160,255,0.07)'
                c.fill()
                c.lineWidth = 2
                c.strokeStyle = 'rgba(160,190,255,0.13)'
                c.stroke()
            }
        })
    }

    destroy() {
        for (const texture of this.own) texture.destroy(true)
        this.map.clear()
        users--
        // Leaving and coming straight back keeps the files.
        setTimeout(() => {
            if (users) return
            for (const name of loaded) void this.P.Assets.unload(agAsset(name)).catch(() => {})
            loaded.clear()
        }, 1500)
    }
}

/** A number in the game's cast lettering: gold for money, ivory for what multiplies. Its 0 0 is the middle. */
export class AgNumber {
    readonly view: Container
    private readonly glyphs: Sprite[] = []
    private shown = ''
    /** Unscaled width at a height of 100. */
    width = 0

    constructor(private readonly art: AgArt, private readonly metal: 'g' | 'i', parent?: Container) {
        this.view = new art.P.Container()
        parent?.addChild(this.view)
    }

    set(text: string) {
        if (text === this.shown) return
        this.shown = text
        const parts = [...text].map(char => this.art.glyph(this.metal, char)).filter(g => g !== null)
        this.width = parts.reduce((sum, g) => sum + g.advance, 0)
        let x = -this.width / 2
        parts.forEach((part, i) => {
            const [, , w, h, k, ox, oy] = pieceOf('letters', part.name)
            const s = this.glyphs[i] ??= this.view.addChild(new this.art.P.Sprite())
            s.texture = this.art.get(`letters/${part.name}`)
            s.anchor.set(ox / w, oy / h)
            s.scale.set(100 / k)
            // The crop is lopsided where a glyph is: line up its middle, not its origin.
            s.position.set(x + part.advance / 2 + (ox - w / 2) / k * 100, 0)
            s.visible = true
            x += part.advance
        })
        for (const s of this.glyphs.slice(parts.length)) s.visible = false
    }

    /** `height` in units, and never wider than `most`. */
    fit(height: number, most = Infinity) {
        return Math.min(height / 76, most / Math.max(1, this.width))
    }
}

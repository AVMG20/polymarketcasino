// Xeno Slot's pictures: sheets rendered by art/blender/slots/xenoslot.py as Pixi textures, a few glows painted here, and the
// same pieces as CSS for the console and the menus.
import type { Container, Sprite, Text, Texture } from 'pixi.js'
import atlas from './xenoslot-atlas.json'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h] on the sheet, px from its corner to the drawing's middle, and units a px. */
type Frame = [number, number, number, number, number, number, number]
export type XenoCut = 'wide' | 'tall'
export type XenoTime = 'dusk' | 'night'

const SHEETS = ['symbols', 'fast', 'cast', 'letters', 'mother'] as const
export const XENO_FONT = 'Bangers'
export const XENO_INK = 0x1f0b35
/** Where the crops' eyes are, in units from the middle of their picture: [x, y, radius]. */
export const XENO_EYES = atlas.eyes as unknown as Partial<Record<string, [number, number, number][]>>
/** The windmill's hub on the backdrop, and its radius: parts of the picture's width and height. */
export const XENO_HUB = atlas.hub

export const xenoAsset = (name: string) => `/slots/xenoslot/${name}.webp?v=${atlas.version}`
const sheet = (name: string) => (atlas as unknown as Record<string, Record<string, Frame>>)[name]!

/** A piece as a background picture in a box of `size` px. */
export function xenoCss(from: typeof SHEETS[number], name: string, size: number) {
    const [x, y, w, h] = sheet(from)[name]!
    const k = size / Math.max(w, h)
    const wide = from === 'fast' ? 1024 : from === 'mother' ? 1700 : 2048
    return {
        width: `${w * k}px`,
        height: `${h * k}px`,
        backgroundImage: `url(${xenoAsset(from)})`,
        backgroundPosition: `${-x * k}px ${-y * k}px`,
        backgroundSize: `${wide * k}px auto`
    }
}

/** The same box: where the drawing's middle is in it, and px a unit. */
export function xenoSpot(from: typeof SHEETS[number], name: string, size: number) {
    const [, , w, h, ox, oy, unit] = sheet(from)[name]!
    const k = size / Math.max(w, h)
    return { x: ox * k, y: oy * k, k: k / unit }
}

/** Games on screen: the files leave the GPU once there are none. */
let users = 0
const loaded = new Set<string>()

export class XenoArt {
    private readonly map = new Map<string, { texture: Texture, x: number, y: number, k: number }>()
    private readonly own: Texture[] = []

    private constructor(readonly P: Pixi) {}

    static async load(P: Pixi): Promise<XenoArt> {
        users++
        const art = new XenoArt(P)
        await Promise.all(SHEETS.map(async name => art.cut(await art.file(name), sheet(name))))
        art.paint()
        return art
    }

    private async file(name: string): Promise<Texture> {
        loaded.add(name)
        const texture = await this.P.Assets.load<Texture>(xenoAsset(name))
        texture.source.autoGenerateMipmaps = true
        texture.source.updateMipmaps()
        return texture
    }

    private cut(from: Texture, frames: Record<string, Frame>) {
        for (const [name, [x, y, w, h, ox, oy, k]] of Object.entries(frames)) {
            this.map.set(name, { texture: new this.P.Texture({ source: from.source, frame: new this.P.Rectangle(x, y, w, h) }), x: ox / w, y: oy / h, k })
        }
    }

    /** What one shape of the screen needs: the barn, its door and the pasture. */
    async set(cut: XenoCut) {
        const names = [`barn-${cut}`, `field-${cut}`, `door-${cut}`]
        await Promise.all(names.map(async (name) => {
            if (!this.map.has(name)) this.cut(await this.file(name), { [name]: sheet('board')[name]! })
        }))
    }

    land(time: XenoTime, cut: XenoCut) {
        return this.file(`${time}-${cut}`)
    }

    get(name: string): Texture {
        const piece = this.map.get(name)
        if (!piece) throw new Error(`xenoslot: no picture ${name}`)
        return piece.texture
    }

    /** Show `name` on a sprite, in units, its middle on the drawing's. */
    wear(sprite: Sprite, name: string) {
        const piece = this.map.get(name)
        if (!piece) throw new Error(`xenoslot: no picture ${name}`)
        sprite.texture = piece.texture
        sprite.anchor.set(piece.x, piece.y)
        sprite.scale.set(piece.k)
        return sprite
    }

    sprite(name: string, parent?: Container): Sprite {
        const s = this.wear(new this.P.Sprite(), name)
        parent?.addChild(s)
        return s
    }

    /** Units a px of a picture, to scale it by hand. */
    unit(name: string) {
        return this.map.get(name)!.k
    }

    box(parent?: Container): Container {
        const c = new this.P.Container()
        parent?.addChild(c)
        return c
    }

    text(text: string, size: number, fill: number, parent?: Container, pen = 0.2): Text {
        const t = new this.P.Text({
            text,
            style: { fontFamily: XENO_FONT, fontSize: size, fill, letterSpacing: size * 0.03, stroke: { color: XENO_INK, width: size * pen, join: 'round' }, padding: Math.ceil(size * 0.25) },
            resolution: 2
        })
        t.anchor.set(0.5)
        parent?.addChild(t)
        return t
    }

    private keep(name: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
        const el = document.createElement('canvas')
        el.width = w
        el.height = h
        draw(el.getContext('2d')!)
        const texture = this.P.Texture.from(el, true)
        this.own.push(texture)
        this.map.set(name, { texture, x: 0.5, y: 0.5, k: 1 })
    }

    private paint() {
        const fall = (c: CanvasRenderingContext2D, r: number, stops: readonly (readonly [number, number])[]) => {
            const g = c.createRadialGradient(r, r, 0, r, r, r)
            for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`)
            c.fillStyle = g
            c.fillRect(0, 0, r * 2, r * 2)
        }
        this.keep('soft', 128, 128, c => fall(c, 64, [[0, 1], [0.3, 0.5], [0.65, 0.12], [1, 0]]))
        this.keep('puff', 96, 96, c => fall(c, 48, [[0, 0.9], [0.55, 0.65], [0.85, 0.2], [1, 0]]))
        this.keep('halo', 256, 256, c => fall(c, 128, [[0, 0], [0.52, 0], [0.68, 0.75], [0.76, 0.3], [1, 0]]))
        this.keep('spark', 64, 64, (c) => {
            c.fillStyle = '#fff'
            c.beginPath()
            for (let i = 0; i < 8; i++) {
                const a = i / 8 * Math.PI * 2 - Math.PI / 2
                const r = i % 2 ? 6 : 31
                c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r)
            }
            c.fill()
        })
        // The tractor beam: bright at the ship, open at the ground, soft at both sides. `flood` opens wider.
        for (const [name, top] of [['beam', 0.2], ['flood', 0.09]] as const) {
            this.keep(name, 256, 256, (c) => {
                const image = c.createImageData(256, 256)
                for (let y = 0; y < 256; y++) {
                    const half = top + (0.5 - top) * y / 255
                    for (let x = 0; x < 256; x++) {
                        const u = Math.abs(x / 255 - 0.5) / half
                        const side = u >= 1 ? 0 : (1 - u ** 3) * (0.62 + 0.38 * u ** 2)
                        const i = (y * 256 + x) * 4
                        image.data.fill(255, i, i + 3)
                        image.data[i + 3] = 255 * side * (1 - 0.72 * y / 255) * Math.min(1, (255 - y) / 26, (y + 1) / 5)
                    }
                }
                c.putImageData(image, 0, 0)
            })
        }
        this.keep('shade', 8, 128, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 128)
            g.addColorStop(0, 'rgba(16,5,30,0.6)')
            g.addColorStop(0.12, 'rgba(16,5,30,0.16)')
            g.addColorStop(0.24, 'rgba(16,5,30,0)')
            c.fillStyle = g
            c.fillRect(0, 0, 8, 128)
        })
        // Where the ship means to land.
        this.keep('circle', 256, 256, (c) => {
            c.strokeStyle = c.fillStyle = '#fff'
            c.shadowColor = '#fff'
            c.shadowBlur = 12
            c.translate(128, 128)
            for (const [r, w] of [[108, 7], [66, 9], [22, 6]] as const) {
                c.lineWidth = w
                c.beginPath()
                c.arc(0, 0, r, 0, 7)
                c.stroke()
            }
            for (let i = 0; i < 3; i++) {
                const a = i / 3 * Math.PI * 2 - Math.PI / 2
                c.beginPath()
                c.arc(Math.cos(a) * 88, Math.sin(a) * 88, 17, 0, 7)
                c.fill()
                c.lineWidth = 6
                c.beginPath()
                c.moveTo(Math.cos(a) * 26, Math.sin(a) * 26)
                c.lineTo(Math.cos(a) * 62, Math.sin(a) * 62)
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
            for (const name of loaded) void this.P.Assets.unload(xenoAsset(name)).catch(() => {})
            loaded.clear()
        }, 1500)
    }
}

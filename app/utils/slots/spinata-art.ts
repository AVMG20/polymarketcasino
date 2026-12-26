// Spiñata's textures: the rendered paper (art/blender/slots/spinata.py `pack`) plus what is
// drawn here: the sky, glows, rope, streamers, confetti and the reels' motion blur.
import type { Texture } from 'pixi.js'
import atlas from './spinata-atlas.json'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h, trim x, trim y, full w, full h] in atlas px. */
type Frame = [number, number, number, number, number, number, number, number]

const BASE = '/slots/spinata'
const SHEETS = ['symbols', 'burro', 'props', 'letters'] as const
const SCENES = ['frame', 'back-day', 'back-night', 'land-day', 'land-night'] as const

/** The version breaks the browser cache when the art changes. */
export const spinataAsset = (name: string) => `${BASE}/${name}.webp?v=${atlas.version}`

/** Joints of the burro and its eyes, px in its 750 × 870 window. */
export const BURRO_JOINTS = atlas.joints as unknown as Record<string, [number, number]>
export const BURRO_SIZE = { w: 750, h: 870 }
/** Rows of empty sky cut off the 1920 × 1080 plaza pictures. */
export const LAND_TOP = atlas.landTop

export const CELL_W = 164
export const CELL_H = 148

export const PAPER = { pink: 0xf51f6d, orange: 0xff7a12, yellow: 0xffc61a, teal: 0x0fb5a6, purple: 0x8a35d8, lime: 0x57b81f, cream: 0xfff0d2 }
export const CONFETTI = [PAPER.pink, PAPER.orange, PAPER.yellow, PAPER.teal, PAPER.purple, PAPER.lime]
export const CANDIES = ['candy-sweet-pink', 'candy-sweet-teal', 'candy-sweet-yellow', 'candy-lolly', 'candy-mint', 'candy-star', 'candy-gum'] as const

const SYMBOL_NAMES = Object.keys(atlas.symbols)

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    draw(el.getContext('2d')!)
    return el
}

/** Scenes using the atlases: they leave the GPU once nobody does. */
let users = 0

export class SpinataArt {
    private readonly map = new Map<string, Texture>()
    private readonly own: Texture[] = []

    private constructor(readonly P: Pixi) {}

    static async load(P: Pixi): Promise<SpinataArt> {
        users++
        const art = new SpinataArt(P)
        const sheets = await P.Assets.load([...SHEETS, ...SCENES].map(spinataAsset)) as Record<string, Texture>
        for (const name of SHEETS) {
            const source = sheets[spinataAsset(name)]!.source
            for (const [key, f] of Object.entries((atlas as unknown as Record<string, Record<string, Frame>>)[name]!)) {
                art.map.set(key, new P.Texture({
                    source,
                    frame: new P.Rectangle(f[0], f[1], f[2], f[3]),
                    orig: new P.Rectangle(0, 0, f[6], f[7]),
                    trim: new P.Rectangle(f[4], f[5], f[2], f[3])
                }))
            }
        }
        for (const name of SCENES) art.map.set(name, sheets[spinataAsset(name)]!)
        art.paint()
        return art
    }

    get(name: string): Texture {
        const texture = this.map.get(name)
        if (!texture) throw new Error(`Spiñata: no texture ${name}`)
        return texture
    }

    private draw(name: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
        const texture = this.P.Texture.from(canvas(w, h, paint), true)
        this.own.push(texture)
        this.map.set(name, texture)
        return texture
    }

    private paint() {
        const radial = (stops: [number, string][]) => (c: CanvasRenderingContext2D) => {
            const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
            for (const [at, color] of stops) g.addColorStop(at, color)
            c.fillStyle = g
            c.fillRect(0, 0, 128, 128)
        }
        this.draw('soft', 128, 128, radial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]))
        this.draw('puff', 128, 128, radial([[0, 'rgba(255,255,255,0.9)'], [0.55, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]))
        this.draw('ring', 128, 128, radial([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']]))
        this.draw('bit', 20, 26, (c) => {
            c.fillStyle = '#fff'
            c.fillRect(2, 2, 16, 22)
            c.fillStyle = 'rgba(60,20,60,0.16)'
            c.fillRect(2, 13, 16, 11)
        })
        this.draw('streak', 128, 10, (c) => {
            const g = c.createLinearGradient(0, 0, 128, 0)
            g.addColorStop(0, 'rgba(255,255,255,0)')
            g.addColorStop(1, 'rgba(255,255,255,1)')
            c.fillStyle = g
            c.beginPath()
            c.ellipse(64, 5, 62, 4, 0, 0, 7)
            c.fill()
        })
        this.draw('ray', 256, 64, (c) => {
            const g = c.createLinearGradient(0, 0, 256, 0)
            g.addColorStop(0, 'rgba(255,255,255,0.95)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.beginPath()
            c.moveTo(0, 30)
            c.lineTo(256, 0)
            c.lineTo(256, 64)
            c.lineTo(0, 34)
            c.fill()
        })
        this.draw('pupil', 64, 64, (c) => {
            const g = c.createRadialGradient(32, 38, 4, 32, 32, 30)
            g.addColorStop(0, '#5a2350')
            g.addColorStop(1, '#260b21')
            c.fillStyle = g
            c.beginPath()
            c.arc(32, 32, 29, 0, 7)
            c.fill()
            c.fillStyle = '#fff'
            c.beginPath()
            c.arc(22, 20, 9, 0, 7)
            c.fill()
        })
        this.draw('sweat', 40, 56, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 56)
            g.addColorStop(0, '#e6fbff')
            g.addColorStop(1, '#63c8ee')
            c.fillStyle = g
            c.beginPath()
            c.moveTo(20, 2)
            c.bezierCurveTo(26, 18, 37, 26, 37, 38)
            c.arc(20, 38, 17, 0, Math.PI)
            c.bezierCurveTo(3, 26, 14, 18, 20, 2)
            c.fill()
        })
        // Twisted twine; one tile of it.
        this.draw('rope', 24, 32, (c) => {
            c.fillStyle = '#b67c3a'
            c.fillRect(4, 0, 16, 32)
            for (let i = -1; i < 3; i++) {
                const y = i * 16
                const g = c.createLinearGradient(4, y, 20, y + 14)
                g.addColorStop(0, '#f3c98a')
                g.addColorStop(0.6, '#d49a52')
                g.addColorStop(1, '#8f5c26')
                c.fillStyle = g
                c.beginPath()
                c.moveTo(4, y + 12)
                c.quadraticCurveTo(12, y + 10, 20, y)
                c.lineTo(20, y + 9)
                c.quadraticCurveTo(12, y + 19, 4, y + 21)
                c.fill()
            }
            const side = c.createLinearGradient(4, 0, 20, 0)
            side.addColorStop(0, 'rgba(90,45,10,0.35)')
            side.addColorStop(0.3, 'rgba(255,255,255,0.1)')
            side.addColorStop(1, 'rgba(70,30,10,0.55)')
            c.fillStyle = side
            c.fillRect(4, 0, 16, 32)
        })
        // A crepe streamer, white so any line can dye it.
        this.draw('streamer', 256, 36, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 36)
            g.addColorStop(0, '#cfc6d4')
            g.addColorStop(0.18, '#ffffff')
            g.addColorStop(0.55, '#f6f1f8')
            g.addColorStop(1, '#b3a7bb')
            c.fillStyle = g
            c.fillRect(0, 3, 256, 30)
            for (let x = 0; x < 256; x += 4) {
                c.fillStyle = `rgba(70,30,80,${0.05 + 0.13 * Math.abs(Math.sin(x * 1.7))})`
                c.fillRect(x, 3, 1.6, 30)
            }
        })
        this.draw('shade', 8, 256, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 256)
            g.addColorStop(0, 'rgba(96,40,12,0.62)')
            g.addColorStop(0.09, 'rgba(110,50,20,0.2)')
            g.addColorStop(0.2, 'rgba(110,50,20,0)')
            g.addColorStop(0.92, 'rgba(110,50,20,0)')
            g.addColorStop(1, 'rgba(96,40,12,0.24)')
            c.fillStyle = g
            c.fillRect(0, 0, 8, 256)
        })
        const sky = (name: string, stops: [number, string][], dots = 0) => this.draw(name, dots ? 960 : 8, 540, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 540)
            for (const [at, color] of stops) g.addColorStop(at, color)
            c.fillStyle = g
            c.fillRect(0, 0, 960, 540)
            // Stars are pinpricks in the paper.
            let seed = 7
            const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
            for (let i = 0; i < dots; i++) {
                const y = next() ** 1.5 * 360
                c.fillStyle = `rgba(255,${230 + Math.floor(next() * 25)},${190 + Math.floor(next() * 60)},${0.35 + next() * 0.65})`
                c.beginPath()
                c.arc(next() * 960, y, 0.5 + next() ** 3 * 1.5, 0, 7)
                c.fill()
            }
        })
        sky('sky-day', [[0, '#4cc7cc'], [0.4, '#8fdccd'], [0.62, '#ffe3a8'], [0.8, '#ffc57e']])
        sky('sky-dusk', [[0, '#5b4bb0'], [0.35, '#e0608f'], [0.6, '#ff9a5a'], [0.8, '#ffcf6b']])
        sky('sky-night', [[0, '#140f3c'], [0.38, '#2c1c6b'], [0.62, '#6a2a92'], [0.85, '#c2407f']], 240)
        // Spinning symbols, smeared along the reel.
        for (const name of SYMBOL_NAMES) {
            const t = this.get(name)
            const image = t.source.resource as CanvasImageSource
            const { frame, trim } = t
            this.draw(`${name}~`, 164, 220, (c) => {
                const n = 15
                for (let i = 0; i < n; i++) {
                    c.globalAlpha = 1 / (i + 1)
                    const dy = 36 + (i / (n - 1) - 0.5) * 66
                    c.drawImage(image, frame.x, frame.y, frame.width, frame.height, trim!.x / 2, trim!.y / 2 + dy, frame.width / 2, frame.height / 2)
                }
            })
        }
    }

    destroy() {
        for (const texture of this.own) texture.destroy(true)
        this.map.clear()
        users--
        // Leaving and coming straight back keeps them.
        setTimeout(() => {
            if (!users) for (const name of [...SHEETS, ...SCENES]) void this.P.Assets.unload(spinataAsset(name)).catch(() => {})
        }, 1500)
    }
}

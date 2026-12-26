// Piggy Riot's textures: the rendered atlases (art/blender/slots/piggyriot.py `pack`) plus
// a few drawn here (motion blur, glows, light, the reel strip).
import type { Texture } from 'pixi.js'
import atlas from './piggyriot-atlas.json'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h, trim x, trim y, full w, full h] in atlas px. */
type Frame = [number, number, number, number, number, number, number, number]

const BASE = '/slots/piggyriot'
const SHEETS = ['symbols', 'pig-red', 'pig-blue', 'pig-gold', 'pig-extras', 'letters', 'cabinet', 'door', 'giants'] as const
const SCENES = ['day', 'night', 'fair'] as const

/** Bump with the art: it breaks the browser cache. */
const VERSION = atlas.version
export const pigAsset = (name: string) => `${BASE}/${name}.webp?v=${VERSION}`

/** Eye centre (from the middle of the sprite), y and radius in sprite px, per `color-fat-face`. */
export const PIG_EYES = atlas.eyes as unknown as Record<string, [number, number, number]>

export const CELL_W = 152
export const CELL_H = 132

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    draw(el.getContext('2d')!)
    return el
}

/** Scenes using the atlases: they leave the GPU once nobody does. */
let users = 0

export class PigArt {
    private readonly map = new Map<string, Texture>()
    private readonly own: Texture[] = []

    private constructor(private readonly P: Pixi) {}

    static async load(P: Pixi): Promise<PigArt> {
        users++
        const art = new PigArt(P)
        const files = [...SHEETS, ...SCENES]
        const sheets = await P.Assets.load(files.map(pigAsset)) as Record<string, Texture>
        for (const name of SHEETS) {
            const source = sheets[pigAsset(name)]!.source
            for (const [key, f] of Object.entries((atlas as unknown as Record<string, Record<string, Frame>>)[name]!)) {
                art.map.set(key, new P.Texture({
                    source,
                    frame: new P.Rectangle(f[0], f[1], f[2], f[3]),
                    orig: new P.Rectangle(0, 0, f[6], f[7]),
                    trim: new P.Rectangle(f[4], f[5], f[2], f[3])
                }))
            }
        }
        for (const name of SCENES) art.map.set(name, sheets[pigAsset(name)]!)
        art.paint()
        return art
    }

    get(name: string): Texture {
        const texture = this.map.get(name)
        if (!texture) throw new Error(`Piggy Riot: no texture ${name}`)
        return texture
    }

    private draw(name: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
        const texture = this.P.Texture.from(canvas(w, h, paint), true)
        this.own.push(texture)
        this.map.set(name, texture)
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
        this.draw('ringwave', 128, 128, radial([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']]))
        this.draw('shadow', 128, 128, radial([[0, 'rgba(60,8,16,0.8)'], [0.5, 'rgba(60,8,16,0.5)'], [1, 'rgba(60,8,16,0)']]))
        this.draw('spark', 128, 128, (c) => {
            c.translate(64, 64)
            const g = c.createRadialGradient(0, 0, 0, 0, 0, 64)
            g.addColorStop(0, 'rgba(255,255,255,1)')
            g.addColorStop(0.3, 'rgba(255,240,190,0.9)')
            g.addColorStop(1, 'rgba(255,220,140,0)')
            c.fillStyle = g
            c.beginPath()
            for (let i = 0; i < 8; i++) {
                const a = i * Math.PI / 4
                const r = i % 2 ? 9 : 62
                c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
            }
            c.fill()
        })
        this.draw('streak', 256, 16, (c) => {
            const g = c.createLinearGradient(0, 0, 256, 0)
            g.addColorStop(0, 'rgba(255,255,255,0)')
            g.addColorStop(0.7, 'rgba(255,255,255,0.8)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.beginPath()
            c.ellipse(128, 8, 128, 5, 0, 0, 7)
            c.fill()
        })
        this.draw('drip', 40, 56, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 56)
            g.addColorStop(0, '#e6f8ff')
            g.addColorStop(1, '#6cc3ee')
            c.fillStyle = g
            c.beginPath()
            c.moveTo(20, 2)
            c.bezierCurveTo(26, 18, 37, 26, 37, 38)
            c.arc(20, 38, 17, 0, Math.PI)
            c.bezierCurveTo(3, 26, 14, 18, 20, 2)
            c.fill()
            c.fillStyle = 'rgba(255,255,255,0.9)'
            c.beginPath()
            c.ellipse(13, 38, 4, 8, 0.3, 0, 7)
            c.fill()
        })
        this.draw('pupil', 64, 64, (c) => {
            const g = c.createRadialGradient(32, 36, 4, 32, 32, 30)
            g.addColorStop(0, '#4a1a26')
            g.addColorStop(1, '#17060b')
            c.fillStyle = g
            c.beginPath()
            c.arc(32, 32, 29, 0, 7)
            c.fill()
            c.fillStyle = '#fff'
            c.beginPath()
            c.arc(22, 20, 9, 0, 7)
            c.fill()
            c.globalAlpha = 0.6
            c.beginPath()
            c.arc(42, 44, 4.5, 0, 7)
            c.fill()
        })
        // One reel: ivory, hollowed at its sides.
        this.draw('strip', CELL_W, 8, (c) => {
            c.fillStyle = '#fff4e1'
            c.fillRect(0, 0, CELL_W, 8)
            const g = c.createLinearGradient(0, 0, CELL_W, 0)
            g.addColorStop(0, 'rgba(150,62,44,0.42)')
            g.addColorStop(0.09, 'rgba(170,80,55,0.1)')
            g.addColorStop(0.5, 'rgba(255,255,255,0.35)')
            g.addColorStop(0.91, 'rgba(170,80,55,0.1)')
            g.addColorStop(1, 'rgba(150,62,44,0.42)')
            c.fillStyle = g
            c.fillRect(0, 0, CELL_W, 8)
        })
        // The window's shade over a drum: deep at its top and bottom.
        this.draw('shade', 8, 256, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 256)
            g.addColorStop(0, 'rgba(58,8,20,0.78)')
            g.addColorStop(0.1, 'rgba(80,16,24,0.34)')
            g.addColorStop(0.24, 'rgba(90,20,24,0)')
            g.addColorStop(0.8, 'rgba(90,20,24,0)')
            g.addColorStop(0.93, 'rgba(80,16,24,0.26)')
            g.addColorStop(1, 'rgba(58,8,20,0.6)')
            c.fillStyle = g
            c.fillRect(0, 0, 8, 256)
        })
        this.draw('skirt', 448, 130, (c) => {
            const g = c.createLinearGradient(0, 0, 448, 0)
            for (const [at, color] of [[0, '#5e1224'], [0.04, '#a63b4a'], [0.2, '#c4545a'], [0.5, '#cf6a68'], [0.8, '#b7484f'], [0.97, '#8a2436'], [1, '#4d0c1c']] as const) g.addColorStop(at, color)
            c.fillStyle = g
            c.fillRect(0, 0, 448, 130)
            const deep = c.createLinearGradient(0, 0, 0, 40)
            deep.addColorStop(0, 'rgba(50,5,18,0.75)')
            deep.addColorStop(1, 'rgba(50,5,18,0)')
            c.fillStyle = deep
            c.fillRect(0, 0, 448, 40)
        })
        this.draw('beam', 256, 512, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 512)
            g.addColorStop(0, 'rgba(255,255,255,0.85)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.filter = 'blur(10px)'
            c.beginPath()
            c.moveTo(92, 0)
            c.lineTo(164, 0)
            c.lineTo(236, 512)
            c.lineTo(20, 512)
            c.fill()
        })
        this.draw('ray', 256, 64, (c) => {
            const g = c.createLinearGradient(0, 0, 256, 0)
            g.addColorStop(0, 'rgba(255,255,255,0.9)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.beginPath()
            c.moveTo(0, 30)
            c.lineTo(256, 0)
            c.lineTo(256, 64)
            c.lineTo(0, 34)
            c.fill()
        })
        // Spinning symbols, smeared along the reel.
        for (const name of ['mallet', 'vault', 'sack', 'apple', 'ace', 'king', 'queen', 'jack', 'wild', 'red', 'blue', 'gold', 'money']) {
            const t = this.get(name)
            const image = t.source.resource as CanvasImageSource
            const { frame, trim } = t
            this.draw(`${name}~`, 160, 212, (c) => {
                const n = 15
                for (let i = 0; i < n; i++) {
                    c.globalAlpha = 1 / (i + 1)
                    const dy = 35 + (i / (n - 1) - 0.5) * 62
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
            if (!users) for (const name of [...SHEETS, ...SCENES]) void this.P.Assets.unload(pigAsset(name)).catch(() => {})
        }, 1500)
    }
}

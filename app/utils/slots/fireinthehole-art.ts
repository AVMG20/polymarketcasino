// Fire in the Hole's textures: the sheets and scenes rendered by art/blender/slots/fireinthehole.py, the closed rock cut
// into rows and rubble here, and a few glows. Scenes come in a wide and a tall cut; only the one on screen is loaded.
import type { Texture } from 'pixi.js'
import atlas from './fireinthehole-atlas.json'
import { rand } from './piggyriot-clock'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h, trim x, trim y, full w, full h] in sheet px. */
type Frame = [number, number, number, number, number, number, number, number]
export type FithPlace = 'mine' | 'deep'
export type FithCut = 'wide' | 'tall'

const BASE = '/slots/fireinthehole'
const SHEETS = ['symbols', 'cinder', 'letters'] as const
/** Bump with the art: it breaks the browser cache. */
const VERSION = 2
export const fithAsset = (name: string) => `${BASE}/${name}.webp?v=${VERSION}`

/** Design px: a cell of the shaft. x = 0 is its middle, y = 0 its top edge. */
export const CELL_W = 100
export const CELL_H = 92
export const SHAFT_W = 6 * CELL_W
export const SHAFT_H = 6 * CELL_H
/** The scene renders: px per 100 design px, the y in their middle and their size. */
export const CUTS = { wide: { ppu: 134, mid: 275, w: 2305, h: 1193 }, tall: { ppu: 120, mid: 300, w: 1008, h: 1584 } } as const

export const GLYPHS = '0123456789.,×+KmMB'
export const GLYPH_ADVANCE = atlas.glyphs as Record<string, number>

/** One row of closed rock: the slab, and the pieces it breaks into (positions from the slab's centre). */
export interface RockRow {
    slab: Texture
    x: number
    y: number
    pieces: { texture: Texture, x: number, y: number }[]
}

export interface FithScene {
    view: Texture
    /** Rows four, five and six. */
    rock: RockRow[]
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const el = document.createElement('canvas')
    el.width = Math.ceil(w)
    el.height = Math.ceil(h)
    draw(el.getContext('2d')!)
    return el
}

/** Players of this game on screen: the files leave the GPU once there are none. */
let users = 0
const loaded = new Set<string>()

export class FithArt {
    private readonly map = new Map<string, Texture>()
    private readonly own: Texture[] = []
    private readonly scenes = new Map<string, Promise<FithScene>>()

    private constructor(readonly P: Pixi) {}

    static async load(P: Pixi): Promise<FithArt> {
        users++
        const art = new FithArt(P)
        const sheets = await art.files(SHEETS)
        for (const name of SHEETS) {
            const { source } = sheets[name]!
            for (const [key, f] of Object.entries((atlas as unknown as Record<string, Record<string, Frame>>)[name]!)) {
                art.map.set(key, new P.Texture({
                    source,
                    frame: new P.Rectangle(f[0], f[1], f[2], f[3]),
                    orig: new P.Rectangle(0, 0, f[6], f[7]),
                    trim: new P.Rectangle(f[4], f[5], f[2], f[3])
                }))
            }
        }
        art.paint()
        return art
    }

    private async files(names: readonly string[]): Promise<Record<string, Texture>> {
        for (const name of names) loaded.add(name)
        const got = await this.P.Assets.load(names.map(fithAsset)) as Record<string, Texture>
        return Object.fromEntries(names.map(name => [name, got[fithAsset(name)]!]))
    }

    get(name: string): Texture {
        const texture = this.map.get(name)
        if (!texture) throw new Error(`Fire in the Hole: no texture ${name}`)
        return texture
    }

    scene(place: FithPlace, cut: FithCut): Promise<FithScene> {
        const id = `${place}-${cut}`
        let scene = this.scenes.get(id)
        if (!scene) {
            scene = this.files([id, `${id}-rock`]).then(files => ({ view: files[id]!, rock: this.quarry(files[`${id}-rock`]!, id, cut) }))
            scene.catch(() => this.scenes.delete(id))
            this.scenes.set(id, scene)
        }
        return scene
    }

    /** Cut the closed rock into three rows with a broken top edge, and every row into rubble. */
    private quarry(texture: Texture, id: string, cut: FithCut): RockRow[] {
        const image = texture.source.resource as CanvasImageSource
        const [x0, y0, w, h] = (atlas.rock as Record<string, number[]>)[id]! as [number, number, number, number]
        const size = CUTS[cut]
        const k = size.ppu / 100
        const toX = (px: number) => (px - size.w / 2) / k
        const toY = (px: number) => (px - size.h / 2) / k + size.mid
        const top = toY(y0)
        const lip = 11
        return [3, 4, 5].map((row) => {
            const from = row === 3 ? 0 : (row * CELL_H - lip - top) * k
            const to = row === 5 ? h : Math.min(h, ((row + 1) * CELL_H + lip - top) * k)
            const sw = w
            const sh = to - from
            // A broken line, the same every time for this row.
            const edge: [number, number][] = []
            if (row === 3) edge.push([0, 0], [sw, 0])
            else for (let i = 0; i <= 26; i++) edge.push([i / 26 * sw, (4 + (Math.abs(Math.sin(i * 12.9898 + row * 78.233) * 43758.5453) % 1) * 15) * k])
            const slab = canvas(sw, sh, (c) => {
                c.beginPath()
                c.moveTo(0, sh)
                for (const [x, y] of edge) c.lineTo(x, y)
                c.lineTo(sw, sh)
                c.closePath()
                c.save()
                c.clip()
                c.drawImage(image, 0, from, sw, sh, 0, 0, sw, sh)
                c.restore()
                if (row > 3) {
                    // The lip catches a little light; the slab above throws its shadow on the rest of the line.
                    c.beginPath()
                    edge.forEach(([x, y], i) => (i ? c.lineTo(x, y + 4) : c.moveTo(x, y + 4)))
                    c.strokeStyle = id.startsWith('mine') ? 'rgba(255,190,130,0.16)' : 'rgba(170,200,255,0.15)'
                    c.lineWidth = 6
                    c.stroke()
                    c.beginPath()
                    edge.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
                    c.strokeStyle = 'rgba(20,8,4,0.6)'
                    c.lineWidth = 5
                    c.stroke()
                }
            })
            const pieces: RockRow['pieces'] = []
            const cols = 8
            const rows = 2
            const seed = (i: number, j: number, n: number) => ((i * 73856093 ^ j * 19349663 ^ (n + row) * 83492791) >>> 0) % 1000 / 1000
            const corner = (i: number, j: number): [number, number] => [
                (i + (i % cols ? (seed(i, j, 1) - 0.5) * 0.95 : 0)) / cols * sw,
                (j + (j % rows ? (seed(i, j, 2) - 0.5) * 0.9 : 0)) / rows * sh
            ]
            for (let i = 0; i < cols; i++) {
                for (let j = 0; j < rows; j++) {
                    const pts = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)]
                    const l = Math.min(...pts.map(p => p[0]))
                    const t = Math.min(...pts.map(p => p[1]))
                    const pw = Math.max(...pts.map(p => p[0])) - l
                    const ph = Math.max(...pts.map(p => p[1])) - t
                    const piece = canvas(pw, ph, (c) => {
                        c.beginPath()
                        for (const [x, y] of pts) c.lineTo(x - l, y - t)
                        c.closePath()
                        c.save()
                        c.clip()
                        c.drawImage(slab, -l, -t)
                        c.restore()
                        // Broken faces: dark on the inside of the break, only where there is rock.
                        c.globalCompositeOperation = 'source-atop'
                        c.strokeStyle = 'rgba(22,9,4,0.7)'
                        c.lineWidth = 9
                        c.stroke()
                    })
                    pieces.push({ texture: this.keep(piece), x: (l + pw / 2 - sw / 2) / k, y: (t + ph / 2 - sh / 2) / k })
                }
            }
            return { slab: this.keep(slab), x: toX(x0 + sw / 2), y: toY(y0 + from + sh / 2), pieces }
        })
    }

    private keep(el: HTMLCanvasElement): Texture {
        const texture = this.P.Texture.from(el, true)
        this.own.push(texture)
        return texture
    }

    private paint() {
        const radial = (name: string, stops: [number, string][], size = 128) => this.map.set(name, this.keep(canvas(size, size, (c) => {
            const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
            for (const [at, color] of stops) g.addColorStop(at, color)
            c.fillStyle = g
            c.fillRect(0, 0, size, size)
        })))
        radial('soft', [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.42)'], [1, 'rgba(255,255,255,0)']])
        radial('ring', [[0, 'rgba(255,255,255,0)'], [0.74, 'rgba(255,255,255,0)'], [0.88, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']])
        radial('shade', [[0, 'rgba(8,3,2,0.75)'], [0.55, 'rgba(8,3,2,0.45)'], [1, 'rgba(8,3,2,0)']])
        radial('corner', [[0, 'rgba(6,2,3,0)'], [0.62, 'rgba(6,2,3,0)'], [1, 'rgba(6,2,3,0.82)']], 256)
        // Smoke with some body to it: a heap of soft blobs.
        for (let n = 0; n < 3; n++) {
            this.map.set(`smoke-${n}`, this.keep(canvas(160, 160, (c) => {
                for (let i = 0; i < 26; i++) {
                    const a = rand(0, 6.28)
                    const d = Math.sqrt(Math.random()) * 42
                    const r = rand(16, 36)
                    const x = 80 + Math.cos(a) * d
                    const y = 80 + Math.sin(a) * d
                    const g = c.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r)
                    const v = Math.round(rand(190, 255) - y * 0.35)
                    g.addColorStop(0, `rgba(${v},${v},${v},0.3)`)
                    g.addColorStop(1, `rgba(${v},${v},${v},0)`)
                    c.fillStyle = g
                    c.fillRect(0, 0, 160, 160)
                }
            })))
        }
        this.map.set('spark', this.keep(canvas(96, 96, (c) => {
            c.translate(48, 48)
            const g = c.createRadialGradient(0, 0, 0, 0, 0, 48)
            g.addColorStop(0, 'rgba(255,255,255,1)')
            g.addColorStop(0.3, 'rgba(255,240,200,0.9)')
            g.addColorStop(1, 'rgba(255,220,150,0)')
            c.fillStyle = g
            c.beginPath()
            for (let i = 0; i < 8; i++) {
                const r = i % 2 ? 6 : 46
                c.lineTo(Math.cos(i * Math.PI / 4) * r, Math.sin(i * Math.PI / 4) * r)
            }
            c.fill()
        })))
        this.map.set('streak', this.keep(canvas(64, 10, (c) => {
            const g = c.createLinearGradient(0, 0, 64, 0)
            g.addColorStop(0, 'rgba(255,255,255,0)')
            g.addColorStop(1, 'rgba(255,255,255,1)')
            c.fillStyle = g
            c.beginPath()
            c.ellipse(32, 5, 32, 3.4, 0, 0, 7)
            c.fill()
        })))
        this.map.set('ray', this.keep(canvas(256, 64, (c) => {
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
        })))
    }

    destroy() {
        for (const texture of this.own) texture.destroy(true)
        this.map.clear()
        users--
        // Leaving and coming straight back keeps the files.
        setTimeout(() => {
            if (users) return
            for (const name of loaded) void this.P.Assets.unload(fithAsset(name)).catch(() => {})
            loaded.clear()
        }, 1500)
    }
}

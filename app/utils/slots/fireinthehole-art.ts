// Fire in the Hole's textures: the sheets and caves rendered by art/blender/slots/fireinthehole.py, and what is drawn here:
// eyes, mouths, puffs and sparks. The caves come in a wide and a tall cut; only the one on screen is loaded.
import type { Texture } from 'pixi.js'
import atlas from './fireinthehole-atlas.json'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h, trim x, trim y, full w, full h] in sheet px. */
type Frame = [number, number, number, number, number, number, number, number]
export type FithPlace = 'mine' | 'deep'
export type FithCut = 'wide' | 'tall'

const BASE = '/slots/fireinthehole'
const SHEETS = ['symbols', 'rocks', 'act', 'letters'] as const
export type FithSheet = typeof SHEETS[number]
/** Bump with the art: it breaks the browser cache. */
const VERSION = 4
export const fithAsset = (name: string) => `${BASE}/${name}.webp?v=${VERSION}`

/** Design px: a cell of the shaft. x = 0 is its middle, y = 0 its top edge. */
export const CELL_W = 100
export const CELL_H = 92
export const SHAFT_W = 6 * CELL_W
export const SHAFT_H = 6 * CELL_H
/** The caves: px per 100 design px, the y in their middle and their size. */
export const CUTS = { wide: { ppu: 160, mid: 280, w: 2880, h: 1504 }, tall: { ppu: 160, mid: 300, w: 1440, h: 2240 } } as const
/** The frame round the shaft: design px a px, its middle, how thick its beams are, and where its sill ends. */
export const FRAME = { k: 100 / 190, y: 305, beam: 50, sill: 611 }
/** Design px a px: what stands in a cell, the boulders, Cinder and all that is hers. */
export const SYM_K = 40 * 2.44 / 340
export const ROCK_K = 100 / 230
/** Px a unit of her act. */
export const ACT_PX = 220
/** The logo: its size, and the spots (px from its middle) of the end of the fuse and of whoever sits in the O. */
export const LOGO = { w: 1007, h: 817, fuse: { x: -46, y: -315 }, hole: { x: -80, y: 209 } }

export const GLYPHS = '0123456789.,×+KmMB'
export const GLYPH_ADVANCE = atlas.glyphs as Record<string, number>
/** Half an eye, px of its texture. */
export const EYE_R = 92
/** How far the lids are down, 0 to 1. */
export const LIDS: readonly number[] = [0, 0.2, 0.36, 0.52, 0.7, 1]

export function fithCanvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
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

    private constructor(readonly P: Pixi) {}

    static async load(P: Pixi): Promise<FithArt> {
        users++
        const art = new FithArt(P)
        const files = await art.files([...SHEETS, 'frame'])
        for (const name of SHEETS) {
            const { source } = files[name]!
            for (const [key, f] of Object.entries((atlas as unknown as Record<string, Record<string, Frame>>)[name]!)) {
                art.map.set(key, new P.Texture({
                    source,
                    frame: new P.Rectangle(f[0], f[1], f[2], f[3]),
                    orig: new P.Rectangle(0, 0, f[6], f[7]),
                    trim: new P.Rectangle(f[4], f[5], f[2], f[3])
                }))
            }
        }
        art.map.set('frame', files.frame!)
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

    async scene(place: FithPlace, cut: FithCut): Promise<Texture> {
        const id = `${place}-${cut}`
        return (await this.files([id]))[id]!
    }

    private keep(name: string, el: HTMLCanvasElement) {
        const texture = this.P.Texture.from(el, true)
        texture.source.autoGenerateMipmaps = true
        this.own.push(texture)
        this.map.set(name, texture)
    }

    private paint() {
        const radial = (name: string, stops: [number, string][], size = 128) => this.keep(name, fithCanvas(size, size, (c) => {
            const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
            for (const [at, color] of stops) g.addColorStop(at, color)
            c.fillStyle = g
            c.fillRect(0, 0, size, size)
        }))
        radial('soft', [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.42)'], [1, 'rgba(255,255,255,0)']])
        radial('shade', [[0, 'rgba(24,14,58,0.6)'], [0.6, 'rgba(24,14,58,0.32)'], [1, 'rgba(24,14,58,0)']])
        this.shaft()
        this.eyes()
        this.mouths()

        // A ball of smoke, lit like everything else: from the upper left.
        this.keep('puff', fithCanvas(160, 160, (c) => {
            const g = c.createRadialGradient(58, 50, 6, 80, 80, 76)
            g.addColorStop(0, '#ffffff')
            g.addColorStop(0.55, '#e9e6f6')
            g.addColorStop(1, '#b3acd6')
            c.fillStyle = g
            c.beginPath()
            c.arc(80, 80, 75, 0, 7)
            c.fill()
        }))
        this.keep('spark', fithCanvas(96, 96, (c) => {
            c.translate(48, 48)
            c.fillStyle = '#fff'
            c.beginPath()
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 2
                const b = a + Math.PI / 4
                if (!i) c.moveTo(Math.cos(a) * 46, Math.sin(a) * 46)
                c.quadraticCurveTo(Math.cos(b) * 7, Math.sin(b) * 7, Math.cos(a + Math.PI / 2) * 46, Math.sin(a + Math.PI / 2) * 46)
            }
            c.fill()
        }))
        // Twelve comic spikes, 200 px across.
        this.keep('flash', fithCanvas(220, 220, (c) => {
            c.translate(110, 110)
            c.lineJoin = 'round'
            for (const [k, color, line] of [[1, '#ff8a1a', 8], [0.78, '#ffd42e', 0]] as const) {
                c.beginPath()
                for (let i = 0; i < 24; i++) {
                    const r = (i % 2 ? 74 : i % 4 ? 92 : 102) * k
                    c.lineTo(Math.cos(i * Math.PI / 12) * r, Math.sin(i * Math.PI / 12) * r)
                }
                c.closePath()
                c.fillStyle = c.strokeStyle = color
                c.lineWidth = line
                c.fill()
                if (line) c.stroke()
            }
        }))
        this.keep('ring', fithCanvas(256, 256, (c) => {
            c.strokeStyle = '#fff'
            c.lineWidth = 14
            c.beginPath()
            c.arc(128, 128, 118, 0, 7)
            c.stroke()
        }))
        this.keep('ray', fithCanvas(256, 64, (c) => {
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
        }))
    }

    /** What the gems stand before: warm and bright in the mine, dark in the Glitterdeep so that gold is the light. */
    private shaft() {
        const looks = { mine: ['#fff3d2', '#ffdf9f', 'rgba(255,255,255,0.3)', 'rgba(146,78,24,'], deep: ['#1d4f66', '#12324a', 'rgba(255,255,255,0.035)', 'rgba(3,10,26,'] } as const
        for (const [name, [top, low, line, shadow]] of Object.entries(looks)) {
            this.keep(`shaft-${name}`, fithCanvas(SHAFT_W, SHAFT_H, (c) => {
                const g = c.createLinearGradient(0, 0, 0, SHAFT_H)
                g.addColorStop(0, top)
                g.addColorStop(1, low)
                c.fillStyle = g
                c.fillRect(0, 0, SHAFT_W, SHAFT_H)
                c.fillStyle = line
                for (let col = 1; col < 6; col += 2) c.fillRect(col * CELL_W, 0, CELL_W, SHAFT_H)
                // The frame throws its shadow down and to the right.
                for (const [x, y, w, h] of [[0, 0, SHAFT_W, 26], [0, 0, 20, SHAFT_H]] as const) {
                    const s = w > h ? c.createLinearGradient(0, 0, 0, h) : c.createLinearGradient(0, 0, w, 0)
                    s.addColorStop(0, `${shadow}0.42)`)
                    s.addColorStop(1, `${shadow}0)`)
                    c.fillStyle = s
                    c.fillRect(x, y, w, h)
                }
            }))
        }
    }

    private eyes() {
        const M = 100
        const disc = (c: CanvasRenderingContext2D, r: number) => {
            c.beginPath()
            c.arc(M, M, r, 0, 7)
        }
        const ball = (c: CanvasRenderingContext2D) => {
            const g = c.createRadialGradient(M - 26, M - 30, 10, M, M, EYE_R)
            g.addColorStop(0, '#ffffff')
            g.addColorStop(0.62, '#fbfaff')
            g.addColorStop(1, '#c9c9ea')
            c.fillStyle = g
            disc(c, EYE_R)
            c.fill()
            c.strokeStyle = 'rgba(38,24,82,0.55)'
            c.lineWidth = 6
            disc(c, EYE_R - 3)
            c.stroke()
        }
        const pupil = (c: CanvasRenderingContext2D) => {
            c.fillStyle = '#1b1236'
            disc(c, 50)
            c.fill()
            c.fillStyle = '#fff'
            c.beginPath()
            c.arc(M - 17, M - 19, 16, 0, 7)
            c.arc(M + 18, M + 17, 7, 0, 7)
            c.fill()
        }
        this.keep('eye', fithCanvas(200, 200, ball))
        this.keep('pupil', fithCanvas(200, 200, pupil))
        // For the ones that come off.
        this.keep('googly', fithCanvas(200, 200, (c) => {
            ball(c)
            c.translate(16, 14)
            pupil(c)
        }))
        // Lids are pale and take the colour of whoever wears them.
        LIDS.forEach((shut, i) => this.keep(`lid-${i}`, fithCanvas(200, 200, (c) => {
            if (!shut) return
            const R = EYE_R + 2
            const y = Math.min(0.999, shut * 2 - 1)
            const x = Math.sqrt(1 - y * y)
            const a = Math.atan2(y, x)
            const lip = () => c.quadraticCurveTo(M, M + y * R + 20 * (1 - Math.abs(y)) + 6, M - x * R, M + y * R)
            const g = c.createLinearGradient(M, M - R, M, M + R)
            g.addColorStop(0, '#ffffff')
            g.addColorStop(1, '#d6c8d2')
            c.fillStyle = g
            c.beginPath()
            c.arc(M, M, R, Math.PI - a, a + Math.PI * 2)
            lip()
            c.fill()
            c.strokeStyle = 'rgba(50,20,50,0.55)'
            c.lineWidth = 8
            c.lineCap = 'round'
            c.beginPath()
            if (shut === 1) {
                // Shut: the line lies where the lids meet.
                c.lineWidth = 13
                c.arc(M, M - 6, 62, Math.PI * 0.16, Math.PI * 0.84)
            } else {
                c.moveTo(M + x * R, M + y * R)
                lip()
            }
            c.stroke()
        })))
        this.keep('joy', fithCanvas(200, 200, (c) => {
            c.strokeStyle = '#fff'
            c.lineWidth = 26
            c.lineCap = 'round'
            c.beginPath()
            c.arc(M, M + 34, 62, Math.PI * 1.08, Math.PI * 1.92)
            c.stroke()
        }))
    }

    /** Mouths of a stick of dynamite, 200 × 120 px: pleased with itself, having second thoughts, and too late. */
    private mouths() {
        const ink = '#4d0a1c'
        this.keep('mouth-grin', fithCanvas(200, 120, (c) => {
            c.fillStyle = ink
            c.beginPath()
            c.moveTo(24, 22)
            c.quadraticCurveTo(100, 44, 176, 22)
            c.quadraticCurveTo(166, 106, 100, 108)
            c.quadraticCurveTo(34, 106, 24, 22)
            c.fill()
            c.save()
            c.clip()
            c.fillStyle = '#fff'
            c.fillRect(0, 0, 200, 60)
            c.fillStyle = '#ff7d8c'
            c.beginPath()
            c.ellipse(100, 112, 40, 24, 0, 0, 7)
            c.fill()
            c.restore()
            c.strokeStyle = ink
            c.lineWidth = 9
            c.lineJoin = 'round'
            c.beginPath()
            c.moveTo(24, 22)
            c.quadraticCurveTo(100, 44, 176, 22)
            c.stroke()
        }))
        this.keep('mouth-worry', fithCanvas(200, 120, (c) => {
            c.strokeStyle = ink
            c.lineWidth = 15
            c.lineCap = c.lineJoin = 'round'
            c.beginPath()
            c.moveTo(34, 66)
            for (let i = 0; i < 6; i++) c.quadraticCurveTo(45 + i * 22, i % 2 ? 90 : 38, 56 + i * 22, 64)
            c.stroke()
        }))
        this.keep('mouth-scream', fithCanvas(200, 120, (c) => {
            c.fillStyle = ink
            c.beginPath()
            c.ellipse(100, 60, 46, 55, 0, 0, 7)
            c.fill()
            c.save()
            c.clip()
            c.fillStyle = '#ff7d8c'
            c.beginPath()
            c.ellipse(100, 104, 36, 24, 0, 0, 7)
            c.fill()
            c.restore()
        }))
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

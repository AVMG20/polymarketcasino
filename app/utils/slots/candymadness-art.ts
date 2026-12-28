// Candy Madness' textures: the rendered atlases (art/blender/slots/candymadness.py `pack`) plus a few drawn here (light, juice,
// the board, the numbers on its squares).
import type { Container, Sprite, Texture } from 'pixi.js'
import type { CandySymbol } from '#shared/games/candymadness'
import atlas from './candymadness-atlas.json'

type Pixi = typeof import('pixi.js')
/** [x, y, w, h, trim x, trim y, full w, full h] in atlas px. */
type Frame = [number, number, number, number, number, number, number, number]
/** Gob's two flavours: strawberry by day, blue raspberry on a sugar rush. */
export type GobMood = 'day' | 'rush'

const SHEETS = ['sweets', 'gob-day', 'gob-rush', 'props', 'letters'] as const
export type CandySheet = typeof SHEETS[number]
const SCENES = ['sky-day', 'sky-rush'] as const
/** What only the free spins need. */
const LATE = ['gob-rush', 'sky-rush'] as const
const FIRST = [...SHEETS, ...SCENES].filter(name => !LATE.includes(name as typeof LATE[number]))

export const candyAsset = (name: string) => `/slots/candymadness/${name}.webp?v=${atlas.version}`

/** What a sweet's juice looks like. */
export const CANDY_JUICE: Record<CandySymbol, number> = { grape: 0x9a3df2, blue: 0x2196fb, banana: 0xffbf12, green: 0x2fc437, orange: 0xff8014, red: 0xf52a45, scatter: 0xff4fa3 }

/** A multiplier spot from ×2 up: one slate blue no sweet has, deeper with every doubling. Its colour, how much of it, and its number's. */
const SPOT_STEPS = [[0xaab4de, 0.34], [0xa2addb, 0.44], [0x99a4d7, 0.54], [0x8e9ad2, 0.64], [0x828ecb, 0.74], [0x6c78bf, 0.88], [0x606cb5, 0.92], [0x5661ad, 0.95], [0x4b55a2, 0.97], [0x424b98, 0.97], [0x363e89, 1]] as const
export function candySpot(value: number) {
    const [color, alpha] = SPOT_STEPS[Math.min(SPOT_STEPS.length, Math.max(1, Math.round(Math.log2(value)))) - 1]!
    return { color, alpha }
}

export const CANDY_HOT = [0xff2f86, 0xff7414, 0xffcf1a, 0x2fd11a, 0x1fa8ff, 0x9a3dff]

const frames = atlas as unknown as Record<CandySheet, Record<string, Frame>>

/** Inline CSS that cuts one piece out of its sheet, `size` px on its longest side. */
export function candyCut(sheet: CandySheet, name: string, size: number): Record<string, string> {
    const [x, y, w, h] = frames[sheet][name]!
    const k = size / Math.max(w, h)
    // Sheets are 2048 wide and end just under their lowest piece.
    const height = Math.max(...Object.values(frames[sheet]).map(f => f[1] + f[3])) + 2
    return {
        width: `${w * k}px`,
        height: `${h * k}px`,
        backgroundImage: `url(${candyAsset(sheet)})`,
        backgroundSize: `${2048 * k}px ${height * k}px`,
        backgroundPosition: `${-x * k}px ${-y * k}px`
    }
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    draw(el.getContext('2d')!)
    return el
}

/** Scenes using the atlases: they leave the GPU once nobody does. */
let users = 0

export class CandyArt {
    private readonly map = new Map<string, Texture>()
    private readonly own: Texture[] = []
    private late: Promise<void> | null = null
    private dead = false

    private constructor(readonly P: Pixi) {}

    static async load(P: Pixi): Promise<CandyArt> {
        users++
        const art = new CandyArt(P)
        await art.fetch(FIRST)
        art.paint()
        return art
    }

    /** The sugar rush's own pictures; asking again waits for the same load, or retries one that failed. */
    rush() {
        this.late ??= this.fetch(LATE).catch((error) => {
            this.late = null
            throw error
        })
        return this.late
    }

    private async fetch(names: readonly string[]) {
        const { P } = this
        const got = await P.Assets.load(names.map(candyAsset)) as Record<string, Texture>
        if (this.dead) return
        for (const name of names) {
            const texture = got[candyAsset(name)]!
            if (!(name in frames)) {
                this.map.set(name, texture)
                continue
            }
            for (const [key, f] of Object.entries(frames[name as CandySheet])) {
                this.map.set(key, new P.Texture({
                    source: texture.source,
                    frame: new P.Rectangle(f[0], f[1], f[2], f[3]),
                    orig: new P.Rectangle(0, 0, f[6], f[7]),
                    trim: new P.Rectangle(f[4], f[5], f[2], f[3])
                }))
            }
        }
    }

    get(name: string): Texture {
        const texture = this.map.get(name)
        if (!texture) throw new Error(`Candy Madness: no texture ${name}`)
        return texture
    }

    /** A centred sprite. */
    piece(name: string, parent: Container, scale = 1): Sprite {
        const s = new this.P.Sprite(this.get(name))
        s.anchor.set(0.5)
        s.scale.set(scale)
        parent.addChild(s)
        return s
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
        this.draw('wave', 128, 128, radial([[0, 'rgba(255,255,255,0)'], [0.68, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,0.95)'], [1, 'rgba(255,255,255,0)']]))
        this.draw('shadow', 128, 128, radial([[0, 'rgba(30,2,30,0.75)'], [0.5, 'rgba(30,2,30,0.4)'], [1, 'rgba(30,2,30,0)']]))
        this.draw('spark', 128, 128, (c) => {
            c.translate(64, 64)
            const g = c.createRadialGradient(0, 0, 0, 0, 0, 64)
            g.addColorStop(0, 'rgba(255,255,255,1)')
            g.addColorStop(0.35, 'rgba(255,255,255,0.85)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.beginPath()
            for (let i = 0; i < 4; i++) {
                const a = i * Math.PI / 2
                c.lineTo(Math.cos(a) * 63, Math.sin(a) * 63)
                c.quadraticCurveTo(0, 0, Math.cos(a + Math.PI / 2) * 63, Math.sin(a + Math.PI / 2) * 63)
            }
            c.fill()
        })
        // A splash of juice, seen from the front: arms of different lengths with drops at their ends.
        for (let n = 0; n < 2; n++) {
            this.draw(`splat-${n}`, 192, 192, (c) => {
                c.translate(96, 96)
                c.fillStyle = '#fff'
                c.beginPath()
                c.arc(0, 0, 34, 0, 7)
                c.fill()
                for (let i = 0; i < 11; i++) {
                    const a = i / 11 * Math.PI * 2 + (n ? 0.3 : 0)
                    const far = 46 + (i * (n ? 29 : 37)) % 40
                    const w = 8 + (i * 5) % 7
                    c.save()
                    c.rotate(a)
                    c.beginPath()
                    c.moveTo(20, -14)
                    c.quadraticCurveTo(far * 0.7, -2, far, -w / 2)
                    c.arc(far, 0, w / 2, -Math.PI / 2, Math.PI / 2)
                    c.quadraticCurveTo(far * 0.7, 2, 20, 14)
                    c.fill()
                    c.beginPath()
                    c.arc(far + w + 5, 0, w * 0.32, 0, 7)
                    c.fill()
                    c.restore()
                }
                c.globalCompositeOperation = 'source-atop'
                c.fillStyle = 'rgba(0,0,0,0.12)'
                c.beginPath()
                c.arc(10, 12, 60, 0, 7)
                c.arc(-4, -6, 52, 0, 7, true)
                c.fill('evenodd')
            })
        }
        this.draw('grain', 16, 16, (c) => {
            c.fillStyle = '#fff'
            c.fillRect(2, 2, 12, 12)
            c.fillStyle = 'rgba(180,200,230,0.5)'
            c.fillRect(9, 2, 5, 12)
        })
        this.draw('sprinkle', 40, 14, (c) => {
            c.fillStyle = '#fff'
            c.beginPath()
            c.roundRect(1, 1, 38, 12, 6)
            c.fill()
            c.fillStyle = 'rgba(0,0,0,0.14)'
            c.beginPath()
            c.roundRect(1, 7, 38, 6, 3)
            c.fill()
        })
        this.draw('streak', 32, 256, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 256)
            g.addColorStop(0, 'rgba(255,255,255,0)')
            g.addColorStop(0.8, 'rgba(255,255,255,0.7)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.fillRect(6, 0, 20, 256)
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
        // What the sweets lie on: a pale pane the sky shines through.
        const pane = (name: string, stops: string[]) => this.draw(name, 4, 256, (c) => {
            const g = c.createLinearGradient(0, 0, 0, 256)
            stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color))
            c.fillStyle = g
            c.fillRect(0, 0, 4, 256)
        })
        pane('pane-day', ['rgba(226,241,253,0.9)', 'rgba(241,247,254,0.9)', 'rgba(255,241,248,0.9)'])
        pane('pane-rush', ['rgba(222,218,250,0.92)', 'rgba(240,226,250,0.92)', 'rgba(255,232,232,0.92)'])
        this.draw('square', 236, 200, (c) => {
            c.fillStyle = '#fff'
            c.beginPath()
            c.roundRect(6, 6, 224, 188, 40)
            c.fill()
        })
        for (let step = 1; step <= 11; step++) {
            this.draw(`tag-${2 ** step}`, 220, 72, (c) => {
                c.font = '58px "Bagel Fat One", system-ui, sans-serif'
                c.textAlign = 'center'
                c.textBaseline = 'middle'
                c.fillStyle = step > 5 ? '#ffffff' : '#4a5296'
                c.fillText(`×${2 ** step}`, 110, 40)
            })
        }
    }

    destroy() {
        this.dead = true
        for (const texture of this.own) texture.destroy(true)
        this.map.clear()
        users--
        // Leaving and coming straight back keeps them.
        setTimeout(() => {
            if (!users) for (const name of [...SHEETS, ...SCENES]) if (this.P.Assets.cache.has(candyAsset(name))) void this.P.Assets.unload(candyAsset(name)).catch(() => {})
        }, 1500)
    }
}

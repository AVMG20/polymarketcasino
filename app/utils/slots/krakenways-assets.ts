// Loads the rendered art, cuts the sheets and paints the few textures that
// are cheaper to draw than to ship (plates, blurs, glows, beams).
import { Assets, Rectangle, Texture } from 'pixi.js'
import { KW_SYMBOLS } from '#shared/slots/krakenways'
import glyphMetrics from './krakenways-glyphs.json'

const BASE = '/slots/krakenways'
/** Symbol sheets are 4 × 4 frames. */
const FRAMES = 16
export const KW_INK_SYMBOL = KW_SYMBOLS.length

const SHEETS = [...KW_SYMBOLS, 'ink'] as const
export const KW_SCENES = ['wreck', 'drop', 'midnight', 'abyss', 'trench'] as const
export type KwScene = typeof KW_SCENES[number]
export const KW_TITLES = ['big', 'mega', 'titanic', 'kraken', 'max', 'deep', 'twilight', 'midnight', 'abyss', 'trench', 'slam', 'ink', 'grab'] as const
export type KwTitle = typeof KW_TITLES[number]

export const kwArt = (name: string) => `${BASE}/${name}.webp`

export interface KwGlyph { texture: Texture, w: number, adv: number }

export interface KwTextures {
    /** Animation frames per symbol; the extra one at KW_INK_SYMBOL is the inked mystery. */
    symbols: Texture[][]
    /** The same art smeared down (main reels) and along (top reel). */
    blurY: Texture[]
    blurX: Texture[]
    glyphs: Record<string, KwGlyph>
    glyphHeight: number
    frame: Record<'wide' | 'tall', { base: Texture, glow: Texture }>
    tentacle: Texture
    kraken: Texture
    lids: Texture[]
    eye: Texture
    logo: Texture
    sign: Texture
    chain: Texture
    bubble: Texture
    plates: Record<'low' | 'high' | 'wild' | 'scatter' | 'ink' | 'hot', Texture>
    glow: Texture
    beam: Texture
    shard: Texture
    smoke: Texture
    /** Solid at the top, gone at the bottom. */
    fade: Texture
}

async function load(name: string, mipmaps = false): Promise<Texture> {
    const texture = await Assets.load<Texture>({ src: kwArt(name), data: { autoGenerateMipmaps: mipmaps } })
    return texture
}

const titles = new Map<string, Promise<Texture>>()
export function loadKwTitle(name: KwTitle): Promise<Texture> {
    let p = titles.get(name)
    if (!p) titles.set(name, p = load(`title-${name}`, true))
    return p
}

export function loadKwScene(name: KwScene): Promise<{ base: Texture, lit: Texture }> {
    return Promise.all([load(`bg-${name}`), load(`bg-${name}-lit`)]).then(([base, lit]) => ({ base: base!, lit: lit! }))
}

function cut(sheet: Texture, cols: number, count: number): Texture[] {
    const rows = Math.ceil(count / cols)
    const w = sheet.width / cols
    const h = sheet.height / rows
    return Array.from({ length: count }, (_, i) => new Texture({
        source: sheet.source,
        frame: new Rectangle((i % cols) * w, Math.floor(i / cols) * h, w, h)
    }))
}

function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    draw(el.getContext('2d')!)
    const texture = Texture.from(el)
    texture.source.autoGenerateMipmaps = true
    return texture
}

/** The first frame of a sheet averaged over a stretch of travel. */
function smear(sheet: Texture, along: 'x' | 'y'): Texture {
    const size = sheet.width / 4
    const out = 160
    return canvas(out, out, (ctx) => {
        const steps = 15
        for (let i = 0; i < steps; i++) {
            const d = (i / (steps - 1) - 0.5) * out * 0.42
            ctx.globalAlpha = 1 / (i + 1)
            ctx.drawImage(sheet.source.resource as CanvasImageSource, 0, 0, size, size, along === 'x' ? d + 12 : 12, along === 'y' ? d + 12 : 12, out - 24, out - 24)
        }
    })
}

/** A pane the symbol stands on: 9-sliced, so it stays crisp from two high to seven. */
function plate(top: string, bottom: string, rim: string, shine: number, inner?: string): Texture {
    return canvas(120, 120, (ctx) => {
        const r = 20
        const box = (inset: number, radius: number) => {
            ctx.beginPath()
            ctx.roundRect(inset, inset, 120 - inset * 2, 120 - inset * 2, radius)
        }
        const g = ctx.createLinearGradient(0, 0, 0, 120)
        g.addColorStop(0, top)
        g.addColorStop(1, bottom)
        ctx.fillStyle = g
        box(3, r)
        ctx.fill()
        if (inner) {
            const q = ctx.createRadialGradient(60, 60, 4, 60, 60, 62)
            q.addColorStop(0, inner)
            q.addColorStop(1, 'transparent')
            ctx.fillStyle = q
            ctx.fill()
        }
        ctx.lineWidth = 3
        ctx.strokeStyle = rim
        box(4, r - 1)
        ctx.stroke()
        const s = ctx.createLinearGradient(0, 0, 0, 40)
        s.addColorStop(0, `rgba(255,255,255,${shine})`)
        s.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.strokeStyle = s
        ctx.lineWidth = 2
        box(7, r - 4)
        ctx.stroke()
    })
}

function radial(size: number, stops: [number, string][]): Texture {
    return canvas(size, size, (ctx) => {
        const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
        for (const [at, color] of stops) g.addColorStop(at, color)
        ctx.fillStyle = g
        ctx.fillRect(0, 0, size, size)
    })
}

export async function loadKwTextures(onProgress: (done: number) => void): Promise<KwTextures> {
    let done = 0
    const jobs = SHEETS.length + 10
    const step = <T>(p: Promise<T>) => p.then((v) => {
        onProgress(++done / jobs)
        return v
    })
    const [sheets, glyphs, wide, wideGlow, tall, tallGlow, tentacle, kraken, lids, eye, small] = await Promise.all([
        Promise.all(SHEETS.map(name => step(load(`sym-${name}`, true)))),
        step(load('glyphs', true)),
        step(load('frame-wide', true)), step(load('frame-wide-glow', true)),
        step(load('frame-tall', true)), step(load('frame-tall-glow', true)),
        step(load('tentacle', true)), step(load('kraken', true)), step(load('kraken-lids')), step(load('kraken-eye', true)),
        step(Promise.all([load('logo', true), load('chain', true), load('bubble', true), load('btn-plate', true)]))
    ])
    const symbols = sheets.map(sheet => cut(sheet, 4, FRAMES))
    const cells: Record<string, KwGlyph> = {}
    for (const [ch, m] of Object.entries(glyphMetrics.glyphs)) {
        cells[ch] = { texture: new Texture({ source: glyphs.source, frame: new Rectangle(m.x, 0, m.w, glyphMetrics.height) }), w: m.w, adv: m.adv }
    }
    return {
        symbols,
        blurY: sheets.map(sheet => smear(sheet, 'y')),
        blurX: sheets.map(sheet => smear(sheet, 'x')),
        glyphs: cells,
        glyphHeight: glyphMetrics.height,
        frame: { wide: { base: wide, glow: wideGlow }, tall: { base: tall, glow: tallGlow } },
        tentacle, kraken, eye,
        lids: cut(lids, 2, 6),
        logo: small[0]!, chain: small[1]!, bubble: small[2]!, sign: small[3]!,
        plates: {
            low: plate('rgba(20,66,80,.50)', 'rgba(6,26,36,.62)', 'rgba(94,190,200,.20)', 0.2),
            high: plate('rgba(74,52,30,.66)', 'rgba(22,16,18,.74)', 'rgba(255,190,104,.55)', 0.4, 'rgba(255,176,84,.20)'),
            wild: plate('rgba(110,26,74,.86)', 'rgba(38,8,34,.9)', 'rgba(255,140,110,.85)', 0.5, 'rgba(255,120,70,.35)'),
            scatter: plate('rgba(255,196,84,.95)', 'rgba(176,26,18,.95)', 'rgba(255,240,190,1)', 0.8, 'rgba(255,236,150,.75)'),
            ink: plate('rgba(26,16,54,.95)', 'rgba(6,3,16,.97)', 'rgba(140,90,240,.6)', 0.25, 'rgba(110,60,220,.3)'),
            hot: plate('rgba(255,150,40,.96)', 'rgba(168,28,10,.96)', 'rgba(255,232,170,1)', 0.95, 'rgba(255,214,110,.75)')
        },
        glow: radial(128, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [0.6, 'rgba(255,255,255,.12)'], [1, 'rgba(255,255,255,0)']]),
        smoke: radial(128, [[0, 'rgba(255,255,255,.5)'], [0.5, 'rgba(255,255,255,.22)'], [1, 'rgba(255,255,255,0)']]),
        fade: canvas(4, 256, (ctx) => {
            const g = ctx.createLinearGradient(0, 0, 0, 256)
            g.addColorStop(0, 'rgba(255,255,255,1)')
            g.addColorStop(0.35, 'rgba(255,255,255,.7)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            ctx.fillStyle = g
            ctx.fillRect(0, 0, 4, 256)
        }),
        beam: canvas(512, 256, (ctx) => {
            // A cone of light: bright at the lamp, feathered at the sides, gone at the far end.
            const img = ctx.createImageData(512, 256)
            for (let x = 0; x < 512; x++) {
                const f = x / 511
                const half = 16 + f * 108
                const fall = (1 - f) ** 1.5
                for (let y = 0; y < 256; y++) {
                    const d = Math.abs(y - 128) / half
                    const v = d >= 1 ? 0 : (1 - d * d) ** 1.6 * fall
                    const i = (y * 512 + x) * 4
                    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
                    img.data[i + 3] = v * 235
                }
            }
            ctx.putImageData(img, 0, 0)
        }),
        shard: canvas(48, 48, (ctx) => {
            const g = ctx.createLinearGradient(6, 4, 40, 44)
            g.addColorStop(0, '#ffffff')
            g.addColorStop(0.5, '#cfd8e0')
            g.addColorStop(1, '#6e7a86')
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.moveTo(8, 6)
            ctx.lineTo(40, 14)
            ctx.lineTo(34, 42)
            ctx.lineTo(12, 34)
            ctx.fill()
        })
    }
}

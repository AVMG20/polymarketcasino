// The inked look of the two Trash Panda slots: sheets and scenes drawn by art/ink (`bun art/ink/build.ts`), as Pixi textures
// with a few glows painted here, and as CSS for the menus.
import type { Container, Sprite, Text, Texture } from 'pixi.js'
import atlas from './ink-atlas.json'

type Pixi = typeof import('pixi.js')
export type InkGame = 'stickypaws' | 'trashpanda'
export type InkCut = 'wide' | 'tall'
/** [x, y, w, h] on the sheet, px per unit, and where the drawing's 0 0 is, in units from the corner. */
export type InkPiece = [number, number, number, number, number, number, number]

/** Bump with the art: it breaks the browser cache. */
const VERSION = 5
const SHEETS = ['symbols', 'raccoon', 'letters', 'frame'] as const
export type InkSheet = typeof SHEETS[number]
export const INK = 0x1c1420
export const INK_FONT = 'Lilita One'
/** A scene's size, and the height of its horizon. */
export const INK_SCENES = { wide: { w: 2400, h: 1200, eye: 560 }, tall: { w: 1100, h: 1900, eye: 640 } } as const

export const inkAsset = (game: InkGame, name: string) => `/slots/${game}/${name}.webp?v=${VERSION}`
const sheetOf = (game: InkGame, sheet: InkSheet) => (atlas as unknown as Record<string, Record<string, InkPiece>>)[`${game}/${sheet}`]!
export const inkPiece = (game: InkGame, sheet: InkSheet, name: string) => sheetOf(game, sheet)[name]

/** A piece as a background picture in a box of `size`, in px or any CSS length. */
export function inkCss(game: InkGame, sheet: InkSheet, name: string, size: number | string) {
    const piece = inkPiece(game, sheet, name)!
    const [x, y, w, h] = piece
    const k = 1 / Math.max(w, h)
    const css = (v: number) => (typeof size === 'number' ? `${v * k * size}px` : `calc(${v * k} * ${size})`)
    const all = Object.values(sheetOf(game, sheet))
    const wide = Math.max(...all.map(p => p[0] + p[2])) + 2
    return {
        width: css(w),
        height: css(h),
        backgroundImage: `url(${inkAsset(game, sheet)})`,
        backgroundPosition: `${css(-x)} ${css(-y)}`,
        backgroundSize: `${css(wide)} auto`,
        backgroundRepeat: 'no-repeat'
    }
}

/** Players of a game on screen: its files leave the GPU once there are none. */
const users: Record<InkGame, number> = { stickypaws: 0, trashpanda: 0 }
const loaded: Record<InkGame, Set<string>> = { stickypaws: new Set(), trashpanda: new Set() }

export class InkArt {
    private readonly map = new Map<string, Texture>()
    private readonly own: Texture[] = []

    private constructor(readonly P: Pixi, readonly game: InkGame) {}

    static async load(P: Pixi, game: InkGame): Promise<InkArt> {
        users[game]++
        const art = new InkArt(P, game)
        const files = await Promise.all(SHEETS.map(sheet => art.file(sheet)))
        SHEETS.forEach((sheet, i) => {
            for (const [name, f] of Object.entries(sheetOf(game, sheet))) art.map.set(name, new P.Texture({ source: files[i]!.source, frame: new P.Rectangle(f[0], f[1], f[2], f[3]) }))
        })
        art.paint()
        return art
    }

    private async file(name: string): Promise<Texture> {
        loaded[this.game].add(name)
        const texture = await this.P.Assets.load<Texture>(inkAsset(this.game, name))
        texture.source.autoGenerateMipmaps = true
        texture.source.updateMipmaps()
        return texture
    }

    scene(name: string, cut: InkCut) {
        return this.file(`${name}-${cut}`)
    }

    get(name: string): Texture {
        const texture = this.map.get(name)
        if (!texture) throw new Error(`${this.game}: no texture ${name}`)
        return texture
    }

    /** A sprite in the drawing's own units, its 0 0 on the drawing's 0 0. */
    piece(sheet: InkSheet, name: string, parent?: Container): Sprite {
        const [, , w, h, k, ox, oy] = inkPiece(this.game, sheet, name)!
        const s = new this.P.Sprite(this.get(name))
        s.anchor.set(ox * k / w, oy * k / h)
        s.scale.set(1 / k)
        parent?.addChild(s)
        return s
    }

    /** Numbers and words in the game's own lettering. */
    text(text: string, size: number, fill = 0xffffff, pen = 0.2, parent?: Container): Text {
        // Drawn at twice the size: the stage scales up on big screens.
        const t = new this.P.Text({ text, style: { fontFamily: INK_FONT, fontSize: size, fill, stroke: { color: INK, width: size * pen, join: 'round' }, padding: Math.ceil(size * 0.2) }, resolution: 2 })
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
        this.map.set(name, texture)
    }

    private paint() {
        this.keep('soft', 128, 128, (c) => {
            const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
            g.addColorStop(0, 'rgba(255,255,255,1)')
            g.addColorStop(0.35, 'rgba(255,255,255,0.42)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            c.fillStyle = g
            c.fillRect(0, 0, 128, 128)
        })
        this.keep('dot', 32, 32, (c) => {
            c.fillStyle = '#fff'
            c.arc(16, 16, 14, 0, 7)
            c.fill()
        })
        this.keep('beam', 256, 256, (c) => {
            const g = c.createLinearGradient(0, 0, 256, 0)
            g.addColorStop(0, 'rgba(255,255,255,0.95)')
            g.addColorStop(1, 'rgba(255,255,255,0.12)')
            c.fillStyle = g
            c.beginPath()
            c.moveTo(0, 116)
            c.lineTo(256, 0)
            c.lineTo(256, 256)
            c.lineTo(0, 140)
            c.fill()
        })
    }

    destroy() {
        for (const texture of this.own) texture.destroy(true)
        this.map.clear()
        const { game } = this
        users[game]--
        // Leaving and coming straight back keeps the files.
        setTimeout(() => {
            if (users[game]) return
            for (const name of loaded[game]) void this.P.Assets.unload(inkAsset(game, name)).catch(() => {})
            loaded[game].clear()
        }, 1500)
    }
}

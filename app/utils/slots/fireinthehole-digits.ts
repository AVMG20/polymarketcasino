// Numbers in the game's own cast letters, centred on their origin. One px is 1/140 of a digit's box.
import type { Container, Sprite } from 'pixi.js'
import { GLYPH_ADVANCE, GLYPHS, type FithArt } from './fireinthehole-art'

const EM = 140
/** The pictures are 1.1 em of 250 px wide. */
const K = EM / 250

export class FithDigits {
    readonly view: Container
    private readonly glyphs: Sprite[] = []
    private text = ''
    /** Unscaled width of the current text. */
    width = 1
    /** Unscaled height of a digit. */
    static readonly HEIGHT = 100

    constructor(private readonly art: FithArt) {
        this.view = new art.P.Container()
    }

    set tint(value: number) {
        this.view.tint = value
    }

    set(text: string) {
        if (text === this.text) return
        this.text = text
        const chars = [...text].filter(c => GLYPHS.includes(c))
        let x = 0
        chars.forEach((c, i) => {
            let s = this.glyphs[i]
            if (!s) {
                s = new this.art.P.Sprite()
                s.anchor.set(0.5)
                s.scale.set(K)
                this.glyphs.push(s)
                this.view.addChild(s)
            }
            s.texture = this.art.get(`glyph-${GLYPHS.indexOf(c)}`)
            s.visible = true
            const w = GLYPH_ADVANCE[c]! * EM
            s.x = x + w / 2
            x += w
        })
        this.glyphs.forEach((s, i) => {
            if (i >= chars.length) s.visible = false
            else s.x -= x / 2
        })
        this.width = Math.max(1, x)
    }

    /** Scale to `height` px, but never wider than `max`. */
    fit(height: number, max: number) {
        const scale = Math.min(height / FithDigits.HEIGHT, max / this.width)
        this.view.scale.set(scale)
        return scale
    }

    destroy() {
        this.view.destroy({ children: true })
    }
}

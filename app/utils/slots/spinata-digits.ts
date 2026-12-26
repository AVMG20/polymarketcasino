// Numbers in cut card, centred on their own origin.
import type { Container, Sprite } from 'pixi.js'
import type { SpinataArt } from './spinata-art'

const GLYPHS: Record<string, string> = { '.': 'dot', ',': 'comma', 'K': 'k', 'k': 'k', 'm': 'm', 'M': 'm', 'B': 'b', '×': 'x', '+': 'plus' }

export class DigitLine {
    readonly view: Container
    private readonly glyphs: Sprite[] = []
    private text = ''
    /** Unscaled width of the current text. */
    width = 1

    constructor(private readonly art: SpinataArt) {
        this.view = new art.P.Container()
    }

    set(text: string) {
        if (text === this.text) return
        this.text = text
        const chars = [...text].filter(c => /\d/.test(c) || GLYPHS[c])
        let x = 0
        chars.forEach((c, i) => {
            let s = this.glyphs[i]
            if (!s) {
                s = new this.art.P.Sprite()
                s.anchor.set(0, 0.5)
                this.glyphs.push(s)
                this.view.addChild(s)
            }
            s.texture = this.art.get(`digit-${GLYPHS[c] ?? c}`)
            s.visible = true
            const { trim } = s.texture
            s.x = x - trim!.x
            x += trim!.width - 9
        })
        this.glyphs.forEach((s, i) => {
            if (i >= chars.length) s.visible = false
            else s.x -= x / 2
        })
        this.width = Math.max(1, x)
    }
}

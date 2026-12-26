// Piggy Riot's big moments over the whole scene: slammed titles, the enamel number line and
// the big win (vault open, a fountain of coins, dancing pigs).
import type { Container, Sprite } from 'pixi.js'
import { backOut, easeIn, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import type { PigStage } from './piggyriot-stage'

const GLYPHS: Record<string, string> = { '.': 'dot', ',': 'comma', 'K': 'k', 'k': 'k', 'm': 'm', 'M': 'm', 'B': 'b', '×': 'x', 'x': 'x', '+': 'plus' }

/** A number in rendered enamel digits, centred on its own origin. */
export class DigitLine {
    readonly view: Container
    private readonly glyphs: Sprite[] = []
    private text = ''
    /** Unscaled width of the current text. */
    width = 0

    constructor(private readonly stage: PigStage) {
        this.view = new stage.P.Container()
    }

    set(text: string) {
        if (text === this.text) return
        this.text = text
        const chars = [...text].filter(c => /\d/.test(c) || GLYPHS[c])
        let x = 0
        chars.forEach((c, i) => {
            let s = this.glyphs[i]
            if (!s) {
                s = new this.stage.P.Sprite()
                s.anchor.set(0, 0.5)
                this.glyphs.push(s)
                this.view.addChild(s)
            }
            s.texture = this.stage.art.get(`digit-${GLYPHS[c] ?? c}`)
            s.visible = true
            const pad = s.texture.trim!.x
            s.x = x - pad
            x += s.texture.trim!.width - 7
        })
        this.glyphs.forEach((s, i) => {
            if (i >= chars.length) s.visible = false
        })
        for (const s of this.glyphs) s.x -= x / 2
        this.width = x
    }
}

function rays(stage: PigStage, tint: number, count = 14) {
    const view = new stage.P.Container()
    for (let i = 0; i < count; i++) {
        const s = new stage.P.Sprite(stage.art.get('ray'))
        s.anchor.set(0, 0.5)
        s.rotation = i / count * Math.PI * 2
        s.scale.set(4.6, i % 2 ? 2.4 : 1.5)
        s.tint = tint
        s.blendMode = 'add'
        s.alpha = i % 2 ? 0.34 : 0.2
        view.addChild(s)
    }
    return view
}

/** Slam a lettered title over the scene. */
export async function showTitle(stage: PigStage, name: string, options: { tint?: number, hold?: number, sound?: 'title' | 'encore' | 'jackpot', size?: number, y?: number } = {}) {
    const { P, art, clock } = stage
    const view = new P.Container()
    const back = rays(stage, options.tint ?? 0xffd890)
    const s = new P.Sprite(art.get(`t-${name}`))
    s.anchor.set(0.5)
    view.addChild(back, s)
    stage.over.addChild(view)
    view.position.set(stage.width / 2, stage.height * (options.y ?? 0.4))
    const wide = Math.min(stage.width * 0.94, 900 * Math.max(0.7, stage.scale)) * (options.size ?? 1)
    const size = Math.min(wide / s.texture.orig.width, stage.height * 0.36 / s.texture.orig.height)
    stage.hooks.sound(options.sound ?? 'title')
    back.scale.set(0)
    void clock.tween(6000, k => (back.rotation = k * 1.6), linear, 0, back)
    void clock.tween(500, k => back.scale.set(k * Math.max(0.9, stage.width / 1300)), easeOut, 90)
    await clock.tween(210, (k) => {
        s.scale.set(size * lerp(3.4, 1, k))
        s.alpha = Math.min(1, k * 2)
        s.rotation = lerp(-0.18, -0.03, k)
    }, easeIn)
    stage.jolt(0.95)
    void stage.blink(0.4, 220, 0xfff0d0)
    stage.fxTop.spray({ texture: art.get('spark'), count: 26, x: view.x, y: view.y, spread: wide * 0.3, speed: [160, 640], scale: [0.15, 0.5], life: [0.4, 1], drag: 2, add: true, tint: 0xffe6a8 })
    void clock.tween(620, k => s.scale.set(size * lerp(1.12, 1, k), size * lerp(0.88, 1, k)), elastic(2.2, 5))
    await clock.wait(options.hold ?? 900)
    await clock.tween(240, (k) => {
        view.y = stage.height * (options.y ?? 0.4) - k * 90
        view.alpha = 1 - k
        s.scale.set(size * (1 + k * 0.25))
    }, easeIn)
    clock.cancel(back)
    view.destroy({ children: true })
}

/** From × bet, the lettering of each step up. */
export const PIG_TIERS = [
    { key: 'big', at: 15 },
    { key: 'mega', at: 40 },
    { key: 'epic', at: 120 },
    { key: 'max', at: 1000 }
] as const

export const isBigWin = (multiple: number) => multiple >= PIG_TIERS[0].at

export class PigShow {
    private taps = 0
    private open = false

    constructor(private readonly stage: PigStage) {}

    get running() {
        return this.open
    }

    /** A tap: first it finishes the count, then it closes the show. */
    tap() {
        this.taps++
    }

    /**
     * Count a win up under its tier (or "Total win" below the first one). `format` writes the
     * amount, `auto` closes it by itself sooner.
     */
    async celebrate(amount: number, multiple: number, format: (value: number) => string, auto: boolean) {
        const { stage } = this
        const { P, art, clock } = stage
        this.open = true
        this.taps = 0
        const final = PIG_TIERS.filter(t => multiple >= t.at).length - 1
        const view = new P.Container()
        const back = rays(stage, 0xffcf70, 18)
        const word = new P.Sprite(art.get('t-total'))
        word.anchor.set(0.5)
        const digits = new DigitLine(stage)
        view.addChild(back, word, digits.view)
        stage.over.addChild(view)
        const place = () => view.position.set(stage.width / 2, stage.height * 0.42)
        place()
        back.alpha = 0
        const wide = Math.min(stage.width * 0.92, 860 * Math.max(0.72, stage.scale))
        void stage.darken(final >= 0 ? 0.5 : 0.45, 350)
        if (final >= 0) {
            stage.openVault(1)
            stage.dance(1)
        }
        let tier = -2
        const step = (next: number) => {
            tier = next
            const name = next < 0 ? 'total' : PIG_TIERS[next]!.key
            word.texture = art.get(`t-${name}`)
            const size = Math.min(wide / word.texture.orig.width, stage.height * 0.27 / word.texture.orig.height) * (next < 0 ? 0.72 : 0.84 + next * 0.05)
            void clock.tween(520, k => word.scale.set(size * lerp(1.9, 1, k)), backOut(1.6), 0, word)
            word.y = -word.texture.orig.height * size * 0.42
            digits.view.y = stage.height * 0.115
            if (next >= 0) {
                stage.hooks.sound('tier', next)
                stage.jolt(0.6 + next * 0.2)
                void stage.blink(0.35, 260, 0xfff0c8)
                stage.fxTop.spray({ texture: art.get('spark'), count: 30, x: view.x, y: view.y, spread: wide * 0.4, speed: [200, 800], scale: [0.2, 0.6], life: [0.5, 1.2], drag: 1.8, add: true })
            } else stage.hooks.sound('end')
        }
        const ms = final < 0 ? 1100 : 2300 + final * 1700
        let coins = 0
        let tick = 0
        const fountain = (k: number) => {
            if (final < 0) return
            coins += 1
            if (coins % (stage.quiet ? 14 : 4 - Math.min(2, final)) === 0) {
                stage.fxMid.spray({ texture: art.get('money'), count: 2 + final, x: stage.width / 2 + rand(-1, 1) * stage.width * 0.1, y: stage.height * 0.5, speed: [stage.height * 0.9, stage.height * 1.55], angle: [-2.35, -0.79], scale: [0.09, 0.24 * Math.max(0.7, stage.scale)], gravity: stage.height * 1.9, flip: true, spin: 4, life: [1.5, 2.4] })
            }
            back.alpha = Math.min(1, k * 4)
        }
        const show = (value: number) => {
            digits.set(format(value))
            const base = Math.min(wide / Math.max(260, digits.width), stage.height * 0.17 / 152)
            digits.view.scale.set(base * (1 + 0.045 * Math.abs(Math.sin(tick * 0.8))))
        }
        step(final < 0 ? -1 : 0)
        const count = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            if (this.open) clock.cancel(count)
        })()
        await clock.tween(ms, (k) => {
            const eased = final < 0 ? easeOut(k) : k ** 1.5
            const value = amount * eased
            const now = PIG_TIERS.filter(t => multiple * eased >= t.at).length - 1
            if (final >= 0 && now > tier) step(now)
            if (++tick % 4 === 0) stage.hooks.sound('tick', Math.floor(k * 7))
            back.rotation += 0.006
            fountain(k)
            show(value)
        }, linear, 0, count)
        if (final >= 0 && tier < final) step(final)
        tick = 0
        show(amount)
        stage.hooks.sound(final >= 1 ? 'winBig' : 'end')
        const before = this.taps
        await clock.tween(auto || final < 0 ? 1300 : 3200, (k) => {
            back.rotation += 0.006
            fountain(1)
            digits.view.rotation = Math.sin(k * 14) * 0.012
            if (this.taps > before) clock.cancel(view)
        }, linear, 0, view)
        await clock.tween(260, (k) => {
            view.alpha = 1 - k
            view.scale.set(1 + k * 0.12)
        }, easeIn)
        this.open = false
        view.destroy({ children: true })
        void stage.darken(0, 300)
        stage.openVault(0)
        stage.dance(0)
    }
}

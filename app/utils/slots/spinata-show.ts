// Spiñata's big moments over the whole scene: titles in cut card, the count-up, the stick on
// the reels' piñatas, and the finale, where the player does the whacking.
import type { Container } from 'pixi.js'
import { SPN_MAX_WIN_MULT } from '#shared/slots/spinata'
import { backOut, easeIn, easeOut, elastic, lerp, linear } from './spinata-clock'
import { DigitLine } from './spinata-digits'
import type { SpinataStage } from './spinata-stage'

/** From × bet, the lettering of each step up. */
export const SPINATA_TIERS = [
    { key: 'big', at: 15 },
    { key: 'mega', at: 40 },
    { key: 'insane', at: 100 },
    { key: 'max', at: SPN_MAX_WIN_MULT }
] as const

export const isBigWin = (multiple: number) => multiple >= SPINATA_TIERS[0].at

type Format = (value: number) => string

export class SpinataShow {
    private taps = 0
    private open = false

    constructor(private readonly stage: SpinataStage) {}

    /** A show that listens to taps itself is on. */
    get running() {
        return this.open
    }

    tap() {
        this.taps++
    }

    private rays(tint: number, count: number) {
        const { art } = this.stage
        const view = new art.P.Container()
        for (let i = 0; i < count; i++) {
            const s = new art.P.Sprite(art.get('ray'))
            s.anchor.set(0, 0.5)
            s.rotation = i / count * Math.PI * 2
            s.scale.set(4.4, i % 2 ? 2.4 : 1.4)
            s.tint = tint
            s.blendMode = 'add'
            s.alpha = i % 2 ? 0.26 : 0.15
            view.addChild(s)
        }
        return view
    }

    /** Drop a title in, let it bounce, throw it out. */
    async title(name: string, options: { hold?: number, y?: number, size?: number } = {}) {
        const { stage } = this
        const { art, clock } = stage
        const view = new art.P.Container()
        const s = new art.P.Sprite(art.get(`t-${name}`))
        s.anchor.set(0.5)
        view.addChild(s)
        stage.over.addChild(view)
        const y = stage.height * (options.y ?? 0.36)
        const wide = Math.min(stage.width * 0.94, 820) * (options.size ?? 1)
        const size = Math.min(wide / s.texture.orig.width, stage.height * 0.34 / s.texture.orig.height)
        view.position.set(stage.width / 2, y)
        stage.hooks.sound('title')
        await clock.tween(240, (k) => {
            s.scale.set(size * lerp(2.6, 1, k))
            s.alpha = Math.min(1, k * 2)
            s.rotation = lerp(0.16, -0.025, k)
        }, easeIn)
        stage.jolt(0.7)
        stage.confetti(view.x, view.y, 40, 1.2)
        void clock.tween(620, k => s.scale.set(size * lerp(1.12, 1, k), size * lerp(0.88, 1, k)), elastic(2.2, 5), 0, s)
        await clock.wait(options.hold ?? 900)
        await clock.tween(260, (k) => {
            view.y = y - k * 120
            view.alpha = 1 - k
        }, easeIn)
        clock.cancel(s)
        view.destroy({ children: true })
    }

    /** Three of a kind of him on the reels: three whacks and the prize falls out. */
    async prize(amount: number, multiple: number, format: Format, fast: boolean) {
        const { stage } = this
        const { clock, burro } = stage
        stage.hush(true)
        burro.show('panic')
        burro.tremble = 0.8
        void stage.darken(0.42, 300)
        if (!fast) await this.title('pinata', { hold: 380, size: 0.86, y: 0.3 })
        void stage.star(fast ? 320 : 480)
        await clock.wait(fast ? 330 : 500)
        burro.tremble = 0
        for (const [i, way] of [1, -1].entries()) {
            await stage.raise(way, fast ? 120 : 200)
            await stage.swing(way, true, 0.7 + i * 0.3)
            await clock.wait(fast ? 180 : 330)
        }
        await stage.raise(1, fast ? 120 : 260)
        await stage.swing(1, true, 1.3)
        await stage.burst(Math.round(46 + Math.min(60, multiple * 2)), !fast)
        await clock.wait(260)
        stage.hush(false)
        await this.celebrate(amount, multiple, format, fast)
        stage.candy.clear()
        stage.unstar()
        void burro.renew()
        await clock.wait(fast ? 200 : 500)
    }

    /**
     * The end of a fiesta. He is stuffed, he is in the middle, and the stick is yours: every tap
     * is a swing (he dodges the first), and by itself it goes on after a moment.
     */
    async finale(amount: number, multiple: number, format: Format, auto: boolean, prompt: (text: string) => void) {
        const { stage } = this
        const { clock, burro } = stage
        const waiting = auto ? 380 : 2600
        this.open = true
        this.taps = 0
        stage.hush(true)
        burro.show('worried')
        void stage.darken(0.5, 500)
        await stage.star(800)
        await this.title('whack', { hold: 260, size: 0.8, y: 0.2 })
        const digits = new DigitLine(stage.art)
        stage.over.addChild(digits.view)
        let shown = 0
        const count = (to: number) => {
            const from = shown
            return clock.tween(420, (k) => {
                shown = lerp(from, to, k)
                digits.set(format(shown))
                const { wide, width, height, floor } = stage
                const base = Math.min(width * (wide ? 0.32 : 0.8) / Math.max(240, digits.width), height * 0.12 / 130)
                digits.view.scale.set(base * (1 + Math.sin(k * Math.PI) * 0.22))
                digits.view.position.set(width * (wide ? 0.79 : 0.5), floor * (wide ? 0.46 : 0.88))
            }, easeOut, 0, digits)
        }
        const swingTime = async (text: string) => {
            prompt(text)
            this.taps = 0
            const key = {}
            void (async () => {
                while (this.open && !this.taps) await clock.wait(16)
                clock.cancel(key)
            })()
            await clock.tween(waiting, () => {}, linear, 0, key)
            this.taps = Math.max(1, this.taps)
            prompt('')
        }
        // He has seen this one coming.
        await stage.raise(1, 320)
        await swingTime('Tap to swing')
        void burro.dodge(-1)
        await clock.wait(90)
        await stage.swing(1, false)
        stage.hooks.sound('giggle')
        await clock.wait(auto ? 260 : 620)
        for (const [i, part] of [0.3, 0.62].entries()) {
            const way = i ? 1 : -1
            await stage.raise(way, 220)
            await swingTime(' ')
            await stage.swing(way, true, 0.85 + i * 0.35)
            void count(amount * part)
            await clock.wait(auto ? 260 : 420)
        }
        burro.tremble = 0.5
        await stage.raise(-1, 260)
        await swingTime(' ')
        await stage.swing(-1, true, 1.4)
        clock.cancel(digits)
        digits.view.destroy({ children: true })
        await stage.burst(Math.round(80 + Math.min(110, multiple * 1.6)))
        stage.fireworks(5, 1500)
        this.open = false
        stage.hush(false)
        await clock.wait(420)
        await this.celebrate(amount, multiple, format, auto, shown)
    }

    /**
     * Count a win up under its tier ("Total win" below the first one). A tap finishes the count,
     * the next one closes it; `auto` closes it by itself sooner.
     */
    async celebrate(amount: number, multiple: number, format: Format, auto: boolean, start = 0) {
        const { stage } = this
        const { art, clock } = stage
        this.open = true
        this.taps = 0
        stage.hush(true)
        const final = SPINATA_TIERS.filter(t => multiple >= t.at).length - 1
        const view = new art.P.Container()
        const back = this.rays(0xffc870, 16)
        const word = new art.P.Sprite(art.get('t-total'))
        word.anchor.set(0.5)
        const digits = new DigitLine(art)
        view.addChild(back, word, digits.view)
        stage.over.addChild(view)
        const mid = stage.height * 0.4
        view.position.set(stage.width / 2, mid)
        const wide = Math.min(stage.width * 0.92, 820)
        void stage.darken(final >= 0 ? 0.56 : 0.46, 350)
        if (final >= 0 && stage.burro.whole) {
            stage.mood('happy')
            stage.burro.dance = 1
        }
        let tier = -2
        const step = (next: number) => {
            tier = next
            word.texture = art.get(`t-${next < 0 ? 'total' : SPINATA_TIERS[next]!.key}`)
            const size = Math.min(wide / word.texture.orig.width, stage.height * 0.26 / word.texture.orig.height) * (next < 0 ? 0.74 : 0.86 + next * 0.045)
            void clock.tween(520, k => word.scale.set(size * lerp(1.9, 1, k)), backOut(1.6), 0, word)
            word.y = -word.texture.orig.height * size * 0.42
            digits.view.y = stage.height * 0.115
            if (next < 0) return
            stage.hooks.sound('tier', next)
            stage.jolt(0.5 + next * 0.2)
            void stage.blink(0.3, 260, 0xfff0c8)
            stage.confetti(view.x, view.y, 46 + next * 24, 1.5)
            stage.fireworks(2 + next * 2, 900)
            if (next) stage.candy.burst(stage.width * (0.2 + 0.6 * (next % 2)), -40, 16 + next * 14, 260, 0)
        }
        const beat = { n: 0 }
        const place = (value: number) => {
            digits.set(format(value))
            const base = Math.min(wide / Math.max(260, digits.width), stage.height * 0.17 / 130)
            digits.view.scale.set(base * (1 + 0.04 * Math.abs(Math.sin(beat.n * 0.5))))
        }
        step(final < 0 ? -1 : 0)
        const count = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            if (this.open) clock.cancel(count)
        })()
        await clock.tween(final < 0 ? 900 : 2000 + final * 1500, (k) => {
            const value = lerp(start, amount, final < 0 ? easeOut(k) : k ** 1.4)
            const now = SPINATA_TIERS.filter(t => multiple * value / amount >= t.at).length - 1
            if (final >= 0 && now > tier) step(now)
            if (++beat.n % 4 === 0) stage.hooks.sound('tick', Math.floor(k * 9))
            back.rotation += 0.005
            back.alpha = Math.min(1, k * 4)
            place(value)
        }, linear, 0, count)
        if (final >= 0 && tier < final) step(final)
        beat.n = 0
        place(amount)
        stage.hooks.sound('finish', Math.max(0, final))
        const before = this.taps
        await clock.tween(auto || final < 0 ? 1200 : 3200, (k) => {
            back.rotation += 0.005
            digits.view.rotation = Math.sin(k * 14) * 0.012
            if (this.taps > before) clock.cancel(view)
        }, linear, 0, view)
        await clock.tween(260, (k) => {
            view.alpha = 1 - k
            view.scale.set(1 + k * 0.1)
        }, easeIn)
        this.open = false
        clock.cancel(word)
        this.close(view)
    }

    private close(view: Container) {
        const { stage } = this
        view.destroy({ children: true })
        stage.hush(false)
        void stage.darken(0, 300)
        stage.burro.dance = 0
        stage.mood('calm')
    }
}

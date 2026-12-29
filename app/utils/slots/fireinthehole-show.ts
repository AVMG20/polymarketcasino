// Fire in the Hole's big moments over the whole scene: titles, and counting out a win worth stopping for.
import type { Container } from 'pixi.js'
import { FITH_MAX_WIN } from '#shared/slots/fireinthehole'
import { FithDigits } from './fireinthehole-digits'
import type { FithStage } from './fireinthehole-stage'
import { backOut, easeIn, easeOut, elastic, lerp, linear } from './piggyriot-clock'

/** From × bet, the lettering of each step up. */
export const FITH_TIERS = [
    { key: 'nice', at: 10 },
    { key: 'huge', at: 30 },
    { key: 'lode', at: 80 },
    { key: 'max', at: FITH_MAX_WIN }
] as const

export const isBigWin = (multiple: number) => multiple >= FITH_TIERS[0].at

export class FithShow {
    private taps = 0
    private open = false

    constructor(private readonly stage: FithStage) {}

    /** A show that listens to taps itself is on. */
    get running() {
        return this.open
    }

    tap() {
        this.taps++
    }

    private letters(name: string, y: number, wide: number, tall = Infinity): { view: Container, size: number } {
        const { art } = this.stage
        const s = new art.P.Sprite(art.get(`title-${name}`))
        s.anchor.set(0.5)
        const size = Math.min(Math.min(this.stage.width * 0.94, wide * Math.max(0.7, this.stage.scale)) / s.texture.orig.width, tall / s.texture.orig.height)
        s.position.set(this.stage.width / 2, y)
        this.stage.over.addChild(s)
        return { view: s, size }
    }

    /** A title slams in, holds and leaves. */
    async title(name: string, options: { hold?: number, y?: number, wide?: number } = {}) {
        const { stage } = this
        const { clock } = stage
        const y = stage.floor * (options.y ?? 0.4)
        const { view, size } = this.letters(name, y, options.wide ?? 780)
        await clock.tween(200, (k) => {
            view.scale.set(size * lerp(2.4, 1, k))
            view.alpha = Math.min(1, k * 2)
            view.rotation = lerp(-0.1, 0.012, k)
        }, easeIn)
        stage.hooks.sound('title')
        stage.jolt(0.85)
        stage.fxTop.spray({ texture: [0, 1, 2].map(i => stage.art.get(`bit-${i}`)), count: stage.quiet ? 5 : 22, x: stage.width / 2, y, spread: size * 300, speed: [160, 640], angle: [-3, -0.14], scale: [0.06, 0.24], gravity: 1500, spin: 7, life: [0.6, 1.2], tint: [0xffc42e, 0xff8a1a, 0xa79fe0] })
        void clock.tween(560, k => view.scale.set(size * lerp(1.12, 1, k), size * lerp(0.86, 1, k)), elastic(2.2, 5), 0, view)
        await clock.wait(options.hold ?? 700)
        await clock.tween(220, (k) => {
            view.y = y - k * 90
            view.alpha = 1 - k
        }, easeIn)
        clock.cancel(view)
        view.destroy()
    }

    /** Count a win out, step by step up the tiers. Tap to jump to the end, tap again to go on. */
    async celebrate(amount: number, multiple: number, format: (value: number) => string, fast: boolean) {
        if (!isBigWin(multiple)) return
        const { stage } = this
        const { clock, art } = stage
        const goal = FITH_TIERS.findLastIndex(t => multiple >= t.at)
        this.open = true
        this.taps = 0
        void stage.darken(0.66, 260)
        stage.limelight(true)
        void stage.cinder.cheer(60_000, 3 + goal * 2)

        const rays = new art.P.Container()
        for (let i = 0; i < 14; i++) {
            const s = new art.P.Sprite(art.get('ray'))
            s.anchor.set(0, 0.5)
            s.rotation = i / 14 * Math.PI * 2
            s.scale.set(5, i % 2 ? 2.6 : 1.5)
            s.tint = 0xffa33a
            s.blendMode = 'add'
            s.alpha = i % 2 ? 0.22 : 0.12
            rays.addChild(s)
        }
        const middle = stage.floor * 0.5
        rays.position.set(stage.width / 2, middle)
        stage.over.addChild(rays)
        void clock.tween(120_000, k => (rays.rotation = stage.quiet ? 0 : k * 18), linear, 0, rays)
        const digits = new FithDigits(art)
        stage.over.addChild(digits.view)

        // Next to the board there is Cinder: the number stays off her.
        const wide = Math.min(stage.width * 0.86, (stage.cut === 'wide' ? 720 : 900) * Math.max(0.6, stage.scale))
        const height = Math.min(stage.floor * 0.2, 170)
        digits.set(format(amount))
        const full = Math.min(height / FithDigits.HEIGHT, wide / digits.width)
        let title: ReturnType<FithShow['letters']> | null = null
        let tier = -1
        const step = (next: number) => {
            tier = next
            const { key } = FITH_TIERS[next]!
            if (title) {
                clock.cancel(title.view)
                title.view.destroy()
            }
            const t = title = this.letters(key, middle - height * 0.95 - 8, 560 + next * 60, height * 1.05)
            void clock.tween(460, k => t.view.scale.set(t.size * lerp(1.7, 1, k)), backOut(1.6), 0, t.view)
            stage.hooks.sound('tier', next)
            stage.jolt(0.6 + next * 0.25)
            void stage.blink(0.3, 260, 0xffd890)
            stage.geyser(26 + next * 26, 1 + next * 0.08)
            void stage.fireworks(2 + next, middle - height * 0.3, wide)
        }

        const ms = (fast ? 700 : 1500) + goal * (fast ? 350 : 1300)
        let ticked = 0
        const count = {}
        const watch = (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(count)
        })()
        await clock.tween(ms, (k) => {
            // Even on a log scale, so the early tiers don't fly by.
            const at = multiple * (Math.exp(k * 3) - 1) / (Math.exp(3) - 1)
            const now = FITH_TIERS.findLastIndex(t => at >= t.at)
            if (now > tier) step(now)
            digits.set(format(amount * at / multiple))
            digits.view.position.set(stage.width / 2, middle)
            digits.view.scale.set(full * (0.82 + 0.18 * k))
            if (k * 26 > ticked) {
                ticked++
                stage.hooks.sound('tick', k * 14)
            }
        }, linear, 0, count)
        this.open = false
        await watch
        if (tier < goal) step(goal)
        this.open = true
        this.taps = 0
        digits.set(format(amount))
        stage.hooks.sound('finish', goal)
        stage.geyser(46 + goal * 30, 1.1)
        void clock.tween(700, k => digits.view.scale.set(full * lerp(1.3, 1, k)), elastic(2.4, 5), 0, digits)
        const until = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(until)
        })()
        await clock.tween(fast ? 1000 : 1900 + goal * 500, () => {}, linear, 0, until)
        this.open = false
        stage.cinder.calm()
        void stage.darken(0, 320).then(() => stage.limelight(false))
        const last = title as ReturnType<FithShow['letters']> | null
        clock.cancel(digits)
        await clock.tween(240, (k) => {
            digits.view.alpha = rays.alpha = 1 - k
            if (last) last.view.alpha = 1 - k
            digits.view.scale.set(full * (1 + 0.12 * k))
        }, easeOut)
        clock.cancel(rays)
        if (last) {
            clock.cancel(last.view)
            last.view.destroy()
        }
        rays.destroy({ children: true })
        digits.destroy()
    }
}

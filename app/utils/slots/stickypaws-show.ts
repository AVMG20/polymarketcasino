// What happens on Sticky Paws' stage, in which order: a spin with its wins, prints and flashlights, the two features, and
// counting out a haul worth stopping for. The server's result is only played back.
import type { Sprite, Text } from 'pixi.js'
import { SP_COLS, SP_MAX_WIN, SP_ROWS, type PawFeature, type PawGrid, type PawLight, type PawSpin, type PawTumble } from '#shared/slots/stickypaws'
import { backOut, easeIn, easeOut, elastic, lerp, linear } from './piggyriot-clock'
import { BOARD_H, cellX, cellY, type PawStage } from './stickypaws-stage'

/** From × bet, the lettering of each step up. */
export const PAW_TIERS = [
    { key: 'nice', at: 10 },
    { key: 'huge', at: 30 },
    { key: 'grand', at: 100 },
    { key: 'max', at: SP_MAX_WIN }
] as const

export interface PawShowHooks {
    /** What the round has won so far, × bet. */
    total: (multiple: number) => void
    amount: (multiple: number) => string
    /** Back to the player's own speed. */
    calm: () => void
}

export class PawShow {
    private taps = 0
    private open = false
    private won = 0
    /** What the round had won before the feature. */
    private before: number | null = null

    constructor(private readonly stage: PawStage, private readonly hooks: PawShowHooks) {}

    /** A show that listens to taps itself is on. */
    get running() {
        return this.open
    }

    tap() {
        this.taps++
    }

    reset() {
        this.won = 0
        this.before = null
    }

    private add(multiple: number) {
        this.won += multiple
        this.hooks.total(this.won)
        if (this.before !== null) this.stage.setStolen(this.won - this.before)
    }

    // --- a spin ---------------------------------------------------------------------------------------------------

    /** The board lands. Two sirens early make the last columns wait. */
    async land(grid: PawGrid, slow: boolean) {
        const { stage } = this
        const sirens = Array.from({ length: SP_COLS }, (_, col) => grid.slice(col * SP_ROWS, (col + 1) * SP_ROWS).includes('siren'))
        const before = (col: number) => sirens.slice(0, col).filter(Boolean).length
        let teased = false
        let heard = 0
        await stage.deal(grid, col => (slow && before(col) >= 2 ? 620 : 0), (col) => {
            if (sirens[col]) {
                stage.hooks.sound('siren', heard++, (col - 2.5) * 0.2)
                stage.jolt(0.3)
                if (heard >= 3) stage.raccoon.feel('oh', 1500, 0.6)
            }
            if (slow && !teased && col < SP_COLS - 1 && before(col + 1) >= 2) {
                teased = true
                stage.hooks.sound('tease')
                stage.raccoon.feel('oh', 1600, 0.3)
                void stage.lights(0.6)
            }
        })
        if (teased && heard < 3) void stage.lights(0)
    }

    async play(spin: PawSpin, fast: boolean) {
        let tumble = 0
        for (const step of spin.steps) {
            if (step.kind === 'win') await this.win(step, tumble++, fast)
            else await this.light(step, fast)
        }
    }

    private async win(step: PawTumble, k: number, fast: boolean) {
        const { stage } = this
        const { clock } = stage
        const cells = [...new Set(step.clusters.flatMap(c => c.cells))]
        stage.spotlight(new Set(cells))
        stage.hooks.sound('win', k)
        const good = step.pay >= 5
        stage.raccoon.feel(good ? 'rich' : 'joy', good ? 1500 : 700, good ? 0.9 : 0.35 + Math.min(k, 4) * 0.1)
        if (good) stage.raccoon.hop()
        for (const { cells: own, pay } of step.clusters) {
            const x = own.reduce((sum, c) => sum + cellX(c), 0) / own.length
            const y = own.reduce((sum, c) => sum + cellY(c), 0) / own.length
            void stage.float(this.hooks.amount(pay), x, y, pay >= 5 ? 76 : pay >= 1 ? 60 : 48)
        }
        this.add(step.pay)
        await stage.cheer(cells)
        await clock.wait(fast ? 40 : 170)
        stage.spotlight(null)
        // From the middle of the cluster out.
        const order = step.prints.map(print => ({ ...print, d: Math.hypot(cellX(print.cell) - cellX(cells[0]!), cellY(print.cell) - cellY(cells[0]!)) })).sort((a, b) => a.d - b.d)
        await Promise.all(order.map(async ({ cell, tier }, i) => {
            await clock.wait(i * 34)
            stage.snatch(cell, i)
            await clock.wait(60)
            stage.stamp(cell, tier, i)
        }))
        await clock.wait(fast ? 30 : 140)
        await stage.drop(step.grid)
    }

    private async light(step: PawLight, fast: boolean) {
        const { stage } = this
        const { clock } = stage
        await stage.cheer(step.torches)
        await stage.lightsOn()
        let shown = 0
        for (const beat of step.beats) {
            if (beat.type === 'open') {
                const gap = beat.loot.length > 14 ? 34 : 52
                await Promise.all(beat.loot.map(async ({ cell, kind, value }, i) => {
                    await clock.wait(i * gap)
                    stage.open(cell, kind, value, shown + i)
                }))
                shown = Math.min(20, shown + beat.loot.length)
                await clock.wait(fast ? 160 : 420)
            } else if (beat.type === 'honey') await stage.pour(beat.cell, beat.times, beat.hits)
            else await stage.stuff(beat.cell, beat.from, beat.value)
        }
        await clock.wait(fast ? 60 : 240)
        const base = this.won
        let got = 0
        await stage.bank((value) => {
            got += value
            this.hooks.total(base + Math.min(step.pay, got))
        })
        this.won = base
        this.add(step.pay)
        if (step.pay >= 1) {
            stage.raccoon.feel(step.pay >= 10 ? 'rich' : 'joy', 1300, step.pay >= 10 ? 1 : 0.5)
            if (step.pay >= 10) stage.raccoon.hop(60)
            void stage.float(this.hooks.amount(step.pay), 0, BOARD_H / 2, step.pay >= 10 ? 118 : 88, 0xffe27a, 520)
            await clock.wait(fast ? 200 : 620)
        }
        step.prints.forEach((tier, cell) => stage.setPrint(cell, tier))
        stage.clear(step.cleared)
        await stage.lightsOff()
        await stage.drop(step.grid)
    }

    // --- a feature ------------------------------------------------------------------------------------------------------

    async feature(feature: PawFeature, sirens: readonly number[], fast: boolean, arrived: () => void) {
        const { stage } = this
        const { clock } = stage
        const score = feature.kind === 'score'
        stage.hooks.sound('alarm')
        stage.raccoon.feel('oh', 1400, 1)
        void stage.lights(1)
        stage.spotlight(new Set(sirens))
        stage.jolt(0.7)
        await stage.cheer(sirens)
        await stage.cheer(sirens)
        stage.spotlight(null)
        const name = score ? 'Big Score' : 'Night Shift'
        await stage.wipe(score ? 'score' : 'night', () => {
            stage.wipePrints()
            stage.setSpins(feature.startSpins, name)
            stage.setStolen(0)
            this.before = this.won
            arrived()
        })
        void stage.lights(0, 900)
        await this.title(score ? 'score' : 'night', `${feature.startSpins} free spins${score ? ', and every print stays' : ', prints stay until the light finds them'}`)
        await stage.hangPlate(true)
        for (const [i, spin] of feature.spins.entries()) {
            this.hooks.calm()
            const before = spin.left - spin.added
            stage.setSpins(before, name)
            stage.say(before ? `Spin ${i + 1}` : 'Last spin: the flashlight always comes')
            await stage.sweep()
            await this.land(spin.grid, false)
            await this.play(spin, fast)
            if (spin.added) {
                stage.hooks.sound('extra')
                stage.spotlight(new Set(spin.sirens))
                void stage.lights(0.7)
                await stage.cheer(spin.sirens)
                stage.setSpins(spin.left, name)
                await stage.float(`+${spin.added} spins`, 0, BOARD_H / 2, 96, 0x9dffb8, 620)
                stage.spotlight(null)
                void stage.lights(0)
            }
            await clock.wait(fast ? 60 : 260)
        }
        this.hooks.calm()
        await clock.wait(300)
    }

    async home(grid: PawGrid, arrived: () => void) {
        const { stage } = this
        this.before = null
        await stage.hangPlate(false)
        await stage.wipe('dusk', () => {
            stage.wipePrints()
            stage.rest(grid)
            stage.say('')
            arrived()
        })
    }

    // --- big words ----------------------------------------------------------------------------------------------------------

    private letters(name: string, y: number, wide: number): { view: Sprite, size: number } {
        const { stage } = this
        const view = stage.art.piece('letters', `title-${name}`, stage.top)
        view.anchor.set(0.5)
        view.position.set(stage.width / 2, y)
        return { view, size: Math.min(stage.width * 0.96, wide * Math.max(0.72, stage.scale)) / view.texture.width }
    }

    async title(name: string, under = '') {
        const { stage } = this
        const { clock } = stage
        const y = stage.floor * 0.42
        void stage.darken(0.55, 200)
        const { view, size } = this.letters(name, y, 860)
        const line = stage.art.text(under, Math.min(30, stage.width / 19), 0xffefcf, 0.24, stage.top)
        line.position.set(stage.width / 2, y + view.texture.height * size * 0.5 + 10)
        line.scale.set(Math.min(1, stage.width * 0.94 / Math.max(1, line.width)))
        line.alpha = 0
        await clock.tween(210, (k) => {
            view.scale.set(size * lerp(2.6, 1, k))
            view.alpha = Math.min(1, k * 2)
            view.rotation = lerp(-0.14, 0, k)
        }, easeIn, 0, view)
        stage.hooks.sound('title')
        stage.jolt(0.9)
        stage.rain(16, 0.7)
        stage.raccoon.feel('joy', 1800, 0.9)
        void clock.tween(560, k => view.scale.set(size * lerp(1.14, 1, k), size * lerp(0.84, 1, k)), elastic(2.2, 5), 0, view)
        await clock.tween(260, k => (line.alpha = k))
        await clock.wait(1250)
        void stage.darken(0, 260)
        await clock.tween(240, (k) => {
            view.y = y - 110 * k
            view.alpha = line.alpha = 1 - k
        }, easeIn, 0, line)
        clock.cancel(view)
        view.destroy()
        line.destroy()
    }

    /** Count a haul out, step by step up the tiers. Tap to jump to the end, tap again to go on. */
    async celebrate(amount: number, multiple: number, format: (value: number) => string, fast: boolean) {
        if (multiple < PAW_TIERS[0].at) return
        const { stage } = this
        const { clock, art } = stage
        const goal = PAW_TIERS.findLastIndex(t => multiple >= t.at)
        this.open = true
        this.taps = 0
        void stage.darken(0.72, 260)
        stage.raccoon.feel('rich', 60_000, 1)

        const middle = stage.floor * 0.55
        const rays = new art.P.Graphics()
        const far = Math.hypot(stage.width, stage.height)
        for (let i = 0; i < 12; i++) {
            const a = i / 12 * Math.PI * 2
            rays.poly([0, 0, Math.cos(a - 0.13) * far, Math.sin(a - 0.13) * far, Math.cos(a + 0.13) * far, Math.sin(a + 0.13) * far]).fill({ color: 0xffc531, alpha: 0.2 })
        }
        rays.position.set(stage.width / 2, middle)
        stage.top.addChild(rays)
        void clock.tween(120_000, k => (rays.rotation = stage.quiet ? 0 : k * 24), linear, 0, rays)
        const height = Math.min(stage.floor * 0.2, 150)
        const digits: Text = art.text(format(amount), height, 0xffe27a, 0.17, stage.top)
        digits.position.set(stage.width / 2, middle)
        const full = Math.min(1, stage.width * 0.9 / digits.width)
        let title: ReturnType<PawShow['letters']> | null = null
        let tier = -1
        const step = (next: number) => {
            tier = next
            if (title) {
                clock.cancel(title.view)
                title.view.destroy()
            }
            const t = title = this.letters(PAW_TIERS[next]!.key, middle - height * 1.15, 640 + next * 60)
            void clock.tween(460, k => t.view.scale.set(t.size * lerp(1.7, 1, k)), backOut(1.6), 0, t.view)
            stage.hooks.sound('tier', next)
            stage.jolt(0.6 + next * 0.25)
            stage.rain(26 + next * 26, 1 + next * 0.08)
            stage.raccoon.hop(50)
        }
        const count = {}
        let ticked = 0
        const watch = (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(count)
        })()
        await clock.tween((fast ? 700 : 1500) + goal * (fast ? 350 : 1300), (k) => {
            // Even on a log scale, so the early tiers don't fly by.
            const at = multiple * (Math.exp(k * 3) - 1) / (Math.exp(3) - 1)
            const now = PAW_TIERS.findLastIndex(t => at >= t.at)
            if (now > tier) step(now)
            digits.text = format(amount * at / multiple)
            digits.scale.set(full * (0.8 + 0.2 * k))
            if (k * 26 > ticked) stage.hooks.sound('tick', ++ticked * 14 / 26)
        }, linear, 0, count)
        this.open = false
        await watch
        if (tier < goal) step(goal)
        this.open = true
        this.taps = 0
        digits.text = format(amount)
        stage.hooks.sound('finish', goal)
        stage.rain(46 + goal * 30, 1.1)
        void clock.tween(700, k => digits.scale.set(full * lerp(1.3, 1, k)), elastic(2.4, 5), 0, digits)
        const until = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(until)
        })()
        await clock.tween(fast ? 1000 : 1900 + goal * 500, () => {}, linear, 0, until)
        this.open = false
        stage.raccoon.calm()
        void stage.darken(0, 320)
        const last = title as ReturnType<PawShow['letters']> | null
        clock.cancel(digits)
        await clock.tween(240, (k) => {
            digits.alpha = rays.alpha = 1 - k
            if (last) last.view.alpha = 1 - k
        }, easeOut)
        clock.cancel(rays)
        if (last) {
            clock.cancel(last.view)
            last.view.destroy()
        }
        rays.destroy()
        digits.destroy()
    }
}

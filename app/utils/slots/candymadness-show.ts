// Candy Madness' script: what the stage does with the server's round. A drop and its tumbles, the jar over the win, the sugar
// rush, and the big win.
import type { Container } from 'pixi.js'
import { CM_COLS, CM_FREE_SPINS, CM_SCATTER_TRIGGER, type BonusResult, type Cell, type TumbleSequence, type TumbleStep } from '#shared/games/candymadness'
import { CANDY_HOT, CANDY_JUICE } from './candymadness-art'
import { CandyDigits } from './candymadness-jar'
import { type CandyGrid, type CandyStage, cellX, cellY } from './candymadness-stage'
import { CANDY_WIN_TIERS } from './candymadness-ui'
import { backOut, easeIn, easeOut, elastic, lerp, linear } from './piggyriot-clock'

const WORDS = ['yum', 'tasty', 'juicy', 'sweet', 'madness'] as const

interface ShowHooks {
    /** What the round has brought in so far, × bet. */
    total: (multiple: number, ms?: number) => void
    /** Back to normal speed after a hurried part. */
    calm: () => void
    sum: (text: string) => string
}

export class CandyShow {
    private taps = 0
    private open = false

    constructor(private readonly stage: CandyStage, private readonly hooks: ShowHooks) {}

    /** A big win is on: taps go to `tap`. */
    get running() {
        return this.open
    }

    /** First it finishes the count, then it closes the show. */
    tap() {
        this.taps++
    }

    // --- a drop -------------------------------------------------------------------------------------------------

    /** Fill his mouth. With two lollipops down, the next columns keep him (and you) waiting for the third. */
    async land(grid: CandyGrid, tease: boolean) {
        const { stage } = this
        const count = grid.map(col => col.filter(s => s === 'scatter').length)
        let seen = 0
        const slow = count.map((n) => {
            const wait = tease && seen === CM_SCATTER_TRIGGER - 1
            seen += n
            return wait
        })
        let down = 0
        await stage.deal(grid, col => (slow[col] ? 680 : 0), (col) => {
            for (let i = 0; i < count[col]!; i++) stage.hooks.sound('lolly', down++, stage.pan(col))
            if (count[col] && tease) stage.gob.feel(down >= CM_SCATTER_TRIGGER ? 'love' : 'wow', 1300)
            if (slow[col + 1] && col < CM_COLS - 1) {
                stage.hooks.sound('riser', down)
                stage.gob.feel('wow', 1600)
            }
        })
        if (down === CM_SCATTER_TRIGGER - 1 && slow.some(Boolean)) {
            stage.gob.feel('sad', 1100)
            stage.hooks.sound('aww')
        }
    }

    // --- tumbles ------------------------------------------------------------------------------------------------------

    /** Play a drop's tumbles and pour the jar over what they paid. `offset` is what the meter shows already, × bet. */
    async play(seq: TumbleSequence, offset: number, fast: boolean) {
        const { stage, hooks } = this
        const { clock, jar } = stage
        let sum = seq.spotsBefore.reduce((total, s) => total + s.value, 0)
        jar.set(sum, hooks.sum(String(sum)))
        if (!seq.steps.length) return
        let paid = 0
        for (const [i, step] of seq.steps.entries()) {
            const chain = i + 1
            await this.cluster(step, chain, fast)
            paid += step.stepPay
            const values = new Map(step.spotsAfter.map(s => [`${s.col}:${s.row}`, s]))
            const after = step.spotsAfter.reduce((total, s) => total + s.value, 0)
            const gain = (after - sum) / step.winCells.length
            let got = 0
            let counted = 0
            stage.hooks.sound('burst', chain)
            stage.jolt(0.16 + Math.min(chain, 8) * 0.07 + Math.min(step.winCells.length, 20) * 0.012)
            stage.gob.boing(0.9 + chain * 0.15)
            const flight = Promise.all(step.clusters.map(cluster => stage.pop(cluster.cells, chain, (cell) => {
                const spot = values.get(`${cell.col}:${cell.row}`)!
                stage.hooks.sound('pop', got++ + chain, stage.pan(cell.col))
                stage.setSpot(spot)
                if (spot.value > 2) stage.hooks.sound('spot', Math.log2(spot.value), stage.pan(cell.col))
                void stage.send(cell, CANDY_JUICE[cluster.symbol], 40, 330, () => {
                    counted++
                    const now = counted === step.winCells.length ? after : Math.round(sum + gain * counted)
                    jar.set(now, hooks.sum(String(now)))
                    stage.hooks.sound('jar', counted)
                    if (counted === step.winCells.length) sum = after
                })
            })))
            hooks.total(offset + paid, 260)
            await flight
            const word = WORDS[Math.min(chain - 3, WORDS.length - 1)]
            if (word) {
                stage.hooks.sound('word', chain - 3)
                stage.gob.feel('love', 900)
                void stage.word(word, 480 + Math.min(chain - 3, 4) * 40)
            }
            await clock.wait(fast ? 90 : 170)
            await stage.drop(seq.steps[i + 1]?.grid ?? seq.restGrid)
            await clock.wait(fast ? 40 : 90)
        }
        sum = seq.multiplierSum
        jar.set(sum, hooks.sum(String(sum)))
        await this.pour(seq, offset, fast)
    }

    private async cluster(step: TumbleStep, chain: number, fast: boolean) {
        const { stage } = this
        stage.spotlight(step.winCells)
        const best = step.clusters.reduce((a, b) => (b.size > a.size ? b : a))
        stage.gob.feel(chain > 2 || best.size > 8 ? 'greedy' : 'joy', 700)
        for (const [i, cluster] of step.clusters.entries()) {
            stage.cheer(cluster.symbol, cluster.cells, i * 50)
            const at = middle(cluster.cells)
            void stage.float(stage.hooks.amount(cluster.pay), at.x, at.y, 50 + Math.min(cluster.size, 15) * 2, fast ? 120 : 240)
            if (cluster === best) stage.gob.look(at.x, at.y, 900)
        }
        stage.hooks.sound('cluster', chain)
        await stage.clock.wait(fast ? 330 : 470)
        stage.spotlight(null)
    }

    /** What the tumbles paid, times everything in the jar. */
    private async pour(seq: TumbleSequence, offset: number, fast: boolean) {
        const { stage, hooks } = this
        const { clock, jar, art } = stage
        const size = Math.min(1, Math.log2(1 + seq.win) / 6)
        const plain = seq.win < 2
        stage.stir()
        stage.hooks.sound('shake', size)
        const view = new art.P.Container()
        view.position.set(0, 330)
        stage.over.addChild(view)
        const shade = art.piece('shadow', view, 1)
        shade.scale.set(7.4, 3.2)
        const digits = new CandyDigits(art, view, 118 + size * 50, 660)
        digits.set(stage.hooks.amount(seq.basePay))
        void clock.tween(260, (k) => {
            digits.view.scale.set(k)
            shade.alpha = Math.min(1, k) * 0.85
        }, backOut(2.2), 0, digits.view)
        await jar.shake(plain ? 170 : 360)
        const times = new CandyDigits(art, stage.over, 84, 400)
        times.set(hooks.sum(String(seq.multiplierSum)))
        times.view.visible = false
        void jar.pour(size)
        stage.hooks.sound('pour', size)
        const from = { ...jar.mouth }
        await clock.tween(plain ? 230 : 340, (k) => {
            times.view.visible = true
            times.view.position.set(lerp(from.x, 0, k), lerp(from.y, 330, k) - Math.sin(k * Math.PI) * 190)
            times.view.scale.set(lerp(0.5, 1.5, k))
            times.view.rotation = Math.sin(k * Math.PI) * 0.3
        }, t => t * t * (2.4 - 1.4 * t), 0, times.view)
        times.view.destroy({ children: true })
        stage.hooks.sound('slam', size)
        stage.jolt(0.3 + size * 0.7)
        stage.wave(0, 330, 0xffe27a, 5 + size * 4, 420)
        stage.stars(0, 330, 10 + Math.round(size * 34), CANDY_HOT, 1.3 + size)
        stage.gob.boing(1 + size * 1.4)
        stage.gob.feel(seq.win >= 4 ? 'love' : 'joy', 1300)
        const ms = plain ? 220 : 380 + size * 900
        hooks.total(offset + seq.win, ms)
        let tick = 0
        await clock.tween(ms, (k) => {
            digits.set(stage.hooks.amount(lerp(seq.basePay, seq.win, k)))
            digits.view.scale.set(1 + 0.22 * (1 - k) + 0.03 * Math.abs(Math.sin(k * 20)))
            if (++tick % 4 === 0) stage.hooks.sound('tick', Math.floor(k * 10))
        }, easeOut, 0, digits.view)
        digits.set(stage.hooks.amount(seq.win))
        stage.hooks.sound('win', size * 6)
        void clock.tween(420, k => digits.view.scale.set(lerp(1.26, 1, k)), elastic(2, 5), 0, digits.view)
        await clock.wait(fast ? 200 : plain ? 260 : 380 + size * 420)
        void clock.tween(190, (k) => {
            view.alpha = 1 - k
            view.y = 330 - 60 * k
        }, easeIn, 0, view).then(() => view.destroy({ children: true }))
    }

    // --- the sugar rush --------------------------------------------------------------------------------------------------

    /** Three lollipops go down, and the world turns. */
    async enter(scatters: readonly Cell[], music: () => void) {
        const { stage } = this
        const { clock, gob } = stage
        await stage.art.rush()
        stage.say('')
        stage.spotlight(scatters)
        stage.cheer('scatter', scatters)
        stage.hooks.sound('trigger')
        gob.feel('love', 1400)
        stage.jolt(0.5)
        for (const c of scatters) stage.wave(cellX(c.col), cellY(c.row), 0xff8ad0, 3, 600)
        await clock.wait(900)
        const three = [...scatters].sort((a, b) => a.col - b.col).slice(0, CM_SCATTER_TRIGGER)
        gob.feel('wow', 2200)
        gob.look(0, 500, 1500)
        await Promise.all([stage.feedEye(three[0]!, -1, 0), stage.feedEye(three[2]!, 1, 330), stage.feedEye(three[1]!, 0, 700)])
        stage.spotlight(null)
        void stage.swallow()
        void stage.melt()
        stage.jar.set(0, this.hooks.sum('0'))
        gob.feel('mad', 6000)
        stage.hooks.sound('riser', 3)
        // He holds it for a moment, and then he can't.
        void clock.tween(1000, k => stage.jolt(0.25 + k * 0.8), linear, 0, this)
        await gob.swell(1, 1000)
        music()
        stage.hooks.sound('rush')
        void stage.flash(0.9, 700, 0xffd8f4)
        stage.jolt(1.5)
        stage.world.heat = 1
        const turned = stage.turn('rush', 900)
        void gob.swell(0.12, 900)
        stage.rain(60, 1.1)
        await clock.wait(260)
        await this.title('rush', 1500)
        await turned
        stage.world.heat = 0.15
        stage.setSpins(CM_FREE_SPINS)
        stage.hooks.sound('cookie')
        await stage.bakeCookie(true)
        stage.say(`${CM_FREE_SPINS} free spins, and every spot stays`)
        await clock.wait(500)
    }

    /** Every free spin. The spots stay, so the jar never empties. */
    async spins(bonus: BonusResult) {
        const { stage, hooks } = this
        let total = 0
        for (const spin of bonus.spins) {
            hooks.calm()
            const left = CM_FREE_SPINS - spin.round
            stage.setSpins(left)
            stage.hooks.sound('spin', spin.round)
            stage.world.heat = 0.15 + 0.85 * (spin.round / CM_FREE_SPINS) ** 1.5
            stage.gob.fat = 0.1 + 0.3 * spin.round / CM_FREE_SPINS
            stage.say(left === 0 ? 'Last spin!' : left === 1 ? 'One more after this' : `${left} spins to go`)
            await stage.swallow()
            const { sequence } = spin
            await this.land(sequence.steps[0]?.grid ?? sequence.restGrid, false)
            await this.play(sequence, total, false)
            total += spin.spinWin
            await stage.clock.wait(sequence.steps.length ? 260 : 380)
        }
    }

    /** The sugar wears off. */
    async leave(grid: CandyGrid, music: () => void) {
        const { stage } = this
        stage.say('')
        stage.hooks.sound('burp')
        void stage.gob.swell(0, 700)
        stage.gob.feel('calm', 1200)
        stage.world.heat = 0
        await stage.bakeCookie(false)
        music()
        await Promise.all([stage.swallow(), stage.melt(), stage.turn('day', 900)])
        stage.jar.set(0, this.hooks.sum('0'))
        await stage.deal(grid, () => 0, () => {})
    }

    // --- big words -----------------------------------------------------------------------------------------------------------

    private rays(count = 18) {
        const { P } = this.stage.art
        const view = new P.Container()
        for (let i = 0; i < count; i++) {
            const s = new P.Sprite(this.stage.art.get('ray'))
            s.anchor.set(0, 0.5)
            s.rotation = i / count * Math.PI * 2
            s.scale.set(4.6, i % 2 ? 2.6 : 1.5)
            s.tint = CANDY_HOT[i % CANDY_HOT.length]!
            s.blendMode = 'add'
            s.alpha = i % 2 ? 0.55 : 0.35
            view.addChild(s)
        }
        return view
    }

    /** Slam a lettered title over the scene. */
    async title(name: string, hold: number) {
        const { stage } = this
        const { art, clock } = stage
        const view = new art.P.Container()
        const rays = this.rays()
        view.addChild(rays)
        const s = art.piece(`t-${name}`, view)
        stage.top.addChild(view)
        view.position.set(stage.middle.x, stage.middle.y)
        const size = Math.min(stage.width * 0.86 / s.texture.orig.width, stage.height * 0.5 / s.texture.orig.height)
        void stage.darken(0.35, 200)
        void clock.tween(8000, k => (rays.rotation = k * 2.4), linear, 0, rays)
        await clock.tween(230, (k) => {
            s.scale.set(size * lerp(3.2, 1, k))
            s.alpha = Math.min(1, k * 2)
            s.rotation = lerp(0.3, -0.03, k)
        }, easeIn, 0, s)
        stage.hooks.sound('title')
        stage.jolt(1)
        void stage.flash(0.4, 260)
        this.sparks(view.x, view.y, 40)
        void clock.tween(720, k => s.scale.set(size * lerp(1.16, 1, k), size * lerp(0.82, 1, k)), elastic(2.2, 4.6), 0, s)
        await clock.wait(hold)
        void stage.darken(0, 300)
        await clock.tween(240, (k) => {
            view.alpha = 1 - k
            s.scale.set(size * (1 + k * 0.4))
        }, easeIn, 0, view)
        clock.cancel(rays)
        view.destroy({ children: true })
    }

    private sparks(x: number, y: number, count: number) {
        const { stage } = this
        const far = Math.min(stage.width, stage.height)
        stage.fxTop.spray({ texture: stage.art.get('spark'), count: stage.quiet ? Math.ceil(count / 4) : count, x, y, spread: far * 0.2, speed: [far * 0.3, far * 1.1], scale: [0.2, 0.7], life: [0.5, 1.1], drag: 1.8, add: true, tint: [0xffffff, ...CANDY_HOT] })
    }

    /** Count a win up under its tier ("Total win" below the first). `auto` closes it by itself sooner. */
    async celebrate(amount: number, multiple: number, format: (value: number) => string, auto: boolean, capped = false) {
        const { stage } = this
        const { art, clock, gob } = stage
        this.open = true
        this.taps = 0
        const final = CANDY_WIN_TIERS.filter(t => multiple >= t.at).length - 1
        const view: Container = new art.P.Container()
        const rays = this.rays()
        rays.alpha = 0
        view.addChild(rays)
        const word = art.piece('t-total', view)
        const digits = new CandyDigits(art, view, 100)
        stage.top.addChild(view)
        view.position.set(stage.middle.x, stage.middle.y)
        const wide = Math.min(stage.width * 0.92, 980)
        const tall = stage.middle.y * 2
        const wasHot = stage.world.heat
        void stage.darken(final >= 0 ? 0.48 : 0.45, 350)
        if (final >= 0) {
            gob.dance = 1
            stage.world.heat = 1
        }
        let tier = -2
        const step = (next: number, name = next < 0 ? 'total' : CANDY_WIN_TIERS[next]!.key as string) => {
            tier = next
            word.texture = art.get(`t-${name}`)
            const { width: w, height: h } = word.texture.orig
            const size = Math.min(wide * 0.86 / w, tall * 0.42 / h) * (next < 0 ? 0.68 : 0.92 + next * 0.03)
            void clock.tween(620, k => word.scale.set(size * lerp(2, 1, k)), elastic(1.7, 5), 0, word)
            word.y = -tall * 0.15
            digits.view.y = tall * 0.17
            gob.feel(next > 1 ? 'mad' : 'love', 5000)
            if (next < 0) return stage.hooks.sound('end')
            stage.hooks.sound('tier', next)
            stage.jolt(0.8 + next * 0.2)
            gob.boing(2)
            void stage.flash(0.4 + next * 0.1, 320, 0xfff0c8)
            this.sparks(view.x, view.y, 44)
            stage.rain(34 + next * 18, 1 + next * 0.05)
        }
        let rained = 0
        const show = (value: number, wiggle: number) => {
            digits.set(format(value))
            const base = Math.min(wide * 0.94 / Math.max(260, digits.width), tall * 0.19 / 100)
            digits.view.scale.set(base * (1 + 0.05 * wiggle))
            rays.rotation += 0.006
            rays.alpha = Math.min(1, rays.alpha + 0.05) * (final < 0 ? 0.8 : 1)
            if (final >= 0 && ++rained % (stage.quiet ? 60 : 26 - final * 4) === 0) stage.rain(10 + final * 5, 1.02)
        }
        rays.scale.set(Math.max(0.8, stage.width / 1300))
        step(final < 0 ? -1 : 0)
        const count = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            if (this.open) clock.cancel(count)
        })()
        let ticks = 0
        await clock.tween(final < 0 ? 1100 : 2400 + final * 1700, (k) => {
            const eased = final < 0 ? easeOut(k) : k ** 1.5
            const now = CANDY_WIN_TIERS.filter(t => multiple * eased >= t.at).length - 1
            if (final >= 0 && now > tier) step(now)
            if (++ticks % 4 === 0) stage.hooks.sound('tick', Math.floor(k * 10))
            show(amount * eased, Math.abs(Math.sin(ticks * 0.8)))
        }, linear, 0, count)
        if (final >= 0 && tier < final) step(final)
        if (capped) step(final, 'max')
        show(amount, 0)
        void clock.tween(500, k => (digits.view.rotation = Math.sin(k * 20) * 0.05 * (1 - k)), linear, 0, digits.view)
        stage.hooks.sound(final >= 1 ? 'fanfare' : 'end')
        const before = this.taps
        await clock.tween(auto || final < 0 ? 1400 : 3200, () => {
            show(amount, 0)
            if (this.taps > before) clock.cancel(view)
        }, linear, 0, view)
        gob.dance = 0
        stage.world.heat = wasHot
        void stage.darken(0, 300)
        await clock.tween(260, (k) => {
            view.alpha = 1 - k
            view.scale.set(1 + k * 0.14)
        }, easeIn, 0, view)
        this.open = false
        view.destroy({ children: true })
    }
}

function middle(cells: readonly Cell[]) {
    return {
        x: cells.reduce((sum, c) => sum + cellX(c.col), 0) / cells.length,
        y: cells.reduce((sum, c) => sum + cellY(c.row), 0) / cells.length
    }
}

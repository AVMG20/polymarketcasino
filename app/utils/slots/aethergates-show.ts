// What happens on Aether Gates' stage, in which order: a spin with its tumbles, eggs and storm, the free spins, and counting out
// a win worth stopping for. The server's result is only played back.
import type { Sprite, Text } from 'pixi.js'
import { AG_MAX_WIN_MULT, AG_SCATTER_TRIGGER, type AetherBonusResult, type AetherBonusTier, type AetherPaySymbol, type AetherSequence, type AetherStep, type AetherSymbol, type Cell, type MultDrop } from '#shared/slots/aethergates'
import { AG_FONT, AG_NAMES, AG_STORM, AG_TINTS, AgNumber, agStorm } from './aethergates-art'
import { type AgStage, BOARD_H, cellX, cellY } from './aethergates-stage'
import { backOut, easeIn, easeOut, elastic, lerp, linear } from './piggyriot-clock'

/** From × bet, the lettering of each step up. */
export const AG_TIERS = [
    { key: 'big', at: 10 },
    { key: 'mighty', at: 30 },
    { key: 'divine', at: 100 },
    { key: 'aether', at: 500 },
    { key: 'max', at: AG_MAX_WIN_MULT }
] as const

export interface AgShowHooks {
    /** What the round has won so far, × bet. */
    total: (multiple: number) => void
    amount: (multiple: number) => string
    /** Back to the player's own speed. */
    calm: () => void
    /** How far the music leans in, 0 to 1. */
    heat: (level: number) => void
}

const cellsOf = (grid: AetherSymbol[][], symbol: AetherSymbol): Cell[] => grid.flatMap((rows, col) => rows.flatMap((s, row) => (s === symbol ? [{ col, row }] : [])))

export class AgShow {
    private taps = 0
    private open = false
    private won = 0
    /** What the round had won before the free spins. */
    private before: number | null = null

    constructor(private readonly stage: AgStage, private readonly hooks: AgShowHooks) {}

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
        this.stage.setMeter(0)
    }

    private show(multiple: number, pop = true) {
        this.hooks.total(multiple)
        if (this.before !== null) this.stage.setWon(this.hooks.amount(multiple - this.before), pop)
    }

    // --- a spin ---------------------------------------------------------------------------------------------------

    /** The board falls in. With two gates down the last columns make you wait. */
    async land(grid: AetherSymbol[][], mults: readonly MultDrop[], slow: boolean) {
        const { stage } = this
        const { owl } = stage
        const gates = grid.map(rows => rows.filter(s => s === 'scatter').length)
        const before = (col: number) => gates.slice(0, col).reduce((sum, n) => sum + n, 0)
        const near = (col: number) => slow && before(col) >= AG_SCATTER_TRIGGER - 1
        let heard = 0
        let teased = -1
        const watch = (col: number) => {
            owl.look((col - 2.5) / 2.5, 0.9)
            if (!near(col) || teased === col) return
            if (teased < 0) {
                owl.feel('wow', 5000)
                void stage.darken(this.before === null ? 0.32 : 0.18, 260)
            }
            teased = col
            stage.beam(col, true)
            stage.hooks.sound('tease', col)
        }
        owl.look(-1, 0.9)
        await stage.deal(grid, mults, col => (near(col) ? 700 : 0), (col) => {
            if (near(col)) stage.beam(col, false)
            for (let i = 0; i < gates[col]!; i++) {
                stage.hooks.sound('gate', heard++, (col - 2.5) * 0.2)
                stage.jolt(0.25 + heard * 0.12)
                owl.blaze(0.2 + heard * 0.2)
                if (heard >= AG_SCATTER_TRIGGER) stage.sheetFlash(0.8)
            }
            if (col < 5) watch(col + 1)
        })
        if (teased >= 0) {
            void stage.darken(0, 260)
            owl.feel(heard >= AG_SCATTER_TRIGGER ? 'joy' : 'calm', heard >= AG_SCATTER_TRIGGER ? 1800 : 300)
        }
        owl.look(0, 0.5)
    }

    /** Every tumble, and at the end the storm that multiplies them. */
    async play(sequence: AetherSequence, fast: boolean) {
        const { stage } = this
        const start = this.won
        let base = 0
        for (const [k, step] of sequence.steps.entries()) {
            base += step.stepPayMult
            const next = sequence.steps[k + 1]
            this.hooks.heat(Math.min(1, (k + 1) / 6 + agStorm(step.meterAfter) * 0.14))
            await this.tumble(step, k, start + base, fast || k >= 3)
            await stage.tumble(next?.grid ?? sequence.restGrid, next?.multipliers ?? sequence.restMults)
        }
        if (!sequence.steps.length) return
        this.won = start + sequence.winMult
        const { meterAfter: times } = sequence
        if (times > 1) {
            const power = Math.min(4, (sequence.winMult >= 5 ? 1 : 0) + (sequence.winMult >= 20 ? 1 : 0) + (sequence.winMult >= 60 ? 1 : 0) + (times >= 50 ? 1 : 0))
            const from = this.hooks.amount(base)
            await stage.multiply(from, k => this.hooks.amount(lerp(base, sequence.winMult, k)), power, fast)
            this.show(this.won)
        }
    }

    private async tumble(step: AetherStep, k: number, total: number, fast: boolean) {
        const { stage } = this
        const { clock, owl } = stage
        const of = new Map(step.wins.flatMap(w => w.cells.map(c => [`${c.col}:${c.row}`, w.symbol] as const)))
        const tint = (cell: Cell) => AG_TINTS[of.get(`${cell.col}:${cell.row}`) ?? 'star']
        stage.glow(step.winCells, tint)
        stage.hooks.sound('win', k)
        const good = step.stepPayMult >= 3
        owl.feel(good || k > 2 ? 'joy' : 'watch', 900)
        if (good || k > 1) owl.flap(Math.min(1.1, 0.45 + k * 0.14))
        for (const win of step.wins) {
            const x = win.cells.reduce((sum, c) => sum + cellX(c), 0) / win.count
            const y = win.cells.reduce((sum, c) => sum + cellY(c), 0) / win.count
            stage.chain(win.cells, AG_TINTS[win.symbol], Math.min(1.8, 0.8 + k * 0.14 + win.count / 40))
            void stage.float(this.hooks.amount(win.payMult), x, y, win.payMult >= 5 ? 92 : win.payMult >= 1 ? 74 : 60, fast ? 260 : 480)
        }
        const best = step.wins.reduce((a, b) => (b.payMult > a.payMult ? b : a))
        stage.say(`${best.count} ${this.name(best.symbol, best.count)} pay ${this.hooks.amount(best.payMult)}`)
        this.show(total)
        await stage.cheer(step.winCells)
        await clock.wait(fast ? 30 : 150)
        stage.glow(null)
        const hatching = step.multipliers.length
            ? stage.hatch(step.multipliers, (value) => {
                const now = stage.meter + value
                stage.setMeter(now)
            })
            : null
        const middle = { x: 0, y: BOARD_H / 2 }
        const order = step.winCells.map(cell => ({ cell, d: Math.hypot(cellX(cell) - middle.x, cellY(cell) - middle.y) })).sort((a, b) => a.d - b.d)
        stage.jolt(0.16 + Math.min(0.5, k * 0.07 + step.winCells.length * 0.008))
        await Promise.all(order.map(async ({ cell }, i) => {
            await clock.wait(i * Math.min(22, 320 / order.length))
            stage.shatter(cell, i)
        }))
        await hatching
        if (stage.meter !== step.meterAfter) stage.setMeter(step.meterAfter)
        await clock.wait(hatching ? (fast ? 90 : 220) : fast ? 30 : 110)
    }

    private name(symbol: AetherPaySymbol, count: number) {
        return AG_NAMES[symbol][count === 1 ? 0 : 1]
    }

    // --- the free spins --------------------------------------------------------------------------------------------------

    async feature(bonus: AetherBonusResult, tier: AetherBonusTier, start: { grid: AetherSymbol[][], spins: number }, fast: boolean, arrived: () => void) {
        const { stage } = this
        const { clock, owl } = stage
        const gates = cellsOf(start.grid, 'scatter')
        const isSuper = tier === 'super'
        stage.say('The gates are opening')
        owl.feel('wrath', 4000)
        owl.settle('watch')
        stage.glow(gates, () => AG_TINTS.scatter)
        stage.hooks.sound('awake')
        void stage.darken(0.3, 400)
        await stage.cheer(gates)
        // Each gate throws its light at the owl.
        for (const gate of gates) {
            stage.bolts.strike([{ x: cellX(gate), y: cellY(gate) }, owl.eye(gate.col < 3 ? -1 : 1)], AG_TINTS.scatter, { width: 6, life: 520, branches: 2 })
            stage.jolt(0.5)
            owl.blaze(1)
            stage.sheetFlash(0.5)
            await clock.wait(210)
        }
        await stage.cheer(gates)
        stage.glow(null)
        void owl.spread(1, 420)
        const name = isSuper ? 'Super spins' : 'Free spins'
        await stage.wingsOver('storm', () => {
            void stage.darken(0, 10)
            stage.setSpins(start.spins, name)
            stage.setWon(this.hooks.amount(0), false)
            stage.say('The storm never lets go of what it has')
            this.before = this.won
            void owl.spread(stage.wingsAt, 900)
            arrived()
        })
        await this.title(isSuper ? 'super' : 'free', `${start.spins} spins. The storm keeps every egg it takes.`)
        await stage.hangPlates(true)
        let left = start.spins
        for (const [i, spin] of bonus.spins.entries()) {
            this.hooks.calm()
            stage.setSpins(--left, name)
            stage.say(left ? `Spin ${i + 1}` : 'The last spin')
            owl.look(0, 0)
            await stage.sweep()
            const first = spin.sequence.steps[0]
            const grid = first?.grid ?? spin.sequence.restGrid
            await this.land(grid, first?.multipliers ?? spin.sequence.restMults, bonus.spins.length > start.spins || spin.scatterCount > 0)
            await this.play(spin.sequence, fast)
            if (spin.retriggered) {
                left = bonus.totalSpins - spin.round
                await this.more(left, name)
            }
            await clock.wait(fast ? 60 : 240)
        }
        this.hooks.calm()
        await clock.wait(260)
    }

    /** Gates in the storm: more of it. */
    private async more(left: number, name: string) {
        const { stage } = this
        stage.hooks.sound('extra')
        stage.owl.feel('joy', 2000)
        stage.owl.flap(1.2)
        stage.sheetFlash(1)
        stage.jolt(0.8)
        void stage.darken(0.5, 200)
        const { view, size } = this.letters('more', stage.floor * 0.45, 620)
        await stage.clock.tween(420, k => view.scale.set(size * k), backOut(2), 0, view)
        stage.setSpins(left, name)
        await stage.clock.wait(760)
        void stage.darken(0, 260)
        await stage.clock.tween(220, (k) => {
            view.alpha = 1 - k
            view.y -= 3
        }, easeIn, 0, view)
        view.destroy()
    }

    /** What the storm brought in: counted out when it is big, else just named. */
    async farewell(amount: number, multiple: number, format: (value: number) => string, fast: boolean) {
        if (multiple >= AG_TIERS[0].at) return this.celebrate(amount, multiple, format, fast, true)
        await this.title('total', amount > 0 ? `You won ${format(amount)}` : 'Not this time')
    }

    async home(grid: AetherSymbol[][], mults: readonly MultDrop[], arrived: () => void) {
        const { stage } = this
        this.before = null
        void stage.owl.spread(1, 420)
        await stage.wingsOver('day', () => {
            void stage.hangPlates(false)
            stage.setMeter(0)
            stage.rest(grid, mults)
            void stage.rise(false, 10)
            stage.say('')
            stage.owl.settle('calm')
            void stage.owl.spread(0.5, 900)
            arrived()
        })
    }

    // --- big words ----------------------------------------------------------------------------------------------------------

    private letters(name: string, y: number, wide: number): { view: Sprite, size: number } {
        const { stage } = this
        const view = stage.art.piece('letters', `title-${name}`, stage.top)
        view.position.set(stage.width / 2, y)
        return { view, size: Math.min(stage.width * 0.94, wide * Math.max(0.72, stage.scale)) / view.texture.width }
    }

    private async title(name: string, under: string) {
        const { stage } = this
        const { clock } = stage
        const y = stage.floor * 0.44
        void stage.darken(0.5, 200)
        const { view, size } = this.letters(name, y, 800)
        const line: Text = new stage.art.P.Text({ text: under, style: { fontFamily: AG_FONT, fontSize: Math.min(28, stage.width / 20), fill: 0xffefcf, stroke: { color: 0x0c1250, width: 6, join: 'round' }, align: 'center', wordWrap: true, wordWrapWidth: stage.width * 0.9 }, resolution: 2 })
        line.anchor.set(0.5, 0)
        line.position.set(stage.width / 2, y + view.texture.height * size * 0.52 + 8)
        line.alpha = 0
        stage.top.addChild(line)
        await clock.tween(230, (k) => {
            view.scale.set(size * lerp(2.6, 1, k))
            view.alpha = Math.min(1, k * 2)
        }, easeIn, 0, view)
        stage.hooks.sound('title')
        stage.jolt(1)
        stage.sheetFlash(1)
        void stage.blind(0.4)
        stage.fountain(14, 0.8)
        void clock.tween(560, k => view.scale.set(size * lerp(1.14, 1, k), size * lerp(0.84, 1, k)), elastic(2.2, 5), 0, view)
        await clock.tween(260, k => (line.alpha = k))
        await clock.wait(1350)
        void stage.darken(0, 260)
        await clock.tween(240, (k) => {
            view.y = y - 110 * k
            view.alpha = line.alpha = 1 - k
        }, easeIn, 0, line)
        clock.cancel(view)
        view.destroy()
        line.destroy()
    }

    /** Count a win out, step by step up the tiers. Tap to jump to the end, tap again to go on. */
    async celebrate(amount: number, multiple: number, format: (value: number) => string, fast: boolean, over = false) {
        if (multiple < AG_TIERS[0].at) return
        const { stage } = this
        const { clock, art, owl } = stage
        const goal = AG_TIERS.findLastIndex(t => multiple >= t.at)
        this.open = true
        this.taps = 0
        const risen = stage.rise(true)
        const rays = new art.P.Graphics()
        const far = Math.hypot(stage.width, stage.height)
        for (let i = 0; i < 14; i++) {
            const a = i / 14 * Math.PI * 2
            rays.poly([0, 0, Math.cos(a - 0.1) * far, Math.sin(a - 0.1) * far, Math.cos(a + 0.1) * far, Math.sin(a + 0.1) * far]).fill({ color: AG_STORM[2].color, alpha: 0.2 })
        }
        const wide = stage.cut === 'wide'
        const middle = stage.floor * (wide ? 0.8 : 0.72)
        rays.position.set(stage.width / 2, stage.floor * 0.4)
        rays.blendMode = 'add'
        rays.alpha = 0
        stage.behind.addChild(rays)
        void clock.tween(120_000, k => (rays.rotation = stage.quiet ? 0 : k * 20), linear, 0, rays)
        void clock.tween(500, k => (rays.alpha = k), linear)
        await risen
        const height = Math.min(stage.floor * 0.2, stage.width * 0.2, 150)
        const digits = new AgNumber(art, 'g', stage.top)
        digits.view.position.set(stage.width / 2, middle)
        const widest = () => digits.fit(height, stage.width * 0.92)
        digits.set(format(amount))
        const full = widest()
        let title: ReturnType<AgShow['letters']> | null = null
        let tier = -1
        const step = (next: number) => {
            tier = next
            if (title) {
                clock.cancel(title.view)
                title.view.destroy()
            }
            const t = title = this.letters(AG_TIERS[next]!.key, middle - height * 0.98, 560 + next * 50)
            void clock.tween(460, k => t.view.scale.set(t.size * lerp(1.8, 1, k)), backOut(1.6), 0, t.view)
            stage.hooks.sound('tier', next)
            stage.jolt(0.6 + next * 0.2)
            stage.sheetFlash(0.6 + next * 0.1)
            if (next) void stage.blind(0.25 + next * 0.1)
            stage.fountain(22 + next * 22, 1 + next * 0.08)
            owl.flap(0.9 + next * 0.15, 720)
            owl.blaze(0.8 + next * 0.1)
            for (const side of [-1, 1]) {
                const eye = owl.eye(side)
                stage.bolts.strike([eye, { x: side * stage.width / stage.scale * 0.42, y: eye.y - 160 }], AG_STORM[Math.min(4, next + 1)]!.color, { width: 5 + next * 1.5, life: 460, branches: 2 + next })
            }
        }
        const count = {}
        let ticked = 0
        const watch = (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(count)
        })()
        await clock.tween((fast ? 800 : 1500) + goal * (fast ? 500 : 1250), (k) => {
            // Even on a log scale, so the early tiers don't fly by.
            const at = multiple * (Math.exp(k * 3) - 1) / (Math.exp(3) - 1)
            const now = AG_TIERS.findLastIndex(t => at >= t.at)
            if (now > tier) step(now)
            digits.set(format(amount * at / multiple))
            digits.view.scale.set(Math.min(full * 1.2, widest()) * (0.8 + 0.2 * k))
            if (k * 26 > ticked) stage.hooks.sound('tick', ++ticked * 14 / 26)
        }, linear, 0, count)
        this.open = false
        await watch
        if (tier < goal) step(goal)
        this.open = true
        this.taps = 0
        digits.set(format(amount))
        stage.hooks.sound('finish', goal)
        stage.fountain(40 + goal * 24, 1.1)
        owl.flap(1.4, 800)
        void clock.tween(700, k => digits.view.scale.set(full * lerp(1.3, 1, k)), elastic(2.4, 5), 0, digits.view)
        const until = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(until)
        })()
        await clock.tween(fast ? 1100 : 2000 + goal * 450, () => {}, linear, 0, until)
        this.open = false
        const last = title as ReturnType<AgShow['letters']> | null
        clock.cancel(digits.view)
        const back = over ? Promise.resolve() : stage.rise(false)
        await clock.tween(240, (k) => {
            digits.view.alpha = rays.alpha = 1 - k
            if (last) last.view.alpha = 1 - k
        }, easeOut)
        clock.cancel(rays)
        if (last) {
            clock.cancel(last.view)
            last.view.destroy()
        }
        rays.destroy()
        digits.view.destroy({ children: true })
        await back
    }
}

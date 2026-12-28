// What happens on Xeno Slot's stage, in which order: a landing with its suspense, winning lines, the abduction, and counting
// out a haul worth stopping for. The server's result is only played back.
import type { Sprite, Text } from 'pixi.js'
import { XS_BONUS_SPINS, XS_BONUS_TRIGGER, XS_MAX_WIN, type Cell, type XsBonus, type XsLineWin, type XsSymbol, type XsWave } from '#shared/slots/xenoslot'
import { backOut, clamp, easeIn, elastic, lerp, linear } from './piggyriot-clock'
import { cellKey } from './xenoslot-herd'
import type { XenoStage } from './xenoslot-stage'

/** From × bet, the poster of each step up. */
export const XENO_TIERS = [
    { key: 'cow', at: 10 },
    { key: 'udder', at: 30 },
    { key: 'world', at: 100 },
    { key: 'max', at: XS_MAX_WIN }
] as const

type Grid = readonly (readonly XsSymbol[])[]

export interface XenoShowHooks {
    /** What the round has won so far, × bet. */
    total: (multiple: number) => void
    amount: (multiple: number) => string
    /** Back to the player's own speed. */
    calm: () => void
    /** 0 to 1: how well the bonus goes. */
    heat: (level: number) => void
}

export class XenoShow {
    private taps = 0
    private open = false
    private won = 0

    constructor(private readonly stage: XenoStage, private readonly hooks: XenoShowHooks) {}

    /** A show that listens to taps itself is on. */
    get running() {
        return this.open
    }

    tap() {
        this.taps++
    }

    reset() {
        this.won = 0
    }

    private add(multiple: number) {
        this.won += multiple
        this.hooks.total(this.won)
    }

    // --- a spin -------------------------------------------------------------------------------------------------------

    /** The reels stop. With two cows in the beam every next reel takes its time. */
    async land(grid: Grid, slow: boolean) {
        const { stage } = this
        const { clock, reels, ship, hooks } = stage
        const jobs: Promise<void>[] = []
        let seen = 0
        let heard = 0
        const mark = (col: number) => {
            grid[col]!.forEach((symbol, row) => {
                if (symbol !== 'bonus' && symbol !== 'wild') return
                const cell = { col, row }
                const { x, y } = reels.at(cell)
                reels.pop(cell, symbol === 'bonus' ? 1 : 0.6)
                stage.sparks(x, y, symbol === 'bonus' ? 14 : 7, symbol === 'bonus' ? [0x8dff3c, 0xffffff] : [0xffc531, 0xffffff])
                if (symbol === 'wild') return hooks.sound('wild', col, stage.pan(col))
                hooks.sound('bonus', heard++, stage.pan(col))
                reels.crop(cell)?.gasp(700)
                stage.jolt(0.2 + heard * 0.12)
                if (heard > 1) ship.feel(heard >= XS_BONUS_TRIGGER ? 'joy' : 'wow', 1300, 0.5)
            })
        }
        for (let col = 0; col < grid.length; col++) {
            const tease = slow && seen === XS_BONUS_TRIGGER - 1
            if (tease) {
                await Promise.all(jobs)
                hooks.sound('riser')
                ship.heat = 0.8
                void stage.darken(0.28, 240)
                await stage.teaseOn(col)
                await clock.wait(780)
            } else if (col) await clock.wait(112)
            const job = reels.stop(col, grid[col]!).then(() => mark(col))
            jobs.push(job)
            seen += grid[col]!.filter(s => s === 'bonus').length
            if (tease) await job
        }
        await Promise.all(jobs)
        ship.heat = 0
        void stage.darken(0, 200)
        stage.teaseOff()
        stage.landed()
    }

    /** Every winning line at once. */
    async lines(lines: readonly XsLineWin[], fast: boolean) {
        const { stage } = this
        const { clock, reels, ship, hooks } = stage
        const cells = [...new Map(lines.flatMap(l => l.cells).map(c => [cellKey(c), c])).values()]
        const pay = lines.reduce((sum, l) => sum + l.win, 0)
        const best = lines.reduce((a, b) => (b.win > a.win ? b : a))
        const good = pay >= 5
        reels.fade(new Set(cells.map(cellKey)))
        stage.glowAt(cells, 0x6dff3a)
        reels.cheer(cells, good ? 1.25 : 0.9)
        hooks.sound('zap', best.count)
        hooks.sound(good ? 'winBig' : 'win', Math.min(6, Math.log2(1 + pay) * 1.6))
        ship.feel(good ? 'rich' : 'joy', good ? 1800 : 900, good ? 1 : 0.4)
        if (pay >= 1) void stage.levitate(clamp(Math.log10(pay) / 2, 0.08, 1))
        if (good) stage.jolt(0.55)
        this.add(pay)
        const { x, y } = reels.at(best.cells[1]!)
        void stage.float(this.hooks.amount(pay), x + 100 * (best.count - 3), y - 6, good ? 104 : pay >= 1 ? 84 : 68, 0xffe45a, good ? 820 : 380)
        await Promise.all(lines.map((l, i) => clock.wait(i * 60).then(() => stage.bolt(l.line, l.count, good ? 420 : 300))))
        if (good) for (const cell of cells) stage.sparks(reels.at(cell).x, reels.at(cell).y, 6)
        await clock.wait(good ? 900 : fast ? 300 : 460)
    }

    /** One line on its own, while nothing else happens. */
    async line(line: XsLineWin) {
        const { stage } = this
        stage.clearWin()
        stage.reels.fade(new Set(line.cells.map(cellKey)))
        stage.glowAt(line.cells, 0x6dff3a)
        stage.reels.cheer(line.cells, 0.7)
        await stage.bolt(line.line, line.count, 300)
    }

    // --- the bonus ------------------------------------------------------------------------------------------------------

    async bonus(bonus: XsBonus, cells: readonly Cell[], arrived: () => void) {
        const { stage } = this
        const { clock, reels, ship, hooks, herd } = stage
        stage.clearWin()
        stage.reels.fade(new Set(cells.map(cellKey)))
        stage.glowAt(cells, 0x8dff3c)
        hooks.sound('alarm')
        ship.feel('wow', 1600, 1)
        void stage.levitate(0.7)
        for (let i = 0; i < 2; i++) {
            stage.jolt(0.5)
            hooks.sound('moo', i, 0)
            reels.cheer(cells, 1.4)
            await clock.wait(620)
        }
        const before = this.won
        await stage.takeBarn(() => {
            stage.clearWin()
            stage.setSpins(XS_BONUS_SPINS)
            stage.setTaken(0)
            stage.say('')
            arrived()
        })
        const seeds = this.seeds(bonus)
        await this.poster('bonus', `${XS_BONUS_SPINS} spins. Only the cows the ship takes pay.`, seeds)

        let taken = 0
        const take = (value: number) => {
            taken += value
            this.won = before + taken
            this.hooks.total(this.won)
            stage.setTaken(taken)
            this.hooks.heat(Math.min(1, taken / 60))
        }
        for (const wave of bonus.waves) {
            this.hooks.calm()
            stage.setSpins(wave.spinsLeft)
            stage.say(wave.spinsLeft ? `Spin ${wave.round} of ${XS_BONUS_SPINS}` : 'Last spin')
            await this.wave(wave, take)
        }
        this.hooks.calm()
        const left = herd.cows.size
        if (left) {
            stage.say(left === 1 ? 'This one got away' : `${left} cows got away`)
            hooks.sound('moo', 0, 0)
            await clock.wait(500)
            await herd.scatter()
        }
        return taken
    }

    /** The cows of the bonus symbols are the first on the field. */
    private async seeds(bonus: XsBonus) {
        const { herd } = this.stage
        await Promise.all(bonus.seed.map((coin, i) => herd.drop(coin, 260 + i * 190, i)))
    }

    private async wave(wave: XsWave, take: (value: number) => void) {
        const { stage } = this
        const { clock, herd, ship, hooks } = stage
        const landing = wave.coins.length + wave.glovers.length + wave.collectors.length
        await herd.search(wave.spinning, wave.collectors.length ? 600 : 430)
        if (!landing) {
            hooks.sound('cricket')
            await clock.wait(170)
            return
        }
        const coins = wave.coins.toSorted((a, b) => a.value - b.value || a.cell.col - b.cell.col)
        await Promise.all(coins.map((coin, i) => herd.drop(coin, i * 120, i)))
        if (coins.some(c => c.value >= 5)) ship.feel('rich', 900, 0.4)
        for (const { cell, mult } of wave.glovers) await herd.drum(cell, mult)
        for (const { cell, mult, upgrades } of wave.glovers) {
            if (upgrades.length) ship.feel('joy', 1200, 0.6)
            await herd.burst(cell, mult, upgrades)
        }
        if (wave.collectors.length) await this.visit(wave, take)
        await clock.wait(150)
    }

    /** The ship comes for them, once for every circle in the grass. */
    private async visit(wave: XsWave, take: (value: number) => void) {
        const { stage } = this
        const { clock, herd, ship, hooks } = stage
        await Promise.all(wave.collectors.map(({ cell }, i) => herd.circle(cell, i * 240)))
        ship.feel(wave.collected ? 'rich' : 'joy', 4000, 0.5)
        ship.heat = 1
        for (const [i, { cell, collected }] of wave.collectors.entries()) {
            hooks.sound('fly', i, stage.pan(cell.col))
            const at = await stage.shipOver(cell, i ? 460 : 640)
            hooks.sound('beam', collected ? 1.6 : 0.6, stage.pan(cell.col))
            await ship.beam(true, at.far, 350)
            if (!collected) {
                stage.say('Nobody home')
                ship.feel('wow', 900)
                await clock.wait(520)
                await ship.beam(false, at.far, 350)
                continue
            }
            const last = i === wave.collectors.length - 1
            if (!last) stage.say('They copy the whole herd')
            const label = stage.art.text('', 78, 0xffe45a, ship.view, 0.2)
            label.y = 66
            let carry = 0
            let fit = 1
            await herd.abduct(at.x, at.y, !last, (value, n, of) => {
                carry += value
                label.text = this.hooks.amount(n === of - 1 ? collected : carry)
                label.scale.set(1)
                fit = Math.min(1, 330 / label.width)
                void clock.tween(190, k => label.scale.set(fit * lerp(1.4, 1, k)), backOut(2), 0, label)
                ship.gulp(1)
                hooks.sound('aboard', n, stage.pan(cell.col))
                stage.jolt(0.12)
            })
            await ship.beam(false, at.far, 350, 160)
            const huge = collected >= 10
            hooks.sound('haul', collected >= 50 ? 3 : collected >= 10 ? 2 : collected >= 2 ? 1 : 0)
            stage.jolt(huge ? 1.1 : 0.5)
            stage.sparks(at.x, at.y, huge ? 50 : 22)
            if (huge) stage.rise(18, 1)
            ship.feel('joy', 1500, 1)
            take(collected)
            await clock.tween(huge ? 800 : 480, k => label.scale.set(fit * lerp(1.7, 1.1, k)), elastic(2.4, 5), 0, label)
            clock.cancel(label)
            label.destroy()
        }
        ship.heat = 0.5
        herd.clearCircles()
        hooks.sound('fly', 2, 0.3)
        await stage.shipHome(480)
    }

    async home(grid: Grid, arrived: () => void) {
        const { stage } = this
        await stage.returnBarn(() => {
            stage.rest(grid)
            stage.say('')
            arrived()
        })
    }

    // --- posters -----------------------------------------------------------------------------------------------------------

    private letters(name: string, y: number, wide: number): { view: Sprite, size: number } {
        const { stage } = this
        const view = stage.art.sprite(`title-${name}`, stage.top)
        view.anchor.set(0.5)
        view.position.set(stage.width / 2, y)
        return { view, size: Math.min(stage.width * 0.94, wide) / view.texture.width }
    }

    async poster(name: string, under: string, meanwhile?: Promise<void>) {
        const { stage } = this
        const { clock } = stage
        const y = stage.floor * 0.42
        void stage.darken(0.62, 200)
        const { view, size } = this.letters(name, y, Math.min(900, stage.floor * 1.3))
        const line = stage.art.text(under, Math.min(38, stage.width / 16), 0xfff1d2, stage.top)
        line.position.set(stage.width / 2, y + view.texture.height * size * 0.5 + 30)
        line.scale.set(Math.min(1, stage.width * 0.92 / Math.max(1, line.width)))
        line.alpha = 0
        await clock.tween(260, (k) => {
            view.scale.set(size * lerp(2.8, 1, k))
            view.alpha = Math.min(1, k * 2)
            view.rotation = lerp(0.12, 0, k)
        }, easeIn, 0, view)
        stage.hooks.sound('title')
        stage.jolt(0.9)
        void clock.tween(620, k => view.scale.set(size * lerp(1.15, 1, k), size * lerp(0.82, 1, k)), elastic(2.2, 5), 0, view)
        await clock.tween(260, k => (line.alpha = k))
        await clock.wait(1500)
        void stage.darken(0, 260)
        await clock.tween(280, (k) => {
            view.y = y - 260 * k
            view.scale.set(size * (1 - 0.35 * k), size * (1 + 0.3 * k))
            view.alpha = line.alpha = 1 - k
        }, easeIn, 0, line)
        clock.cancel(view)
        view.destroy()
        line.destroy()
        await meanwhile
    }

    /**
     * Count a haul out, step by step up the posters, in the beam of the ship. Tap to jump to the end, tap again to go on.
     */
    async celebrate(amount: number, multiple: number, format: (value: number) => string, fast: boolean) {
        if (multiple < XENO_TIERS[0].at) return
        const { stage } = this
        const { clock, art, ship } = stage
        const goal = XENO_TIERS.findLastIndex(t => multiple >= t.at)
        this.open = true
        this.taps = 0
        void stage.darken(0.78, 260)
        const low = stage.floor < 420
        const middle = stage.floor * (low ? 0.8 : 0.74)
        const height = clamp(stage.floor * 0.17, 44, 150)
        const k0 = clamp(Math.min(stage.floor / 760, stage.width / 560), 0.42, 1.15)
        const shipY = low ? 40 : stage.floor * 0.18
        ship.feel('rich', 60_000, 1)
        ship.heat = 1
        stage.hooks.sound('fly', 0, 0)
        await ship.fly(stage.width / 2, shipY, k0, 420)
        void ship.beam(true, (stage.height - shipY) / k0, Math.min(stage.width * 0.92, 1100) / k0, 260)
        stage.hooks.sound('beam', 2.4, 0)

        const digits: Text = art.text(format(amount), height, 0xffe45a, stage.top, 0.18)
        digits.position.set(stage.width / 2, middle)
        const full = Math.min(1, stage.width * 0.88 / digits.width)
        const pop = Math.min(1.35, stage.width * 0.98 / digits.width / full)
        const afloat = {}
        void clock.tween(120_000, k => (digits.y = middle + (stage.quiet ? 0 : Math.sin(k * 260) * 7)), linear, 0, afloat)
        let title: ReturnType<XenoShow['letters']> | null = null
        let tier = -1
        const step = (next: number) => {
            tier = next
            if (title) {
                clock.cancel(title.view)
                title.view.destroy()
            }
            const t = title = this.letters(XENO_TIERS[next]!.key, middle - height * 0.62 - stage.floor * 0.13, Math.min(stage.floor * (low ? 0.9 : 1.05), 640 + next * 90))
            void clock.tween(520, (k) => {
                t.view.scale.set(t.size * lerp(1.9, 1, k))
                t.view.rotation = lerp(next % 2 ? 0.1 : -0.1, 0, k)
            }, backOut(1.6), 0, t.view)
            stage.hooks.sound('tier', next)
            stage.jolt(0.7 + next * 0.25)
            void stage.flash(0.35 + next * 0.12, 360)
            stage.rise(30 + next * 26, 1 + next * 0.12)
            ship.feel(next ? 'joy' : 'rich', 60_000, 1)
            ship.gulp(1.6)
        }
        const count = {}
        let ticked = 0
        const watch = (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(count)
        })()
        await clock.tween((fast ? 1100 : 1700) + goal * (fast ? 700 : 1400), (k) => {
            // Even on a log scale, so the early posters don't fly by.
            const at = multiple * (Math.exp(k * 3) - 1) / (Math.exp(3) - 1)
            const now = XENO_TIERS.findLastIndex(t => at >= t.at)
            if (now > tier) step(now)
            digits.text = format(amount * at / multiple)
            digits.scale.set(full * (0.78 + 0.22 * k))
            if (k * 28 > ticked) stage.hooks.sound('tick', ++ticked * 14 / 28)
        }, linear, 0, count)
        this.open = false
        await watch
        if (tier < goal) step(goal)
        this.open = true
        this.taps = 0
        digits.text = format(amount)
        stage.hooks.sound('finish', goal)
        stage.rise(40 + goal * 26, 1.15)
        void clock.tween(760, k => digits.scale.set(full * lerp(pop, 1, k)), backOut(1.4), 0, digits)
        const until = {}
        void (async () => {
            while (this.open && !this.taps) await clock.wait(16)
            clock.cancel(until)
        })()
        await clock.tween(fast ? 1300 : 2100 + goal * 500, () => {}, linear, 0, until)
        this.open = false
        void stage.darken(0, 340)
        void ship.beam(false, (stage.height - shipY) / k0, Math.min(stage.width * 0.92, 1100) / k0, 240)
        ship.calm()
        ship.heat = 0
        clock.cancel(digits)
        clock.cancel(afloat)
        const last = title as ReturnType<XenoShow['letters']> | null
        if (last) clock.cancel(last.view)
        const y = digits.y
        // Beamed up, like everything else.
        await clock.tween(320, (k) => {
            digits.y = lerp(y, shipY + 60, k)
            digits.scale.set(full * (1 - 0.9 * k), full * (1 - 0.7 * k))
            digits.alpha = 1 - k ** 3
            if (last) {
                last.view.alpha = 1 - k
                last.view.scale.set(last.size * (1 - 0.5 * k))
            }
        }, easeIn, 0, digits)
        last?.view.destroy()
        digits.destroy()
        await stage.shipHome(420)
    }

    /** A bonus too small for a poster still says what it brought. */
    async sum(multiple: number) {
        const { stage } = this
        stage.hooks.sound(multiple ? 'finish' : 'cricket', 0)
        if (multiple) stage.ship.feel('joy', 1400, 1)
        await stage.float(multiple ? this.hooks.amount(multiple) : 'Not a single cow', 0, stage.boardH / 2, multiple ? 130 : 84, 0xffe45a, 1300)
    }
}

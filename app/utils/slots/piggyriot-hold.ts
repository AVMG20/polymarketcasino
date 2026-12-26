// Piggy Riot's hold & spin on the stage: the reels become deposit boxes, coins lock in them,
// and every event of the round (blasts, collects, gilding, new rows, an encore) plays from the
// server's result. The board here is only a mirror of it.
import type { Container, Sprite, Text } from 'pixi.js'
import { PIG_COLORS, PIG_COLS, PIG_ROW_COINS, PIG_ROWS, pigCoinWorth, type PigCell, type PigCoin, type PigColor, type PigFeature, type PigHoldEvent, type PigHoldResult, type PigJackpot } from '#shared/slots/piggyriot'
import { CELL_H, CELL_W } from './piggyriot-art'
import { backOut, bounce, clamp, easeIn, easeInOut, easeOut, elastic, lerp, linear, rand } from './piggyriot-clock'
import { DigitLine, showTitle } from './piggyriot-show'
import { FONT, PIG_TINTS, PIG_X, PigStage } from './piggyriot-stage'

const SCALE = CELL_W / 320
const key = (cell: PigCell) => `${cell.col}:${cell.row}`
const JACKPOTS = new Set(['mini', 'minor', 'major'])

export interface HoldHooks {
    /** Coins as the player reads them. */
    amount: (multiple: number) => string
    /** The board's worth so far, × bet. */
    total: (multiple: number) => void
    message: (text: string) => void
    left: (respins: number | null) => void
    heat: (heat: number) => void
    /** A respin starts: a hurried round slows down again here. */
    beat: () => void
    /** A pig burst (an encore): remember it. */
    smashed: (color: PigColor) => void
}

export const FEATURE_TITLES: Record<PigFeature, string> = {
    'red': 'boom', 'blue': 'grow', 'gold': 'greed', 'red-blue': 'red-blue', 'red-gold': 'red-gold', 'blue-gold': 'blue-gold', 'riot': 'riot'
}

export const featureOf = (pigs: readonly PigColor[]) => (pigs.length === 3 ? 'riot' : PIG_COLORS.filter(c => pigs.includes(c)).join('-')) as PigFeature

class CoinView {
    readonly view: Container
    private readonly face: Sprite
    private readonly label: Text
    private readonly tag: Text
    private readonly tagBack: Sprite

    constructor(private readonly stage: PigStage, public coin: PigCoin, private readonly amount: (multiple: number) => string) {
        const { P, art } = stage
        this.view = new P.Container()
        this.face = new P.Sprite()
        this.face.anchor.set(0.5)
        this.label = new P.Text({ text: '', style: { fontFamily: FONT, fontSize: 38, fill: 0x5a2404, align: 'center' }, resolution: 2.5 })
        this.label.anchor.set(0.5)
        this.tagBack = new P.Sprite(art.get('soft'))
        this.tagBack.anchor.set(0.5)
        this.tagBack.tint = 0xb00c28
        this.tagBack.position.set(44, -40)
        this.tagBack.scale.set(0.62)
        this.tag = new P.Text({ text: '', style: { fontFamily: FONT, fontSize: 25, fill: 0xfff3da, stroke: { color: 0x7d0a1c, width: 7, join: 'round' } }, resolution: 2.5 })
        this.tag.anchor.set(0.5)
        this.tag.position.set(44, -40)
        this.view.addChild(this.face, this.label, this.tagBack, this.tag)
        this.view.position.copyFrom(PigStage.cell(coin.col, coin.row))
        this.set(coin)
    }

    set(coin: PigCoin) {
        this.coin = { ...coin }
        const { kind } = coin
        this.face.texture = this.stage.art.get(kind)
        this.face.scale.set(SCALE * (kind === 'piglet' ? 0.92 : 0.96))
        this.face.y = kind === 'piglet' ? -9 : 0
        const jackpot = JACKPOTS.has(kind)
        const armed = (kind === 'bomb' || kind === 'mega') && coin.blast
        this.write(armed ? `×${coin.blast}` : pigCoinWorth(coin))
        this.label.style.fill = armed || jackpot || kind === 'piglet' ? 0xfff3da : 0x5a2404
        this.label.style.stroke = kind === 'piglet' ? { color: 0x5a0a1c, width: 8, join: 'round' } : { color: 0xffe08a, width: 0 }
        this.label.y = jackpot ? 17 : kind === 'piglet' ? 41 : armed ? 7 : 0
        const boosted = coin.mult > 1 && !armed
        this.tag.visible = this.tagBack.visible = boosted
        if (boosted) this.tag.text = `×${coin.mult}`
    }

    /** Show a worth (or a word) without changing the coin. */
    write(worth: number | string) {
        const text = typeof worth === 'string' ? worth : worth > 0 ? this.amount(worth) : ''
        if (this.label.text !== text) this.label.text = text
        this.label.scale.set(1)
        const room = this.coin.kind === 'piglet' ? 120 : JACKPOTS.has(this.coin.kind) ? 72 : 80
        const size = this.coin.kind === 'piglet' ? 0.86 : JACKPOTS.has(this.coin.kind) ? 0.7 : 1
        this.label.scale.set(Math.min(size, room / Math.max(1, this.label.width)))
    }

    pop(size = 1.25, ms = 380) {
        return this.stage.clock.tween(ms, k => this.view.scale.set(lerp(size, 1, k)), elastic(2, 5), 0, this)
    }
}

export class PigHold {
    private readonly coins = new Map<string, CoinView>()
    private readonly boxes: Container
    private readonly ghosts: Container
    private readonly pieces: Container
    private readonly counter: Container
    private readonly count: DigitLine
    private readonly pips: Text
    private readonly emblems: Sprite[] = []
    private rows = PIG_ROWS
    private pigs: PigColor[] = []
    private left = 3

    constructor(private readonly stage: PigStage, private readonly hooks: HoldHooks) {
        const { P } = stage
        this.boxes = new P.Container()
        this.ghosts = new P.Container()
        this.pieces = new P.Container()
        stage.board.addChild(this.boxes, this.ghosts, this.pieces)
        this.counter = new P.Container()
        this.count = new DigitLine(stage)
        this.pips = new P.Text({ text: 'RESPINS', style: { fontFamily: FONT, fontSize: 21, fill: 0xfff1d6, letterSpacing: 2, stroke: { color: 0x4a0512, width: 7, join: 'round' } }, resolution: 2.5 })
        this.pips.anchor.set(0.5)
        this.pips.y = -4
        this.count.view.y = -84
        this.count.view.scale.set(0.98)
        this.counter.addChild(this.count.view, this.pips)
    }

    private at(cell: PigCell) {
        return PigStage.cell(cell.col, cell.row)
    }

    private sound(name: Parameters<PigStage['hooks']['sound']>[0], k = 0, x = 0) {
        this.stage.hooks.sound(name, k, this.stage.pan(x))
    }

    private box(col: number, row: number, delay: number) {
        const s = new this.stage.P.Sprite(this.stage.art.get('cell'))
        s.anchor.set(0.5)
        s.position.copyFrom(this.at({ col, row }))
        const [w, h] = [CELL_W / 320, CELL_H / 282]
        s.scale.set(w, 0)
        this.boxes.addChild(s)
        return this.stage.clock.tween(300, k => s.scale.set(w, h * k), backOut(1.2), delay)
    }

    private showLeft(n: number) {
        this.left = n
        this.hooks.left(n)
        this.count.set(String(n))
        void this.stage.clock.tween(460, k => this.counter.scale.set(lerp(1.5, 1, k)), elastic(2, 5), 0, this.counter)
        this.hooks.heat(n === 1 ? 1 : n === 2 ? 0.5 : 0.2)
    }

    private place(coin: PigCoin): CoinView {
        const view = new CoinView(this.stage, coin, this.hooks.amount)
        this.coins.get(key(coin))?.view.destroy({ children: true })
        this.coins.set(key(coin), view)
        this.pieces.addChild(view.view)
        return view
    }

    private get worth(): number {
        let sum = 0
        for (const { coin } of this.coins.values()) sum += pigCoinWorth(coin)
        return sum
    }

    private tell() {
        this.hooks.total(this.worth)
    }

    private thud(x: number, y: number, tint = 0xffe2a0) {
        this.stage.fx.spray({ texture: this.stage.art.get('spark'), count: 8, x, y, spread: 20, speed: [90, 260], scale: [0.12, 0.3], life: [0.25, 0.55], drag: 3, add: true, tint })
        this.stage.fx.spray({ texture: this.stage.art.get('ringwave'), count: 1, x, y, speed: [0, 0], scale: [0.5, 0.5], grow: 2.6, life: [0.3, 0.3], add: true, tint, alpha: 0.7 })
    }

    /** Coins rain out of a burst pig into their boxes. */
    private async spill(coins: readonly PigCoin[], from: { x: number, y: number }) {
        await Promise.all(coins.map(async (coin, i) => {
            const view = this.place(coin)
            const to = this.at(coin)
            // Fly over everything, then drop into the board.
            this.stage.cabinet.addChild(view.view)
            view.view.position.set(from.x, from.y)
            view.view.scale.set(0.3)
            const arc = rand(140, 300)
            await this.stage.clock.tween(560, (k) => {
                view.view.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * arc)
                view.view.scale.set(lerp(0.3, 1.12, k))
                view.view.rotation = (1 - k) * 7
            }, easeInOut, i * 85)
            this.pieces.addChild(view.view)
            view.view.rotation = 0
            this.sound('lock', i, to.x)
            this.thud(to.x, to.y)
            void view.pop(1.2)
            this.tell()
        }))
    }

    private seatPower() {
        const { stage } = this
        for (const e of this.emblems.splice(0)) {
            stage.clock.cancel(e)
            e.destroy()
        }
        const first = this.pigs[0]!
        this.counter.position.set(PIG_X[first], -118 - 24)
        stage.head.addChild(this.counter)
        for (const color of this.pigs.slice(1)) {
            const s = new stage.P.Sprite(stage.art.get(color === 'red' ? 'bomb' : color === 'gold' ? 'piglet' : 'blue'))
            s.anchor.set(0.5, 0.92)
            s.position.set(PIG_X[color], -118 - 20)
            stage.head.addChild(s)
            this.emblems.push(s)
            void stage.clock.tween(500, k => s.scale.set(0.5 * k), backOut(2), 0, s)
        }
    }

    // --- the round -------------------------------------------------------------------------

    async play(bonus: PigHoldResult, trigger: readonly PigCell[]) {
        const { stage, hooks } = this
        const { clock } = stage
        this.pigs = [...bonus.pigs]
        await showTitle(stage, FEATURE_TITLES[bonus.feature], { hold: bonus.feature === 'riot' ? 1700 : 1050, tint: PIG_TINTS[bonus.pigs[0]!], size: bonus.feature === 'riot' ? 1.15 : 1 })
        void stage.setNight(1)
        void stage.darken(0, 300)
        void stage.push(1, 400)
        this.sound('drop')
        await Promise.all([
            stage.showReels(false),
            ...Array.from({ length: PIG_ROWS * PIG_COLS }, (_, i) => this.box(i % PIG_COLS, Math.floor(i / PIG_COLS), (i % PIG_COLS) * 45 + Math.floor(i / PIG_COLS) * 60))
        ])
        this.seatPower()
        this.showLeft(3)
        hooks.message('Coins lock and bring back three respins')

        for (const coin of bonus.start.slice(0, trigger.length)) {
            const view = this.place(coin)
            this.sound('lock', coin.col, view.view.x)
            this.thud(view.view.x, view.view.y)
            void view.pop(1.5)
            await clock.wait(110)
        }
        this.tell()
        const rest = bonus.start.slice(trigger.length)
        const share = Math.ceil(rest.length / bonus.pigs.length)
        await Promise.all(bonus.pigs.map((color, i) => this.spill(rest.slice(i * share, (i + 1) * share), stage.cushion(color))))
        await clock.wait(250)
        for (const event of bonus.steps[0]!.events) await this.event(event)

        for (const step of bonus.steps.slice(1)) {
            hooks.beat()
            await this.respin(step.drops, this.left - 1)
            for (const event of step.events) {
                if (event.type === 'encore') await this.deathbed()
                await this.event(event)
            }
            if (step.left === 3 && step.drops.length && this.left !== 3) {
                this.sound('reset')
                this.showLeft(3)
            }
            await clock.wait(step.drops.length ? 180 : 60)
        }

        if (bonus.grand) await this.grand()
        else if (this.left === 0) {
            const whole = PIG_COLORS.filter(c => !this.pigs.includes(c))
            await this.deathbed()
            // Nobody jumps. Sometimes one of them had to think about it.
            if (whole.length && Math.random() < 0.3) {
                const pig = stage.pigs[whole[Math.floor(Math.random() * whole.length)]!]
                pig.show('worried', 900)
                pig.tremble = 0.5
                await clock.wait(750)
                pig.tremble = 0
                pig.show('happy', 700)
            }
        }
        await this.tally()
    }

    /** The respins are gone: a held breath. */
    private async deathbed() {
        this.hooks.heat(0)
        this.sound('heart')
        await this.stage.clock.wait(420)
        this.sound('heart')
        await this.stage.clock.wait(360)
    }

    private async respin(drops: readonly PigCoin[], left: number) {
        const { stage } = this
        const { clock, art } = stage
        this.showLeft(left)
        const last = left === 0
        this.sound('respin')
        if (last) this.sound('heart')
        const landing = new Map(drops.map(d => [key(d), d]))
        const order = drops.length
        let landed = 0
        await Promise.all(Array.from({ length: PIG_COLS }, async (_, col) => {
            const cells: PigCell[] = []
            for (let row = 0; row < this.rows; row++) if (!this.coins.has(key({ col, row }))) cells.push({ col, row })
            const ms = (last ? 640 : 430) + col * (last ? 190 : 95)
            const blurs = cells.map((cell) => {
                const s = new stage.P.Sprite(art.get('money~'))
                s.anchor.set(0.5)
                s.alpha = 0
                this.ghosts.addChild(s)
                return { s, at: this.at(cell), phase: Math.random() }
            })
            await clock.tween(ms, (k) => {
                for (const { s, at, phase } of blurs) {
                    const p = (k * ms / 170 + phase) % 1
                    s.position.set(at.x, at.y + (p - 0.5) * 66)
                    const fade = Math.sin(p * Math.PI)
                    s.scale.set(0.74, 0.6 * Math.sqrt(fade))
                    s.alpha = fade * 0.9 * Math.min(1, k * 5)
                }
            }, linear)
            for (const { s } of blurs) s.destroy()
            this.sound('stop', col, (col - 2) * CELL_W)
            await Promise.all(cells.map(async (cell) => {
                const coin = landing.get(key(cell))
                if (!coin) return
                const view = this.place(coin)
                const to = this.at(cell)
                const special = coin.kind !== 'money'
                await clock.tween(special ? 300 : 200, (k) => {
                    view.view.y = lerp(to.y - 90, to.y, k)
                    view.view.scale.set(lerp(1.5, 1, k))
                    view.view.alpha = Math.min(1, k * 3)
                }, easeIn)
                this.sound('lock', Math.min(8, landed++ * 2), to.x)
                this.thud(to.x, to.y, special ? 0xffffff : undefined)
                stage.jolt(special ? 0.34 : 0.16)
                void view.pop(1.22)
                this.cheerOn(to)
                if (JACKPOTS.has(coin.kind)) await this.jackpot(coin.kind as PigJackpot, view)
            }))
        }))
        if (order) this.tell()
    }

    /** The pigs still on the shelf follow the coins. */
    private cheerOn(at: { x: number, y: number }) {
        for (const color of PIG_COLORS) {
            const pig = this.stage.pigs[color]
            if (!pig.whole) continue
            pig.show('happy', 420)
            pig.look({ x: at.x, y: at.y - this.stage.head.y })
        }
    }

    private async jackpot(kind: PigJackpot, view: CoinView) {
        const { stage } = this
        this.sound('jackpot', kind === 'major' ? 2 : kind === 'minor' ? 1 : 0)
        void stage.ringPlaque(kind)
        const to = stage.plaqueAt(kind)
        for (let i = 0; i < 3; i++) stage.fx.spray({ texture: stage.art.get('spark'), count: 8, x: lerp(view.view.x, to.x, i / 2), y: lerp(view.view.y, to.y, i / 2), spread: 40, speed: [30, 160], scale: [0.2, 0.5], life: [0.5, 1], add: true, tint: 0xffe08a, stagger: 0.1 })
        if (kind === 'major') await showTitle(stage, 'major', { hold: 900, sound: 'jackpot' })
        else await view.pop(1.5, 700)
    }

    private async event(event: PigHoldEvent) {
        if (event.type === 'blast') await this.blast(event)
        else if (event.type === 'collect') await this.collect(event)
        else if (event.type === 'gild') await this.gild(event.hits)
        else if (event.type === 'row') await this.grow(event)
        else await this.encore(event)
        this.tell()
    }

    private async blast(event: Extract<PigHoldEvent, { type: 'blast' }>) {
        const { stage } = this
        const { clock, art } = stage
        const view = this.coins.get(key(event.at))!
        const at = this.at(event.at)
        this.hooks.message(event.mega ? `Mega bomb: every coin ×${event.mult}` : `Boom: ×${event.mult} on the coins around it`)
        this.sound('fuse', event.mega ? 0.8 : 0.42, at.x)
        this.pieces.addChild(view.view)
        await clock.tween(event.mega ? 800 : 420, (k) => {
            const throb = 1 + k * 0.3 + Math.sin(k * k * 46) * 0.07
            view.view.scale.set(throb)
            view.view.x = at.x + Math.sin(k * 90) * 3 * k
            if (Math.random() < 0.6) stage.fx.spray({ texture: art.get('spark'), count: 1, x: at.x + 24, y: at.y - 58, speed: [60, 220], angle: [-2.8, 0], scale: [0.1, 0.26], life: [0.15, 0.4], gravity: 500, add: true, tint: 0xffc45a })
        }, linear)
        view.view.position.set(at.x, at.y)
        const power = event.mega ? 2 : 1
        this.sound(event.mega ? 'mega' : 'blast', 0, at.x)
        stage.jolt(event.mega ? 1.4 : 0.8)
        void stage.blink(event.mega ? 0.9 : 0.45, event.mega ? 420 : 240, 0xffe3b0)
        stage.fx.spray({ texture: art.get('puff'), count: 14 * power, x: at.x, y: at.y, spread: 30 * power, speed: [120, 520 * power], scale: [0.5, 1.3 * power], grow: 2, drag: 4, life: [0.35, 0.9], alpha: 0.85, tint: [0xffa03a, 0xff5a2a, 0xffe08a, 0x5a2030] })
        stage.fx.spray({ texture: art.get('ringwave'), count: 2, x: at.x, y: at.y, speed: [0, 0], scale: [0.8, 1.1], grow: 5 * power, life: [0.4, 0.55], add: true, tint: 0xffb45a })
        stage.fx.spray({ texture: art.get('spark'), count: 18 * power, x: at.x, y: at.y, speed: [220, 800], scale: [0.15, 0.5], life: [0.3, 0.8], drag: 2.5, add: true, tint: 0xffd27a })
        if (view.coin.kind !== 'piglet') view.set({ ...view.coin, kind: 'money', blast: undefined })
        void view.pop(1.4)
        await Promise.all(event.hits.map(async (hit) => {
            const target = this.coins.get(key(hit))!
            const to = this.at(hit)
            const d = Math.hypot(to.x - at.x, to.y - at.y)
            const push = { x: (to.x - at.x) / (d || 1) * 24, y: (to.y - at.y) / (d || 1) * 24 }
            await clock.wait(Math.min(260, d * 0.45))
            const before = pigCoinWorth(target.coin)
            target.set(hit)
            const after = pigCoinWorth(hit)
            this.sound('tick', Math.round(d / 60), to.x)
            await clock.tween(520, (k) => {
                const p = Math.sin(k * Math.PI) * (1 - k)
                target.view.position.set(to.x + push.x * p, to.y + push.y * p)
                target.view.scale.set(1 + 0.34 * (1 - k) * Math.cos(k * 10))
                target.write(Math.round(lerp(before, after, Math.min(1, k * 1.8)) * 10) / 10)
            }, linear, 0, target)
            target.view.position.set(to.x, to.y)
            target.view.scale.set(1)
            target.write(after)
        }))
    }

    private async collect(event: Extract<PigHoldEvent, { type: 'collect' }>) {
        const { stage } = this
        const { clock, art } = stage
        const view = this.coins.get(key(event.at))!
        const at = this.at(event.at)
        this.pieces.addChild(view.view)
        this.hooks.message('A piglet adds up every coin on the board')
        this.sound('giggle', 1, at.x)
        await clock.tween(360, (k) => {
            view.view.y = at.y - Math.sin(k * Math.PI) * 46
            view.view.scale.set(1 + k * 0.3)
        }, easeOut)
        const others = [...this.coins.values()].filter(c => c !== view && c.coin.kind !== 'piglet')
        this.sound('collect', others.length, at.x)
        let got = view.coin.value * view.coin.mult
        await Promise.all(others.map(async (other, i) => {
            const from = this.at(other.coin)
            await clock.wait(i * 55)
            void other.pop(0.8, 300)
            const s = new stage.P.Sprite(art.get('money'))
            s.anchor.set(0.5)
            this.pieces.addChild(s)
            const bend = rand(-90, 90)
            await clock.tween(340, (k) => {
                s.position.set(lerp(from.x, at.x, k) + Math.sin(k * Math.PI) * bend, lerp(from.y, at.y, k) - Math.sin(k * Math.PI) * 50)
                s.scale.set(lerp(0.34, 0.12, k) * Math.cos(k * 9), lerp(0.34, 0.12, k))
            }, easeIn)
            s.destroy()
            got += pigCoinWorth(other.coin)
            view.write(got)
            view.view.scale.set(1.36 + Math.min(0.24, i * 0.02))
            void clock.tween(120, k => view.view.scale.set(lerp(1.42, 1.3, k)), easeOut, 0, view)
        }))
        view.set(event.piglet)
        this.thud(at.x, at.y, 0xffd36a)
        stage.jolt(0.4)
        await clock.tween(420, k => view.view.scale.set(lerp(1.5, 1, k)), elastic(2, 5), 0, view)
        view.view.position.set(at.x, at.y)
    }

    private async gild(hits: readonly PigCoin[]) {
        const { stage } = this
        this.hooks.message('Gilded: coins go up a step')
        this.sound('gild')
        await Promise.all(hits.map(async (hit, i) => {
            const view = this.coins.get(key(hit))!
            const at = this.at(hit)
            let turned = false
            await stage.clock.tween(560, (k) => {
                view.view.scale.set(Math.cos(k * Math.PI * 2) || 0.01, 1 + Math.sin(k * Math.PI) * 0.18)
                if (!turned && k > 0.25) {
                    turned = true
                    view.set(hit)
                    stage.fx.spray({ texture: stage.art.get('spark'), count: 12, x: at.x, y: at.y, spread: 40, speed: [40, 220], scale: [0.15, 0.42], life: [0.4, 0.9], add: true, tint: 0xffdc7a, drag: 2 })
                }
            }, linear, i * 110)
            view.view.scale.set(1)
            if (JACKPOTS.has(hit.kind)) await this.jackpot(hit.kind as PigJackpot, view)
        }))
    }

    private async grow(event: Extract<PigHoldEvent, { type: 'row' }>) {
        const { stage } = this
        const next = PIG_ROW_COINS[(event.row + 2) as 5 | 6]
        this.hooks.message(next ? `Row ${event.row + 1} is open: ${next} coins open the next` : 'Six rows open: fill them all for the GRAND')
        this.sound('grow')
        for (const pig of Object.values(stage.pigs)) if (pig.whole) pig.show('panic', 700)
        const boxes = Array.from({ length: PIG_COLS }, (_, col) => this.box(col, event.row, 160 + col * 55))
        await stage.growTo(event.row + 1, 760)
        this.rows = event.row + 1
        stage.jolt(0.5)
        stage.dust(-420, stage.head.y, 8)
        stage.dust(420, stage.head.y, 8)
        await Promise.all(boxes)
        const view = this.place(event.gift)
        const to = this.at(event.gift)
        const plaque = JACKPOTS.has(event.gift.kind)
        await stage.clock.tween(460, (k) => {
            view.view.y = lerp(to.y - 200, to.y, k)
            view.view.rotation = (1 - k) * 0.6
        }, bounce)
        view.view.rotation = 0
        this.sound('lock', 6, to.x)
        this.thud(to.x, to.y)
        await view.pop(1.3)
        if (plaque) await this.jackpot(event.gift.kind as PigJackpot, view)
    }

    private async encore(event: Extract<PigHoldEvent, { type: 'encore' }>) {
        const { stage } = this
        const { clock } = stage
        const pig = stage.pigs[event.pig]
        const home = PIG_X[event.pig]
        void stage.darken(0.4, 500)
        pig.show('worried', 60_000)
        await clock.tween(900, k => (pig.tremble = k * 0.7), linear)
        pig.show('panic', 60_000)
        this.sound('squeal', PIG_COLORS.indexOf(event.pig))
        this.sound('whistle')
        await pig.swell(0.86, 160)
        const y = this.rows * CELL_H * 0.5 + 118 + 70
        await clock.tween(620, (k) => {
            pig.offset(-home * k, lerp(0, y, k * k) - Math.sin(k * Math.PI) * 190, k * 6)
        }, linear)
        void stage.darken(0, 200)
        const at = { x: 0, y: stage.head.y - 118 + y - 60 }
        stage.burst(event.pig, at)
        this.hooks.smashed(event.pig)
        this.pigs.push(event.pig)
        void showTitle(stage, 'encore', { hold: 700, tint: PIG_TINTS[event.pig], sound: 'encore', y: 0.26 })
        await this.spill(event.coins, at)
        this.showLeft(3)
        this.hooks.heat(0.4)
        this.seatPower()
        await clock.wait(500)
        await showTitle(stage, FEATURE_TITLES[featureOf(this.pigs)], { hold: 800, tint: PIG_TINTS[event.pig] })
    }

    private async grand() {
        const { stage } = this
        this.hooks.message('The whole board is full: GRAND!')
        stage.openVault(1)
        void stage.ringPlaque('grand')
        this.sound('jackpot', 3)
        for (const view of this.coins.values()) {
            void view.pop(1.3, 600)
            this.thud(view.view.x, view.view.y)
        }
        await stage.clock.wait(500)
        stage.dance(1)
        await showTitle(stage, 'grand', { hold: 2100, sound: 'jackpot', size: 1.1 })
        stage.dance(0)
    }

    /** Every box pays, one after the other. */
    private async tally() {
        const { stage } = this
        const { clock } = stage
        this.hooks.heat(0)
        this.hooks.left(null)
        this.hooks.message('Counting the coins')
        this.counter.removeFromParent()
        for (const e of this.emblems.splice(0)) {
            clock.cancel(e)
            e.destroy()
        }
        for (const pig of Object.values(stage.pigs)) pig.look(null)
        const views = [...this.coins.values()].sort((a, b) => b.coin.row - a.coin.row || a.coin.col - b.coin.col)
        const gap = clamp(1500 / views.length, 45, 120)
        let sum = 0
        views.forEach((view, i) => {
            void clock.wait(i * gap).then(() => {
                sum += pigCoinWorth(view.coin)
                this.hooks.total(sum)
                this.sound('tick', Math.min(7, Math.floor(i / 3)), view.view.x)
                void view.pop(1.3, 320)
                stage.fx.spray({ texture: stage.art.get('money'), count: 2, x: view.view.x, y: view.view.y, speed: [300, 600], angle: [-2, -1.1], scale: [0.1, 0.17], gravity: 1500, flip: true, life: [0.7, 1] })
            })
        })
        // The GRAND stays out of the meter until the big win has counted it.
        await clock.wait(views.length * gap + 350)
    }

    /** Clear the board and give the reels back. */
    async leave() {
        const { stage } = this
        const { boxes, pieces } = this
        await stage.clock.tween(260, k => (boxes.alpha = pieces.alpha = 1 - k), easeIn)
        boxes.removeChildren().forEach(c => c.destroy())
        for (const view of this.coins.values()) view.view.destroy({ children: true })
        this.coins.clear()
        boxes.alpha = pieces.alpha = 1
        void stage.setNight(0)
        stage.openVault(0)
        const tall = this.rows > PIG_ROWS
        if (tall) this.sound('grow')
        this.rows = PIG_ROWS
        await Promise.all([stage.showReels(true), tall ? stage.growTo(PIG_ROWS, 520) : null])
    }

    destroy() {
        for (const layer of [this.boxes, this.ghosts, this.pieces, this.counter]) layer.destroy({ children: true })
    }
}

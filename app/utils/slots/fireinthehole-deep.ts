// The Glitterdeep: the bonus on the stage. Coins land and stay, and every cart that rolls by takes what all of them
// are worth to the vault.
import type { FireBonus, FireBonusSpin, FireCell, FireCoin, FireDrop, FireGrid } from '#shared/slots/fireinthehole'
import { FITH_ROWS } from '#shared/slots/fireinthehole'
import { CELL_H, SYM_K } from './fireinthehole-art'
import type { Piece } from './fireinthehole-board'
import { FithDigits } from './fireinthehole-digits'
import type { FithShow } from './fireinthehole-show'
import type { FithStage } from './fireinthehole-stage'
import { backOut, easeIn, easeInOut, easeOut, lerp, linear, rand } from './piggyriot-clock'

export interface DeepHooks {
    amount: (multiple: number) => string
    /** The bonus is worth this much so far, × bet. */
    total: (multiple: number) => void
    message: (text: string) => void
    /** 0…1: how hot the music runs. */
    heat: (heat: number) => void
    /** A part is over: back to normal speed. */
    calm: () => void
}

export class FithDeep {
    constructor(private readonly stage: FithStage, private readonly show: FithShow, private readonly hooks: DeepHooks) {}

    /** Lanterns up, everything else goes dark, and down we go. */
    async enter(bonus: FireBonus, lanterns: readonly FireCell[]) {
        const { stage, hooks } = this
        const { board, clock } = stage
        board.dark()
        board.spotlight('lantern')
        void stage.hush(0.6, 300)
        for (const [i, cell] of lanterns.entries()) {
            const piece = board.at(cell)
            board.halo(piece, 0xffa63a, 2.6)
            void board.pop(piece, 0.5, 700)
            stage.hooks.sound('lantern', i + 1, stage.pan(cell.col))
            await clock.wait(260)
        }
        void stage.cinder.cheer(1500, 3)
        hooks.message(`${bonus.startSpins} spins in the Glitterdeep`)
        await stage.fetch('deep')
        await this.show.title('deep', { hold: 900, wide: 860 })
        void stage.hush(0, 200)
        await stage.go('deep', () => {
            board.wipe()
            board.setRows(bonus.startRows)
            stage.setSign(hooks.amount(0), 'Vault', false)
            stage.setTally(`${bonus.startSpins} spins`)
        })
        stage.hooks.sound('deep')
        await clock.wait(300)
        // Every lantern came along, and turns to gold.
        await Promise.all(bonus.start.map(async (coin, i) => {
            await clock.wait(i * 150)
            const lamp = board.put('lantern', coin.col, coin.row)
            lamp.view.y = -80
            await board.drop(lamp, coin.row, 0, true)
            await clock.wait(180)
            stage.shatter(lamp)
            stage.hooks.sound('coin', i + 2, stage.pan(coin.col))
            void board.pop(board.put('coin', coin.col, coin.row, coin.value), 0.5)
        }))
        await clock.wait(320)
    }

    async play(bonus: FireBonus) {
        const { stage, hooks } = this
        const { board, clock } = stage
        let vault = 0
        for (const spin of bonus.spins) {
            hooks.calm()
            stage.setTally(spin.left - spin.opened.length ? `${spin.left - spin.opened.length + 1} spins` : 'Last spin')
            hooks.heat(1 - Math.min(1, spin.left / bonus.startSpins))
            await this.spin(spin, vault)
            vault = spin.vault
        }
        hooks.calm()
        stage.setTally('Last cart')
        hooks.message('One last cart, and it takes everything')
        await clock.wait(420)
        await this.cart(null, board.coins(), vault, bonus.last, true)
        hooks.total(bonus.win)
        await clock.wait(500)
    }

    private async spin(spin: FireBonusSpin, vault: number) {
        const { stage, hooks } = this
        const { board, clock } = stage
        stage.hooks.sound('rumble')
        void stage.jolt(0.22)
        void board.rain(520)
        await clock.wait(240)
        await Promise.all(spin.drops.map(async (drop, i) => {
            const piece = board.put(drop.kind, drop.col, drop.row, drop.value)
            if (drop.kind === 'pickaxe') board.tag(piece, `+${hooks.amount(drop.value)}`)
            piece.view.y = -70
            await board.drop(piece, drop.row, drop.col * 42 + i * 20, true)
            if (drop.kind === 'coin') stage.hooks.sound('coin', i, stage.pan(drop.col))
        }))
        const of = (kind: FireDrop['kind']) => spin.drops.filter(d => d.kind === kind)
        if (!spin.drops.length) {
            stage.cinder.set('look')
            await clock.wait(180)
            stage.cinder.calm()
            return
        }
        hooks.message(this.line(spin))
        if (spin.drops.some(d => d.kind !== 'coin')) await clock.wait(260)

        const sticks = of('dynamite')
        if (sticks.length) await this.dig(spin, sticks)
        for (const pick of of('pickaxe')) await this.pick(pick, spin)
        for (const twice of of('double')) await this.double(twice)
        // Rounding is the server's: the board now shows exactly what it said.
        this.settle(spin.coins)
        let at = vault
        const carts = of('cart')
        for (const drop of carts) {
            const load = spin.carted / carts.length
            await this.cart(drop, board.coins(), at, load, false)
            at += load
            hooks.total(at)
        }
        await clock.wait(spin.drops.length ? 260 : 120)
    }

    private line(spin: FireBonusSpin) {
        const has = (kind: string) => spin.drops.some(d => d.kind === kind)
        if (has('cart')) return 'A cart! All of it goes to the vault'
        if (has('double')) return 'Every coin doubles'
        if (has('pickaxe')) return 'The pickaxe adds to every coin'
        if (has('dynamite')) return spin.opened.length ? 'Dynamite! A deeper row and one more spin' : 'Dynamite!'
        return spin.drops.length > 1 ? `${spin.drops.length} coins, and they stay` : 'A coin, and it stays'
    }

    private settle(coins: readonly FireCoin[]) {
        const { board } = this.stage
        for (const coin of coins) {
            const piece = board.at(coin)
            if (piece?.kind === 'coin') board.price(piece, coin.value)
        }
    }

    private async dig(spin: FireBonusSpin, sticks: FireDrop[]) {
        const { stage } = this
        const { board, clock } = stage
        const before = spin.rows - spin.opened.length
        const pieces = sticks.map(s => board.at(s))
        stage.hooks.sound('fuse', 0.4)
        void stage.hush(0.4, 200)
        for (const stick of pieces) if (stick) board.mood(stick, 'worry')
        await stage.cinder.fire(1)
        stage.hooks.sound('plunge')
        for (const stick of pieces) {
            if (!stick) continue
            stick.lit = true
            board.mood(stick, 'panic')
            void clock.tween(300, k => board.burnTo(stick, 1 - k), linear, 0, stick)
            void clock.tween(300, k => stick.view.scale.set(1 + 0.24 * k), easeIn, 0, stick.view)
        }
        await clock.wait(310)
        void stage.hush(0, 400)
        for (const [i, stick] of sticks.entries()) {
            if (pieces[i]) board.remove(stick.col, stick.row)
            stage.explode(stick, i + 1)
            const open = spin.opened[i]
            if (open) {
                // The blast goes looking for the rock.
                await clock.wait(70)
                stage.burstRow(open.row, { col: stick.col, row: before - 1 + i })
                for (const coin of open.coins) void board.pop(board.put('coin', coin.col, coin.row, coin.value), 0.8, 600)
                stage.hooks.sound('coin', 4 + i)
                if (open.row === FITH_ROWS - 1) {
                    stage.geyser(50)
                }
            }
            await clock.wait(320)
        }
        void stage.cinder.emerge(sticks.length > 1)
        await clock.wait(260)
    }

    private async pick(drop: FireDrop, spin: FireBonusSpin) {
        const { stage } = this
        const { board, clock } = stage
        const piece = board.take(drop)
        if (!piece) return
        const body = piece.body
        await clock.tween(240, k => (body.rotation = -0.9 * k), easeOut, 0, body)
        await clock.tween(110, k => (body.rotation = lerp(-0.9, 0.7, k)), easeIn, 0, body)
        stage.hooks.sound('pick', 0, stage.pan(drop.col))
        stage.jolt(0.55)
        const s = stage.scale
        for (const [i, coin] of board.coins().entries()) {
            void clock.wait(i * 28).then(() => {
                if (coin.view.destroyed) return
                board.price(coin, coin.value + drop.value)
                void board.pop(coin, 0.32)
                const at = stage.screen(coin.view.x, coin.view.y)
                stage.fx.spray({ texture: stage.art.get('spark'), count: 5, x: at.x, y: at.y, spread: 26 * s, speed: [60 * s, 260 * s], scale: [0.1 * s, 0.34 * s], life: [0.25, 0.55], spin: 4, tint: 0xffe08a })
            })
        }
        void stage.float(`+${this.hooks.amount(drop.value)}`, 0, spin.rows * CELL_H / 2, { size: 96, hold: 380 })
        await clock.wait(520)
        await clock.tween(180, k => piece.view.scale.set(1 - k), easeIn, 0, piece.view)
        board.scrap(piece)
    }

    private async double(drop: FireDrop) {
        const { stage } = this
        const { board, clock } = stage
        const piece = board.take(drop)
        if (!piece) return
        const { x, y } = piece.view
        const mid = board.rows * CELL_H / 2
        piece.view.parent?.addChild(piece.view)
        await clock.tween(380, (k) => {
            piece.view.position.set(lerp(x, 0, k), lerp(y, mid, k))
            piece.view.scale.set(lerp(1, 2.6, k))
            piece.view.rotation = k * Math.PI * 2
        }, easeInOut, 0, piece.view)
        stage.hooks.sound('double')
        await clock.tween(160, k => piece.view.scale.set(lerp(2.6, 2.1, k)), easeOut, 0, piece.view)
        stage.jolt(0.8)
        void stage.blink(0.45, 320, 0x9ff0ff)
        const at = stage.screen(0, mid)
        const s = stage.scale
        stage.fx.spray({ texture: stage.art.get('ring'), count: 1, x: at.x, y: at.y, speed: [0, 0], scale: [0.5 * s, 0.5 * s], grow: 7, life: [0.5, 0.5], tint: 0x7fe8ff })
        stage.fx.spray({ texture: [0, 1, 2].map(i => stage.art.get(`shard-${i}`)), count: 26, x: at.x, y: at.y, spread: 60 * s, speed: [200 * s, 900 * s], scale: [0.2 * s, 0.6 * s], gravity: 900 * s, flip: true, spin: 8, life: [0.6, 1.2], tint: 0x7fe8ff })
        board.scrap(piece)
        for (const coin of board.coins()) {
            board.price(coin, coin.value * 2)
            void board.pop(coin, 0.45, 520)
        }
        await clock.wait(560)
    }

    /** The cart stops over the shaft, every coin throws its worth in, and off it goes to the vault. */
    private async cart(drop: FireDrop | null, coins: Piece[], vault: number, load: number, last: boolean) {
        const { stage, hooks } = this
        const { board, clock, art } = stage
        const s = stage.scale
        const cart = new art.P.Container()
        const body = new art.P.Sprite(art.get('sym-cart'))
        body.anchor.set(0.5)
        cart.addChild(body)
        const digits = new FithDigits(art)
        digits.view.y = 20
        cart.addChild(digits.view)
        stage.over.addChild(cart)
        const taken = drop ? board.take(drop) : null
        const start = drop ? stage.cell(drop) : { x: -160 * s, y: stage.screen(0, 0).y - 54 * s }
        if (taken) board.scrap(taken)
        const stop = stage.screen(0, stage.cut === 'wide' ? 44 : -36)
        const size = 0.6 * s
        stage.hooks.sound('cart')
        const show = (value: number) => {
            digits.set(hooks.amount(value))
            digits.fit(92, 210)
        }
        show(0)
        await clock.tween(drop ? 420 : 620, (k) => {
            cart.position.set(lerp(start.x, stop.x, k), lerp(start.y, stop.y, k) - Math.sin(k * Math.PI) * (drop ? 60 * s : 0))
            cart.scale.set(lerp(drop ? SYM_K * s : size, size, k))
        }, drop ? backOut(1.1) : easeOut)

        let sum = 0
        const order = coins.toSorted((a, b) => a.value - b.value)
        const beat = Math.max(26, Math.min(95, 1500 / Math.max(1, order.length)))
        await Promise.all(order.map(async (coin, i) => {
            await clock.wait(i * beat)
            if (coin.view.destroyed) return
            const from = stage.screen(coin.view.x, coin.view.y)
            const { value } = coin
            if (last) {
                board.take(coin)
                board.scrap(coin)
            } else void board.pop(coin, 0.24)
            const ghost = new art.P.Sprite(art.get('sym-coin'))
            ghost.anchor.set(0.5)
            stage.over.addChildAt(ghost, 0)
            const bend = rand(-90, 90) * s
            await clock.tween(360, (k) => {
                ghost.position.set(lerp(from.x, stop.x, k) + Math.sin(k * Math.PI) * bend, lerp(from.y, stop.y - 30 * s, k) - Math.sin(k * Math.PI) * 60 * s)
                ghost.scale.set(SYM_K * s * lerp(1, 0.55, k))
                ghost.rotation = k * 3
            }, easeInOut)
            ghost.destroy()
            sum += value
            show(Math.min(load, sum))
            stage.hooks.sound('coin', i)
            body.scale.set(1.08, 0.92)
            void clock.tween(160, k => body.scale.set(lerp(1.08, 1, k), lerp(0.92, 1, k)), easeOut, 0, body)
        }))
        show(load)
        await clock.wait(order.length ? 360 : 120)

        // Off to the vault.
        const { x, y } = cart
        const sign = stage.sign
        const to = stage.screen(sign.x, sign.y)
        stage.hooks.sound('whoosh')
        await clock.tween(430, (k) => {
            cart.position.set(lerp(x, to.x, k), lerp(y, to.y, k) - Math.sin(k * Math.PI) * 50 * s)
            cart.rotation = -0.25 * Math.sin(k * Math.PI)
            cart.scale.set(size * lerp(1, 0.42, k))
        }, easeIn)
        cart.destroy({ children: true })
        stage.hooks.sound('vault', load)
        stage.jolt(0.5)
        stage.setSign(hooks.amount(vault + load), 'Vault')
        stage.fxTop.spray({ texture: art.get('sym-coin'), count: stage.quiet ? 3 : 12, x: to.x, y: to.y, speed: [200 * s, 620 * s], angle: [-2.8, -0.3], scale: [0.06 * s, 0.14 * s], gravity: 1500 * s, flip: true, spin: 4, life: [0.6, 1.1] })
        await clock.wait(320)
    }

    /** Back up to the mine, as we left it. */
    async leave(grid: FireGrid, rows: number, sign: string) {
        const { stage } = this
        await stage.go('mine', () => {
            stage.board.rest(grid, rows)
            stage.setTally('')
            stage.setSign(sign, '', false)
        })
    }
}

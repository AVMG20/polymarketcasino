// The shaft's part of a round: gems land, clusters pay, dynamite goes off, rock opens, gold pays, and again.
import type { FireInTheHoleOutcome, FireStep } from '#shared/slots/fireinthehole'
import { FITH_COLS, FITH_LANTERNS, FITH_ROWS } from '#shared/slots/fireinthehole'
import { SYM_K } from './fireinthehole-art'
import { cellX, cellY } from './fireinthehole-board'
import type { FithShow } from './fireinthehole-show'
import type { FithStage } from './fireinthehole-stage'
import { easeInOut, lerp } from './piggyriot-clock'

export interface DigHooks {
    amount: (multiple: number) => string
    /** The meter: this much so far, × bet. */
    total: (multiple: number) => void
    message: (text: string) => void
    calm: () => void
}

const pause = { quick: 420, win: 640, big: 980 }

export class FithDig {
    /** Lanterns in the shaft so far this round. */
    private seen = 0

    constructor(private readonly stage: FithStage, private readonly show: FithShow, private readonly hooks: DigHooks) {}

    /** Out with the old: the shaft empties and the rock falls shut. */
    async sweep() {
        const { stage } = this
        stage.hooks.sound('spin')
        stage.setSign('×1', '', false)
        void stage.hush(0, 120)
        stage.board.duck(500)
        await Promise.all([stage.board.clear(), stage.board.rows > 3 ? stage.clock.wait(170).then(() => stage.board.close()) : null])
    }

    async land(result: FireInTheHoleOutcome, tease: boolean) {
        const { stage } = this
        const { board } = stage
        const seen = result.grid.map(col => col.filter(s => s === 'lantern').length)
        const slow = new Set<number>()
        let count = 0
        for (let col = 0; col < FITH_COLS; col++) {
            if (tease && count === FITH_LANTERNS - 1) slow.add(col)
            count += seen[col]!
        }
        let lit = 0
        this.seen = count
        await board.deal(result.grid, 3, slow, (col) => {
            for (const piece of board.pieces[col]!) {
                if (piece?.kind !== 'lantern') continue
                lit++
                stage.hooks.sound('lantern', lit, stage.pan(col))
                board.halo(piece, 0xffa63a, 2.2)
                void board.pop(piece, 0.4)
            }
        }, (col) => {
            void stage.hush(0.3, 240)
            stage.hooks.sound('riser', 0.62)
            stage.cinder.set('look')
            stage.fx.spray({ texture: stage.art.get('soft'), count: 5, x: stage.screen(cellX(col), 0).x, y: stage.screen(0, 10).y, spread: 30 * stage.scale, speed: [60, 200], angle: [1.4, 1.74], scale: [0.05 * stage.scale, 0.12 * stage.scale], life: [0.5, 0.9], tint: 0xffb84a })
        })
        if (slow.size) {
            stage.cinder.calm()
            void stage.hush(0, 300)
        }
        board.dark()
    }

    /** Somebody shouts, and dynamite comes flying in. */
    async shout(result: FireInTheHoleOutcome) {
        const { stage } = this
        const { board, clock, cinder, art } = stage
        if (!result.thrown) return
        this.hooks.message('Cinder has had enough of this')
        stage.hooks.sound('tweet', 1)
        void cinder.lob()
        await this.show.title('fire', { hold: 420, wide: 900 })
        const s = stage.scale
        const from = cinder.head
        await Promise.all(result.thrown.map(async (cell, i) => {
            await clock.wait(i * 170)
            void cinder.lob()
            stage.hooks.sound('whoosh')
            const stick = new art.P.Sprite(art.get('sym-dynamite'))
            stick.anchor.set(0.5)
            stick.scale.set(SYM_K * s)
            stage.over.addChild(stick)
            const to = stage.cell(cell)
            await clock.tween(520, (k) => {
                stick.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 170 * s)
                stick.rotation = k * Math.PI * 4
                if (Math.random() < 0.8) stage.fx.spray({ texture: art.get('spark'), count: 1, x: stick.x, y: stick.y, spread: 14 * s, speed: [20, 90], scale: [0.14 * s, 0.4 * s], life: [0.2, 0.5], tint: [0xffc42e, 0xff8a1a] })
            }, easeInOut)
            stick.destroy()
            const old = board.take(cell)
            if (old) {
                stage.shatter(old)
                board.scrap(old)
            }
            const piece = board.put('dynamite', cell.col, cell.row)
            void board.pop(piece, 0.4)
            stage.hooks.sound('thud', i, stage.pan(cell.col))
            stage.jolt(0.35)
            board.fret()
        }))
        await clock.wait(200)
    }

    /** All steps. Resolves with the shaft quiet. */
    async play(result: FireInTheHoleOutcome, quick: boolean) {
        let total = 0
        let rows = 3
        for (const [i, step] of result.steps.entries()) {
            this.hooks.calm()
            if (i) this.stage.setSign(`×${step.multiplier}`)
            total = await this.step(step, rows, total, quick)
            rows = step.rows
        }
    }

    private async step(step: FireStep, rows: number, before: number, quick: boolean) {
        const { stage, hooks } = this
        const { board, clock } = stage
        let total = before
        if (step.clusters.length) {
            const pay = step.clusters.reduce((sum, c) => sum + c.pay, 0)
            const big = pay >= 5
            board.outline(step.clusters, big)
            // Only a win worth stopping for takes the light.
            if (big) void stage.hush(0.35, 200)
            stage.hooks.sound('win', Math.min(6, Math.log2(1 + pay) * 1.7))
            total += pay
            hooks.total(total)
            hooks.message(`${step.clusters.length > 1 ? `${step.clusters.length} clusters` : `${step.clusters[0]!.cells.length} gems`}${step.multiplier > 1 ? ` at ×${step.multiplier}` : ''} pay ${hooks.amount(pay)}`)
            const labels: { x: number, y: number, size: number }[] = []
            for (const cluster of step.clusters) {
                // Under the group, on the line round it, where its lowest gems are.
                const low = Math.max(...cluster.cells.map(c => c.row))
                const edge = cluster.cells.filter(c => c.row === low)
                const x = edge.reduce((sum, c) => sum + cellX(c.col), 0) / edge.length
                const size = Math.min(96, 50 + Math.log2(1 + cluster.pay) * 11)
                let y = cellY(low) + 46
                // Two amounts never on top of each other.
                for (const l of labels.toSorted((a, b) => a.y - b.y)) {
                    const room = (l.size + size) * 0.62 + 6
                    if (Math.abs(l.x - x) < 200 && Math.abs(l.y - y) < room) y = l.y + room
                }
                labels.push({ x, y, size })
                void stage.float(hooks.amount(cluster.pay), x, y, { size, hold: big ? 700 : 420 })
            }
            if (big) void stage.cinder.cheer(1100)
            await clock.wait(big ? pause.big : quick ? pause.quick : pause.win)
            // Gems break; dynamite in a cluster waits for its own turn.
            for (const cluster of step.clusters) {
                for (const cell of cluster.cells) {
                    const piece = board.at(cell)
                    if (!piece || piece.kind === 'dynamite') continue
                    board.take(cell)
                    stage.shatter(piece)
                    board.scrap(piece)
                }
            }
            stage.hooks.sound('clack', 1)
            board.dark()
            if (big) void stage.hush(0, 300)
            if (step.blasts.length) await clock.wait(160)
        }

        if (step.blasts.length) {
            if (!step.clusters.length && step.blasts.length > 1) hooks.message(`${step.blasts.length} sticks of dynamite`)
            const values = new Map(step.opened.flatMap(r => r.coins.map(c => [`${c.col}:${c.row}`, c.value] as const)))
            await stage.detonate(step, step.opened, rows, line => board.reveal(line.row, line.symbols, col => values.get(`${col}:${line.row}`) ?? 0))
        }

        if (step.opened.length) {
            const full = step.rows === FITH_ROWS
            const coins = step.opened.flatMap(r => r.coins)
            if (full) {
                hooks.calm()
                stage.hooks.sound('gold')
                stage.geyser(90, 1.25)
                void stage.cinder.cheer(2600, 5)
                void stage.push(1.02, 700)
                await this.show.title('dig', { hold: 900, wide: 640 })
            }
            hooks.message(full ? 'Bottom of the mine. It is made of gold' : `Row ${step.rows} is open: ${coins.length} ${coins.length === 1 ? 'coin' : 'coins'} in the rock`)
            await clock.wait(quick ? 120 : 260)
            const from = total
            const earned = coins.map((_, i) => from + coins.slice(0, i + 1).reduce((sum, c) => sum + c.value, 0))
            await stage.collect(coins, i => hooks.total(earned[i]!))
            total = earned.at(-1) ?? total
            if (!full) {
                const sum = coins.reduce((a, c) => a + c.value, 0)
                void stage.float(`+${hooks.amount(sum)}`, 0, cellY(step.rows - 1), { size: 66, hold: 120 })
            } else void stage.push(1, 700)
        }

        await board.collapse(step.grid)
        this.lanterns()
        await clock.wait(quick ? 60 : 130)
        return total
    }

    /** Lanterns that dropped in along the way say so. */
    private lanterns() {
        const lit = this.stage.board.pieces.flat().filter(p => p?.kind === 'lantern').length
        if (lit > this.seen) this.stage.hooks.sound('lantern', lit)
        this.seen = lit
    }
}

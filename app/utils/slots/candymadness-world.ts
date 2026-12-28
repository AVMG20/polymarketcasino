// What is behind Gob: a soft summer sky by day, dusk on a sugar rush. One blurred picture each, and nothing that asks to be looked at.
import type { Container, Graphics, Sprite } from 'pixi.js'
import type { CandyArt, GobMood } from './candymadness-art'
import { easeInOut, lerp, type Clock } from './piggyriot-clock'

export class CandyWorld {
    readonly view: Container
    private readonly skies: Partial<Record<GobMood, Sprite>> = {}
    private readonly hole: Graphics
    private open = 0
    private at = { x: 0, y: 0 }
    private width = 1
    private height = 1
    private time = 0

    constructor(private readonly art: CandyArt, private readonly clock: Clock, private readonly quiet: boolean) {
        this.view = new art.P.Container()
        this.hole = new art.P.Graphics()
        this.sky('day')
        this.view.addChild(this.hole)
    }

    private sky(mood: GobMood) {
        return this.skies[mood] ??= this.art.piece(`sky-${mood}`, this.view)
    }

    resize(width: number, height: number) {
        this.width = width
        this.height = height
        for (const sky of Object.values(this.skies)) {
            // A little larger than the window: it drifts.
            sky.scale.set(Math.max(width / sky.texture.orig.width, height / sky.texture.orig.height) * 1.05)
        }
        this.drawHole()
        this.tick(0)
    }

    private drawHole() {
        const { day, rush } = this.skies
        this.hole.clear()
        if (this.open > 0) this.hole.circle(this.at.x, this.at.y, Math.max(1, this.open * Math.hypot(this.width, this.height))).fill(0xffffff)
        if (!rush) return
        // Wide open there is nothing left to cut, whatever size the window gets.
        rush.mask = this.open < 1 ? this.hole : null
        this.hole.visible = this.open < 1
        rush.visible = this.open > 0
        day!.visible = this.open < 1
    }

    /** One sky opens inside the other, round (x, y). */
    async turn(mood: GobMood, x: number, y: number, ms: number) {
        if (mood === 'rush' && !this.skies.rush) {
            this.sky('rush')
            this.resize(this.width, this.height)
        }
        this.at = { x, y }
        const from = this.open
        const to = mood === 'rush' ? 1 : 0
        await this.clock.tween(ms, (k) => {
            this.open = lerp(from, to, k)
            this.drawHole()
        }, easeInOut, 0, this.hole)
    }

    tick(ms: number) {
        if (!this.quiet) this.time += ms / 1000
        for (const sky of Object.values(this.skies)) sky.position.set(this.width * (0.5 + 0.02 * Math.sin(this.time * 0.07)), this.height * (0.5 + 0.012 * Math.sin(this.time * 0.05)))
    }
}

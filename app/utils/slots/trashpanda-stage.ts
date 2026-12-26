// Trash Panda Heist's scene, inked like Sticky Paws': the street at night, the boss next to the steel frame (or peeking over it on
// a phone) and the board the reels hang in. The reels, wins and features themselves are TrashPandaGame.vue's.
import type { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js'
import { INK_SCENES, type InkArt, type InkCut } from './ink-art'
import { InkRaccoon } from './ink-raccoon'
import { backOut, clamp, Clock, easeInOut, easeOut, lerp, rand } from './piggyriot-clock'

/** The board in units: 5 × 4 tiles of 128 × 128 (art/ink/build.ts draws the frame round them). */
export const HEIST_W = 640
export const HEIST_H = 512
const FRAME = 46

export type HeistPlace = 'street' | 'night'
/** Where things are, in CSS px. */
export interface HeistRoom {
    cut: InkCut
    board: { x: number, y: number, w: number, h: number }
    /** Next to the board, or above it on a phone. */
    side: { x: number, y: number, w: number }
}

export class HeistStage {
    readonly clock = new Clock()
    readonly raccoon: InkRaccoon
    /** The reels go in here; 0 0 is the top left corner of the board. */
    readonly board: Container
    /** In front of the darkness, in the board's units. */
    readonly over: Container
    readonly dim: Graphics
    private readonly root: Container
    private readonly backs: [Sprite, Sprite]
    private readonly set: Container
    private readonly logo: Sprite
    private readonly note: Text
    private readonly police: [Sprite, Sprite]
    private readonly scenes = new Map<string, Texture>()
    private place: HeistPlace = 'street'
    private cut: InkCut = 'wide'
    private width = 1
    private height = 1
    private floor = 1
    private shake = 0
    private alarm = 0
    private time = 0
    private dead = false

    constructor(readonly app: Application, readonly art: InkArt, private readonly quiet: boolean, private readonly moved: (room: HeistRoom) => void) {
        const { P } = art
        this.root = new P.Container()
        app.stage.addChild(this.root)
        this.backs = [0, 1].map(() => {
            const s = new P.Sprite()
            s.anchor.set(0.5, 0)
            this.root.addChild(s)
            return s
        }) as [Sprite, Sprite]
        this.police = [0xff3a4a, 0x3a7bff].map((tint) => {
            const s = new P.Sprite(art.get('soft'))
            s.anchor.set(0.5)
            s.tint = tint
            s.blendMode = 'add'
            s.alpha = 0
            this.root.addChild(s)
            return s
        }) as [Sprite, Sprite]
        this.set = new P.Container()
        this.root.addChild(this.set)
        this.raccoon = new InkRaccoon(art, this.clock, quiet)
        const frame = art.piece('frame', 'frame', this.set)
        frame.position.set(-HEIST_W / 2 - FRAME, -FRAME)
        this.board = new P.Container()
        this.board.position.set(-HEIST_W / 2, 0)
        this.set.addChild(this.board)
        this.logo = art.piece('letters', 'logo', this.set)
        this.logo.anchor.set(0.5)
        this.note = art.text('', 25, 0xffefcf, 0.24, this.set)
        this.note.position.set(0, HEIST_H + 25)
        this.set.addChild(this.raccoon.view)
        this.dim = new P.Graphics()
        this.dim.alpha = 0
        this.root.addChild(this.dim)
        this.over = new P.Container()
        this.root.addChild(this.over)
        app.ticker.add(this.tick)
    }

    private wants(width: number, floor: number): InkCut {
        return width >= 640 && width > floor * 1.12 ? 'wide' : 'tall'
    }

    async fetch(place: HeistPlace, width = this.width, floor = this.floor) {
        const cut = this.wants(width, floor)
        this.scenes.set(`${place}-${cut}`, await this.art.scene(place, cut))
    }

    /** `inset` is what the console covers. */
    resize(width: number, height: number, inset: number) {
        this.width = width
        this.height = height
        this.floor = height - inset
        this.cut = this.wants(width, this.floor)
        this.dim.clear().rect(-60, -60, width + 120, height + 120).fill(0x061018)
        this.dress(this.backs[0])
        this.layout()
    }

    private dress(back: Sprite) {
        const texture = this.scenes.get(`${this.place}-${this.cut}`)
        if (texture) back.texture = texture
        else void this.fetch(this.place).then(() => !this.dead && this.resize(this.width, this.height, this.height - this.floor)).catch(() => {})
    }

    private layout() {
        const { width, height, floor } = this
        const wide = this.cut === 'wide'
        const r = this.raccoon.view
        let s: number
        let y: number
        if (wide) {
            s = clamp(Math.min(floor / 714, width / 1290), floor / 910, 2)
            y = Math.min(floor / s - HEIST_H - FRAME - 12, 152)
            this.logo.scale.set(0.32)
            this.logo.position.set(0, -68)
            r.position.set(-Math.min(600, width / 2 / s - 152), HEIST_H + 34)
            r.scale.set(0.82)
        } else {
            s = clamp(Math.min(width / 744, floor / 812), 0.2, 2)
            // What is left goes over the board: that is where he looks out.
            y = clamp(floor / s - HEIST_H - FRAME - 26, 60, 430)
            const free = y - FRAME
            this.logo.scale.set(Math.min(0.5, free / 300) / 1.15)
            this.logo.position.set(-140, -FRAME - free * 0.46)
            const k = clamp(free / 400, 0.4, 0.86)
            r.position.set(214, -FRAME + 640 * k - Math.min(free * 0.96, 470 * k))
            r.scale.set(-k, k)
        }
        this.set.setChildIndex(r, wide ? this.set.children.length - 1 : 0)
        this.set.scale.set(s)
        this.set.position.set(width / 2, y * s)
        this.over.scale.set(s)
        this.over.position.set(width / 2 - HEIST_W / 2 * s, y * s)
        const scene = INK_SCENES[this.cut]
        const k = Math.max(width / scene.w, height / scene.h) * 1.03
        for (const back of this.backs) {
            back.scale.set(k)
            back.position.set(width / 2, Math.min(0, height - scene.h * k) * (wide ? 0.7 : 0.35))
        }
        this.police.forEach((p, i) => {
            p.position.set(i ? width : 0, floor * 0.35)
            p.scale.set(Math.max(width, height) / 70)
        })
        const half = (HEIST_W / 2 + FRAME) * s
        this.moved({
            cut: this.cut,
            board: { x: width / 2 - HEIST_W / 2 * s, y: y * s, w: HEIST_W * s, h: HEIST_H * s },
            side: wide ? { x: width / 2 + half, y: (y + HEIST_H / 2) * s, w: width / 2 - half } : { x: Math.max(6, width / 2 - half), y: (y - FRAME) * s / 2, w: width * 0.58 }
        })
    }

    private readonly tick = (ticker: { deltaMS: number }) => {
        if (this.dead) return
        const ms = Math.min(ticker.deltaMS, 60)
        const t = this.time += ms / 1000
        this.clock.tick(ms)
        this.raccoon.tick(ms)
        this.police.forEach((p, i) => (p.alpha = this.alarm * Math.max(0, Math.sin(t * 6 + i * Math.PI)) * 0.8))
        this.shake = Math.max(0, this.shake - ms / 460 * Math.max(0.3, this.shake))
        const jolt = this.quiet ? 0 : this.shake ** 1.8 * 13
        this.root.position.set(Math.sin(t * 89) * jolt, Math.cos(t * 71) * jolt)
    }

    jolt(power: number) {
        this.shake = Math.min(1.6, Math.max(this.shake, power))
    }

    /** Red and blue on the walls, 0 to 1. */
    lights(to: number, ms = 300) {
        const from = this.alarm
        return this.clock.tween(ms, k => (this.alarm = lerp(from, to * (this.quiet ? 0.4 : 1), k)), easeOut, 0, this.police)
    }

    /** The street changes round the board. The logo makes room for the count on a phone. */
    async go(place: HeistPlace) {
        if (place === this.place) return
        await this.fetch(place).catch(() => {})
        if (this.dead) return
        this.place = place
        const [old, next] = this.backs
        next.alpha = 0
        this.dress(next)
        this.layout()
        const from = this.logo.alpha
        const to = place === 'night' && this.cut === 'tall' ? 0 : 1
        await this.clock.tween(900, (k) => {
            next.alpha = k
            this.logo.alpha = lerp(from, to, k)
        }, easeInOut, 0, this.backs)
        old.texture = next.texture
        next.alpha = 0
    }

    say(text: string, fill = 0xffefcf) {
        if (this.note.text === text) return
        this.note.text = text
        this.note.style.fill = fill
        this.note.scale.set(1)
        const size = Math.min(1, 560 / Math.max(1, this.note.width))
        void this.clock.tween(260, k => this.note.scale.set(size * lerp(1.12, 1, k)), backOut(2), 0, this.note)
    }

    /** What a safe or a bin throws up when it lands. */
    dust(x: number, y: number) {
        if (this.quiet) return
        for (let i = 0; i < 3; i++) {
            const s = this.art.piece('symbols', `puff-${i % 2}`, this.board)
            s.anchor.set(0.5)
            const [dx, dy] = [rand(-50, 50), rand(-40, 0)]
            void this.clock.tween(420, (k) => {
                s.position.set(x + dx * k, y + dy * k)
                s.scale.set((0.3 + 0.4 * k) / 0.6)
                s.alpha = 0.7 * (1 - k)
            }).then(() => s.destroy())
        }
    }

    destroy() {
        this.dead = true
        this.app.ticker.remove(this.tick)
        this.clock.destroy()
    }
}

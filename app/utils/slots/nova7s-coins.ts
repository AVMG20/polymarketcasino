// Supernova 7s: the hopper. Coins shoot out, fall, bounce and pile up on the
// console until the next pull sweeps them away. In a supernova the gravity goes.
import { Container, Particle, ParticleContainer, Texture } from 'pixi.js'
import { Rectangle } from 'pixi.js'

interface Coin {
    p: Particle
    x: number
    y: number
    vx: number
    vy: number
    turn: number
    spin: number
    size: number
    resting: boolean
    age: number
}

const FRAMES = 16
const COLUMN = 16
const GRAVITY = 2300

export class NovaCoins {
    readonly view = new Container()
    /** A coin hit something hard, with its speed (0-1): the clink. */
    onClink: (hard: number) => void = () => {}
    gravity = 1
    private readonly layer: ParticleContainer
    private readonly frames: Texture[] = []
    private readonly coins: Coin[] = []
    private readonly spare: Particle[] = []
    private heights: number[] = []
    private width = 0
    private floor = 0
    private feed = 0
    private rate = 0
    private from: (() => { x: number, y: number, vx: number, vy: number }) | null = null
    private sweeping = false

    constructor(sheet: Texture, private readonly limit: number) {
        const w = sheet.width / 8
        const h = sheet.height / 2
        for (let i = 0; i < FRAMES; i++) this.frames.push(new Texture({ source: sheet.source, frame: new Rectangle((i % 8) * w, Math.floor(i / 8) * h, w, h) }))
        this.layer = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, uvs: true, vertex: true, color: false }, texture: this.frames[0] })
        this.view.addChild(this.layer)
    }

    resize(width: number, floor: number) {
        if (Math.abs(width - this.width) > 1 || Math.abs(floor - this.floor) > 1) this.clear()
        this.width = width
        this.floor = floor
        this.heights = new Array<number>(Math.ceil(width / COLUMN) + 1).fill(0)
    }

    get count(): number {
        return this.coins.length
    }

    /** Pour `rate` coins a second for as long as `amount` lasts. */
    pour(amount: number, rate: number, from: () => { x: number, y: number, vx: number, vy: number }) {
        this.sweeping = false
        this.feed = Math.min(this.limit, this.feed + amount)
        this.rate = rate
        this.from = from
    }

    /** Stop pouring; what is out keeps falling. */
    stop() {
        this.feed = 0
    }

    /** The console opens: everything on it drops away. */
    sweep() {
        this.feed = 0
        if (!this.coins.length) return
        this.sweeping = true
        for (const coin of this.coins) {
            coin.resting = false
            coin.vy = -120 - Math.random() * 260
            coin.vx += (Math.random() - 0.5) * 260
            coin.spin = 8 + Math.random() * 14
        }
        this.heights.fill(0)
    }

    clear() {
        for (const coin of this.coins) this.layer.removeParticle(coin.p)
        this.coins.length = 0
        this.heights.fill(0)
        this.feed = 0
    }

    private spawn() {
        const start = this.from?.()
        if (!start) return
        const size = Math.min(46, Math.max(26, this.width * 0.034)) * (0.86 + Math.random() * 0.3)
        const p = this.spare.pop() ?? new Particle({ texture: this.frames[0]!, anchorX: 0.5, anchorY: 0.5 })
        p.scaleX = p.scaleY = size / this.frames[0]!.width
        this.layer.addParticle(p)
        this.coins.push({ p, ...start, turn: Math.random() * FRAMES, spin: 14 + Math.random() * 22, size, resting: false, age: 0 })
    }

    update(dt: number) {
        if (this.feed > 0) {
            let due = this.rate * dt + Math.random()
            while (due >= 1 && this.feed > 0) {
                due--
                this.feed--
                if (this.coins.length < this.limit) this.spawn()
            }
        }
        for (let i = this.coins.length - 1; i >= 0; i--) {
            const coin = this.coins[i]!
            if (!coin.resting) {
                coin.age += dt
                coin.vy += GRAVITY * this.gravity * dt
                if (this.gravity < 0.2) {
                    coin.vx *= 1 - dt * 0.6
                    coin.vy *= 1 - dt * 0.6
                }
                coin.x += coin.vx * dt
                coin.y += coin.vy * dt
                coin.turn += coin.spin * dt
                const r = coin.size * 0.42
                if (coin.x < r || coin.x > this.width - r) {
                    coin.x = Math.max(r, Math.min(this.width - r, coin.x))
                    coin.vx *= -0.5
                }
                if (this.sweeping || this.gravity <= 0.2) {
                    if (coin.y > this.floor + 400 || coin.y < -300) {
                        this.layer.removeParticle(coin.p)
                        this.spare.push(coin.p)
                        this.coins.splice(i, 1)
                        continue
                    }
                } else {
                    const column = Math.max(0, Math.min(this.heights.length - 1, Math.floor(coin.x / COLUMN)))
                    const ground = this.floor - this.heights[column]! - r * 0.55
                    if (coin.y >= ground && coin.vy > 0) {
                        coin.y = ground
                        if (coin.vy > 260) {
                            this.onClink(Math.min(1, coin.vy / 1500))
                            coin.vy *= -0.3 - Math.random() * 0.12
                            coin.vx = coin.vx * 0.6 + (Math.random() - 0.5) * 170
                            coin.spin *= 0.6
                        } else {
                            // Roll to a lower neighbour, else lie down and raise the pile.
                            const left = this.heights[column - 1] ?? Infinity
                            const right = this.heights[column + 1] ?? Infinity
                            const here = this.heights[column]!
                            const lower = Math.min(left, right)
                            if (here - lower > coin.size * 0.4 && coin.age < 6) {
                                coin.vx = (left < right ? -1 : 1) * (90 + Math.random() * 60)
                                coin.vy = -60
                            } else {
                                coin.resting = true
                                // Mostly lying flat, a few leaning.
                                coin.turn = Math.random() < 0.7 ? 5 + Math.random() * 2 : Math.random() * 3
                                const span = Math.max(1, Math.round(coin.size * 0.8 / COLUMN))
                                for (let k = -span; k <= span; k++) {
                                    const at = column + k
                                    if (at >= 0 && at < this.heights.length) this.heights[at]! += coin.size * 0.13 * (1 - Math.abs(k) / (span + 1))
                                }
                            }
                        }
                    }
                }
            }
            coin.p.x = coin.x
            coin.p.y = coin.y
            coin.p.texture = this.frames[((Math.floor(coin.turn) % FRAMES) + FRAMES) % FRAMES]!
        }
        if (this.sweeping && !this.coins.length) this.sweeping = false
        this.layer.update()
    }
}

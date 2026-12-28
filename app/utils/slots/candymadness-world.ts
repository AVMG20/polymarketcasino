// Candy Madness' two worlds: the sherbet valley under a lemon sky, and the same valley on a sugar rush, under a sky that turns.
import type { Container, Graphics, Mesh, Shader, Sprite } from 'pixi.js'
import type { CandyArt, GobMood } from './candymadness-art'
import { CANDY_KEYS } from '#shared/games/candymadness'
import { easeInOut, lerp, rand, type Clock } from './piggyriot-clock'

const VERTEX = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
    mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
    vUV = aUV;
}`

/** A lollipop you fall into: glossy ribbons that wind down to a dark middle. */
const SWIRL = `
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform float uHeat;
uniform float uAspect;

vec3 taste(float k) {
    k = fract(k) * 5.0;
    vec3 a = vec3(1.0, 0.08, 0.52), b = vec3(0.45, 0.06, 0.95), c = vec3(0.02, 0.62, 1.0), d = vec3(1.0, 0.30, 0.72), e = vec3(0.27, 0.02, 0.62);
    vec3 from = k < 1.0 ? a : k < 2.0 ? b : k < 3.0 ? c : k < 4.0 ? d : e;
    vec3 to = k < 1.0 ? b : k < 2.0 ? c : k < 3.0 ? d : k < 4.0 ? e : a;
    return mix(from, to, smoothstep(0.42, 0.58, fract(k)));
}

void main() {
    vec2 p = (vUV - vec2(0.5, 0.42)) * vec2(uAspect, 1.0);
    float r = length(p) + 0.0001;
    float a = atan(p.y, p.x) / 6.28318;
    float wind = log(r) * 0.95 + sin(r * 7.0 - uTime * 1.6) * 0.03;
    float band = (a - wind) * 5.0 - uTime * (0.22 + uHeat * 0.35);
    vec3 color = taste(floor(band) * 0.2 + 0.1);
    float f = fract(band);
    float edge = min(f, 1.0 - f);
    // Every ribbon is round: dark at its edges, with a shine along its upper side.
    color *= 0.42 + 0.72 * smoothstep(0.0, 0.42, edge);
    color += vec3(1.0, 0.85, 1.0) * smoothstep(0.075, 0.0, abs(f - 0.3)) * 0.32 * smoothstep(0.05, 0.6, r);
    color *= mix(0.35, 1.0, smoothstep(0.0, 0.62, r));
    color += vec3(1.0, 0.35, 0.85) * exp(-r * 5.0) * (0.25 + uHeat * 0.4);
    finalColor = vec4(color, 1.0);
}`

interface Drifter { sprite: Sprite, speed: number, x: number, y: number, size: number, turn: number }

export class CandyWorld {
    readonly view: Container
    /** How wild the sky turns, 0 to 1. */
    heat = 0
    private readonly day: Container
    private readonly sky: Sprite
    private readonly rays: Container
    private readonly clouds: Drifter[] = []
    private readonly valley: Sprite
    private rush: { view: Container, sky: Mesh, shader: Shader, valley: Sprite, orbit: Drifter[] } | null = null
    private readonly hole: Graphics
    private open = 0
    private at = { x: 0, y: 0 }
    private width = 1
    private height = 1
    private time = 0
    private bounce = 0

    constructor(private readonly art: CandyArt, private readonly clock: Clock, private readonly quiet: boolean) {
        const { P } = art
        this.view = new P.Container()
        this.day = new P.Container()
        this.view.addChild(this.day)
        this.sky = new P.Sprite(art.get('sky'))
        this.day.addChild(this.sky)
        this.rays = new P.Container()
        for (let i = 0; i < 16; i++) {
            const ray = new P.Sprite(art.get('ray'))
            ray.anchor.set(0, 0.5)
            ray.rotation = i / 16 * Math.PI * 2
            ray.alpha = 0.4
            ray.scale.set(5, 4.4)
            this.rays.addChild(ray)
        }
        this.day.addChild(this.rays)
        for (let i = 0; i < 6; i++) {
            const sprite = art.piece(`cloud-${i % 2}`, this.day)
            this.clouds.push({ sprite, speed: rand(4, 11), x: i / 6 + rand(-0.05, 0.05), y: [0.1, 0.34, 0.2, 0.06, 0.4, 0.26][i]!, size: rand(0.55, 1.05), turn: rand(0, 6) })
        }
        this.valley = new P.Sprite(art.get('valley-day'))
        this.valley.anchor.set(0.5, 1)
        this.day.addChild(this.valley)
        this.hole = new P.Graphics()
        this.view.addChild(this.hole)
    }

    private build() {
        if (this.rush) return this.rush
        const { P } = this.art
        const view = new P.Container()
        const shader = new P.Shader({
            glProgram: P.GlProgram.from({ vertex: VERTEX, fragment: SWIRL, name: 'candy-swirl' }),
            resources: { candy: { uTime: { value: 0, type: 'f32' }, uHeat: { value: 0, type: 'f32' }, uAspect: { value: 1, type: 'f32' } } }
        })
        const sky = new P.Mesh({
            geometry: new P.Geometry({ attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] }, indexBuffer: [0, 1, 2, 0, 2, 3] }),
            shader
        }) as unknown as Mesh
        view.addChild(sky)
        const orbit: Drifter[] = []
        for (let i = 0; i < 16; i++) {
            const sprite = this.art.piece(i % 6 === 5 ? 'scatter' : CANDY_KEYS[i % CANDY_KEYS.length]!, view)
            orbit.push({ sprite, speed: rand(0.05, 0.13), x: i / 16 * Math.PI * 2, y: rand(0, 1), size: rand(0.3, 0.75), turn: rand(-1, 1) })
        }
        const valley = new P.Sprite(this.art.get('valley-rush'))
        valley.anchor.set(0.5, 1)
        view.addChild(valley)
        view.visible = false
        view.mask = this.hole
        this.view.addChildAt(view, 1)
        this.rush = { view, sky, shader, valley, orbit }
        this.resize(this.width, this.height)
        return this.rush
    }

    resize(width: number, height: number) {
        this.width = width
        this.height = height
        this.sky.setSize(width + 160, height + 120)
        this.sky.position.set(-80, -60)
        this.rays.position.set(width / 2, height * 0.42)
        this.rays.scale.set(Math.max(width, height) / 1100)
        const texture = this.valley.texture
        const k = Math.max((width + 60) / texture.orig.width, height * 0.72 / texture.orig.height)
        for (const v of [this.valley, this.rush?.valley]) {
            if (!v) continue
            v.scale.set(k)
            v.position.set(width / 2, height + 26 * k)
        }
        if (this.rush) {
            this.rush.sky.scale.set(width + 160, height + 120)
            this.rush.sky.position.set(-80, -60)
        }
        this.drawHole()
    }

    private drawHole() {
        const far = Math.hypot(this.width, this.height)
        this.hole.clear()
        if (this.open > 0) this.hole.circle(this.at.x, this.at.y, Math.max(1, this.open * far)).fill(0xffffff)
        if (this.rush) {
            this.rush.view.visible = this.open > 0
            this.day.visible = this.open < 1
        }
    }

    /** One world opens inside the other, round (x, y). */
    async turn(mood: GobMood, x: number, y: number, ms: number) {
        if (mood === 'rush') this.build()
        this.at = { x, y }
        const from = this.open
        const to = mood === 'rush' ? 1 : 0
        await this.clock.tween(ms, (k) => {
            this.open = lerp(from, to, k)
            this.drawHole()
        }, easeInOut, 0, this.hole)
    }

    /** The land jumps when something heavy happens. */
    thump(power: number) {
        if (!this.quiet) this.bounce = Math.min(1, this.bounce + power)
    }

    tick(ms: number) {
        const dt = ms / 1000
        this.time += dt * (this.quiet ? 0.25 : 1)
        const t = this.time
        const { width, height } = this
        this.bounce *= Math.exp(-dt * 5)
        const k = this.valley.texture.orig.height ? Math.abs(this.valley.scale.x) : 1
        if (this.day.visible) {
            this.rays.rotation = t * 0.035
            const size = Math.max(0.34, Math.min(1, width / 1500))
            for (const c of this.clouds) {
                const reach = width + 700 * size
                const x = ((c.x * reach + t * c.speed * size * 1.6) % reach) - 350 * size
                c.sprite.position.set(x, height * c.y + Math.sin(t * 0.5 + c.turn) * 6)
                c.sprite.scale.set(c.size * size * (1 + 0.03 * Math.sin(t * 0.9 + c.turn)), c.size * size * (1 - 0.03 * Math.sin(t * 0.9 + c.turn)))
            }
            this.valley.scale.set(k, k * (1 + this.bounce * 0.035 * Math.sin(t * 24)))
        }
        const { rush } = this
        if (!rush?.view.visible) return
        const values = rush.shader.resources.candy.uniforms as { uTime: number, uHeat: number, uAspect: number }
        values.uTime += dt * (this.quiet ? 0.15 : 0.7 + this.heat * 1.1)
        values.uHeat = this.heat
        values.uAspect = width / height
        rush.valley.scale.set(k, k * (1 + this.bounce * 0.04 * Math.sin(t * 24)))
        const far = Math.hypot(width, height) * 0.56
        for (const o of rush.orbit) {
            // They circle in towards the middle and start again outside.
            o.y = (o.y + dt * o.speed * (this.quiet ? 0.2 : 0.8 + this.heat)) % 1
            const near = 1 - o.y
            const a = o.x - Math.log(near + 0.05) * 1.5 + t * 0.1
            o.sprite.position.set(width / 2 + Math.cos(a) * far * near, height * 0.42 + Math.sin(a) * far * near * 0.8)
            o.sprite.rotation = t * o.turn * 2
            o.sprite.scale.set(o.size * near * Math.max(0.5, width / 1500))
            o.sprite.alpha = Math.min(1, o.y * 8, near * 5)
        }
    }

    destroy() {
        this.rush?.shader.destroy()
    }
}

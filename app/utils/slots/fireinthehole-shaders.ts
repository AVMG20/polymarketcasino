// What only a shader can do well: the fireball of a stick of dynamite, and the blast wave that bends the whole picture.
import { defaultFilterVert, Filter, Geometry, GlProgram, Mesh, Rectangle, Shader } from 'pixi.js'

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

/** uTime runs 0…1: a white core, rolling fire, then smoke that thins out. */
const FIREBALL = `
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform float uSeed;
uniform vec3 uSmoke;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.07 + vec2(3.1, 7.7); a *= 0.52; }
    return v;
}
void main() {
    vec2 p = (vUV - 0.5) * 2.0;
    float t = uTime;
    float grow = 0.2 + 0.72 * (1.0 - exp(-7.0 * t));
    float r = length(p) / grow;
    vec2 q = p * 2.6 / grow + uSeed;
    vec2 roll = vec2(fbm(q + vec2(0.0, t * 1.3)), fbm(q + vec2(5.2, -t * 1.1))) - 0.5;
    float n = fbm(q * 1.15 + roll * 2.6 - normalize(p + 1e-4) * t * 1.8);
    float shape = r + (n - 0.5) * 1.05;
    float body = smoothstep(1.0, 0.62, shape);
    float heat = body * pow(1.0 - t, 1.55) * (1.18 - r * 0.5) + smoothstep(0.75, 0.0, r) * pow(max(0.0, 1.0 - t * 5.0), 2.0) * 1.7;
    heat += (n - 0.5) * 1.5 * body * (1.0 - t * 0.7);
    vec3 fire = mix(vec3(0.5, 0.05, 0.01), vec3(1.0, 0.36, 0.05), smoothstep(0.12, 0.5, heat));
    fire = mix(fire, vec3(1.0, 0.72, 0.18), smoothstep(0.5, 0.95, heat));
    fire = mix(fire, vec3(1.0, 0.97, 0.84), smoothstep(1.05, 1.5, heat));
    float burn = smoothstep(0.05, 0.42, heat);
    float smoke = body * smoothstep(0.04, 0.3, t) * pow(1.0 - t, 1.3) * 0.82;
    vec3 soot = uSmoke * (0.35 + n * 1.1);
    float alpha = max(burn, smoke) * smoothstep(1.0, 0.86, length(p));
    finalColor = vec4(mix(soot, fire, burn) * alpha, alpha * mix(1.0, 0.72, burn));
}`

export function fithFireball() {
    const shader = new Shader({
        glProgram: GlProgram.from({ vertex: VERTEX, fragment: FIREBALL, name: 'fith-fireball' }),
        resources: { fith: { uTime: { value: 0, type: 'f32' }, uSeed: { value: 0, type: 'f32' }, uSmoke: { value: new Float32Array([0.3, 0.2, 0.15]), type: 'vec3<f32>' } } }
    })
    const mesh = new Mesh({
        geometry: new Geometry({ attributes: { aPosition: [-1, -1, 1, -1, 1, 1, -1, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] }, indexBuffer: [0, 1, 2, 0, 2, 3] }),
        shader
    })
    return { mesh, values: shader.resources.fith.uniforms as { uTime: number, uSeed: number, uSmoke: Float32Array } }
}
export type FithFireball = ReturnType<typeof fithFireball>

const WAVES = 4
const BEND = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
// highp, as in the vertex shader: the two have to match.
uniform highp vec4 uInputSize;
uniform vec4 uInputClamp;
uniform highp vec4 uWaves[${WAVES}];
void main() {
    vec2 px = vTextureCoord * uInputSize.xy;
    vec2 bend = vec2(0.0);
    for (int i = 0; i < ${WAVES}; i++) {
        vec2 d = px - uWaves[i].xy;
        float r = length(d) + 0.001;
        float ring = (r - uWaves[i].z) / 34.0;
        bend += d / r * uWaves[i].w * exp(-ring * ring);
    }
    vec2 low = uInputClamp.xy, high = uInputClamp.zw;
    vec4 mid = texture(uTexture, clamp((px - bend) * uInputSize.zw, low, high));
    float red = texture(uTexture, clamp((px - bend * 1.35) * uInputSize.zw, low, high)).r;
    float blue = texture(uTexture, clamp((px - bend * 0.65) * uInputSize.zw, low, high)).b;
    finalColor = vec4(red, mid.g, blue, mid.a);
}`

/** Blast waves over a whole container. `push` starts one, `tick` moves them and says whether any is left. */
export class FithShock {
    readonly filter: Filter
    private readonly waves: Float32Array
    private readonly live: { x: number, y: number, power: number, age: number }[] = []

    constructor() {
        this.filter = new Filter({
            glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment: BEND, name: 'fith-shock' }),
            resources: { shock: { uWaves: { value: new Float32Array(WAVES * 4), type: 'vec4<f32>', size: WAVES } } },
            resolution: 'inherit'
        })
        this.waves = this.filter.resources.shock.uniforms.uWaves as Float32Array
    }

    area(width: number, height: number) {
        return new Rectangle(0, 0, width, height)
    }

    push(x: number, y: number, power: number) {
        if (this.live.length >= WAVES) this.live.shift()
        this.live.push({ x, y, power, age: 0 })
    }

    tick(ms: number): boolean {
        this.waves.fill(0)
        for (let i = this.live.length - 1; i >= 0; i--) {
            const w = this.live[i]!
            w.age += ms / 620
            if (w.age >= 1) {
                this.live.splice(i, 1)
                continue
            }
            const k = 1 - (1 - w.age) ** 2.2
            this.waves.set([w.x, w.y, 24 + k * 330 * (0.6 + w.power * 0.5), 26 * w.power * (1 - w.age) ** 1.5], i * 4)
        }
        this.filter.resources.shock.update()
        return this.live.length > 0
    }

    destroy() {
        this.live.length = 0
        this.filter.destroy()
    }
}

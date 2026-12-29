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

/**
 * A cartoon explosion, uTime 0…1: a spiked star of light, balls of fire that swell out of it, turn from white through
 * yellow and orange into smoke, and shrink away. Solid shapes with a lit side, like everything else in the mine.
 */
const FIREBALL = `
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform float uSeed;
uniform float uSoft;
uniform vec3 uSmoke;
const int PUFFS = 15;
float hash(float n) { return fract(sin(n * 91.345 + uSeed * 7.13) * 43758.5453); }
void main() {
    vec2 p = (vUV - 0.5) * 2.0;
    float t = uTime;
    float soft = uSoft;
    vec4 col = vec4(0.0);

    // The star: twelve points of two lengths, out in no time and gone just as fast.
    float grow = 1.0 - exp(-14.0 * t);
    float gone = smoothstep(0.1, 0.34, t);
    float a = atan(p.y, p.x) + uSeed;
    float r = length(p);
    float saw = abs(fract(a / 6.28318 * 12.0) - 0.5) * 2.0;
    float even = mod(floor(a / 6.28318 * 12.0), 2.0);
    float reach = mix(0.5, even > 0.5 ? 0.98 : 0.8, saw) * grow * (1.0 - gone);
    if (reach > 0.02) {
        float star = smoothstep(reach + soft, reach - soft, r);
        vec3 c = mix(vec3(1.0, 0.98, 0.86), vec3(1.0, 0.83, 0.2), smoothstep(reach * 0.62 - soft, reach * 0.62 + soft, r));
        c = mix(c, vec3(1.0, 0.52, 0.1), smoothstep(reach * 0.84 - soft, reach * 0.84 + soft, r));
        col = vec4(c * star, star);
    }

    // The big ones in the middle last: they lie in front.
    for (int i = PUFFS - 1; i >= 0; i--) {
        float f = float(i);
        float h = hash(f + 1.0);
        float inner = f < 4.0 ? 1.0 : 0.0;
        float way = (f * 2.39996) + h * 0.7;
        float far = mix(0.52, 0.16, inner) * (0.82 + 0.36 * hash(f + 20.0)) * (1.0 - exp(-7.5 * t));
        vec2 mid = vec2(cos(way), sin(way)) * far;
        mid.y -= t * t * 0.26 * (0.6 + h);
        float swell = 1.0 - exp(-11.0 * t);
        float die = 1.0 - smoothstep(0.52 + 0.18 * h, 0.8 + 0.2 * h, t);
        float size = mix(0.25, 0.34, inner) * (0.78 + 0.44 * hash(f + 40.0)) * swell * die;
        if (size < 0.004) continue;
        vec2 d = p - mid;
        float q = length(d);
        if (q > size + soft) continue;
        float z = sqrt(max(0.0, size * size - q * q));
        float cover = smoothstep(size + soft, size - soft, q);
        vec3 n = vec3(d, z) / size;
        float lit = dot(n, normalize(vec3(-0.5, -0.62, 0.62)));
        // Hot to cold, each ball in its own time.
        float age = t * (0.92 + 0.22 * h);
        vec3 c = mix(vec3(1.0, 0.97, 0.8), vec3(1.0, 0.82, 0.18), smoothstep(0.03, 0.16, age));
        c = mix(c, vec3(1.0, 0.54, 0.1), smoothstep(0.2, 0.38, age));
        c = mix(c, uSmoke, smoothstep(0.44, 0.66, age));
        vec3 deep = mix(c * vec3(1.0, 0.66, 0.46), c * vec3(0.66, 0.62, 0.8), smoothstep(0.44, 0.66, age));
        c = mix(deep, c, smoothstep(-0.12, 0.42, lit));
        c = mix(c, min(vec3(1.0), c * 1.12 + 0.14), smoothstep(0.62, 0.92, lit));
        col = mix(col, vec4(c, 1.0), cover);
    }
    finalColor = col;
}`

export function fithFireball() {
    const shader = new Shader({
        glProgram: GlProgram.from({ vertex: VERTEX, fragment: FIREBALL, name: 'fith-fireball' }),
        resources: { fith: { uTime: { value: 0, type: 'f32' }, uSeed: { value: 0, type: 'f32' }, uSoft: { value: 0.006, type: 'f32' }, uSmoke: { value: new Float32Array([0.3, 0.2, 0.15]), type: 'vec3<f32>' } } }
    })
    const mesh = new Mesh({
        geometry: new Geometry({ attributes: { aPosition: [-1, -1, 1, -1, 1, 1, -1, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] }, indexBuffer: [0, 1, 2, 0, 2, 3] }),
        shader
    })
    return { mesh, values: shader.resources.fith.uniforms as { uTime: number, uSeed: number, uSoft: number, uSmoke: Float32Array } }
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
    float red = texture(uTexture, clamp((px - bend * 1.1) * uInputSize.zw, low, high)).r;
    float blue = texture(uTexture, clamp((px - bend * 0.9) * uInputSize.zw, low, high)).b;
    finalColor = vec4(red, mid.g, blue, mid.a);
}`

/** Blast waves over a whole container. `push` starts one, `tick` moves them and says whether any is left. */
export class FithShock {
    readonly filter: Filter
    private readonly waves: Float32Array
    private readonly live: { x: number, y: number, power: number, scale: number, age: number }[] = []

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

    push(x: number, y: number, power: number, scale: number) {
        if (this.live.length >= WAVES) this.live.shift()
        this.live.push({ x, y, power, scale, age: 0 })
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
            this.waves.set([w.x, w.y, (24 + k * 330 * (0.6 + w.power * 0.5)) * w.scale, 7 * w.scale * w.scale * w.power * (1 - w.age) ** 1.5], i * 4)
        }
        this.filter.resources.shock.update()
        return this.live.length > 0
    }

    destroy() {
        this.live.length = 0
        this.filter.destroy()
    }
}

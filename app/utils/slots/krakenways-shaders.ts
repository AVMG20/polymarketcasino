// The three full-surface effects drawn on the GPU: light shafts through the
// water, the Kraken's ink and the shock ring of a slam. Each is one quad.
import { Geometry, GlProgram, Mesh, Shader } from 'pixi.js'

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

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`

/** Light from the surface: slow shafts from above, plus the shimmer the waves throw. */
const RAYS = `
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform float uAspect;
uniform float uPower;
uniform vec3 uTone;
${NOISE}
void main() {
    vec2 p = vec2((vUV.x - 0.36) * uAspect, vUV.y + 0.42);
    float a = atan(p.x, p.y);
    float r = length(p);
    float shafts = noise(vec2(a * 9.0 + uTime * 0.05, uTime * 0.11)) * noise(vec2(a * 23.0 - uTime * 0.09, 3.0 + uTime * 0.07));
    shafts += 0.5 * noise(vec2(a * 47.0 + uTime * 0.13, 7.0)) * noise(vec2(a * 13.0, uTime * 0.16));
    float fall = smoothstep(1.55, 0.3, r) * smoothstep(1.15, 0.0, abs(a));
    float drift = 0.75 + 0.25 * noise(vec2(vUV.x * 5.0 + uTime * 0.12, vUV.y * 5.0 - uTime * 0.18));
    float light = pow(shafts, 1.35) * fall * drift * uPower * 1.05;
    finalColor = vec4(uTone * light, 0.0);
}`

/** Ink: a warped cloud that rolls in from below until uAmount = 1 and thins out again. */
const INK = `
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform float uAspect;
uniform float uAmount;
uniform float uSeed;
${NOISE}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
}
void main() {
    vec2 p = vec2(vUV.x * uAspect, vUV.y) * 2.6 + uSeed;
    vec2 q = vec2(fbm(p + vec2(0.0, uTime * 0.55)), fbm(p + vec2(4.2, -uTime * 0.45)));
    float n = fbm(p + 2.4 * q + vec2(uTime * 0.12, uTime * 0.4));
    float front = distance(vec2((vUV.x - 0.5) * uAspect, vUV.y), vec2(0.0, 1.15)) / (0.55 * uAspect + 0.75);
    float edge = min(min(vUV.x, 1.0 - vUV.x) * uAspect, min(vUV.y, 1.0 - vUV.y));
    float density = smoothstep(0.0, 0.34, uAmount * 1.9 - front - (1.0 - n) * 0.75);
    density *= smoothstep(-0.02, 0.09, edge + (n - 0.5) * 0.16);
    vec3 col = mix(vec3(0.012, 0.006, 0.035), vec3(0.16, 0.07, 0.34), smoothstep(0.42, 0.86, n) * 0.7);
    col += vec3(0.32, 0.16, 0.62) * smoothstep(0.55, 0.0, density) * density * 1.4;
    float alpha = density * (0.93 + 0.07 * n);
    finalColor = vec4(col * alpha, alpha);
}`

/** Ripples of light running out from a hit. */
const SHOCK = `
in vec2 vUV;
out vec4 finalColor;
uniform float uProgress;
uniform vec3 uTone;
void main() {
    vec2 p = (vUV - 0.5) * 2.0;
    float r = length(p);
    float w = 0.12 * (1.0 - uProgress) + 0.02;
    float ring = smoothstep(w, 0.0, abs(r - uProgress * 0.92));
    float inner = smoothstep(w * 2.4, 0.0, abs(r - uProgress * 0.66)) * 0.35;
    float light = (ring + inner) * (1.0 - uProgress) * step(r, 1.0);
    finalColor = vec4(uTone * light, light * 0.12);
}`

function quad(): Geometry {
    return new Geometry({
        attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1], aUV: [0, 0, 1, 0, 1, 1, 0, 1] },
        indexBuffer: [0, 1, 2, 0, 2, 3]
    })
}

type Uniforms = Record<string, { value: number | Float32Array, type: 'f32' | 'vec3<f32>' }>

function surface(fragment: string, name: string, uniforms: Uniforms) {
    const shader = new Shader({
        glProgram: GlProgram.from({ vertex: VERTEX, fragment, name }),
        resources: { kw: uniforms }
    })
    const mesh = new Mesh({ geometry: quad(), shader })
    const values = shader.resources.kw.uniforms as Record<string, number | Float32Array>
    return { mesh, values }
}

export function kwRays() {
    return surface(RAYS, 'kw-rays', {
        uTime: { value: 0, type: 'f32' }, uAspect: { value: 1, type: 'f32' }, uPower: { value: 1, type: 'f32' },
        uTone: { value: new Float32Array([0.5, 0.86, 0.8]), type: 'vec3<f32>' }
    })
}

export function kwInk() {
    return surface(INK, 'kw-ink', {
        uTime: { value: 0, type: 'f32' }, uAspect: { value: 1, type: 'f32' }, uAmount: { value: 0, type: 'f32' }, uSeed: { value: 0, type: 'f32' }
    })
}

export function kwShock() {
    return surface(SHOCK, 'kw-shock', {
        uProgress: { value: 0, type: 'f32' }, uTone: { value: new Float32Array([1, 0.8, 0.5]), type: 'vec3<f32>' }
    })
}

export type KwSurface = ReturnType<typeof kwRays>

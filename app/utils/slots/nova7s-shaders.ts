// Supernova 7s: the drums, the wheel and the shock wave, as shaders (WebGL 2).

const VERTEX = `#version 300 es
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

export const DRUM_VERTEX = VERTEX

/**
 * One drum behind its window: a printed film bent round a cylinder, lit from
 * inside by three lamps and smeared along its turn while it runs.
 */
export const DRUM_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uAtlas;
uniform vec4 uStrip[32];
uniform float uPos;
uniform float uBlur;
uniform vec3 uLamp;
uniform vec3 uLampColor;
uniform float uDeep;
uniform float uHot;
uniform float uTime;
uniform vec2 uSize;
uniform float uRadius;
uniform float uPitch;

float cell(float index) {
    int i = int(mod(index, 128.0));
    return uStrip[i / 4][i % 4];
}

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// The print at strip position s (in stops) and x (in units): premultiplied symbol.
vec4 print(float s, float x) {
    float stop = floor(s + 0.5);
    float symbol = cell(stop);
    if (symbol < 0.0) return vec4(0.0);
    vec2 uv = vec2(x / 214.0 + 0.5, (s - stop) * uPitch / 160.5 + 0.5);
    if (uv.x < 0.004 || uv.x > 0.996 || uv.y < 0.004 || uv.y > 0.996) return vec4(0.0);
    vec2 slot = vec2(mod(symbol, 4.0), floor(symbol / 4.0));
    return textureLod(uAtlas, (slot + uv) / vec2(4.0, 3.0), uBlur > 0.3 ? 1.2 : 0.0);
}

void main() {
    vec2 p = (vUV - 0.5) * uSize;
    float sine = p.y / uRadius;
    if (abs(sine) > 0.995) { finalColor = vec4(0.02, 0.0, 0.0, 1.0); return; }
    float angle = asin(sine);
    float c = cos(angle);
    // The film falls away from the eye towards the top and the bottom.
    float x = p.x * (1.0 + (1.0 - c) * 0.16);
    float s = uPos + angle * uRadius / uPitch;
    float edge = 100.0 - abs(x);

    vec4 ink = vec4(0.0);
    if (uBlur < 0.02) {
        ink = print(s, x);
    } else {
        float jitter = hash(gl_FragCoord.xy + uTime) - 0.5;
        for (int i = 0; i < 14; i++) {
            float t = (float(i) + 0.5 + jitter) / 14.0 - 0.5;
            ink += print(s + t * uBlur, x);
        }
        ink /= 14.0;
    }

    // The film: ivory with two pinstripes; the deep drums are oxblood with stars.
    vec3 film = mix(vec3(0.97, 0.88, 0.70), vec3(0.985, 0.93, 0.80), 0.5 + 0.5 * cos(x * 0.03));
    float pin = smoothstep(1.4, 0.5, abs(edge - 9.0)) + 0.8 * smoothstep(1.0, 0.3, abs(edge - 13.0));
    film = mix(film, vec3(0.62, 0.05, 0.05), min(1.0, pin) * 0.8);
    vec2 grid = vec2(x / 13.0, s * uPitch / 13.0);
    float star = hash(floor(grid));
    vec2 f = fract(grid) - 0.5;
    float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + star * 40.0);
    float dust = star > 0.88 ? smoothstep(0.16, 0.0, length(f)) * twinkle * (1.0 - smoothstep(0.05, 0.6, uBlur)) : 0.0;
    vec3 night = vec3(0.045, 0.004, 0.014) + vec3(0.17, 0.012, 0.018) * exp(-x * x / 4200.0) + vec3(1.0, 0.78, 0.5) * dust;
    night = mix(night, vec3(1.0, 0.55, 0.18), min(1.0, pin) * 0.75);
    film = mix(film, night, uDeep);

    // Lamps behind the film, one per stop in the window.
    float gap = uPitch / uRadius;
    vec3 lamps = vec3(exp(-pow((angle + gap) * 3.1, 2.0)), exp(-pow(angle * 3.1, 2.0)), exp(-pow((angle - gap) * 3.1, 2.0)));
    float glow = dot(lamps, uLamp);
    vec3 light = uLampColor * (0.52 + 0.78 * glow);
    vec3 lit = film * mix(light, light * 1.5, uDeep);
    // Enamel sits on the film: the lamps bleed through it a little.
    vec3 enamel = ink.rgb * mix(0.82 + 0.34 * glow, 1.05 + 0.4 * glow, uDeep);
    vec3 color = lit * (1.0 - ink.a) + enamel;

    // Meltdown: the film itself starts to glow.
    color += (1.0 - 0.86 * ink.a) * uHot * (vec3(1.0, 0.30, 0.04) * (0.25 + 0.6 * glow) + vec3(0.4, 0.26, 0.12) * glow * uHot);

    // Round shading, the bezel's shadow and a warm line on the film.
    color *= pow(c, 1.25);
    float inside = uSize.y * 0.5 - abs(p.y);
    color *= mix(0.25, 1.0, smoothstep(0.0, 46.0, inside + (p.y > 0.0 ? 18.0 : 0.0)));
    color *= mix(0.35, 1.0, smoothstep(-2.0, 12.0, edge));
    color += vec3(1.0, 0.9, 0.75) * (0.10 * exp(-pow((angle + 0.34) * 22.0, 2.0)) + 0.035 * exp(-pow((angle - 0.42) * 16.0, 2.0)));

    // Past the film: the drum's steel rim and its teeth.
    if (edge < 0.0) {
        float tooth = step(0.5, fract(s * 6.0));
        color = vec3(0.10, 0.05, 0.045) * (0.4 + tooth * (1.0 - smoothstep(0.1, 0.8, uBlur))) * c;
    }
    finalColor = vec4(color, 1.0);
}`

/**
 * The three rings: each is its own flat picture, drawn between two radii that
 * the game moves (that is how a ring collapses), smeared along its turn.
 */
export const WHEEL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uRing0;
uniform sampler2D uRing1;
uniform sampler2D uRing2;
uniform vec3 uAngle;
uniform vec3 uSpin;
uniform vec3 uFrom;
uniform vec3 uTo;
uniform vec3 uArt;
uniform vec3 uDim;
uniform vec3 uHeat;
uniform float uLight;
uniform float uTime;
uniform vec3 uWin;

vec4 pick(int ring, vec2 uv, float lod) {
    if (ring == 0) return textureLod(uRing0, uv, lod);
    if (ring == 1) return textureLod(uRing1, uv, lod);
    return textureLod(uRing2, uv, lod);
}

void main() {
    vec2 p = (vUV - 0.5) * 2.0;
    float r = length(p);
    float a = atan(p.x, -p.y);
    if (r > 1.0) { finalColor = vec4(0.0); return; }
    vec3 color = vec3(0.03, 0.006, 0.008);
    for (int ring = 0; ring < 3; ring++) {
        float from = uFrom[ring];
        float to = uTo[ring];
        if (r < from || r > to || to - from < 0.002) continue;
        float k = (r - from) / (to - from);
        float rr = mix(uArt[ring], 1.0, k);
        vec4 sum = vec4(0.0);
        float spin = uSpin[ring];
        int taps = spin > 0.004 ? 16 : 1;
        for (int i = 0; i < taps; i++) {
            float t = taps == 1 ? 0.0 : (float(i) + 0.5) / 16.0 - 0.5;
            float b = a - uAngle[ring] - t * spin;
            sum += pick(ring, vec2(0.5) + 0.5 * rr * vec2(sin(b), -cos(b)), taps == 1 ? 0.0 : 1.0);
        }
        sum /= float(taps);
        vec3 face = sum.rgb;
        // Lights that stay put while the ring turns.
        float shade = 0.80 - 0.26 * p.y;
        float gleam = pow(max(0.0, cos(a + 0.75)), 26.0) + 0.55 * pow(max(0.0, cos(a - 2.35)), 30.0);
        face = face * (shade + 0.55 * gleam) + vec3(1.0, 0.86, 0.66) * gleam * 0.07;
        // The wedge that won, lit from behind.
        if (uWin.x >= 0.0 && int(uWin.y) == ring) {
            float d = mod(a - uWin.z + 3.14159 * 5.0, 6.28318) - 3.14159;
            float inWedge = 1.0 - smoothstep(uWin.x - 0.015, uWin.x + 0.01, abs(d));
            face = mix(face * 0.4, face * 1.3 + vec3(0.32, 0.17, 0.05), inWedge * (0.75 + 0.25 * sin(uTime * 14.0)));
        }
        // The gap between the rings.
        face *= smoothstep(0.0, 0.012, r - from) * smoothstep(0.0, 0.010, to - r);
        face *= uDim[ring];
        face += uHeat[ring] * vec3(1.0, 0.55, 0.2) * (0.6 + uHeat[ring]);
        color = face;
    }
    color *= uLight;
    // The housing's shadow falls on the rim.
    color *= mix(0.45, 1.0, smoothstep(0.0, 0.045, 1.0 - r)) * mix(0.72, 1.0, smoothstep(-1.0, -0.72, p.y));
    float alpha = smoothstep(1.0, 0.996, r);
    finalColor = vec4(color * alpha, alpha);
}`

/** A shock wave, heat haze and a lens' colour fringe over the whole picture; only on while something shakes it. */
export const WARP_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}`

export const WARP_FRAGMENT = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uPush;
uniform float uHaze;
uniform float uFringe;
uniform float uClock;
void main(void) {
    vec2 px = vTextureCoord * uInputSize.xy;
    vec2 d = px - uCenter;
    float r = length(d) + 0.001;
    float wave = exp(-pow((r - uRadius) / 46.0, 2.0)) * uPush;
    vec2 shift = -d / r * wave;
    shift += uHaze * vec2(sin(px.y * 0.05 + uClock * 9.0) + 0.6 * sin(px.y * 0.021 - uClock * 6.0), 0.5 * cos(px.x * 0.04 + uClock * 7.0));
    vec2 fringe = d / r * (abs(wave) * 0.16 + uFringe * r * 0.004);
    vec2 a = clamp((px + shift + fringe) * uInputSize.zw, uInputClamp.xy, uInputClamp.zw);
    vec2 b = clamp((px + shift) * uInputSize.zw, uInputClamp.xy, uInputClamp.zw);
    vec2 c = clamp((px + shift - fringe) * uInputSize.zw, uInputClamp.xy, uInputClamp.zw);
    vec4 mid = texture(uTexture, b);
    finalColor = vec4(texture(uTexture, a).r, mid.g, texture(uTexture, c).b, mid.a);
    finalColor.rgb += vec3(1.0, 0.75, 0.5) * abs(wave) * 0.004;
}`

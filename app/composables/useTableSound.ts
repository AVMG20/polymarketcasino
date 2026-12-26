/**
 * Synthesized sound for the tables (no audio files): clay chips, cards on cloth, the dealer's little cues and a
 * quiet room behind it. Every hit is slightly different, so a deal never sounds like a typewriter. Shares the
 * casino's mute switch.
 */
type Effect =
    /** The older games' set. */
    | 'chip' | 'card' | 'flip' | 'win' | 'lose' | 'tick' | 'turn'
    /** The live tables'. */
    | 'slide' | 'land' | 'stack' | 'sweep' | 'peel' | 'press' | 'refuse' | 'open' | 'close' | 'hurry' | 'push' | 'bust' | 'bigwin' | 'blackjack' | 'shuffle' | 'reveal'

let context: AudioContext | null = null
let master: GainNode | null = null
let hiss: AudioBuffer | null = null
let room: { stop: () => void } | null = null
let rooms = 0

function audio(): AudioContext | null {
    if (!import.meta.client) return null
    try {
        if (!context) {
            context = new AudioContext()
            // Many chips at once must not clip.
            const press = context.createDynamicsCompressor()
            press.threshold.value = -14
            press.ratio.value = 5
            master = context.createGain()
            master.connect(press).connect(context.destination)
        }
        if (context.state === 'suspended') void context.resume()
        return context
    } catch {
        return null
    }
}

/** Cosmetic variation around a value. */
const vary = (value: number, part = 0.08) => value * (1 + (Math.random() * 2 - 1) * part)

interface Tone { freq: number, to?: number, type?: OscillatorType, at?: number, length?: number, gain?: number, attack?: number }
function tone(ctx: AudioContext, { freq, to, type = 'sine', at = 0, length = 0.12, gain = 0.12, attack = 0.006 }: Tone) {
    const start = ctx.currentTime + at
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    if (to) osc.frequency.exponentialRampToValueAtTime(to, start + length)
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.exponentialRampToValueAtTime(gain, start + attack)
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length)
    osc.connect(amp).connect(master!)
    osc.start(start)
    osc.stop(start + length + 0.02)
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (hiss) return hiss
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = hiss.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return hiss
}

interface Noise { length?: number, gain?: number, at?: number, freq?: number, to?: number, q?: number, type?: BiquadFilterType, attack?: number }
function noise(ctx: AudioContext, { length = 0.06, gain = 0.08, at = 0, freq = 2_400, to, q = 0.8, type = 'bandpass', attack = 0.004 }: Noise = {}) {
    const start = ctx.currentTime + at
    const src = ctx.createBufferSource()
    const amp = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    src.buffer = noiseBuffer(ctx)
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(freq, start)
    if (to) filter.frequency.exponentialRampToValueAtTime(to, start + length)
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.exponentialRampToValueAtTime(gain, start + Math.min(attack, length / 2))
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length)
    src.connect(filter).connect(amp).connect(master!)
    src.start(start, Math.random() * 1.5)
    src.stop(start + length + 0.02)
}

/** One clay chip on another: a click and three short, slightly sour rings. */
function clink(ctx: AudioContext, at = 0, strength = 1) {
    const base = vary(2_650, 0.12)
    noise(ctx, { length: 0.014, gain: 0.16 * strength, freq: 5_200, q: 0.6, at, attack: 0.001 })
    tone(ctx, { freq: base, length: 0.055, gain: 0.07 * strength, at, attack: 0.001 })
    tone(ctx, { freq: base * 1.62, length: 0.04, gain: 0.045 * strength, at, attack: 0.001 })
    tone(ctx, { freq: base * 0.41, length: 0.05, gain: 0.05 * strength, type: 'triangle', at, attack: 0.001 })
}

function chord(ctx: AudioContext, notes: number[], { step = 0.07, length = 0.5, gain = 0.07, type = 'triangle' as OscillatorType, at = 0 } = {}) {
    notes.forEach((freq, i) => {
        tone(ctx, { freq, type, at: at + i * step, length, gain })
        tone(ctx, { freq: freq * 2, at: at + i * step, length: length * 0.6, gain: gain * 0.35 })
    })
}

const EFFECTS: Record<Effect, (ctx: AudioContext, strength: number) => void> = {
    chip: (ctx, s) => {
        clink(ctx, 0, s)
        if (s > 0.6) clink(ctx, vary(0.045, 0.3), s * 0.55)
    },
    stack: (ctx) => {
        for (let i = 0; i < 5; i++) clink(ctx, i * vary(0.042, 0.25), 0.85 - i * 0.1)
    },
    sweep: (ctx) => {
        noise(ctx, { length: 0.32, gain: 0.07, freq: 900, to: 2_600, q: 0.5, attack: 0.08 })
        for (let i = 0; i < 4; i++) clink(ctx, 0.08 + i * vary(0.05, 0.4), 0.35)
    },
    card: ctx => noise(ctx, { length: 0.07, gain: 0.12 }),
    slide: ctx => noise(ctx, { length: vary(0.2), gain: 0.085, freq: 1_500, to: vary(4_200), q: 0.7, attack: 0.05 }),
    land: (ctx) => {
        noise(ctx, { length: 0.035, gain: 0.16, freq: vary(1_900), q: 0.5, attack: 0.001 })
        tone(ctx, { freq: vary(170), to: 90, length: 0.06, gain: 0.13, attack: 0.002 })
    },
    flip: (ctx) => {
        noise(ctx, { length: 0.11, gain: 0.09, freq: 1_200, to: 5_200, q: 0.8, attack: 0.03 })
        noise(ctx, { length: 0.02, gain: 0.12, freq: 3_800, at: 0.1, attack: 0.001 })
    },
    peel: ctx => noise(ctx, { length: 0.5, gain: 0.045, freq: 1_100, to: 3_000, q: 1.6, attack: 0.2 }),
    shuffle: (ctx) => {
        for (let i = 0; i < 22; i++) noise(ctx, { length: 0.02, gain: 0.06 + 0.05 * Math.sin(i / 22 * Math.PI), freq: vary(3_200, 0.2), at: i * 0.026 })
        noise(ctx, { length: 0.26, gain: 0.07, freq: 1_400, to: 3_400, at: 0.66, attack: 0.1 })
    },
    press: (ctx) => {
        tone(ctx, { freq: 340, to: 210, type: 'triangle', length: 0.06, gain: 0.11, attack: 0.002 })
        noise(ctx, { length: 0.015, gain: 0.05, freq: 3_000 })
    },
    refuse: (ctx) => {
        tone(ctx, { freq: 200, to: 165, type: 'square', length: 0.09, gain: 0.03 })
        tone(ctx, { freq: 180, to: 140, type: 'square', at: 0.11, length: 0.12, gain: 0.03 })
    },
    open: ctx => chord(ctx, [523, 784], { step: 0.09, length: 0.32, gain: 0.05 }),
    close: ctx => tone(ctx, { freq: 620, to: 410, type: 'triangle', length: 0.18, gain: 0.055 }),
    tick: ctx => tone(ctx, { freq: 1_400, type: 'square', length: 0.03, gain: 0.03 }),
    // A heartbeat that climbs: strength runs from 0 (five seconds left) to 1 (none).
    hurry: (ctx, s) => {
        tone(ctx, { freq: 88 + s * 22, to: 48, length: 0.16, gain: 0.2, attack: 0.004 })
        tone(ctx, { freq: 880 + s * 440, type: 'triangle', length: 0.05, gain: 0.045 + s * 0.03 })
    },
    turn: (ctx) => {
        tone(ctx, { freq: 784, type: 'triangle', length: 0.14, gain: 0.08 })
        tone(ctx, { freq: 1_175, type: 'triangle', at: 0.09, length: 0.26, gain: 0.08 })
    },
    reveal: ctx => chord(ctx, [392, 587], { step: 0.05, length: 0.3, gain: 0.05 }),
    win: ctx => chord(ctx, [523, 659, 784, 1_047], { step: 0.075, length: 0.42, gain: 0.075 }),
    bigwin: (ctx) => {
        chord(ctx, [392, 523, 659, 784, 1_047, 1_319], { step: 0.085, length: 0.55, gain: 0.08 })
        chord(ctx, [523, 659, 784, 1_047], { step: 0, length: 1.1, gain: 0.05, at: 0.56 })
        for (let i = 0; i < 12; i++) clink(ctx, 0.2 + i * vary(0.07, 0.3), 0.4)
    },
    // Two hits and a shimmer: ace, king.
    blackjack: (ctx) => {
        for (const at of [0, 0.17]) {
            tone(ctx, { freq: 130, to: 62, length: 0.24, gain: 0.26, at, attack: 0.003 })
            noise(ctx, { length: 0.07, gain: 0.12, freq: 1_600, at })
        }
        chord(ctx, [440, 554, 659], { step: 0, length: 0.2, gain: 0.05, type: 'sawtooth' })
        chord(ctx, [587, 740, 880, 1_175], { step: 0, length: 0.95, gain: 0.055, type: 'sawtooth', at: 0.17 })
        chord(ctx, [1_175, 1_480, 1_760, 2_349], { step: 0.06, length: 0.5, gain: 0.04, at: 0.36 })
    },
    push: ctx => chord(ctx, [440, 440], { step: 0.13, length: 0.2, gain: 0.05 }),
    lose: (ctx) => {
        tone(ctx, { freq: 294, to: 277, type: 'triangle', length: 0.24, gain: 0.07 })
        tone(ctx, { freq: 220, to: 196, type: 'triangle', at: 0.17, length: 0.42, gain: 0.07 })
    },
    bust: (ctx) => {
        tone(ctx, { freq: 160, to: 42, length: 0.36, gain: 0.3, attack: 0.003 })
        noise(ctx, { length: 0.18, gain: 0.14, freq: 700, to: 180, q: 0.6 })
        tone(ctx, { freq: 311, to: 208, type: 'triangle', at: 0.1, length: 0.42, gain: 0.06 })
    }
}

/** The room behind the table: air, and a murmur that comes and goes. */
function openRoom(ctx: AudioContext) {
    const out = ctx.createGain()
    out.gain.setValueAtTime(0.0001, ctx.currentTime)
    out.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 2.5)
    out.connect(master!)
    const nodes: (AudioBufferSourceNode | OscillatorNode)[] = []
    for (const [freq, q, gain, sway, speed] of [[180, 0.4, 0.016, 0.004, 0.07], [520, 1.4, 0.006, 0.004, 0.19], [900, 2.2, 0.0035, 0.003, 0.31]] as const) {
        const src = ctx.createBufferSource()
        src.buffer = noiseBuffer(ctx)
        src.loop = true
        src.playbackRate.value = 0.5
        const filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.value = freq
        filter.Q.value = q
        const amp = ctx.createGain()
        amp.gain.value = gain
        const lfo = ctx.createOscillator()
        lfo.frequency.value = speed
        const depth = ctx.createGain()
        depth.gain.value = sway
        lfo.connect(depth).connect(amp.gain)
        src.connect(filter).connect(amp).connect(out)
        src.start()
        lfo.start()
        nodes.push(src, lfo)
    }
    return {
        stop() {
            out.gain.setTargetAtTime(0, ctx.currentTime, 0.2)
            for (const node of nodes) node.stop(ctx.currentTime + 1)
        }
    }
}

export function useTableSound() {
    const muted = useState('casino:muted', () => {
        try {
            return localStorage.getItem('casino:muted') === '1'
        } catch {
            return false
        }
    })

    /** `strength` 0-1 scales effects that have a weight (a chip, the last seconds). */
    function play(effect: Effect, strength = 1) {
        if (muted.value) return
        const ctx = audio()
        if (ctx) EFFECTS[effect](ctx, strength)
    }

    function syncRoom() {
        const want = rooms > 0 && !muted.value
        if (want && !room) {
            const ctx = audio()
            if (ctx) room = openRoom(ctx)
        } else if (!want && room) {
            room.stop()
            room = null
        }
    }

    /** The room tone while a component that asked for it is on screen. */
    function ambience() {
        onMounted(() => {
            rooms++
            syncRoom()
        })
        onBeforeUnmount(() => {
            rooms--
            syncRoom()
        })
        watch(muted, syncRoom)
    }

    function toggle() {
        muted.value = !muted.value
        try {
            localStorage.setItem('casino:muted', muted.value ? '1' : '0')
        } catch {
            // Private mode: the switch still works for this visit.
        }
    }

    return { muted, play, toggle, ambience }
}

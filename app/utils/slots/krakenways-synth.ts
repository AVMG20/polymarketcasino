// Kraken Ways' instruments: brass, iron, water and something large. Every
// effect is synthesised on a SynthVoice; nothing is fetched. The scale is D
// natural minor, so effects land inside the music.
import { SynthVoice } from './synth-voice'

export type KwSoundEvent =
    | 'click' | 'bet' | 'spin' | 'stop' | 'scatter' | 'tease' | 'win' | 'burst' | 'thud'
    | 'wake' | 'slam' | 'impact' | 'ink' | 'mystery' | 'reveal' | 'grab' | 'squeeze' | 'roar'
    | 'chain' | 'dive' | 'mark' | 'tier' | 'count' | 'landed' | 'crack' | 'drain' | 'end'

const D2 = 73.42
const SCALE = [0, 2, 3, 5, 7, 8, 10]
/** Step `i` of D minor, from D4 up. */
const note = (i: number, base = D2 * 4) => base * 2 ** ((Math.floor(i / 7) * 12 + SCALE[((i % 7) + 7) % 7]!) / 12)

/** A struck brass bell: a few inharmonic partials with their own decay. */
function bell(v: SynthVoice, freq: number, at: number, gain: number, dur: number) {
    for (const [ratio, level, k] of [[1, 1, 1], [2.02, 0.5, 0.7], [2.98, 0.32, 0.5], [4.2, 0.16, 0.3], [5.43, 0.1, 0.2]] as const) {
        v.tone({ freq: freq * ratio, at, dur: dur * k, gain: gain * level })
    }
}

/** A low brass section, slightly out of tune with itself. */
function horn(v: SynthVoice, freq: number, at: number, dur: number, gain: number, bright = 900) {
    const f = v.filter({ freq: bright * 0.3, to: bright, at, glide: dur * 0.35, q: 0.9 })
    for (const detune of [-8, 0, 9]) v.tone({ type: 'sawtooth', freq, at, attack: 0.05, hold: dur * 0.4, dur: dur * 0.6, gain: gain / 3, detune, dest: f })
}

function thump(v: SynthVoice, at: number, gain: number, freq = 92, dur = 0.45) {
    v.tone({ freq, to: freq * 0.32, glide: dur * 0.5, at, dur, gain, drive: 2 })
    v.noise({ color: 'pink', freq: 420, to: 90, at, dur: dur * 0.6, gain: gain * 0.6 })
}

function bubbles(v: SynthVoice, at: number, n: number, gain: number, spread = 0.4) {
    for (let i = 0; i < n; i++) {
        const f = 320 + Math.random() * 900
        v.tone({ freq: f, to: f * 1.9, at: at + Math.random() * spread, dur: 0.05 + Math.random() * 0.06, gain: gain * (0.4 + Math.random() * 0.6), fixed: true })
    }
}

export const KW_RECIPES: Record<KwSoundEvent, (v: SynthVoice, step: number) => void> = {
    click: (v) => {
        v.tone({ type: 'triangle', freq: 1150, to: 720, dur: 0.05, gain: 0.5 })
        v.noise({ filter: 'bandpass', freq: 2600, q: 2, dur: 0.025, gain: 0.35 })
    },
    bet: (v, step) => bell(v, note(step % 14), 0, 0.3, 0.3),
    spin: (v) => {
        // The telegraph is thrown, then the reels wind up.
        bell(v, 660, 0, 0.35, 0.4)
        v.noise({ filter: 'bandpass', freq: 260, to: 1500, q: 1.1, attack: 0.12, dur: 0.75, gain: 0.5, tremolo: { rate: 26, depth: 0.7 } })
        v.tone({ type: 'sawtooth', freq: 58, to: 132, attack: 0.1, dur: 0.6, gain: 0.16 })
        bubbles(v, 0.05, 6, 0.12, 0.5)
    },
    stop: (v) => {
        thump(v, 0, 0.75, 118, 0.22)
        v.noise({ filter: 'bandpass', freq: 1900, q: 3, dur: 0.04, gain: 0.45 })
        v.tone({ type: 'triangle', freq: 420, to: 300, dur: 0.09, gain: 0.22 })
    },
    scatter: (v, step) => {
        const root = note([0, 2, 4, 7, 9, 11][Math.min(5, step)]!)
        bell(v, root, 0, 0.55, 1.5)
        bell(v, root * 1.5, 0.07, 0.35, 1.4)
        bell(v, root * 2, 0.14, 0.3, 1.6)
        horn(v, root / 4, 0, 0.7, 0.35, 700 + step * 260)
        thump(v, 0, 0.6, 80)
    },
    tease: (v, step) => {
        // Hull under pressure: a rising groan and a heartbeat that gets faster.
        v.tone({ type: 'sawtooth', freq: 62, to: 128 + step * 12, attack: 0.3, dur: 1.7, gain: 0.2, wobble: { rate: 7, depth: 5 }, drive: 2 })
        v.noise({ filter: 'bandpass', freq: 300, to: 2400, q: 2.4, attack: 0.7, dur: 1.1, gain: 0.28 })
        let at = 0
        for (let i = 0; i < 8; i++) {
            thump(v, at, 0.3 + i * 0.05, 70, 0.16)
            at += 0.32 - i * 0.022
        }
        for (let i = 0; i < 14; i++) v.tone({ freq: note(i + step), at: 0.1 + i * 0.11, dur: 0.16, gain: 0.05 + i * 0.009 })
    },
    win: (v, step) => {
        const s = Math.min(16, step)
        for (const [i, k] of [0, 2, 4, 7].entries()) bell(v, note(s + k), i * 0.055, 0.3, 0.8)
        v.tone({ type: 'triangle', freq: note(s, D2 * 2), dur: 0.5, gain: 0.3 })
        if (step > 3) horn(v, note(s, D2), 0, 0.6, 0.25, 600 + step * 90)
    },
    burst: (v, step) => {
        v.noise({ color: 'pink', filter: 'bandpass', freq: 1500, to: 260, q: 0.8, dur: 0.3, gain: 0.75 })
        thump(v, 0, 0.45, 150, 0.2)
        for (let i = 0; i < 4; i++) v.tone({ freq: 1800 + Math.random() * 2200, at: Math.random() * 0.08, dur: 0.12, gain: 0.07, fixed: true })
        bubbles(v, 0.05, 8 + Math.min(6, step), 0.16)
    },
    thud: (v) => {
        thump(v, 0, 0.5, 104, 0.18)
        v.noise({ filter: 'bandpass', freq: 900, q: 1.6, dur: 0.05, gain: 0.25 })
    },
    wake: (v) => {
        // A whale's worth of lung, far below.
        for (const d of [0, 7]) v.tone({ type: 'sawtooth', freq: 44, to: 71, glide: 0.7, detune: d * 3, attack: 0.25, hold: 0.3, dur: 0.9, gain: 0.28, wobble: { rate: 5, depth: 3 }, dest: v.filter({ freq: 180, to: 620, glide: 0.7, q: 3 }) })
        v.tone({ freq: 36, attack: 0.1, dur: 1.4, gain: 0.55 })
        thump(v, 0, 0.4, 60, 0.6)
        thump(v, 0.32, 0.55, 60, 0.6)
    },
    slam: (v) => {
        v.noise({ filter: 'bandpass', freq: 200, to: 2200, q: 0.8, attack: 0.16, dur: 0.18, gain: 0.8 })
        v.tone({ type: 'sawtooth', freq: 50, to: 190, attack: 0.15, dur: 0.18, gain: 0.3, drive: 3 })
        bubbles(v, 0, 12, 0.2, 0.35)
    },
    impact: (v) => {
        thump(v, 0, 1, 96, 0.8)
        v.noise({ freq: 3600, to: 180, dur: 0.55, gain: 0.7 })
        for (const f of [311, 467, 702, 1180]) v.tone({ type: 'square', freq: f, dur: 0.5, gain: 0.05, wobble: { rate: 31, depth: 9 } })
        // Metal giving way.
        v.tone({ type: 'sawtooth', freq: 240, to: 78, at: 0.1, dur: 0.6, gain: 0.16, wobble: { rate: 17, depth: 24 }, drive: 4 })
    },
    ink: (v) => {
        v.noise({ color: 'pink', freq: 160, to: 1300, attack: 0.5, dur: 0.9, gain: 0.9, tremolo: { rate: 9, depth: 0.5 } })
        for (const s of [0, 1, 3]) v.tone({ freq: note(s, D2 * 2), to: note(s, D2 * 2) * 0.94, attack: 0.3, dur: 1.3, gain: 0.14, wobble: { rate: 4 + s, depth: 4 } })
        bubbles(v, 0.1, 14, 0.13, 1)
    },
    mystery: (v) => {
        for (let i = 0; i < 9; i++) v.tone({ type: 'triangle', freq: note(i * 2, D2 * 4), at: i * 0.055, dur: 0.12, gain: 0.12, tremolo: { rate: 24, depth: 0.8 } })
    },
    reveal: (v) => {
        for (const [i, k] of [0, 4, 7, 9].entries()) bell(v, note(k), i * 0.02, 0.34, 1.2)
        v.noise({ filter: 'highpass', freq: 2600, attack: 0.02, dur: 0.6, gain: 0.25 })
        thump(v, 0, 0.7, 88)
    },
    grab: (v) => {
        for (let i = 0; i < 7; i++) v.noise({ filter: 'bandpass', freq: 500 + Math.random() * 700, to: 240, q: 5, at: i * 0.1, dur: 0.1, gain: 0.5 })
        v.tone({ type: 'sawtooth', freq: 78, to: 58, attack: 0.2, dur: 0.8, gain: 0.16, wobble: { rate: 6, depth: 6 }, dest: v.filter({ freq: 420, q: 4 }) })
    },
    squeeze: (v) => {
        thump(v, 0, 0.8, 120, 0.3)
        v.tone({ freq: 900, to: 260, dur: 0.16, gain: 0.3 })
        for (const k of [0, 2, 4]) bell(v, note(k + 3), 0.05 + k * 0.03, 0.26, 0.8)
    },
    roar: (v) => {
        const f = v.filter({ freq: 260, to: 1500, glide: 0.5, q: 2.2 })
        for (const [freq, detune] of [[55, 0], [55, 14], [82, -9], [110, 6]] as const) v.tone({ type: 'sawtooth', freq, to: freq * 0.62, glide: 2.2, detune, attack: 0.12, hold: 0.8, dur: 1.7, gain: 0.26, wobble: { rate: 23, depth: freq * 0.11 }, drive: 5, dest: f })
        v.noise({ color: 'pink', freq: 900, to: 160, attack: 0.1, hold: 0.7, dur: 1.6, gain: 0.9, tremolo: { rate: 27, depth: 0.6 } })
        v.tone({ freq: 38, attack: 0.05, hold: 0.8, dur: 1.6, gain: 0.8 })
    },
    chain: (v) => {
        for (let i = 0; i < 15; i++) {
            const at = i * 0.055 + Math.random() * 0.02
            v.noise({ filter: 'bandpass', freq: 2100 + Math.random() * 1800, q: 7, at, dur: 0.06, gain: 0.7 })
            v.tone({ type: 'square', freq: 500 + Math.random() * 900, at, dur: 0.05, gain: 0.07 })
        }
        thump(v, 0.75, 0.9, 80, 0.6)
    },
    dive: (v) => {
        v.noise({ freq: 2600, to: 180, attack: 0.15, dur: 2.2, gain: 0.7 })
        v.tone({ type: 'sawtooth', freq: 330, to: 42, glide: 1.9, attack: 0.1, dur: 2, gain: 0.16, wobble: { rate: 5, depth: 6 }, dest: v.filter({ freq: 1800, to: 200, glide: 1.8 }) })
        bubbles(v, 0, 26, 0.16, 1.8)
        for (const [i, k] of [0, 4, 7, 11, 14].entries()) horn(v, note(k, D2), 0.35 + i * 0.13, 1.6, 0.22, 900)
    },
    mark: (v, step) => {
        for (const [i, k] of [0, 4, 7].entries()) horn(v, note(k + step, D2 * 2), i * 0.14, 1, 0.34, 1300)
        horn(v, note(step, D2), 0, 1.5, 0.4, 600)
        bell(v, note(step + 7), 0.42, 0.4, 2)
        thump(v, 0, 0.8, 70, 0.7)
        thump(v, 0.42, 0.9, 70, 0.8)
    },
    tier: (v, step) => {
        const base = [0, 2, 4, 7][Math.min(3, step)]!
        for (const [i, k] of [0, 4, 7, 9, 11].entries()) {
            horn(v, note(base + k - 7, D2 * 4), i * 0.075, 1.3, 0.3, 1900)
            bell(v, note(base + k), 0.05 + i * 0.075, 0.24, 1.6)
        }
        thump(v, 0, 1, 74, 0.9)
        v.noise({ filter: 'highpass', freq: 3800, dur: 1.4, gain: 0.3 })
    },
    count: (v, step) => v.tone({ type: 'triangle', freq: 520 + step * 900, dur: 0.05, gain: 0.32, fixed: true }),
    landed: (v) => {
        for (const [i, k] of [0, 2, 4, 7, 9, 11, 14].entries()) bell(v, note(k), i * 0.05, 0.32, 2)
        horn(v, note(0, D2), 0, 1.8, 0.4, 1500)
        thump(v, 0, 0.9)
    },
    crack: (v) => {
        for (let i = 0; i < 18; i++) v.noise({ filter: 'highpass', freq: 2800 + Math.random() * 3000, at: Math.random() ** 2 * 0.7, dur: 0.05, gain: 0.6 })
        for (let i = 0; i < 8; i++) v.tone({ freq: 2400 + Math.random() * 3600, at: Math.random() * 0.4, dur: 0.3, gain: 0.08, fixed: true })
        thump(v, 0, 1, 66, 0.9)
    },
    drain: (v) => {
        v.noise({ freq: 1900, to: 240, attack: 0.05, dur: 1, gain: 0.5, tremolo: { rate: 13, depth: 0.6 } })
        bubbles(v, 0.1, 18, 0.16, 0.8)
    },
    end: (v) => {
        for (const [i, k] of [7, 4, 2, 0].entries()) bell(v, note(k), i * 0.13, 0.34, 1.4)
        horn(v, note(0, D2), 0.4, 1.6, 0.35, 800)
    }
}

export const KW_LEVELS: Partial<Record<KwSoundEvent, number>> = {
    click: 0.2, bet: 0.24, spin: 0.3, stop: 0.32, scatter: 0.4, tease: 0.5, win: 0.4, burst: 0.36, thud: 0.3, wake: 0.55, slam: 0.45,
    impact: 0.55, count: 0.12, roar: 0.6, tier: 0.5, chain: 0.4, dive: 0.5, crack: 0.5
}

/** How long an event keeps quiet after it played, ms. */
export const KW_COOLDOWNS: Partial<Record<KwSoundEvent, number>> = { stop: 25, thud: 45, burst: 60, count: 40, impact: 60 }

// ---------------------------------------------------------------- music

export type KwMood = 'idle' | 'deep' | 'trench'

/** One bar of eighths; the root moves every bar. */
const ROOTS = [0, 0, 5, 3, 0, 6, 4, 2]
const BASS = [1, 0, 0, 1, 0, 1, 0, 1]

/**
 * The sea and its music: a bed of deep water and sonar while idling, and in
 * The Deep a slow machine that gains voices and speed with every mark.
 */
export class KwMusic {
    private readonly out: GainNode
    private readonly bed: { stop: () => void }
    private timer: ReturnType<typeof setInterval>
    private next: number
    private beat = 0
    private mood: KwMood = 'idle'
    private depth = 0
    private readonly voices = new Set<SynthVoice>()

    constructor(private readonly ctx: AudioContext, destination: AudioNode) {
        this.out = ctx.createGain()
        this.out.gain.value = 0
        this.out.gain.linearRampToValueAtTime(1, ctx.currentTime + 2)
        this.out.connect(destination)
        this.bed = this.water()
        this.next = ctx.currentTime + 0.3
        this.timer = setInterval(() => this.schedule(), 120)
    }

    set(mood: KwMood, depth = 0) {
        this.mood = mood
        this.depth = depth
    }

    private water() {
        const { ctx } = this
        const size = ctx.sampleRate * 4
        const buffer = ctx.createBuffer(1, size, ctx.sampleRate)
        const data = buffer.getChannelData(0)
        let last = 0
        for (let i = 0; i < size; i++) data[i] = last = (last + (Math.random() * 2 - 1) * 0.045) / 1.012
        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.loop = true
        const low = ctx.createBiquadFilter()
        low.frequency.value = 240
        const lfo = ctx.createOscillator()
        lfo.frequency.value = 0.07
        const depth = ctx.createGain()
        depth.gain.value = 110
        lfo.connect(depth).connect(low.frequency)
        const level = ctx.createGain()
        level.gain.value = 0.5
        src.connect(low).connect(level).connect(this.out)
        src.start()
        lfo.start()
        return {
            stop: () => {
                src.stop()
                lfo.stop()
            }
        }
    }

    private voice(at: number, level: number, pan = 0): SynthVoice {
        const v = new SynthVoice(this.ctx, this.out, { level, pan, start: at })
        this.voices.add(v)
        v.onDone = () => this.voices.delete(v)
        return v
    }

    private schedule() {
        // A tab in the background throttles timers: catch up without a burst.
        if (this.next < this.ctx.currentTime - 0.5) this.next = this.ctx.currentTime + 0.05
        while (this.next < this.ctx.currentTime + 0.4) {
            const length = this.mood === 'idle' ? 0.42 : this.mood === 'trench' ? 0.2 : 0.27 - this.depth * 0.018
            this.play(this.next, length)
            this.next += length
            this.beat++
        }
    }

    private play(at: number, length: number) {
        const eighth = this.beat % 8
        const bar = Math.floor(this.beat / 8)
        const root = ROOTS[bar % ROOTS.length]!
        if (this.mood === 'idle') {
            if (eighth === 0 && bar % 2 === 0) {
                const v = this.voice(at, 0.13)
                for (const k of [0, 2, 4]) v.tone({ freq: note(root + k, D2 * 2), attack: 1.8, hold: 1, dur: 4, gain: 0.3, wobble: { rate: 0.3, depth: 1.2 } })
                v.tone({ type: 'triangle', freq: note(root, D2), attack: 1.4, hold: 1.5, dur: 3.5, gain: 0.5 })
            }
            if (eighth === 4 && bar % 4 === 1) {
                // Sonar, and its answer.
                const v = this.voice(at, 0.1, -0.4)
                v.tone({ freq: 1174, dur: 1.4, gain: 0.7 })
                v.tone({ freq: 1174, at: 0.55, dur: 1.2, gain: 0.2 })
                v.tone({ freq: 1174, at: 1.1, dur: 1, gain: 0.08 })
            }
            if (bar % 4 === 3 && eighth % 3 === 0) bell(this.voice(at, 0.05, 0.4), note(root + eighth), 0, 0.5, 2.4)
            return
        }
        const heavy = this.mood === 'trench'
        if (BASS[eighth]) {
            const v = this.voice(at, 0.2)
            v.tone({ type: 'sawtooth', freq: note(root, D2 / (heavy ? 1 : 1)), dur: length * 1.5, gain: 0.55, dest: v.filter({ freq: 260 + this.depth * 130, q: 3 }) })
        }
        if (eighth === 0 || (eighth === 4 && this.depth > 0) || (heavy && eighth % 2 === 0)) thump(this.voice(at, 0.32), 0, 0.8, 74, 0.32)
        if (this.depth > 1 && eighth % 4 === 2) this.voice(at, 0.1).noise({ filter: 'bandpass', freq: 3200, q: 1.5, dur: 0.09, gain: 0.7 })
        if (eighth === 0) {
            const v = this.voice(at, 0.12)
            for (const k of [0, 2, 4, 7]) {
                v.tone({ type: 'sawtooth', freq: note(root + k, D2 * 2), attack: 0.3, hold: length * 5, dur: length * 4, gain: 0.16, detune: k * 3, dest: v.filter({ freq: 500, to: 900 + this.depth * 350, glide: length * 7 }) })
            }
        }
        const line = [0, 2, 4, 2, 7, 4, 2, 4][eighth]!
        if (this.depth > 0 || eighth % 2 === 0) bell(this.voice(at, 0.055 + this.depth * 0.008, eighth % 2 ? 0.35 : -0.35), note(root + line, D2 * 4), 0, 0.6, 0.55)
        if (heavy && eighth === 0) horn(this.voice(at, 0.2), note(root, D2), 0, length * 7, 0.6, 1100)
    }

    stop() {
        clearInterval(this.timer)
        const now = this.ctx.currentTime
        this.out.gain.cancelScheduledValues(now)
        this.out.gain.setValueAtTime(this.out.gain.value, now)
        this.out.gain.linearRampToValueAtTime(0, now + 0.35)
        setTimeout(() => {
            for (const v of this.voices) v.release(0.01)
            this.bed.stop()
            this.out.disconnect()
        }, 420)
    }
}

// Fire in the Hole's sound, all synthesised on the shared SynthVoice: rock and timber (short dark noise), iron (inharmonic
// rings), blasts with a real bottom end, a canary, and two pieces of music: a slow bass line with picks at work for the
// mine, glass and pads for the Glitterdeep. Played through app/composables/fireinthehole-sound.ts.
import { SynthVoice, synthWarmUp } from './synth-voice'

export type FithSound
    = 'click' | 'bet' | 'broke' | 'spin' | 'clack' | 'thud' | 'lantern' | 'riser' | 'slab' | 'crumble' | 'fuse' | 'plunge' | 'boom' | 'coin' | 'win'
        | 'title' | 'tier' | 'tick' | 'finish' | 'lift' | 'deep' | 'rumble' | 'pick' | 'double' | 'cart' | 'whoosh' | 'vault' | 'tweet' | 'gold'

type Recipe = (v: SynthVoice, k: number) => void

const SEMI: Record<string, number> = { 'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11 }
/** 'E2' → Hz. */
const hz = (name: string) => 440 * 2 ** ((SEMI[name.slice(0, -1)]! + 12 * (Number(name.at(-1)) - 4) - 9) / 12)
/** E minor pentatonic, up from E4. */
const E_MINOR = ['E4', 'G4', 'A4', 'B4', 'D5', 'E5', 'G5', 'A5', 'B5', 'D6', 'E6', 'G6', 'A6', 'B6', 'D7', 'E7']
const scale = (step: number) => hz(E_MINOR[Math.max(0, Math.min(E_MINOR.length - 1, Math.round(step)))]!)

function rock(v: SynthVoice, at: number, gain: number, freq = 900, dur = 0.05) {
    v.noise({ filter: 'bandpass', freq: freq * v.vary(0.25), q: 1.4, at, dur, gain, drive: 2 })
}

/** Struck iron: a few partials that don't belong together. */
function iron(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.5) {
    for (const [ratio, level] of [[1, 1], [2.76, 0.55], [5.4, 0.3], [8.93, 0.14]] as const) v.tone({ freq: freq * ratio, at, dur: dur / Math.sqrt(ratio), gain: gain * level, fixed: true })
    v.noise({ filter: 'highpass', freq: 5000, at, dur: 0.02, gain: gain * 0.6 })
}

function glass(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.7) {
    v.tone({ freq, at, dur, gain, fixed: true })
    v.tone({ freq: freq * 2.01, at, dur: dur * 0.6, gain: gain * 0.35, fixed: true })
    v.tone({ freq: freq * 5.2, at, dur: dur * 0.12, gain: gain * 0.2, fixed: true })
}

function brass(v: SynthVoice, notes: readonly string[], at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 700, to: 3400, at, glide: 0.08, q: 0.8 })
    for (const n of notes) {
        v.tone({ type: 'sawtooth', freq: hz(n), at, attack: 0.02, hold: dur * 0.5, dur: dur * 0.5, gain, dest: f, fixed: true })
        v.tone({ type: 'sawtooth', freq: hz(n), detune: 9, at, attack: 0.02, hold: dur * 0.5, dur: dur * 0.5, gain: gain * 0.7, dest: f, fixed: true })
    }
}

function chirp(v: SynthVoice, at: number, freq: number, gain: number) {
    v.tone({ freq, to: freq * 1.45, glide: 0.05, at, dur: 0.06, gain, fixed: true })
    v.tone({ freq: freq * 1.4, to: freq * 0.95, glide: 0.06, at: at + 0.06, dur: 0.07, gain: gain * 0.9, fixed: true })
}

/** Level, cooldown (ms), recipe. `k` is the hint the caller gives: column, count, step. */
export const FITH_SOUNDS: Record<FithSound, [number, number, Recipe]> = {
    click: [0.26, 30, (v) => {
        rock(v, 0, 0.6, 1800, 0.02)
        v.tone({ freq: 330, to: 180, dur: 0.05, gain: 0.7 })
    }],
    bet: [0.3, 30, (v, k) => iron(v, k ? 760 : 620, 0, 0.5, 0.16)],
    broke: [0.4, 300, (v) => {
        chirp(v, 0, 1500, 0.5)
        chirp(v, 0.16, 1150, 0.5)
    }],
    tweet: [0.26, 200, (v, k) => {
        for (let i = 0; i < 2 + (k ? 3 : 0); i++) chirp(v, i * 0.13, 1900 + (i % 2) * 340, 0.5)
    }],
    spin: [0.7, 120, (v) => {
        // The floor gives way.
        v.noise({ color: 'pink', freq: 900, to: 220, attack: 0.02, dur: 0.4, gain: 1 })
        for (let i = 0; i < 7; i++) rock(v, 0.02 + i * 0.035, 0.5, 700 - i * 40)
        iron(v, 210, 0, 0.35, 0.25)
    }],
    clack: [0.42, 14, (v, k) => {
        rock(v, 0, 1, 1250 - k * 40, 0.035)
        v.tone({ freq: 240 - k * 10, to: 120, dur: 0.06, gain: 0.8 })
        glass(v, 2100 + k * 90, 0.004, 0.12, 0.12)
    }],
    thud: [0.6, 30, (v) => {
        v.tone({ freq: 150, to: 58, dur: 0.16, gain: 1 })
        rock(v, 0, 0.7, 500, 0.07)
        v.noise({ filter: 'highpass', freq: 4200, at: 0.04, attack: 0.03, dur: 0.4, gain: 0.16, tremolo: { rate: 60, depth: 0.9, type: 'square' } })
    }],
    lantern: [0.5, 60, (v, k) => {
        iron(v, 420, 0, 0.3, 0.3)
        for (let i = 0; i < 3 + k; i++) glass(v, scale(3 + k * 2 + i), 0.03 + i * 0.07, 0.36, 0.8)
    }],
    riser: [0.5, 400, (v, k) => {
        const dur = k || 1
        v.noise({ color: 'pink', filter: 'bandpass', freq: 160, to: 900, q: 2.2, attack: dur * 0.85, dur: dur * 0.15, gain: 1.6 })
        v.tone({ type: 'sawtooth', freq: 55, to: 110, glide: dur, attack: dur * 0.8, dur: dur * 0.2, gain: 0.3, dest: v.filter({ freq: 200, to: 1200, glide: dur }), tremolo: { rate: 11, depth: 0.8 } })
        for (let i = 0; i < dur * 9; i++) v.tone({ freq: 62, to: 44, at: i / 9, dur: 0.09, gain: 0.4 + i / 9 / dur * 0.5 })
    }],
    slab: [0.75, 40, (v, k) => {
        v.tone({ freq: 104 - k * 6, to: 34, dur: 0.34, gain: 1, drive: 2 })
        v.noise({ color: 'pink', freq: 1100, to: 180, dur: 0.24, gain: 1.4 })
        for (let i = 0; i < 6; i++) rock(v, 0.05 + Math.random() * 0.22, 0.4, 900)
    }],
    crumble: [0.7, 60, (v, k) => {
        v.noise({ color: 'pink', freq: 700, to: 110, attack: 0.02, dur: 1.3, gain: 2.2, tremolo: { rate: 19, depth: 0.5 } })
        for (let i = 0; i < 22; i++) rock(v, Math.random() ** 0.7 * 1.1, 0.75 * (1 - i / 30), 420 + Math.random() * 900, 0.06)
        v.tone({ freq: 62 - k * 3, to: 30, dur: 1, gain: 0.8, drive: 2 })
    }],
    fuse: [0.3, 100, (v, k) => {
        const dur = 0.62
        v.noise({ filter: 'bandpass', freq: 5200, to: 7600, q: 0.9, attack: 0.05, hold: dur - 0.1, dur: 0.05, gain: 0.9, tremolo: { rate: 74, depth: 0.7, type: 'square' } })
        v.noise({ filter: 'bandpass', freq: 2600, q: 2, attack: 0.05, hold: dur - 0.1, dur: 0.05, gain: 0.3 + k * 0.3, tremolo: { rate: 31, depth: 0.9 } })
    }],
    plunge: [0.5, 100, (v) => {
        iron(v, 150, 0, 0.7, 0.16)
        v.tone({ freq: 190, to: 70, dur: 0.08, gain: 1 })
        v.noise({ freq: 1800, to: 400, dur: 0.05, gain: 0.8 })
    }],
    boom: [0.36, 30, (v, k) => {
        // Crack, body, floor, and everything that comes down after.
        const deep = Math.min(1, k / 6)
        v.noise({ filter: 'highpass', freq: 2200, dur: 0.05, gain: 1.4, drive: 4 })
        v.noise({ freq: 5200, to: 130, glide: 0.55, dur: 0.95 + deep * 0.5, gain: 1.7, drive: 3 })
        v.tone({ freq: 128 - k * 4, to: 27, glide: 0.42, dur: 1.05 + deep * 0.6, gain: 1.9, drive: 3, fixed: true })
        v.tone({ freq: 54, to: 24, attack: 0.02, hold: 0.12, dur: 1.2 + deep * 0.5, gain: 1.2, fixed: true })
        v.noise({ color: 'pink', filter: 'bandpass', freq: 240, to: 70, q: 0.8, at: 0.1, attack: 0.12, dur: 1.5, gain: 2 })
        for (let i = 0; i < 9 + k; i++) rock(v, 0.28 + Math.random() * 1.1, 0.34 * Math.random() + 0.1, 500 + Math.random() * 1600, 0.05)
    }],
    coin: [0.6, 22, (v, k) => {
        const f = scale(5 + (k % 11))
        iron(v, f * 2, 0, 0.3, 0.34)
        glass(v, f, 0.02, 0.5, 0.42)
    }],
    win: [0.46, 100, (v, k) => {
        const n = 3 + Math.min(5, Math.floor(k))
        for (let i = 0; i < n; i++) {
            glass(v, scale(2 + i * 1.5), i * 0.066, 0.55, 0.5)
            if (k > 2) glass(v, scale(i * 1.5) / 2, i * 0.066, 0.4, 0.3)
        }
        v.tone({ type: 'triangle', freq: hz('E3'), dur: 0.3, gain: 0.5, fixed: true })
    }],
    gold: [0.6, 500, (v) => {
        brass(v, ['E3', 'B3', 'E4', 'G#4'], 0, 1.5, 0.17)
        for (let i = 0; i < 26; i++) glass(v, scale(4 + Math.random() * 11), i * 0.045, 0.24, 0.5)
        v.tone({ freq: 82, to: 41, dur: 1.6, gain: 0.9, drive: 2, fixed: true })
    }],
    title: [0.6, 200, (v) => {
        v.tone({ freq: 120, to: 32, dur: 0.6, gain: 1.4, drive: 3 })
        v.noise({ freq: 2600, to: 180, dur: 0.35, gain: 1 })
        brass(v, ['E3', 'B3', 'E4'], 0.02, 0.5, 0.13)
    }],
    tier: [0.62, 300, (v, k) => {
        v.tone({ freq: 118, to: 32, dur: 0.6, gain: 1.2, drive: 3 })
        const chords = [['E3', 'B3', 'E4', 'G4'], ['G3', 'D4', 'G4', 'B4'], ['A3', 'E4', 'A4', 'C#5'], ['B3', 'F#4', 'B4', 'D#5']]
        brass(v, chords[Math.min(3, k)]!, 0, 0.7, 0.16)
        for (let i = 0; i < 9; i++) glass(v, scale(5 + k * 2 + i * 0.8), 0.06 + i * 0.045, 0.3)
    }],
    tick: [0.24, 28, (v, k) => iron(v, scale(2 + k * 0.8), 0, 0.5, 0.1)],
    finish: [0.66, 500, (v, k) => {
        brass(v, ['E3', 'B3', 'E4'], 0, 0.16, 0.16)
        brass(v, ['E3', 'B3', 'E4'], 0.19, 0.12, 0.16)
        brass(v, ['A3', 'E4', 'A4', 'C#5'], 0.34, 0.3, 0.16)
        brass(v, ['E3', 'B3', 'E4', 'G#4', 'E5'], 0.7, 1.5, 0.16)
        for (const at of [0, 0.19, 0.34, 0.7]) v.tone({ freq: 110, to: 40, at, dur: 0.3, gain: 1, drive: 2 })
        for (let i = 0; i < 12 + k * 5; i++) glass(v, scale(5 + Math.random() * 10), 0.72 + i * 0.05, 0.24)
    }],
    lift: [0.8, 400, (v, k) => {
        v.noise({ color: 'pink', filter: 'bandpass', freq: k ? 300 : 180, to: k ? 120 : 420, q: 0.8, attack: 0.5, hold: 0.4, dur: 0.6, gain: 2.4 })
        for (let i = 0; i < 12; i++) iron(v, 240 + (i % 2) * 70, 0.1 + i * 0.11, 0.18, 0.09)
        v.tone({ type: 'sawtooth', freq: k ? 92 : 46, to: k ? 41 : 98, attack: 0.4, dur: 1.1, gain: 0.28, dest: v.filter({ freq: 420 }) })
    }],
    deep: [0.5, 500, (v) => {
        for (let i = 0; i < 9; i++) glass(v, hz(['B4', 'E5', 'F#5', 'G#5', 'B5', 'E6', 'F#6', 'G#6', 'B6'][i]!), i * 0.09, 0.4, 1.4)
        for (const n of ['E3', 'B3', 'G#4']) v.tone({ type: 'triangle', freq: hz(n), attack: 0.4, dur: 1.8, gain: 0.3, fixed: true })
    }],
    rumble: [0.9, 120, (v) => {
        v.noise({ color: 'pink', freq: 420, to: 160, attack: 0.05, dur: 0.6, gain: 1.8, tremolo: { rate: 23, depth: 0.5 } })
        for (let i = 0; i < 12; i++) rock(v, Math.random() * 0.5, 0.36, 600 + Math.random() * 900, 0.03)
    }],
    pick: [0.42, 60, (v) => {
        iron(v, 980, 0, 0.9, 0.7)
        rock(v, 0, 1.2, 1500, 0.05)
        v.tone({ freq: 180, to: 60, dur: 0.14, gain: 1 })
    }],
    double: [0.46, 100, (v) => {
        for (let i = 0; i < 7; i++) {
            glass(v, hz(['E4', 'G#4', 'B4', 'E5', 'G#5', 'B5', 'E6'][i]!), i * 0.032, 0.5, 1.1)
            glass(v, hz(['E4', 'G#4', 'B4', 'E5', 'G#5', 'B5', 'E6'][i]!) * 2, 0.24 + i * 0.032, 0.34, 0.9)
        }
        v.tone({ freq: 140, to: 40, at: 0.16, dur: 0.5, gain: 1.2, drive: 2 })
    }],
    cart: [0.7, 100, (v) => {
        for (let i = 0; i < 6; i++) iron(v, 190 + (i % 2) * 34, i * 0.07, 0.4, 0.09)
        v.noise({ color: 'pink', freq: 500, attack: 0.05, dur: 0.45, gain: 1 })
    }],
    whoosh: [0.9, 60, v => v.noise({ color: 'pink', filter: 'bandpass', freq: 400, to: 2200, q: 1.2, attack: 0.28, dur: 0.16, gain: 2.2 })],
    vault: [0.44, 60, (v) => {
        iron(v, 118, 0, 1, 1.1)
        v.tone({ freq: 90, to: 38, dur: 0.4, gain: 1.2, drive: 2 })
        for (let i = 0; i < 9; i++) iron(v, scale(6 + Math.random() * 8) * 2, 0.06 + i * 0.03, 0.14, 0.2)
    }]
}

// --- music ----------------------------------------------------------------------------------------

export type FithTrack = 'mine' | 'deep'

const row = (text: string) => text.trim().split(/\s+/)
/** One step is an eighth; '.' rests. */
const MINE = {
    bass: row('E2 . . E2 . G2 A2 .  E2 . . E2 . D2 B1 .  A1 . . A1 . C2 D2 .  E2 . B1 . E2 . . .'),
    guitar: row('. . B3 . . . E4 .  . . B3 . . . G4 .  . . C4 . . . E4 .  . . B3 . G3 . E3 .')
}
const DEEP = {
    bass: row('E2 . . . E2 . B2 .  C#2 . . . C#2 . G#2 .  A1 . . . A1 . E2 .  B1 . . . B1 . F#2 .'),
    chords: [['E4', 'G#4', 'B4', 'F#5'], ['C#4', 'G#4', 'B4', 'E5'], ['A3', 'E4', 'B4', 'C#5'], ['B3', 'F#4', 'A4', 'D#5']]
}

/** A look-ahead scheduler the composable starts and stops. */
export class FithBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null
    /** 0 to 1: the last spins of the bonus push harder. */
    heat = 0

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: FithTrack) {
        synthWarmUp(ctx)
    }

    start() {
        if (this.timer) return
        this.at = this.ctx.currentTime + 0.08
        this.timer = setInterval(() => this.fill(), 60)
    }

    stop() {
        if (this.timer) clearInterval(this.timer)
        this.timer = null
    }

    private fill() {
        // A tab that slept: pick the beat up again instead of playing what it missed.
        if (this.at < this.ctx.currentTime - 0.3) this.at = this.ctx.currentTime + 0.05
        while (this.at < this.ctx.currentTime + 0.22) {
            const v = new SynthVoice(this.ctx, this.out, { level: 1, start: this.at })
            const eighth = 60 / (this.track === 'mine' ? 82 : 112 + this.heat * 10) / 2
            if (this.track === 'mine') {
                this.mine(v, this.step)
                // It drags its feet a little.
                this.at += eighth * (this.step % 2 ? 0.8 : 1.2)
            } else {
                this.deep(v, this.step)
                this.at += eighth
            }
            v.seal()
            this.step++
        }
    }

    private mine(v: SynthVoice, step: number) {
        const i = step % MINE.bass.length
        const verse = Math.floor(step / MINE.bass.length) % 4
        const bass = MINE.bass[i]!
        if (bass !== '.') {
            v.tone({ type: 'triangle', freq: hz(bass), attack: 0.006, dur: 0.42, gain: 0.62, dest: v.filter({ freq: 520, to: 180, glide: 0.3 }) })
            v.tone({ freq: hz(bass), dur: 0.5, gain: 0.4 })
        }
        const pluck = MINE.guitar[i]!
        if (pluck !== '.' && verse > 0) {
            const f = v.filter({ freq: 2300, to: 700, glide: 0.2, q: 1 })
            v.tone({ type: 'sawtooth', freq: hz(pluck), attack: 0.003, dur: 0.5, gain: 0.08, dest: f })
            v.tone({ type: 'triangle', freq: hz(pluck), attack: 0.003, dur: 0.6, gain: 0.16 })
        }
        // Picks at work, two tunnels away.
        if (i % 8 === 4) iron(v, 700 + (i % 16 ? 60 : 0), 0, 0.05, 0.25)
        if (i % 4 === 2) v.noise({ filter: 'bandpass', freq: 2400, q: 0.8, dur: 0.05, gain: 0.05 })
        if (i % 16 === 0) v.noise({ color: 'pink', freq: 240, attack: 1.2, hold: 0.8, dur: 1.8, gain: 0.2 })
        if (Math.random() < 0.02) v.tone({ freq: 1800 * v.vary(0.2), to: 1200, dur: 0.05, gain: 0.08 })
    }

    private deep(v: SynthVoice, step: number) {
        const i = step % 32
        const chord = DEEP.chords[Math.floor(i / 8)]!
        const bass = DEEP.bass[i]!
        if (bass !== '.') {
            v.tone({ type: 'triangle', freq: hz(bass), attack: 0.006, dur: 0.4, gain: 0.6 })
            v.tone({ freq: hz(bass), dur: 0.45, gain: 0.4 })
        }
        if (i % 8 === 0) for (const n of chord) v.tone({ type: 'sawtooth', freq: hz(n), attack: 0.5, hold: 0.6, dur: 1.2, gain: 0.028, dest: v.filter({ freq: 900 + this.heat * 900 }) })
        const arp = chord[[0, 1, 2, 3, 2, 1, 3, 2][i % 8]!]!
        glass(v, hz(arp) * (step % 64 > 31 ? 2 : 1), 0, 0.12, 0.7)
        if (i % 4 === 0) v.tone({ freq: 110, to: 42, dur: 0.17, gain: 0.55 })
        if (i % 8 === 4) v.noise({ filter: 'bandpass', freq: 1700, q: 0.8, dur: 0.13, gain: 0.2 + this.heat * 0.12 })
        v.noise({ filter: 'highpass', freq: 7800, dur: 0.028, gain: i % 2 ? 0.05 : 0.09 })
        if (this.heat > 0.55 && i % 2) v.tone({ freq: 220, to: 90, dur: 0.06, gain: 0.25 * this.heat })
    }
}

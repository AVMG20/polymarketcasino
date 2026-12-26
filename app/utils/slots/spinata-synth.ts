// Spiñata's sound, all synthesised on the shared SynthVoice: paper (short bright noise),
// plucked nylon and marimba, a hollow cardboard body for the stick, a burro with opinions,
// and a small band: guitarrón, vihuela and marimba by day, trumpets in thirds by night.
// Played through app/composables/spinata-sound.ts.
import { hz } from './piggyriot-synth'
import { SynthVoice, synthWarmUp } from './synth-voice'

export type SpinataSound
    = 'click' | 'bet' | 'broke' | 'spin' | 'stop' | 'star' | 'wild' | 'bray' | 'riser' | 'win' | 'winBig' | 'line'
        | 'whiff' | 'giggle' | 'lantern' | 'pop' | 'gulp' | 'boom' | 'whack' | 'burst' | 'patter'
        | 'night' | 'title' | 'tier' | 'tick' | 'finish'

type Recipe = (v: SynthVoice, k: number) => void

const D_MAJOR = ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5', 'D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C#6', 'D6', 'E6', 'F#6', 'G6', 'A6', 'B6', 'C#7', 'D7']
const note = (step: number) => D_MAJOR[Math.max(0, Math.min(D_MAJOR.length - 1, Math.round(step)))]!
const scale = (step: number) => hz(note(step))
/** Chord tones only: D, F♯, A. */
const chordal = (step: number) => scale([0, 2, 4][((step % 3) + 3) % 3]! + 7 * Math.floor(step / 3))

function marimba(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.32) {
    v.tone({ freq, at, dur, gain, fixed: true })
    v.tone({ freq: freq * 3.98, at, dur: dur * 0.16, gain: gain * 0.4, fixed: true })
    v.noise({ filter: 'bandpass', freq: 1800, q: 1.2, at, dur: 0.012, gain: gain * 0.4 })
}

function pluck(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.4) {
    const lp = v.filter({ freq: freq * 8, to: freq * 1.8, glide: dur * 0.5, q: 1, at })
    v.tone({ type: 'triangle', freq, at, dur, gain, dest: lp, fixed: true })
    v.tone({ type: 'sawtooth', freq, at, dur: dur * 0.35, gain: gain * 0.22, dest: lp, fixed: true })
    v.noise({ filter: 'bandpass', freq: 2600, q: 1.5, at, dur: 0.014, gain: gain * 0.3 })
}

/** A strum: down from the low string or back up. */
function strum(v: SynthVoice, notes: readonly string[], at: number, gain: number, dur = 0.16, up = false) {
    const order = up ? notes.toReversed() : notes
    order.forEach((n, i) => pluck(v, hz(n), at + i * 0.011, gain, dur))
    v.noise({ filter: 'bandpass', freq: up ? 3400 : 2300, q: 0.8, at, dur: 0.03, gain: gain * 0.5 })
}

function trumpet(v: SynthVoice, freq: number, at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 900, to: 3600, at, glide: 0.05, q: 0.8 })
    v.tone({ type: 'sawtooth', freq: freq * 0.985, to: freq, glide: 0.04, at, attack: 0.018, hold: dur * 0.55, dur: dur * 0.45, gain, dest: f, fixed: true, wobble: { rate: 5.6, depth: freq * 0.007 } })
    v.tone({ type: 'square', freq, at, attack: 0.018, hold: dur * 0.5, dur: dur * 0.4, gain: gain * 0.28, dest: f, fixed: true })
}

function duet(v: SynthVoice, step: number, at: number, dur: number, gain: number) {
    trumpet(v, scale(step), at, dur, gain)
    trumpet(v, scale(step + 2), at, dur, gain * 0.85)
}

function rustle(v: SynthVoice, at: number, gain: number, dur = 0.05) {
    v.noise({ filter: 'highpass', freq: 3800 + Math.random() * 2500, at, dur, gain })
}

/** The burro: a reedy double bray through a wooden throat. */
function bray(v: SynthVoice, at: number, up: number, down: number, dur: number, gain: number) {
    const mouth = v.filter({ type: 'bandpass', freq: 1500, to: 800, at, glide: dur, q: 1.6 })
    v.tone({ type: 'sawtooth', freq: up * 0.8, to: up, glide: dur * 0.3, at, attack: 0.02, dur: dur * 0.45, gain, dest: mouth, tremolo: { rate: 38, depth: 0.7 } })
    v.tone({ type: 'sawtooth', freq: down * 1.1, to: down * 0.8, at: at + dur * 0.48, attack: 0.02, dur: dur * 0.5, gain: gain * 0.9, dest: mouth, tremolo: { rate: 27, depth: 0.85 } })
}

/** Level, cooldown (ms), recipe. `k` is the hint the caller gives: reel, size, step. */
export const SPINATA_SOUNDS: Record<SpinataSound, [number, number, Recipe]> = {
    click: [0.24, 30, (v) => {
        rustle(v, 0, 0.6, 0.02)
        v.tone({ freq: 520, to: 300, dur: 0.04, gain: 0.6 })
    }],
    bet: [0.3, 30, (v, k) => pluck(v, scale(k ? 9 : 7), 0, 0.6, 0.18)],
    broke: [0.9, 300, v => bray(v, 0, 300, 190, 0.5, 0.7)],
    spin: [0.34, 120, (v) => {
        v.noise({ filter: 'bandpass', freq: 700, to: 3600, q: 0.8, attack: 0.05, dur: 0.22, gain: 0.6 })
        strum(v, ['D4', 'A4', 'D5', 'F#5'], 0, 0.3, 0.2)
    }],
    stop: [0.4, 20, (v, k) => {
        v.tone({ freq: 170 - k * 7, to: 78, dur: 0.1, gain: 0.9 })
        v.noise({ freq: 2600, to: 500, dur: 0.045, gain: 0.55 })
        rustle(v, 0.02, 0.28)
        marimba(v, chordal(k), 0.004, 0.24, 0.12)
    }],
    star: [0.5, 60, (v, k) => {
        for (let i = 0; i < 3 + k; i++) marimba(v, chordal(2 + k * 2 + i), i * 0.06, 0.6)
        for (let i = 0; i < 5; i++) v.tone({ freq: scale(14 + i) * 2, at: 0.08 + i * 0.04, dur: 0.3, gain: 0.08, fixed: true })
    }],
    wild: [0.36, 80, (v) => {
        pluck(v, scale(7), 0, 0.5)
        pluck(v, scale(11), 0.05, 0.5)
        pluck(v, scale(14), 0.1, 0.5)
    }],
    bray: [0.95, 200, (v, k) => bray(v, 0, 420 + k * 50, 260 + k * 30, 0.42, 0.8)],
    riser: [0.45, 400, (v, k) => {
        const dur = k || 1
        // A snare of maracas that never quite gets there.
        for (let i = 0; i < 26 * dur; i++) rustle(v, i / 26 * 0.98, 0.16 + i / 26 / dur * 0.4, 0.025)
        v.tone({ type: 'triangle', freq: 146.8, to: 293.7, attack: dur * 0.8, dur: dur * 0.2, glide: dur, gain: 0.35, tremolo: { rate: 14, depth: 0.6 } })
    }],
    line: [0.24, 60, (v, k) => pluck(v, chordal(3 + (k % 7)), 0, 0.7, 0.4)],
    win: [0.42, 120, (v, k) => {
        const n = 3 + Math.min(5, Math.floor(k))
        for (let i = 0; i < n; i++) {
            marimba(v, chordal(3 + i), i * 0.07, 0.55)
            if (k > 2) pluck(v, chordal(i), i * 0.07, 0.3)
        }
    }],
    winBig: [0.46, 300, (v) => {
        strum(v, ['D4', 'F#4', 'A4', 'D5'], 0, 0.3, 0.3)
        duet(v, 4, 0, 0.12, 0.16)
        duet(v, 4, 0.14, 0.12, 0.16)
        duet(v, 7, 0.28, 0.5, 0.18)
        for (let i = 0; i < 9; i++) marimba(v, chordal(5 + i), 0.3 + i * 0.045, 0.3)
    }],
    whiff: [0.4, 90, (v, k) => v.noise({ color: 'pink', filter: 'bandpass', freq: k ? 700 : 500, to: k ? 2600 : 1900, q: 1.4, attack: 0.07, dur: 0.16, gain: 1.6 })],
    giggle: [1.1, 300, (v) => {
        for (let i = 0; i < 4; i++) bray(v, i * 0.11, 560 - i * 25, 420 - i * 20, 0.1, 0.6)
    }],
    lantern: [0.5, 30, (v, k) => {
        const f = scale(Math.max(0, k - 1))
        v.noise({ filter: 'bandpass', freq: 900, to: 3000, q: 1, attack: 0.03, dur: 0.12, gain: 0.4 })
        marimba(v, f, 0.02, 0.8, 0.5)
        v.tone({ type: 'triangle', freq: f * 2, at: 0.05, dur: 0.6, gain: 0.25, fixed: true })
        v.tone({ freq: f * 3, at: 0.09, dur: 0.7, gain: 0.12, fixed: true })
    }],
    pop: [0.5, 40, (v, k) => {
        v.noise({ filter: 'bandpass', freq: 1900, q: 0.9, dur: 0.05, gain: 1, drive: 2.5 })
        v.tone({ freq: 240 + k * 40, to: 80, dur: 0.09, gain: 0.7 })
        for (let i = 0; i < 6; i++) marimba(v, scale(10 + Math.random() * 7), 0.05 + i * 0.035, 0.18, 0.1)
    }],
    gulp: [0.5, 90, (v) => {
        v.tone({ freq: 190, to: 420, dur: 0.08, gain: 0.8 })
        v.tone({ freq: 330, to: 110, at: 0.09, dur: 0.13, gain: 1 })
    }],
    boom: [0.34, 90, (v, k) => {
        v.tone({ freq: 120, to: 44, dur: 0.4, gain: 0.9 * Math.min(1.3, k || 1), drive: 2 })
        v.noise({ freq: 3600, to: 240, dur: 0.4, gain: 0.5 })
        for (let i = 0; i < 10; i++) rustle(v, 0.12 + Math.random() * 0.6, 0.16, 0.02)
    }],
    whack: [0.8, 80, (v, k) => {
        v.tone({ freq: 210, to: 62, dur: 0.18, gain: 1.1, drive: 2.5 })
        v.noise({ filter: 'bandpass', freq: 1100, to: 420, q: 0.9, dur: 0.1, gain: 1, drive: 3 })
        v.tone({ type: 'triangle', freq: 410, to: 300, dur: 0.07, gain: 0.6 })
        for (let i = 0; i < 6; i++) rustle(v, 0.03 + i * 0.03, 0.3, 0.05)
        bray(v, 0.08, 520 + k * 90, 300, 0.3, 0.4)
    }],
    burst: [0.85, 300, (v) => {
        v.tone({ freq: 160, to: 34, dur: 0.7, gain: 1.2, drive: 4 })
        v.noise({ freq: 7000, to: 260, dur: 0.5, gain: 1, drive: 3 })
        for (let i = 0; i < 26; i++) {
            const at = 0.06 + (i / 26) ** 1.3 * 1.2
            marimba(v, scale(7 + Math.random() * 14), at, 0.26 * (1 - i / 36), 0.12)
            rustle(v, at + 0.01, 0.2)
        }
        duet(v, 7, 0.16, 0.7, 0.16)
    }],
    patter: [0.22, 24, (v, k) => {
        marimba(v, scale(5 + Math.random() * 10), 0, 0.3 + Math.min(1, k) * 0.4, 0.07)
        v.tone({ freq: 320, to: 170, dur: 0.04, gain: 0.4 })
    }],
    night: [0.5, 500, (v) => {
        for (let i = 0; i < 9; i++) pluck(v, scale(16 - i * 1.5), i * 0.08, 0.35, 0.7)
        v.noise({ filter: 'bandpass', freq: 3000, to: 400, q: 0.8, attack: 0.3, dur: 0.9, gain: 0.35 })
        duet(v, 0, 0.86, 0.2, 0.14)
        duet(v, 2, 1.08, 0.2, 0.14)
        duet(v, 4, 1.3, 0.8, 0.16)
    }],
    title: [0.5, 300, (v) => {
        v.tone({ freq: 120, to: 42, dur: 0.4, gain: 1, drive: 2 })
        strum(v, ['D4', 'A4', 'D5', 'F#5', 'A5'], 0.02, 0.34, 0.5)
        duet(v, 7, 0.06, 0.12, 0.15)
        duet(v, 9, 0.2, 0.5, 0.17)
    }],
    tier: [0.55, 300, (v, k) => {
        v.tone({ freq: 130, to: 40, dur: 0.5, gain: 1, drive: 3 })
        for (let i = 0; i < 3; i++) duet(v, 4 + k + i, i * 0.11, 0.1, 0.14)
        duet(v, 7 + k, 0.34, 0.8, 0.18)
        strum(v, ['D4', 'F#4', 'A4', 'D5'], 0.34, 0.3, 0.6)
        for (let i = 0; i < 8; i++) marimba(v, chordal(5 + k + i), 0.36 + i * 0.045, 0.3)
    }],
    tick: [0.24, 34, (v, k) => marimba(v, chordal(4 + (k % 9)), 0, 0.5, 0.1)],
    finish: [0.5, 400, (v, k) => {
        strum(v, ['A4', 'C#5', 'E5', 'G5'], 0, 0.3, 0.14)
        duet(v, 6, 0, 0.12, 0.14)
        strum(v, ['D4', 'F#4', 'A4', 'D5'], 0.2, 0.36, 0.7)
        duet(v, 7, 0.2, 0.5 + k * 0.2, 0.18)
        v.tone({ freq: 146.8, to: 73, at: 0.2, dur: 0.4, gain: 0.8 })
    }]
}

// --- the band -------------------------------------------------------------------------------

export type SpinataTrack = 'plaza' | 'fiesta'

/** One step is an eighth; '.' rests, '-' holds. Eight bars of eight. */
const row = (text: string) => text.trim().split(/\s+/)
const SONG = {
    bass: row(`
        D2 . A2 . D3 . A2 .   D2 . A2 . D3 . A2 .   A2 . E3 . A2 . E2 .   A2 . E3 . A2 . C#3 .
        G2 . D3 . G2 . B2 .   D2 . A2 . D3 . F#2 .   A2 . E3 . C#3 . E2 .   D2 . A2 . D3 D3 D3 .`),
    chords: row(`
        . D . d . D . d   . D . d . D d D   . A . a . A . a   . A . a . A a A
        . G . g . G . g   . D . d . D d D   . A . a . A . a   . D . d D D D .`),
    /** Steps of the scale, for the marimba by day and the trumpets by night. */
    tune: row(`
        4 . 7 . 9 . 7 9   11 . 9 7 . . 4 .   6 . 8 . 10 . 8 10   11 . 10 8 . . 6 .
        10 . 10 9 8 . 7 .   9 . 9 8 7 . 4 .   8 7 6 . 8 . 10 .   9 . 8 . 7 7 7 .`)
}
const CHORDS: Record<string, string[]> = { D: ['A3', 'D4', 'F#4', 'A4'], A: ['A3', 'C#4', 'E4', 'G4'], G: ['B3', 'D4', 'G4', 'B4'] }

/** A look-ahead scheduler the composable starts and stops. */
export class SpinataBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null
    /** 0 to 1: how far the multiplier got. More drums, trumpets an octave up. */
    heat = 0

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: SpinataTrack) {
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
            this.play(this.step++, this.at)
            this.at += 60 / (this.track === 'plaza' ? 112 : 152 + this.heat * 10) / 2
        }
    }

    private play(step: number, start: number) {
        const v = new SynthVoice(this.ctx, this.out, { level: 1, start })
        const length = SONG.bass.length
        const i = step % length
        const round = Math.floor(step / length)
        const fiesta = this.track === 'fiesta'
        const bass = SONG.bass[i]!
        if (bass !== '.') {
            const f = v.filter({ freq: 700, to: 260, glide: 0.2, q: 1.2 })
            v.tone({ type: 'triangle', freq: hz(bass), attack: 0.004, dur: 0.34, gain: 0.7, dest: f })
            v.tone({ freq: hz(bass), dur: 0.3, gain: 0.5 })
        }
        const chord = SONG.chords[i]!
        if (chord !== '.') strum(v, CHORDS[chord.toUpperCase()]!, 0, fiesta ? 0.11 : 0.085, 0.13, chord !== chord.toUpperCase())
        const tune = SONG.tune[i]!
        if (tune !== '.' && (fiesta || round % 2 === 1)) {
            const at = Number(tune)
            if (!fiesta) marimba(v, scale(at), 0, 0.22, 0.36)
            else {
                // The trumpets answer each other: two rounds of tune, one of marimba.
                if (round % 3 < 2) duet(v, at + (this.heat > 0.7 ? 7 : 0), 0, 0.24, 0.062)
                else marimba(v, scale(at + 7), 0, 0.2, 0.25)
            }
        }
        // Maracas all the way, a cardboard drum by night.
        v.noise({ filter: 'highpass', freq: 6200, attack: 0.008, dur: 0.03, gain: (i % 2 ? 0.09 : 0.05) * (fiesta ? 1.6 : 1) })
        if (fiesta) {
            if (i % 4 === 0) v.tone({ freq: 128, to: 48, dur: 0.15, gain: 0.7 })
            if (i % 4 === 2) v.noise({ filter: 'bandpass', freq: 1700, q: 0.7, dur: 0.1, gain: 0.26 })
            if (this.heat > 0.35 && i % 2) v.tone({ freq: 260, to: 120, dur: 0.06, gain: 0.24 * this.heat })
        }
        v.seal()
    }
}

// Piggy Riot's sound, all synthesised on the shared SynthVoice: porcelain (short
// inharmonic sines), coins (bright pairs), the pigs' voices (a growling saw through a
// formant) and a sneaky pizzicato band that turns into a brass heist chase when a pig
// bursts. Played through app/composables/piggyriot-sound.ts.
import { SynthVoice, synthWarmUp } from './synth-voice'

const NOTES: Record<string, number> = { 'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11 }
/** 'D4' → Hz. */
export function hz(name: string): number {
    return 440 * 2 ** ((NOTES[name.slice(0, -1)]! + (Number(name.at(-1)) + 1) * 12 - 69) / 12)
}

export type PigSound
    = 'click' | 'bet' | 'spin' | 'stop' | 'coin' | 'eat' | 'oink' | 'giggle' | 'gasp' | 'squeal' | 'creak' | 'smash'
        | 'tick' | 'win' | 'winBig' | 'riser' | 'whistle' | 'slam' | 'huff' | 'gallop' | 'drop' | 'respin' | 'lock' | 'reset' | 'heart'
        | 'fuse' | 'blast' | 'mega' | 'grow' | 'collect' | 'gild' | 'jackpot' | 'title' | 'encore' | 'tier' | 'glue' | 'end' | 'mallet' | 'door' | 'blip'

type Recipe = (v: SynthVoice, k: number) => void

const D_MINOR = ['D4', 'E4', 'F4', 'G4', 'A4', 'A#4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'C6', 'D6', 'F6', 'A6']
const scale = (step: number) => hz(D_MINOR[Math.max(0, Math.min(D_MINOR.length - 1, Math.round(step)))]!)

function ceramic(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.16) {
    v.tone({ freq, at, dur, gain })
    v.tone({ freq: freq * 2.76, at, dur: dur * 0.55, gain: gain * 0.45 })
    v.tone({ freq: freq * 5.4, at, dur: dur * 0.3, gain: gain * 0.25 })
}

function chink(v: SynthVoice, freq: number, at: number, gain: number) {
    v.tone({ freq, at, dur: 0.22, gain, fixed: true })
    v.tone({ freq: freq * 1.51, at: at + 0.012, dur: 0.3, gain: gain * 0.7, fixed: true })
    v.tone({ freq: freq * 2.93, at, dur: 0.1, gain: gain * 0.35, fixed: true })
}

/** A pig's voice: `from` → `to` Hz with a throat growl. */
function snort(v: SynthVoice, at: number, dur: number, from: number, to: number, gain: number, growl = 34, formant = 950) {
    const mouth = v.filter({ type: 'bandpass', freq: formant, to: formant * 0.7, at, glide: dur, q: 2.2 })
    v.tone({ type: 'sawtooth', freq: from, to, at, attack: 0.012, dur, gain, dest: mouth, tremolo: { rate: growl, depth: 0.85 } })
    v.tone({ type: 'square', freq: from * 0.5, to: to * 0.5, at, attack: 0.012, dur, gain: gain * 0.5, dest: mouth, tremolo: { rate: growl, depth: 0.7 } })
    v.noise({ filter: 'bandpass', freq: formant * 1.5, q: 1.4, at, attack: 0.01, dur: dur * 0.7, gain: gain * 0.5, tremolo: { rate: growl, depth: 0.9 } })
}

function brass(v: SynthVoice, notes: string[], at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 700, to: 3200, at, glide: 0.09, q: 0.9 })
    for (const n of notes) {
        v.tone({ type: 'sawtooth', freq: hz(n), at, attack: 0.02, hold: dur * 0.4, dur: dur * 0.6, gain, dest: f, fixed: true })
        v.tone({ type: 'sawtooth', freq: hz(n), detune: 9, at, attack: 0.02, hold: dur * 0.4, dur: dur * 0.6, gain: gain * 0.7, dest: f, fixed: true })
    }
}

/** Level, cooldown (ms), recipe. `k` is the hint the caller gives: reel, size, step. */
export const PIG_SOUNDS: Record<PigSound, [number, number, Recipe]> = {
    click: [0.2, 30, v => ceramic(v, 1500, 0, 0.5, 0.05)],
    bet: [0.24, 30, (v, k) => ceramic(v, 700 + k * 260, 0, 0.6, 0.09)],
    spin: [0.32, 120, (v) => {
        v.noise({ filter: 'bandpass', freq: 500, to: 2400, q: 1, attack: 0.05, dur: 0.24, gain: 0.5 })
        v.tone({ type: 'triangle', freq: 150, to: 420, attack: 0.01, dur: 0.2, gain: 0.6 })
        ceramic(v, 1200, 0, 0.4, 0.06)
    }],
    stop: [0.4, 20, (v, k) => {
        v.tone({ freq: 150 - k * 6, to: 62, dur: 0.13, gain: 1 })
        v.noise({ freq: 1600, to: 300, dur: 0.05, gain: 0.5 })
        ceramic(v, 520 + k * 60, 0.004, 0.32, 0.07)
    }],
    coin: [0.34, 25, (v, k) => chink(v, scale(7 + k * 1.6), 0, 0.6)],
    eat: [0.4, 40, (v, k) => {
        v.noise({ filter: 'bandpass', freq: 900, to: 300, q: 3, dur: 0.08, gain: 0.8 })
        v.tone({ freq: 220 - k * 26, to: 90, at: 0.03, dur: 0.14, gain: 1 })
        chink(v, 1900 - k * 170, 0.07, 0.3)
        chink(v, 1650 - k * 150, 0.13, 0.18)
    }],
    oink: [0.8, 160, (v, k) => {
        const p = [1, 0.82, 1.22][k % 3]!
        snort(v, 0, 0.1, 210 * p, 300 * p, 0.9)
        snort(v, 0.12, 0.16, 290 * p, 150 * p, 0.9, 30)
    }],
    giggle: [0.95, 300, (v, k) => {
        const p = [1, 0.8, 1.25][k % 3]!
        for (let i = 0; i < 4; i++) snort(v, i * 0.095, 0.07, (430 - i * 26) * p, (560 - i * 30) * p, 0.7, 46, 1300)
    }],
    gasp: [0.9, 200, (v) => {
        v.noise({ filter: 'bandpass', freq: 900, to: 2600, q: 2.5, attack: 0.12, dur: 0.12, gain: 0.8 })
        snort(v, 0.02, 0.2, 300, 620, 0.4, 40, 1500)
    }],
    squeal: [0.75, 200, (v, k) => {
        const p = [1, 0.86, 1.16][k % 3]!
        const f = v.filter({ type: 'bandpass', freq: 1700, to: 2700, glide: 0.4, q: 1.8 })
        v.tone({ type: 'sawtooth', freq: 640 * p, to: 1250 * p, attack: 0.03, dur: 0.55, gain: 0.7, dest: f, wobble: { rate: 17, depth: 60 }, tremolo: { rate: 31, depth: 0.5 } })
        v.tone({ type: 'square', freq: 1280 * p, to: 2300 * p, attack: 0.05, dur: 0.45, gain: 0.18, dest: f, wobble: { rate: 19, depth: 90 } })
    }],
    creak: [0.3, 60, (v, k) => {
        for (let i = 0; i < 3 + k; i++) {
            const at = i * 0.035 + Math.random() * 0.03
            ceramic(v, 1700 + Math.random() * 1700, at, 0.5, 0.04)
            v.noise({ filter: 'highpass', freq: 3200, at, dur: 0.02, gain: 0.6 })
        }
    }],
    smash: [0.72, 90, (v) => {
        v.tone({ freq: 170, to: 34, dur: 0.6, gain: 1.1, drive: 3 })
        v.noise({ freq: 6000, to: 400, dur: 0.34, gain: 0.9, drive: 2 })
        v.noise({ filter: 'highpass', freq: 2600, attack: 0.005, dur: 0.7, gain: 0.45 })
        for (let i = 0; i < 16; i++) ceramic(v, 900 + Math.random() * 3300, 0.02 + (i / 16) ** 1.4 * 0.85, 0.42 * (1 - i / 22), 0.09)
        for (let i = 0; i < 9; i++) chink(v, scale(9 + Math.random() * 6), 0.12 + i * 0.07, 0.24)
    }],
    tick: [0.2, 34, (v, k) => chink(v, scale(8 + (k % 8)), 0, 0.5)],
    win: [0.36, 120, (v, k) => {
        const n = Math.min(6, 3 + Math.floor(k))
        for (let i = 0; i < n; i++) {
            const at = i * 0.075
            v.tone({ type: 'triangle', freq: scale(4 + k + i * 2), at, dur: 0.32, gain: 0.7, fixed: true })
            ceramic(v, scale(4 + k + i * 2) * 2, at, 0.22, 0.12)
        }
    }],
    winBig: [0.5, 300, (v) => {
        brass(v, ['D4', 'F4', 'A4'], 0, 0.18, 0.2)
        brass(v, ['F4', 'A4', 'D5'], 0.2, 0.18, 0.2)
        brass(v, ['A4', 'D5', 'F5'], 0.4, 0.6, 0.24)
        for (let i = 0; i < 10; i++) chink(v, scale(7 + i * 0.8), 0.42 + i * 0.05, 0.22)
    }],
    riser: [0.5, 500, (v, k) => {
        const dur = k || 1.4
        const f = v.filter({ freq: 300, to: 4200, glide: dur, q: 5 })
        v.tone({ type: 'sawtooth', freq: 110, to: 330, attack: dur * 0.8, dur: dur * 0.25, glide: dur, gain: 0.35, dest: f, tremolo: { rate: 13, depth: 0.7 } })
        v.noise({ filter: 'bandpass', freq: 600, to: 5000, q: 2, attack: dur * 0.85, dur: dur * 0.2, gain: 0.35 })
    }],
    whistle: [0.3, 300, v => v.tone({ freq: 2100, to: 320, attack: 0.03, dur: 0.72, gain: 0.8, wobble: { rate: 8, depth: 22 } })],
    slam: [0.75, 200, (v) => {
        v.tone({ freq: 130, to: 28, dur: 0.75, gain: 1.2, drive: 4 })
        v.noise({ freq: 2200, to: 120, dur: 0.4, gain: 1, drive: 3 })
        for (let i = 0; i < 6; i++) ceramic(v, 420 + Math.random() * 900, 0.05 + i * 0.05, 0.35, 0.12)
    }],
    huff: [0.5, 300, (v) => {
        v.noise({ color: 'pink', filter: 'bandpass', freq: 500, to: 900, q: 1.4, attack: 0.5, dur: 0.12, gain: 0.7 })
        v.noise({ color: 'pink', filter: 'bandpass', freq: 1500, to: 380, q: 0.9, at: 0.68, attack: 0.05, hold: 0.5, dur: 0.5, gain: 1.5 })
        v.noise({ filter: 'highpass', freq: 2600, at: 0.68, attack: 0.05, hold: 0.3, dur: 0.5, gain: 0.25 })
    }],
    gallop: [0.42, 90, (v) => {
        for (let i = 0; i < 4; i++) {
            v.tone({ freq: 190 + (i % 2) * 40, to: 80, at: i * 0.055, dur: 0.07, gain: 0.7 })
            v.noise({ freq: 1300, at: i * 0.055, dur: 0.025, gain: 0.4 })
        }
        snort(v, 0.05, 0.09, 520, 640, 0.35, 48, 1600)
    }],
    drop: [0.3, 30, (v, k) => ceramic(v, 420 + k * 40, 0, 0.7, 0.09)],
    respin: [0.3, 120, (v) => {
        v.noise({ filter: 'bandpass', freq: 380, to: 1500, q: 1.2, attack: 0.08, dur: 0.22, gain: 0.55 })
        v.tone({ type: 'triangle', freq: 98, to: 196, dur: 0.24, gain: 0.5 })
    }],
    lock: [0.5, 30, (v, k) => {
        v.tone({ freq: 210, to: 70, dur: 0.15, gain: 1 })
        chink(v, scale(6 + k), 0.015, 0.75)
        chink(v, scale(8 + k), 0.09, 0.45)
    }],
    reset: [0.3, 100, (v) => {
        for (let i = 0; i < 3; i++) v.tone({ type: 'triangle', freq: scale(7 + i * 2), at: i * 0.06, dur: 0.14, gain: 0.7, fixed: true })
    }],
    heart: [0.55, 300, (v) => {
        for (const at of [0, 0.2]) v.tone({ freq: 74, to: 40, at, dur: 0.17, gain: at ? 0.7 : 1 })
    }],
    fuse: [0.24, 100, (v, k) => v.noise({ filter: 'highpass', freq: 3400, attack: 0.03, dur: k || 0.5, gain: 0.8, tremolo: { rate: 41, depth: 0.8, type: 'square' } })],
    blast: [0.62, 60, (v) => {
        v.tone({ freq: 155, to: 32, dur: 0.5, gain: 1.1, drive: 4 })
        v.noise({ freq: 5200, to: 200, dur: 0.42, gain: 1, drive: 3 })
    }],
    mega: [0.8, 200, (v) => {
        v.tone({ freq: 110, to: 24, dur: 1.2, gain: 1.2, drive: 5 })
        v.noise({ freq: 7000, to: 90, dur: 1.1, gain: 1, drive: 4 })
        brass(v, ['D3', 'A3', 'D4'], 0.05, 0.8, 0.22)
    }],
    grow: [0.5, 200, (v) => {
        v.tone({ type: 'triangle', freq: 130, to: 520, attack: 0.05, dur: 0.65, gain: 0.8, wobble: { rate: 9, depth: 14 } })
        v.noise({ filter: 'bandpass', freq: 300, to: 1100, q: 2, attack: 0.3, dur: 0.35, gain: 0.5 })
        v.tone({ freq: 120, to: 48, at: 0.62, dur: 0.24, gain: 1.1 })
        for (let i = 0; i < 4; i++) ceramic(v, scale(5 + i * 2), 0.6 + i * 0.05, 0.4)
    }],
    collect: [0.46, 150, (v, k) => {
        const n = Math.min(14, 5 + k)
        for (let i = 0; i < n; i++) chink(v, scale(2 + i), i * 0.05, 0.42)
        snort(v, n * 0.05, 0.12, 330, 520, 0.4, 44, 1300)
    }],
    gild: [0.4, 120, (v) => {
        for (let i = 0; i < 6; i++) v.tone({ freq: scale(9 + i) * 2, at: i * 0.045, dur: 0.4, gain: 0.24, fixed: true })
        v.noise({ filter: 'highpass', freq: 6000, attack: 0.1, dur: 0.4, gain: 0.12 })
    }],
    jackpot: [0.58, 300, (v, k) => {
        for (let i = 0; i < 10 + k * 4; i++) {
            v.tone({ type: 'square', freq: i % 2 ? 1760 : 1480, at: i * 0.055, dur: 0.05, gain: 0.16, fixed: true })
        }
        brass(v, ['D4', 'A4'], 0, 0.2, 0.2)
        brass(v, ['F4', 'C5'], 0.22, 0.2, 0.2)
        brass(v, ['A4', 'D5', 'F5'], 0.44, 0.8, 0.24)
    }],
    title: [0.6, 400, (v, k) => {
        v.tone({ freq: 98, to: 36, dur: 0.6, gain: 1, drive: 3 })
        brass(v, ['D3', 'A3', 'D4', 'F4'], 0.02, 0.24, 0.17)
        brass(v, ['C4', 'E4', 'G4'], 0.3, 0.14, 0.18)
        brass(v, ['D4', 'F#4', 'A4', 'D5'], 0.46, 0.9 + k * 0.3, 0.2)
        for (let i = 0; i < 6; i++) chink(v, scale(9 + i), 0.5 + i * 0.06, 0.2)
    }],
    encore: [0.6, 400, (v) => {
        for (let i = 0; i < 8; i++) v.tone({ freq: 80 + i * 6, to: 50, at: i * 0.07, dur: 0.08, gain: 0.5 + i * 0.06 })
        brass(v, ['A3', 'D4', 'F#4', 'A4'], 0.6, 0.9, 0.2)
    }],
    tier: [0.6, 300, (v, k) => {
        v.tone({ freq: 130, to: 40, dur: 0.5, gain: 1, drive: 3 })
        const up = k * 2
        brass(v, [D_MINOR[up]!, D_MINOR[up + 2]!, D_MINOR[up + 4]!], 0, 0.7, 0.2)
        for (let i = 0; i < 9; i++) chink(v, scale(6 + up + i * 0.7), 0.08 + i * 0.045, 0.26)
    }],
    glue: [0.36, 300, (v) => {
        for (let i = 0; i < 9; i++) ceramic(v, 1500 - i * 70 + Math.random() * 300, i * 0.06, 0.4, 0.05)
        for (let i = 0; i < 5; i++) v.tone({ freq: scale(7 + i * 2), at: 0.55 + i * 0.07, dur: 0.6, gain: 0.3, fixed: true })
    }],
    end: [0.46, 400, (v) => {
        brass(v, ['D4', 'F#4', 'A4'], 0, 0.16, 0.18)
        brass(v, ['D4', 'F#4', 'A4'], 0.18, 0.1, 0.18)
        brass(v, ['A4', 'D5', 'F#5'], 0.32, 0.9, 0.22)
    }],
    mallet: [1.6, 100, (v) => {
        v.noise({ color: 'pink', filter: 'bandpass', freq: 300, to: 1500, q: 1.5, attack: 0.16, dur: 0.06, gain: 1 })
    }],
    door: [0.5, 500, (v) => {
        for (let i = 0; i < 5; i++) ceramic(v, 240 + (i % 2) * 60, i * 0.09, 0.5, 0.05)
        v.tone({ type: 'sawtooth', freq: 46, to: 62, at: 0.4, attack: 0.3, dur: 1, gain: 0.4, tremolo: { rate: 23, depth: 0.6 } })
        v.noise({ color: 'pink', freq: 380, at: 0.4, attack: 0.3, dur: 1, gain: 0.6 })
    }],
    blip: [0.2, 30, (v, k) => v.tone({ type: 'triangle', freq: scale(4 + k), dur: 0.08, gain: 0.8, fixed: true })]
}

// --- music ----------------------------------------------------------------------------

export type PigTrack = 'hall' | 'riot'

/** One step is an eighth; '.' rests. Eight bars of four beats each. */
const row = (text: string) => text.trim().split(/\s+/)
const SONG = {
    bass: row(`
        D2 . A2 . D2 . A2 .   D2 . A2 . C#2 . A1 .   D2 . A2 . F2 . D2 .   A1 . E2 . A2 . G2 .
        G2 . D2 . G2 . A#2 .   D2 . A2 . F2 . D2 .   E2 . G2 . A2 . C#2 .   D2 . A1 . D2 . . .`),
    chords: row(`
        . Dm . Dm . Dm . Dm   . Dm . Dm . A7 . A7   . Dm . Dm . Dm . Dm   . A7 . A7 . A7 . A7
        . Gm . Gm . Gm . Gm   . Dm . Dm . Dm . Dm   . A7 . A7 . A7 . A7   . Dm . A7 Dm . . .`),
    lead: row(`
        D5 . . F5 . . E5 F5   G#4 . A4 . . . . .   D5 . . F5 . . G5 F5   E5 . C#5 . A4 . . .
        A#5 . . G5 . . D5 .   A5 . G#5 A5 F5 . D5 .   E5 . F5 E5 C#5 . E5 .   D5 . . A4 D5 . . .`)
}
const CHORDS: Record<string, string[]> = { Dm: ['F4', 'A4', 'D5'], A7: ['E4', 'G4', 'C#5'], Gm: ['G4', 'A#4', 'D5'] }

/** The band: a look-ahead scheduler the composable starts and stops. */
export class PigBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null
    /** 0 to 1: more drums and a higher lead while the last respins run. */
    heat = 0

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: PigTrack) {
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
            this.play(this.step, this.at)
            const eighth = 60 / (this.track === 'hall' ? 104 : 152) / 2
            // The hall swings, the chase runs straight.
            this.at += this.track === 'hall' ? eighth * (this.step % 2 ? 0.76 : 1.24) : eighth
            this.step++
        }
    }

    private play(step: number, start: number) {
        const v = new SynthVoice(this.ctx, this.out, { level: 1, start })
        const i = step % SONG.bass.length
        const chase = this.track === 'riot'
        const bass = SONG.bass[i]!
        if (bass !== '.') {
            const f = v.filter({ freq: chase ? 900 : 620, q: 1 })
            v.tone({ type: chase ? 'sawtooth' : 'triangle', freq: hz(bass) * (chase ? 1 : 1), attack: 0.004, dur: chase ? 0.17 : 0.26, gain: chase ? 0.36 : 0.62, dest: f })
            v.tone({ freq: hz(bass), dur: 0.3, gain: 0.4 })
        }
        const chord = SONG.chords[i]!
        if (chord !== '.') {
            for (const n of CHORDS[chord]!) {
                if (chase) v.tone({ type: 'sawtooth', freq: hz(n), dur: 0.09, gain: 0.05, dest: v.filter({ freq: 2200, q: 1 }) })
                else v.tone({ type: 'triangle', freq: hz(n), attack: 0.002, dur: 0.1, gain: 0.13 })
            }
        }
        // The tune rests every other time round, so the hall never nags.
        const verse = Math.floor(step / SONG.bass.length) % 2
        const lead = SONG.lead[i]!
        if (lead !== '.' && (chase || verse === 1)) {
            const freq = hz(lead) * (chase && this.heat > 0.5 ? 2 : 1)
            if (chase) {
                const f = v.filter({ freq: 1000, to: 2800, glide: 0.06, q: 1.2 })
                v.tone({ type: 'sawtooth', freq, attack: 0.012, dur: 0.24, gain: 0.13, dest: f })
                v.tone({ type: 'square', freq: freq / 2, attack: 0.012, dur: 0.2, gain: 0.07, dest: f })
            } else {
                v.tone({ freq, attack: 0.004, dur: 0.34, gain: 0.2 })
                v.tone({ freq: freq * 3, dur: 0.12, gain: 0.05 })
            }
        }
        if (chase) {
            if (i % 4 === 0) v.tone({ freq: 130, to: 42, dur: 0.16, gain: 0.8 })
            if (i % 4 === 2) v.noise({ filter: 'bandpass', freq: 1900, q: 0.7, dur: 0.12, gain: 0.32 })
            v.noise({ filter: 'highpass', freq: 7500, dur: 0.03, gain: i % 2 ? 0.1 : 0.16 })
            if (this.heat > 0.3 && i % 2) v.tone({ freq: 210, to: 90, dur: 0.07, gain: 0.3 * this.heat })
        } else if (i % 8 === 4) {
            v.noise({ filter: 'highpass', freq: 5200, dur: 0.05, gain: 0.07 })
        }
        v.seal()
    }
}

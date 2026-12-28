// Aether Gates' sound, all synthesised on the shared SynthVoice: a harp for what you win, glass and bells for the storm eggs,
// kettledrums, thunder and a stone choir for the Gatekeeper. Two pieces of music in D: a slow harp over a choir for the temple
// by day, and strings, drums and brass for the storm. The four-note call of the gate (D A E D) runs through both.
// Played through app/composables/aethergates-sound.ts.
import { SynthVoice, synthWarmUp } from './synth-voice'

export type AgSound
    = 'click' | 'bet' | 'broke' | 'sweep' | 'land' | 'egg' | 'gate' | 'tease' | 'win' | 'burst' | 'tumble' | 'crack' | 'hatch' | 'seal' | 'charge' | 'launch'
        | 'strike' | 'tick' | 'thunder' | 'wings' | 'burstopen' | 'awake' | 'extra' | 'title' | 'tier' | 'finish' | 'hoot'

type Recipe = (v: SynthVoice, k: number) => void

const SEMI: Record<string, number> = { 'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11 }
/** 'G2' → Hz. */
const hz = (name: string) => 440 * 2 ** ((SEMI[name.slice(0, -1)]! + 12 * (Number(name.at(-1)) - 4) - 9) / 12)
/** D major pentatonic, up from D4: whatever plays together fits. */
const PENTA = ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6', 'D7', 'E7', 'F#7']
const scale = (step: number) => hz(PENTA[Math.max(0, Math.min(PENTA.length - 1, Math.round(step)))]!)
const clip = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** A gold string: bright for a moment, round for long. */
function harp(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.9) {
    v.tone({ type: 'sawtooth', freq, at, dur: dur * 0.5, gain: gain * 0.3, dest: v.filter({ freq: Math.min(9000, freq * 8), to: freq * 1.5, at, glide: 0.14, q: 1 }), fixed: true })
    v.tone({ type: 'triangle', freq, at, dur, gain: gain * 0.75, fixed: true })
    v.tone({ freq: freq * 2, at, dur: dur * 0.6, gain: gain * 0.2, fixed: true })
    v.noise({ filter: 'bandpass', freq: 2600, q: 1.2, at, dur: 0.01, gain: gain * 0.4 })
}

/** Glass and small bells: partials that don't quite agree. */
function chime(v: SynthVoice, freq: number, at: number, gain: number, dur = 1) {
    for (const [ratio, level, long] of [[1, 1, 1], [2.756, 0.42, 0.6], [5.404, 0.2, 0.34], [8.93, 0.08, 0.18]] as const) v.tone({ freq: freq * ratio, at, dur: dur * long, gain: gain * level, fixed: true })
}

/** Voices on 'ah': saws through the shape of a mouth. */
function choir(v: SynthVoice, notes: readonly string[], at: number, dur: number, gain: number, attack = 0.18) {
    const low = v.filter({ type: 'bandpass', freq: 640, to: 760, at, glide: dur, q: 2.2 })
    const mid = v.filter({ type: 'bandpass', freq: 1180, q: 3 })
    const high = v.filter({ type: 'bandpass', freq: 2700, q: 4, dest: v.gain(0.4) })
    for (const n of notes) {
        for (const detune of [-9, 8]) {
            const shape = { type: 'sawtooth', freq: hz(n), detune, at, attack, hold: dur * 0.5, dur: dur * 0.5, fixed: true, wobble: { rate: 5.1, depth: hz(n) * 0.005 } } as const
            v.tone({ ...shape, gain, dest: low })
            v.tone({ ...shape, gain: gain * 0.6, dest: mid })
            v.tone({ ...shape, gain: gain * 0.5, dest: high })
        }
    }
}

function horns(v: SynthVoice, notes: readonly string[], at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 480, to: 2900, at, glide: 0.09, q: 0.8 })
    for (const n of notes) {
        for (const detune of [-7, 6]) v.tone({ type: 'sawtooth', freq: hz(n) * 0.98, to: hz(n), glide: 0.05, detune, at, attack: 0.025, hold: dur * 0.5, dur: dur * 0.5, gain: gain * 0.7, dest: f, fixed: true })
        v.tone({ type: 'triangle', freq: hz(n), at, attack: 0.03, hold: dur * 0.5, dur: dur * 0.5, gain: gain * 0.6, fixed: true })
    }
}

/** A kettledrum: a pitch that sags, and skin. */
function kettle(v: SynthVoice, at: number, gain: number, freq = 92, dur = 0.55) {
    v.tone({ freq: freq * 1.25, to: freq * 0.86, glide: 0.09, at, dur, gain, drive: 1.6 })
    v.tone({ freq: freq * 1.9, to: freq * 1.45, glide: 0.1, at, dur: dur * 0.4, gain: gain * 0.35 })
    v.noise({ freq: 1500, to: 180, at, dur: 0.06, gain: gain * 0.6 })
}

/** The crack, and then the long way it rolls through the clouds. */
function bolt(v: SynthVoice, at: number, gain: number, roll = 1.6) {
    v.noise({ filter: 'highpass', freq: 1800, at, dur: 0.05, gain: gain * 1.2, drive: 3 })
    v.noise({ filter: 'bandpass', freq: 5200, to: 700, q: 0.6, at, dur: 0.2, gain: gain * 1.4, tremolo: { rate: 47, depth: 0.9, type: 'square' } })
    v.noise({ color: 'pink', freq: 900, to: 70, at: at + 0.03, attack: 0.02, hold: 0.08, dur: roll, gain: gain * 1.7, tremolo: { rate: 7, depth: 0.6 } })
    v.tone({ freq: 88, to: 30, at, dur: roll * 0.5, gain: gain * 0.9, drive: 2 })
}

function shimmer(v: SynthVoice, at: number, gain: number, dur = 1.4) {
    v.noise({ filter: 'highpass', freq: 5600, at, attack: 0.01, dur, gain })
    v.noise({ filter: 'bandpass', freq: 9000, to: 6400, q: 1.4, at, dur: dur * 0.6, gain: gain * 0.7 })
}

/** Air under big feathers. */
function whoosh(v: SynthVoice, at: number, gain: number, dur = 0.4, freq = 500) {
    v.noise({ color: 'pink', filter: 'bandpass', freq, to: freq * 2.4, glide: dur * 0.6, q: 0.8, at, attack: dur * 0.45, dur: dur * 0.6, gain })
    v.noise({ filter: 'bandpass', freq: freq * 5, q: 0.7, at, attack: dur * 0.4, dur: dur * 0.4, gain: gain * 0.13, tremolo: { rate: 26, depth: 0.7 } })
}

/** Level, cooldown (ms), recipe. `k` is the hint the caller gives: column, count, step, tier. */
export const AG_SOUNDS: Record<AgSound, [number, number, Recipe]> = {
    click: [0.3, 30, (v) => {
        v.tone({ freq: 980, to: 640, dur: 0.05, gain: 0.6 })
        v.noise({ filter: 'bandpass', freq: 3400, q: 1.6, dur: 0.012, gain: 0.7 })
    }],
    bet: [0.4, 30, (v, k) => {
        harp(v, hz(k ? 'A4' : 'D5'), 0, 0.5, 0.25)
        harp(v, hz(k ? 'D5' : 'A4'), 0.06, 0.6, 0.4)
    }],
    broke: [0.5, 300, (v) => {
        choir(v, ['D4', 'F4'], 0, 0.28, 0.3, 0.03)
        choir(v, ['C#4', 'E4'], 0.24, 0.6, 0.3, 0.03)
        kettle(v, 0.24, 0.6, 70)
    }],
    sweep: [0.7, 120, (v) => {
        whoosh(v, 0, 1.7, 0.42, 420)
        v.tone({ freq: 210, to: 66, at: 0.02, dur: 0.26, gain: 0.55 })
        for (let i = 0; i < 4; i++) v.tone({ type: 'triangle', freq: 1300 * v.vary(0.3), to: 700, at: 0.05 + i * 0.055, dur: 0.05, gain: 0.14 })
    }],
    land: [0.55, 14, (v, k) => {
        // Gold on marble, each column a step up.
        const p = 1 + k * 0.05
        v.tone({ freq: 175 * p, to: 78 * p, dur: 0.13, gain: 1 })
        v.noise({ color: 'pink', freq: 1500 * p, to: 260, dur: 0.06, gain: 1 })
        v.tone({ type: 'triangle', freq: 760 * p, to: 700 * p, dur: 0.05, gain: 0.32 })
        v.tone({ freq: 2350 * p, at: 0.004, dur: 0.06, gain: 0.1 })
    }],
    egg: [0.42, 30, (v, k) => {
        const n = clip(k, 0, 4)
        chime(v, scale(5 + n * 2), 0, 0.42, 0.6 + n * 0.15)
        chime(v, scale(8 + n * 2), 0.06, 0.3, 0.7 + n * 0.15)
        v.noise({ filter: 'bandpass', freq: 3000, q: 2, dur: 0.2, gain: 0.25, tremolo: { rate: 38, depth: 1, type: 'square' } })
        if (n > 2) shimmer(v, 0.03, 0.16, 0.9)
    }],
    gate: [0.6, 60, (v, k) => {
        // The first two notes of the call, then the third: come in.
        const n = clip(k, 0, 4)
        const chords = [['D4', 'A4'], ['A4', 'E5'], ['D5', 'F#5', 'A5'], ['E5', 'A5', 'B5'], ['F#5', 'A5', 'D6']] as const
        kettle(v, 0, 0.9 + n * 0.12, 80 + n * 9, 0.5)
        choir(v, chords[n]!, 0, 0.7 + n * 0.15, 0.24, 0.04)
        for (const [i, note] of chords[n]!.entries()) chime(v, hz(note) * 2, 0.02 + i * 0.05, 0.3, 1)
        if (n >= 2) bolt(v, 0.02, 0.5, 1)
    }],
    tease: [0.6, 200, (v, k) => {
        // A held breath, a drum like a heart, and strings that climb a step per column.
        const up = 2 ** ((clip(k, 0, 5) - 2) / 12)
        const f = v.filter({ freq: 700, to: 2600, glide: 0.75, q: 2 })
        for (const n of ['D4', 'G#4', 'D5']) v.tone({ type: 'sawtooth', freq: hz(n) * up, to: hz(n) * up * 1.06, glide: 0.8, attack: 0.3, hold: 0.36, dur: 0.12, gain: 0.13, dest: f, fixed: true, tremolo: { rate: 15, depth: 0.8 } })
        kettle(v, 0.02, 0.8, 62, 0.22)
        kettle(v, 0.2, 0.55, 58, 0.2)
        kettle(v, 0.46, 0.9, 66, 0.22)
        kettle(v, 0.62, 0.6, 62, 0.2)
    }],
    win: [0.56, 90, (v, k) => {
        // Every tumble runs up the harp from a step higher.
        const n = clip(Math.floor(k), 0, 9)
        const notes = 4 + Math.min(4, Math.ceil(n / 2))
        const gap = 0.055 - n * 0.002
        for (let i = 0; i < notes; i++) harp(v, scale(n + i * 1.4), i * gap, 0.42 + i * 0.03, 0.7 + n * 0.03)
        const root = hz(['D2', 'G2', 'A2', 'B2', 'D3'][n % 5]!)
        v.tone({ type: 'triangle', freq: root * 2, dur: 0.5, gain: 0.45, fixed: true })
        v.noise({ filter: 'bandpass', freq: 3600, to: 1500, q: 1.1, dur: 0.3, gain: 0.4 + n * 0.03, tremolo: { rate: 52, depth: 1, type: 'square' } })
        chime(v, scale(n + notes * 1.4), notes * gap, 0.2 + n * 0.015, 1)
        if (n > 2) choir(v, [['D4', 'A4'], ['E4', 'B4'], ['F#4', 'A4', 'D5']][(n - 3) % 3]!, 0, 0.7, 0.09 + n * 0.008, 0.05)
    }],
    burst: [0.4, 24, (v, k) => {
        const p = 1 + (k % 9) * 0.06
        v.noise({ filter: 'highpass', freq: 2600 * p, dur: 0.09, gain: 0.6 })
        for (const r of [1, 1.51, 2.63]) v.tone({ freq: 1500 * p * r * v.vary(0.03), dur: 0.09, gain: 0.24 / r })
        v.tone({ freq: 300 * p, to: 110, dur: 0.08, gain: 0.5 })
    }],
    tumble: [0.4, 90, v => whoosh(v, 0, 1, 0.26, 620)],
    crack: [0.6, 40, (v, k) => {
        for (const [i, at] of [0, 0.07, 0.12, 0.17, 0.2, 0.225].entries()) {
            v.noise({ filter: 'bandpass', freq: (2100 + i * 320) * v.vary(0.1), q: 2.4, at, dur: 0.02, gain: 0.7 + i * 0.07 })
            v.tone({ type: 'triangle', freq: 900 + i * 90 + k * 60, to: 500, at, dur: 0.025, gain: 0.3 })
        }
        v.tone({ freq: 120, to: 340, attack: 0.18, dur: 0.06, gain: 0.3 })
    }],
    hatch: [0.6, 30, (v, k) => {
        const n = clip(k, 0, 4)
        v.noise({ filter: 'highpass', freq: 2200, dur: 0.12, gain: 0.7 })
        v.tone({ freq: 200, to: 70, dur: 0.18, gain: 0.8 })
        // A small voice: hoo-ee.
        v.tone({ freq: 760 + n * 60, to: 1240 + n * 90, glide: 0.07, at: 0.05, attack: 0.015, dur: 0.12, gain: 0.42 })
        v.tone({ freq: 1100 + n * 60, to: 1660 + n * 110, glide: 0.06, at: 0.17, attack: 0.012, dur: 0.14, gain: 0.32 })
        for (let i = 0; i < 4 + n; i++) chime(v, scale(6 + n + i), 0.04 + i * 0.05, 0.13, 0.5)
        whoosh(v, 0.22, 0.6, 0.4, 900)
        if (n >= 2) bolt(v, 0, 0.3 + n * 0.1, 0.8)
    }],
    seal: [0.62, 30, (v, k) => {
        const n = clip(k, 0, 4)
        kettle(v, 0, 0.8 + n * 0.15, 96 + n * 6, 0.35)
        chime(v, hz('D5') * 2 ** (n * 2 / 12), 0, 0.5, 1.1 + n * 0.2)
        chime(v, hz('A5') * 2 ** (n * 2 / 12), 0.045, 0.34, 1)
        v.noise({ filter: 'bandpass', freq: 4200, to: 1500, q: 1, dur: 0.16, gain: 0.4, tremolo: { rate: 44, depth: 1, type: 'square' } })
    }],
    charge: [0.5, 200, (v, k) => {
        const n = clip(k, 1, 4)
        const f = v.filter({ freq: 300, to: 3800, glide: 0.5, q: 3 })
        for (const note of ['D3', 'A3', 'D4']) v.tone({ type: 'sawtooth', freq: hz(note), to: hz(note) * 1.5, glide: 0.5, attack: 0.3, dur: 0.4, gain: 0.16, dest: f, fixed: true })
        for (let i = 0; i < 5 + n; i++) chime(v, scale(5 + n + i * 1.3), 0.12 + i * 0.04, 0.16, 0.6)
        if (n > 2) choir(v, ['D4', 'A4', 'E5'], 0.1, 0.9, 0.12, 0.1)
    }],
    launch: [0.55, 200, (v, k) => {
        whoosh(v, 0, 1.4, 0.5, 500)
        v.tone({ freq: 130, to: 620, glide: 0.42, attack: 0.3, dur: 0.2, gain: 0.4 })
        for (let i = 0; i < 6; i++) harp(v, scale(3 + k + i * 1.5), i * 0.05, 0.24, 0.4)
    }],
    strike: [0.72, 200, (v, k) => {
        const n = clip(k, 0, 4)
        bolt(v, 0, 0.75 + n * 0.12, 1.2 + n * 0.3)
        kettle(v, 0, 1.2, 74, 0.7)
        const chord = [['D4', 'A4', 'D5'], ['D4', 'F#4', 'A4', 'D5'], ['G4', 'B4', 'D5', 'G5'], ['A4', 'C#5', 'E5', 'A5'], ['D4', 'A4', 'F#5', 'D6']][n]!
        horns(v, chord, 0.02, 0.6 + n * 0.15, 0.1)
        for (let i = 0; i < 6 + n * 2; i++) chime(v, scale(7 + (i * 3) % 9), 0.06 + i * 0.035, 0.12, 0.7)
    }],
    tick: [0.3, 26, (v, k) => {
        const f = scale(2 + k * 0.85)
        harp(v, f, 0, 0.6, 0.16)
        v.tone({ freq: f * 2.76, dur: 0.05, gain: 0.2, fixed: true })
    }],
    thunder: [0.5, 900, (v, k) => {
        const far = 1 - clip(k, 0, 1)
        v.noise({ color: 'pink', freq: 420 - far * 160, to: 60, at: 0.1 + far * 0.25, attack: 0.12 + far * 0.3, hold: 0.2, dur: 2.2, gain: 1.7, tremolo: { rate: 5, depth: 0.7 } })
        v.tone({ freq: 58, to: 32, at: 0.12 + far * 0.25, attack: 0.1, dur: 1.4, gain: 0.5, drive: 2 })
    }],
    wings: [0.75, 300, (v) => {
        for (const [at, gain] of [[0, 1.5], [0.26, 2]] as const) {
            whoosh(v, at, gain, 0.46, 260)
            v.tone({ freq: 74, to: 44, at: at + 0.12, attack: 0.05, dur: 0.24, gain: 0.7 })
        }
    }],
    burstopen: [0.7, 500, (v) => {
        bolt(v, 0, 1, 2.4)
        whoosh(v, 0.02, 2, 0.6, 340)
        horns(v, ['D3', 'A3', 'D4', 'F4'], 0.05, 1.2, 0.12)
        choir(v, ['D4', 'A4', 'F5'], 0.05, 1.5, 0.16, 0.06)
        kettle(v, 0, 1.4, 62, 0.9)
    }],
    awake: [0.62, 500, (v) => {
        // The call of the gate, on horns, over a drum roll.
        for (const [i, n] of ['D4', 'A4', 'E5', 'D5'].entries()) horns(v, [n, i > 1 ? 'A4' : 'D4'], i * 0.2, i === 3 ? 1.1 : 0.26, 0.15)
        choir(v, ['D4', 'A4', 'D5', 'F5'], 0.6, 1.3, 0.14, 0.15)
        for (let i = 0; i < 18; i++) kettle(v, i * 0.045, 0.16 + i * 0.03, 70, 0.14)
        bolt(v, 0.82, 0.7, 1.4)
    }],
    extra: [0.6, 300, (v) => {
        horns(v, ['A4', 'E5'], 0, 0.16, 0.16)
        horns(v, ['D5', 'A5'], 0.18, 0.8, 0.16)
        bolt(v, 0.18, 0.6, 1.2)
        for (let i = 0; i < 9; i++) harp(v, scale(4 + i * 1.3), 0.2 + i * 0.05, 0.28, 0.6)
    }],
    title: [0.56, 200, (v) => {
        kettle(v, 0, 1.6, 66, 0.9)
        bolt(v, 0, 0.6, 1.8)
        horns(v, ['D3', 'A3', 'D4', 'A4'], 0, 1, 0.14)
        choir(v, ['D5', 'F5', 'A5'], 0.02, 1.2, 0.12, 0.08)
        shimmer(v, 0, 0.3, 1.6)
    }],
    tier: [0.6, 300, (v, k) => {
        const n = clip(k, 0, 4)
        const chord = [['D4', 'F#4', 'A4'], ['E4', 'A4', 'C#5'], ['G4', 'B4', 'D5'], ['A4', 'D5', 'F#5'], ['D5', 'F#5', 'A5']][n]!
        horns(v, chord.slice(0, 2), 0, 0.1, 0.16)
        horns(v, chord, 0.14, 0.95 + n * 0.12, 0.16)
        choir(v, chord, 0.14, 1.1 + n * 0.12, 0.1 + n * 0.015, 0.05)
        kettle(v, 0, 0.7, 88, 0.2)
        kettle(v, 0.14, 1.2 + n * 0.12, 72, 0.7)
        bolt(v, 0.14, 0.35 + n * 0.12, 1.4)
        shimmer(v, 0.14, 0.24 + n * 0.04, 1.2)
        for (let i = 0; i < 7 + n * 2; i++) harp(v, hz(chord[i % 3]!) * 2 ** Math.floor(i / 3), 0.18 + i * 0.045, 0.2, 0.6)
    }],
    finish: [0.6, 500, (v, k) => {
        const n = clip(k, 0, 4)
        for (const [i, chord] of [['G4', 'B4', 'D5'], ['A4', 'C#5', 'E5'], ['A4', 'D5', 'F#5']].entries()) {
            horns(v, chord, i * 0.17, 0.15, 0.15)
            kettle(v, i * 0.17, 0.8, 82, 0.2)
        }
        horns(v, ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'], 0.54, 1.7 + n * 0.12, 0.12)
        choir(v, ['D4', 'A4', 'D5', 'F#5'], 0.54, 1.9, 0.13, 0.05)
        kettle(v, 0.54, 1.7, 64, 1)
        shimmer(v, 0.54, 0.42, 2)
        for (let i = 0; i < 14 + n * 4; i++) chime(v, scale(5 + Math.random() * 11), 0.6 + i * 0.05, 0.13, 0.6)
    }],
    hoot: [0.75, 300, (v) => {
        for (const [at, freq, dur, gain] of [[0, 330, 0.16, 0.7], [0.24, 345, 0.1, 0.55], [0.38, 330, 0.46, 0.9]] as const) {
            v.tone({ freq: freq * 0.92, to: freq, glide: 0.05, at, attack: 0.04, hold: dur * 0.5, dur: dur * 0.6, gain, wobble: { rate: 6, depth: 4 } })
            v.tone({ freq: freq * 2, at, attack: 0.05, hold: dur * 0.4, dur: dur * 0.5, gain: gain * 0.12 })
            v.noise({ filter: 'bandpass', freq: freq * 2, q: 3, at, attack: 0.04, hold: dur * 0.4, dur: dur * 0.5, gain: gain * 0.3 })
        }
    }]
}

// --- music ----------------------------------------------------------------------------------------

export type AgTrack = 'temple' | 'storm' | 'super'

const row = (text: string) => text.trim().split(/\s+/)
interface Note { freq: number, steps: number }
/** One entry per step: '.' rests, '-' holds the note before it. */
function line(text: string): (Note | null)[] {
    const steps = row(text)
    return steps.map((name, i) => {
        if (name === '.' || name === '-') return null
        let held = 1
        while (steps[i + held] === '-') held++
        return { freq: hz(name), steps: held }
    })
}

/** Eight bars of eighths in D lydian: bass, harp figure (chord tones), choir. */
const TEMPLE = {
    bars: [
        { bass: 'D2', arp: ['D3', 'A3', 'E4', 'F#4', 'A4', 'E4', 'F#4', 'A3'], pad: ['A3', 'D4', 'F#4'] },
        { bass: 'E2', arp: ['E3', 'B3', 'E4', 'G#4', 'B4', 'G#4', 'E4', 'B3'], pad: ['B3', 'E4', 'G#4'] },
        { bass: 'B1', arp: ['B2', 'F#3', 'D4', 'E4', 'F#4', 'E4', 'D4', 'F#3'], pad: ['B3', 'D4', 'F#4'] },
        { bass: 'G2', arp: ['G2', 'D3', 'B3', 'D4', 'F#4', 'D4', 'B3', 'D3'], pad: ['B3', 'D4', 'G4'] },
        { bass: 'D2', arp: ['D3', 'A3', 'E4', 'F#4', 'B4', 'A4', 'F#4', 'A3'], pad: ['A3', 'D4', 'F#4'] },
        { bass: 'E2', arp: ['E3', 'B3', 'E4', 'G#4', 'B4', 'D5', 'B4', 'G#4'], pad: ['B3', 'E4', 'G#4'] },
        { bass: 'G2', arp: ['G2', 'D3', 'B3', 'D4', 'A4', 'G4', 'D4', 'B3'], pad: ['B3', 'D4', 'G4'] },
        { bass: 'A2', arp: ['A2', 'E3', 'A3', 'D4', 'E4', 'C#4', 'A3', 'E3'], pad: ['A3', 'C#4', 'E4'] }
    ],
    flute: line(`
        . . . . . . . .   . . . . . . . .   D5 - A5 - - - E5 -   D5 - - - - - . .
        . . . . F#5 - A5 -   G#5 - - - E5 - - -   D5 - A5 - - - G5 F#5   E5 - - - - - . .
        . . D5 E5 F#5 - A5 -   B5 - - - G#5 - E5 -   F#5 - - - D5 - - -   B4 - D5 - - - . .
        D5 - A5 - - - E5 -   G#5 - - - B5 - - -   A5 - G5 - F#5 - D5 -   E5 - - - - - - -`)
}

/** Sixteen bars of sixteenths in D minor. */
const STORM = {
    /** Root per bar. */
    roots: row('D2 D2 A#1 A#1 C2 C2 G1 A1  D2 D2 A#1 A#1 G1 G1 A1 A1'),
    chords: [['D4', 'F4', 'A4'], ['D4', 'F4', 'A4'], ['D4', 'F4', 'A#4'], ['D4', 'F4', 'A#4'], ['C4', 'E4', 'G4'], ['C4', 'E4', 'G4'], ['D4', 'G4', 'A#4'], ['C#4', 'E4', 'A4'],
        ['D4', 'F4', 'A4'], ['D4', 'F4', 'A4'], ['D4', 'F4', 'A#4'], ['D4', 'F4', 'A#4'], ['D4', 'G4', 'A#4'], ['D4', 'G4', 'A#4'], ['C#4', 'E4', 'A4'], ['C#4', 'E4', 'A4']],
    /** Which chord tone the strings saw at, and accents. */
    saw: [0, 0, 1, 0, 2, 0, 1, 0, 0, 0, 1, 0, 2, 1, 2, 1],
    lead: line(`
        D5 - - - A5 - - - - - - - E5 - - -   D5 - - - - - - - . . . . . . . .   F5 - - - D5 - - - A#5 - - - - - A5 -   F5 - - - - - - - . . . . . . . .
        E5 - - - C5 - - - G5 - - - - - F5 -   E5 - - - - - - - . . . . . . . .   D5 - - - A#4 - - - G5 - - - F5 - - -   E5 - - - - - - - C#5 - - - - - - -
        D5 - - - A5 - - - - - - - E5 - - -   F5 - - - D5 - - - A5 - - - - - - -   A#5 - - - A5 - - - F5 - - - D5 - - -   F5 - - - - - - - . . . . . . . .
        G5 - - - A#5 - - - D6 - - - - - C6 -   A#5 - - - A5 - - - G5 - - - F5 - - -   E5 - - - A5 - - - C#6 - - - - - - -   A5 - - - - - - - - - - - . . . .`),
    drum: row('x . . x . . x . . . x . x . . .   x . . x . . x . x . . x . x x x')
}

const LOUD: Record<AgTrack, number> = { temple: 0.9, storm: 0.92, super: 1 }

/** A look-ahead scheduler the composable starts and stops. */
export class AgBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null
    /** 0 to 1: how far the storm has built. More players, a touch faster. */
    heat = 0

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: AgTrack) {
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
            const v = new SynthVoice(this.ctx, this.out, { level: LOUD[this.track], start: this.at })
            if (this.track === 'temple') {
                this.temple(v, this.step)
                this.at += 60 / 78 / 2
            } else {
                this.storm(v, this.step, this.track === 'super')
                this.at += 60 / ((this.track === 'super' ? 138 : 130) + this.heat * 6) / 4
            }
            v.seal()
            this.step++
        }
    }

    private temple(v: SynthVoice, step: number) {
        const bar = Math.floor(step / 8) % 8
        const beat = step % 8
        const round = Math.floor(step / 64)
        const { bass, arp, pad } = TEMPLE.bars[bar]!
        const eighth = 60 / 78 / 2
        const soft = beat % 2 ? 0.75 : 1
        this.pluck(v, hz(arp[beat]!), (beat ? 0.17 : 0.24) * soft)
        if (round % 2 === 1 && beat % 2 === 0) this.pluck(v, hz(arp[(beat + 3) % 8]!) * 2, 0.07)
        if (beat === 0) {
            v.tone({ type: 'triangle', freq: hz(bass), attack: 0.03, hold: 1, dur: 1.6, gain: 0.3, fixed: true })
            v.tone({ freq: hz(bass) * 2, attack: 0.05, hold: 1, dur: 1.4, gain: 0.12, fixed: true })
            choir(v, pad, 0, 3, 0.038, 0.7)
        }
        if (beat === 4 && bar % 2 === 1) chime(v, hz(pad[2]!) * 4, eighth * v.vary(0.1), 0.035, 1.6)
        const note = TEMPLE.flute[step % 128]
        if (note && round >= 1) {
            const f = v.filter({ freq: note.freq * 3, q: 0.6 })
            const shape = { attack: 0.06, hold: note.steps * eighth * 0.7, dur: 0.25, fixed: true, wobble: { rate: 5, depth: note.freq * 0.007 } }
            v.tone({ ...shape, type: 'triangle', freq: note.freq, gain: 0.13, dest: f })
            v.noise({ filter: 'bandpass', freq: note.freq * 2, q: 5, attack: 0.05, hold: note.steps * eighth * 0.4, dur: 0.2, gain: 0.05 })
        }
        // Once a round, wind between the pillars.
        if (step % 64 === 24) v.noise({ color: 'pink', filter: 'bandpass', freq: 380, to: 900, q: 1.4, attack: 2, dur: 2.4, gain: 0.13 })
    }

    private storm(v: SynthVoice, step: number, big: boolean) {
        const i = step % 256
        const bar = Math.floor(i / 16)
        const beat = i % 16
        const round = Math.floor(step / 256)
        const heat = big ? Math.max(0.55, this.heat) : this.heat
        const sixteenth = 60 / 132 / 4
        const chord = STORM.chords[bar]!
        const root = hz(STORM.roots[bar]!)
        // Low strings drive on the eighths, high ones saw the sixteenths.
        if (beat % 2 === 0) {
            const f = v.filter({ freq: 420 + (beat % 4 ? 0 : 500) + heat * 500, to: 200, glide: 0.12, q: 1.6 })
            v.tone({ type: 'sawtooth', freq: root * 2, dur: 0.16, gain: beat % 8 === 0 ? 0.36 : 0.24, dest: f, fixed: true })
            v.tone({ freq: root * 2, dur: 0.18, gain: 0.22, fixed: true })
        }
        const accent = beat % 4 === 0
        const f = v.filter({ freq: 1500 + heat * 1500 + (accent ? 900 : 0), q: 0.9 })
        const saw = hz(chord[STORM.saw[beat]!]!)
        v.tone({ type: 'sawtooth', freq: saw, attack: 0.006, dur: 0.1, gain: accent ? 0.13 : 0.075, dest: f, fixed: true })
        v.tone({ type: 'sawtooth', freq: saw, detune: 9, attack: 0.006, dur: 0.1, gain: accent ? 0.1 : 0.055, dest: f, fixed: true })
        // Taikos.
        const hit = STORM.drum[i % 32] === 'x'
        if (hit) kettle(v, 0, (beat === 0 ? 0.62 : 0.34) + heat * 0.1, beat === 0 ? 62 : 84, 0.3)
        if (beat === 4 || beat === 12) v.noise({ filter: 'bandpass', freq: 1900, q: 0.7, dur: 0.1, gain: 0.16 + heat * 0.1 })
        if (heat > 0.3 && beat % 2 === 1) v.noise({ filter: 'highpass', freq: 7400, dur: 0.024, gain: 0.05 + heat * 0.03 })
        if (beat === 0 && bar % 2 === 0) choir(v, chord, 0, 3.4, 0.03 + heat * 0.016, 0.3)
        if (beat === 0 && bar % 8 === 0) shimmer(v, 0, 0.13, 1.4)
        // Horns carry the call; the first round they wait.
        const note = STORM.lead[i]
        if (note && (big || round % 2 === 1 || heat > 0.5)) {
            const out = v.filter({ freq: 600, to: 2200 + heat * 1200, glide: 0.1, q: 0.8 })
            const shape = { type: 'sawtooth', attack: 0.03, hold: note.steps * sixteenth * 0.65, dur: 0.16, fixed: true, dest: out } as const
            for (const [ratio, detune, gain] of [[1, -6, 0.1], [1, 7, 0.09], [0.5, 0, 0.09]] as const) v.tone({ ...shape, freq: note.freq * ratio, detune, gain: big ? gain * 1.15 : gain })
        }
    }

    private pluck(v: SynthVoice, freq: number, gain: number) {
        harp(v, freq, 0, gain, 1.5)
    }
}

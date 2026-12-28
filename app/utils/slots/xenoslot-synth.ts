// Xeno Slot's sound, all synthesised on the shared SynthVoice: a theremin, a ray gun, wet goo, a barn, and cows. Two bands: a
// creepy little lounge act for the farm and a surf band in a hurry under the mothership. Played by composables/xenoslot-sound.ts.
import { SynthVoice, synthWarmUp } from './synth-voice'

const NOTES: Record<string, number> = { 'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11 }
/** 'D4' → Hz. */
const hz = (name: string) => 440 * 2 ** ((NOTES[name.slice(0, -1)]! + (Number(name.at(-1)) + 1) * 12 - 69) / 12)

export type XenoSound
    = 'click' | 'bet' | 'broke' | 'spin' | 'stop' | 'wild' | 'bonus' | 'riser' | 'zap' | 'win' | 'winBig' | 'line' | 'moo' | 'search' | 'land' | 'shine'
        | 'drum' | 'fizz' | 'burst' | 'grow' | 'circle' | 'lift' | 'aboard' | 'haul' | 'fly' | 'beam' | 'alarm' | 'doors' | 'slam' | 'arrive'
        | 'launch' | 'whistle' | 'title' | 'tier' | 'tick' | 'finish' | 'cricket' | 'chuckle'

type Recipe = (v: SynthVoice, k: number) => void

/** A minor with the odd raised seventh: how a flying saucer sounds. */
const SCALE = ['A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G#4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5', 'B5', 'C6', 'D6', 'E6']
const step = (i: number) => hz(SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.round(i)))]!)

/** The hand never quite holds still. */
function theremin(v: SynthVoice, from: number, to: number, at: number, dur: number, gain: number, glide = 0.12) {
    const shape = { at, attack: Math.min(0.09, dur * 0.3), hold: dur * 0.5, dur: dur * 0.5, glide, fixed: true, wobble: { rate: 6.1, depth: to * 0.016 } }
    v.tone({ ...shape, freq: from, to, gain })
    v.tone({ ...shape, type: 'triangle', freq: from * 2, to: to * 2, gain: gain * 0.16 })
}

function bell(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.4) {
    v.tone({ freq, at, dur, gain, fixed: true })
    v.tone({ freq: freq * 2.76, at, dur: dur * 0.4, gain: gain * 0.3, fixed: true })
    v.tone({ freq: freq * 5.4, at, dur: dur * 0.16, gain: gain * 0.16, fixed: true })
}

function cluck(v: SynthVoice, freq: number, at: number, gain: number) {
    // A cowbell: two squares that do not get along.
    const f = v.filter({ type: 'bandpass', freq: freq * 1.6, q: 2, at })
    v.tone({ type: 'square', freq, at, dur: 0.16, gain, dest: f, fixed: true })
    v.tone({ type: 'square', freq: freq * 1.48, at, dur: 0.22, gain: gain * 0.8, dest: f, fixed: true })
}

/** `size` 1 is an ordinary cow. */
function moo(v: SynthVoice, at: number, size: number, gain: number, dur = 0.72) {
    const low = 132 / size
    const mouth = v.filter({ type: 'bandpass', freq: 330 / size ** 0.5, to: 760 / size ** 0.5, at, glide: dur * 0.45, q: 1.5 })
    const nose = v.filter({ freq: 420, to: 1500, at, glide: dur * 0.4, q: 0.7 })
    const shape = { at, attack: 0.09, hold: dur * 0.45, dur: dur * 0.5, glide: dur, wobble: { rate: 5.2, depth: low * 0.02 } }
    v.tone({ ...shape, type: 'sawtooth', freq: low * 1.16, to: low * 0.86, gain: gain * 1.5, dest: mouth })
    v.tone({ ...shape, type: 'sawtooth', freq: low * 1.17, to: low * 0.85, detune: 11, gain: gain * 0.35, dest: nose })
    v.tone({ ...shape, freq: low * 1.16, to: low * 0.86, gain: gain * 0.7 })
}

function goo(v: SynthVoice, freq: number, at: number, gain: number) {
    v.tone({ freq, to: freq * 2.6, at, dur: 0.09, gain })
    v.tone({ freq: freq * 1.5, to: freq * 0.5, at: at + 0.05, dur: 0.12, gain: gain * 0.7 })
    v.noise({ filter: 'bandpass', freq: freq * 3, to: freq, q: 4, at, dur: 0.12, gain: gain * 0.8 })
}

function brass(v: SynthVoice, notes: readonly string[], at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 700, to: 3000, at, glide: 0.08, q: 0.9 })
    for (const n of notes) {
        for (const detune of [-6, 7]) v.tone({ type: 'sawtooth', freq: hz(n), detune, at, attack: 0.018, hold: dur * 0.5, dur: dur * 0.5, gain, dest: f, fixed: true })
    }
}

function boom(v: SynthVoice, at: number, gain: number, dur = 0.7) {
    v.tone({ freq: 120, to: 27, at, dur, gain, drive: 4 })
    v.noise({ freq: 2600, to: 90, at, dur: dur * 0.6, gain: gain * 0.8, drive: 3 })
}

/** Level, cooldown (ms), recipe. `k` is the caller's hint: reel, count, size. */
export const XENO_SOUNDS: Record<XenoSound, [number, number, Recipe]> = {
    click: [0.2, 30, (v) => {
        v.tone({ freq: 900, to: 420, dur: 0.04, gain: 0.8 })
        v.noise({ filter: 'highpass', freq: 3000, dur: 0.015, gain: 0.4 })
    }],
    bet: [0.24, 30, (v, k) => v.tone({ freq: k ? 420 : 640, to: k ? 760 : 380, dur: 0.1, gain: 0.7, type: 'triangle' })],
    broke: [0.4, 300, v => theremin(v, 520, 190, 0, 0.6, 0.7, 0.55)],
    spin: [0.34, 100, (v) => {
        v.noise({ filter: 'bandpass', freq: 380, to: 1900, q: 1.1, attack: 0.06, dur: 0.22, gain: 0.55 })
        v.tone({ type: 'triangle', freq: 140, to: 460, attack: 0.01, dur: 0.18, gain: 0.55 })
        v.tone({ freq: 720, to: 1500, at: 0.03, dur: 0.14, gain: 0.18, wobble: { rate: 24, depth: 120 } })
    }],
    // A crate of vegetables on a barn floor.
    stop: [0.46, 20, (v, k) => {
        v.tone({ freq: 168 - k * 9, to: 58, dur: 0.14, gain: 1 })
        v.noise({ freq: 1300, to: 240, dur: 0.06, gain: 0.6 })
        v.noise({ filter: 'bandpass', freq: 520 + k * 50, q: 3, at: 0.012, dur: 0.06, gain: 0.5 })
    }],
    wild: [0.34, 90, (v, k) => {
        theremin(v, step(7 + k), step(11 + k), 0, 0.32, 0.6, 0.1)
        bell(v, step(14 + k), 0.08, 0.3, 0.3)
    }],
    bonus: [0.5, 60, (v, k) => {
        cluck(v, 560 + k * 90, 0, 0.8)
        cluck(v, 560 + k * 90, 0.12, 0.5)
        theremin(v, step(4 + k * 2), step(9 + k * 2), 0.04, 0.5, 0.5, 0.2)
    }],
    riser: [0.44, 300, (v) => {
        const f = v.filter({ freq: 300, to: 3600, glide: 0.95, q: 4 })
        v.tone({ type: 'sawtooth', freq: 82, to: 247, glide: 0.95, attack: 0.7, dur: 0.3, gain: 0.35, dest: f, tremolo: { rate: 15, depth: 0.8 } })
        theremin(v, 330, 880, 0, 1.05, 0.4, 0.95)
        for (let i = 0; i < 7; i++) v.tone({ freq: 66, to: 42, at: i * 0.15, dur: 0.1, gain: 0.5 })
    }],
    zap: [0.32, 80, (v, k) => {
        v.tone({ type: 'sawtooth', freq: 2300, to: 180, dur: 0.26 + k * 0.03, gain: 0.34, wobble: { rate: 48, depth: 260 } })
        v.noise({ filter: 'bandpass', freq: 4200, to: 700, q: 2, dur: 0.24, gain: 0.5, tremolo: { rate: 60, depth: 0.8, type: 'square' } })
    }],
    win: [0.4, 100, (v, k) => {
        const n = Math.min(6, 3 + Math.floor(k))
        for (let i = 0; i < n; i++) {
            bell(v, step(7 + k + i * 2), i * 0.075, 0.55)
            v.tone({ type: 'triangle', freq: step(k + i * 2), at: i * 0.075, dur: 0.2, gain: 0.4, fixed: true })
        }
    }],
    winBig: [0.5, 300, (v) => {
        brass(v, ['A3', 'E4', 'A4'], 0, 0.16, 0.13)
        brass(v, ['A#3', 'F4', 'A#4'], 0.18, 0.16, 0.13)
        brass(v, ['A3', 'E4', 'C5', 'E5'], 0.36, 0.62, 0.14)
        theremin(v, hz('E5'), hz('A5'), 0.36, 0.9, 0.42, 0.2)
        for (let i = 0; i < 9; i++) bell(v, step(9 + i), 0.4 + i * 0.05, 0.22, 0.3)
    }],
    line: [0.26, 100, (v, k) => bell(v, step(7 + k * 2), 0, 0.6)],
    moo: [0.62, 240, (v, k) => {
        if (k === 3) {
            // She has been changed.
            moo(v, 0, 0.8, 0.8)
            v.tone({ freq: 700, to: 300, attack: 0.05, dur: 0.8, gain: 0.3, wobble: { rate: 21, depth: 180 } })
            return
        }
        moo(v, 0, [1, 1.16, 1.3][k] ?? 1, 1)
        if (k === 2) for (let i = 0; i < 4; i++) bell(v, step(11 + i * 2), 0.1 + i * 0.06, 0.2, 0.4)
    }],
    search: [0.16, 200, (v) => {
        v.tone({ freq: 210, to: 260, attack: 0.15, hold: 0.2, dur: 0.25, gain: 0.7, wobble: { rate: 9, depth: 26 } })
        v.noise({ filter: 'bandpass', freq: 900, to: 1400, q: 5, attack: 0.2, dur: 0.35, gain: 0.35, tremolo: { rate: 17, depth: 0.8 } })
    }],
    land: [0.5, 25, (v, k) => {
        v.tone({ freq: 190 - k * 6, to: 62, dur: 0.15, gain: 1 })
        v.noise({ color: 'pink', freq: 1500, to: 300, dur: 0.1, gain: 0.8 })
        cluck(v, 480 + k * 40, 0.05, 0.3)
    }],
    shine: [0.36, 60, (v, k) => {
        for (let i = 0; i < 5 + k; i++) bell(v, step(10 + i), i * 0.045, 0.34, 0.45)
        if (k === 3) theremin(v, hz('E5'), hz('E6'), 0, 0.7, 0.3, 0.5)
    }],
    drum: [0.55, 60, (v) => {
        v.tone({ freq: 96, to: 50, dur: 0.34, gain: 1, drive: 2 })
        for (const f of [212, 331, 478, 690]) v.tone({ freq: f, dur: 0.4, gain: 0.24 })
        v.noise({ freq: 2400, to: 300, dur: 0.08, gain: 0.6 })
    }],
    fizz: [0.36, 100, (v) => {
        for (let i = 0; i < 9; i++) goo(v, 190 + i * 34 + Math.random() * 60, i * 0.05, 0.4)
        v.noise({ filter: 'highpass', freq: 2600, attack: 0.36, dur: 0.1, gain: 0.5 })
    }],
    burst: [0.66, 80, (v, k) => {
        boom(v, 0, 1, 0.5 + k * 0.03)
        for (let i = 0; i < 8; i++) goo(v, 130 + Math.random() * 240, 0.05 + i * 0.045, 0.6)
    }],
    grow: [0.4, 25, (v, k) => {
        v.tone({ type: 'triangle', freq: step(k), to: step(k + 5), dur: 0.26, gain: 0.8, wobble: { rate: 15, depth: 18 } })
        goo(v, 300 + k * 30, 0, 0.5)
        bell(v, step(9 + k), 0.12, 0.35, 0.25)
    }],
    circle: [0.4, 100, (v) => {
        v.noise({ filter: 'bandpass', freq: 3400, to: 900, q: 1.6, attack: 0.05, dur: 0.5, gain: 0.7, tremolo: { rate: 37, depth: 0.7, type: 'square' } })
        theremin(v, 660, 990, 0.05, 0.6, 0.35, 0.4)
        v.tone({ freq: 70, to: 110, attack: 0.1, dur: 0.5, gain: 0.7 })
    }],
    lift: [0.3, 40, (v, k) => {
        v.tone({ freq: 240 + k * 22, to: 980 + k * 50, attack: 0.02, dur: 0.5, gain: 0.5, wobble: { rate: 13, depth: 34 } })
        if (k % 3 === 0) moo(v, 0, 0.72, 0.5, 0.42)
    }],
    aboard: [0.4, 25, (v, k) => {
        v.tone({ freq: 260, to: 90, dur: 0.1, gain: 0.8 })
        bell(v, step(6 + k), 0.01, 0.6, 0.3)
        bell(v, step(8 + k), 0.06, 0.36, 0.3)
    }],
    haul: [0.55, 200, (v, k) => {
        const n = 5 + k * 3
        for (let i = 0; i < n; i++) bell(v, step(5 + i), i * 0.05, 0.42, 0.4)
        if (k) brass(v, ['A3', 'E4', 'A4'], 0, 0.14, 0.12)
        if (k) brass(v, k > 1 ? ['C4', 'E4', 'A4', 'C5'] : ['C4', 'E4', 'A4'], 0.16, 0.4 + k * 0.16, 0.13)
        if (k > 1) theremin(v, hz('A4'), hz('A5'), 0.16, 0.8, 0.45, 0.3)
        if (k > 2) boom(v, 0.16, 0.6, 0.9)
    }],
    fly: [0.34, 120, (v, k) => {
        const from = k === 2 ? 620 : 260
        v.tone({ freq: from, to: k === 2 ? 240 : 640, attack: 0.08, dur: 0.6, gain: 0.7, wobble: { rate: 11, depth: 60 } })
        v.noise({ color: 'pink', filter: 'bandpass', freq: 500, to: 1300, q: 1, attack: 0.2, dur: 0.4, gain: 0.7 })
    }],
    beam: [0.26, 100, (v, k) => {
        const dur = k || 1.4
        const f = v.filter({ freq: 500, to: 2000, glide: dur, q: 3 })
        v.tone({ type: 'sawtooth', freq: 110, to: 138, attack: 0.1, hold: dur * 0.7, dur: 0.3, gain: 0.5, dest: f, tremolo: { rate: 19, depth: 0.8 } })
        v.tone({ freq: 440, to: 660, attack: 0.1, hold: dur * 0.7, dur: 0.3, gain: 0.35, wobble: { rate: 7, depth: 30 } })
    }],
    alarm: [0.46, 400, (v) => {
        for (let i = 0; i < 3; i++) theremin(v, i % 2 ? 1040 : 520, i % 2 ? 520 : 1040, i * 0.36, 0.38, 0.6, 0.34)
        for (let i = 0; i < 8; i++) cluck(v, 600, i * 0.12, 0.45)
    }],
    doors: [0.4, 200, (v) => {
        v.noise({ color: 'pink', freq: 500, to: 1100, attack: 0.3, dur: 0.12, gain: 1.2, tremolo: { rate: 26, depth: 0.8 } })
        v.tone({ type: 'sawtooth', freq: 66, to: 92, attack: 0.2, dur: 0.24, gain: 0.3 })
    }],
    slam: [0.8, 200, (v) => {
        boom(v, 0, 1.1, 0.7)
        v.noise({ filter: 'bandpass', freq: 700, q: 2, dur: 0.09, gain: 1 })
        for (let i = 0; i < 4; i++) v.noise({ filter: 'bandpass', freq: 500 + Math.random() * 700, q: 5, at: 0.08 + i * 0.07, dur: 0.05, gain: 0.5 - i * 0.09 })
    }],
    arrive: [0.62, 500, (v) => {
        const f = v.filter({ freq: 160, to: 900, glide: 1.6, q: 2 })
        for (const n of [36.7, 55, 73.4]) v.tone({ type: 'sawtooth', freq: n, to: n * 1.02, attack: 1.1, dur: 0.9, gain: 0.4, dest: f, fixed: true, tremolo: { rate: 7, depth: 0.6 } })
        theremin(v, 220, 466, 0.2, 1.6, 0.4, 1.3)
        v.noise({ color: 'pink', freq: 300, to: 1400, attack: 1.2, dur: 0.6, gain: 0.8 })
    }],
    launch: [0.66, 300, (v) => {
        v.noise({ freq: 300, to: 4200, attack: 0.1, dur: 0.9, gain: 1, drive: 2 })
        v.tone({ freq: 60, to: 420, glide: 0.8, attack: 0.05, dur: 0.85, gain: 0.8, wobble: { rate: 14, depth: 20 } })
        for (let i = 0; i < 7; i++) v.noise({ filter: 'bandpass', freq: 400 + Math.random() * 1400, q: 4, at: i * 0.06, dur: 0.05, gain: 0.8 })
    }],
    whistle: [0.3, 300, v => v.tone({ freq: 1900, to: 300, attack: 0.03, dur: 0.52, gain: 0.8, wobble: { rate: 8, depth: 22 } })],
    title: [0.6, 400, (v) => {
        boom(v, 0, 0.9, 0.8)
        brass(v, ['A2', 'E3', 'A3'], 0.02, 0.22, 0.14)
        brass(v, ['A#2', 'F3', 'A#3', 'D4'], 0.28, 0.2, 0.14)
        brass(v, ['A2', 'E3', 'C4', 'E4', 'G#4'], 0.52, 1.1, 0.14)
        theremin(v, hz('A4'), hz('G#5'), 0.52, 1.4, 0.42, 0.35)
    }],
    tier: [0.64, 300, (v, k) => {
        boom(v, 0, 0.8 + k * 0.1, 0.6 + k * 0.15)
        const up = [['A3', 'C4', 'E4'], ['C4', 'E4', 'A4'], ['E4', 'A4', 'C5'], ['A4', 'C#5', 'E5']][Math.min(3, k)]!
        brass(v, up, 0.02, 0.5 + k * 0.2, 0.15)
        theremin(v, hz(up[0]!) * 2, hz(up[2]!) * 2, 0.02, 0.8 + k * 0.2, 0.36, 0.3)
        for (let i = 0; i < 6 + k * 3; i++) bell(v, step(8 + i), 0.08 + i * 0.045, 0.24, 0.35)
    }],
    tick: [0.24, 30, (v, k) => bell(v, step(4 + k), 0, 0.6, 0.12)],
    finish: [0.6, 300, (v, k) => {
        brass(v, ['A3', 'E4', 'A4'], 0, 0.14, 0.13)
        brass(v, ['D4', 'F4', 'A4'], 0.17, 0.14, 0.13)
        brass(v, ['E4', 'G#4', 'B4'], 0.34, 0.14, 0.13)
        brass(v, ['A3', 'E4', 'A4', 'C#5', 'E5'], 0.51, 1 + k * 0.2, 0.13)
        for (let i = 0; i < 10 + k * 3; i++) bell(v, step(6 + i % 13), 0.5 + i * 0.05, 0.24, 0.5)
    }],
    cricket: [0.12, 200, (v) => {
        for (let i = 0; i < 6; i++) v.tone({ freq: 4300, at: i * 0.045 + (i > 2 ? 0.14 : 0), dur: 0.026, gain: 0.7, fixed: true })
    }],
    chuckle: [0.4, 300, (v) => {
        for (let i = 0; i < 5; i++) {
            const f = v.filter({ type: 'bandpass', freq: 1300 - i * 90, q: 2, at: i * 0.11 })
            v.tone({ type: 'sawtooth', freq: 470 - i * 28, to: 380 - i * 28, at: i * 0.11, attack: 0.01, dur: 0.08, gain: 0.9, dest: f, wobble: { rate: 40, depth: 40 } })
        }
    }]
}

// --- the bands -----------------------------------------------------------------------------------------------------------------

export type XenoTrack = 'farm' | 'raid'

const CHORDS: Record<string, readonly string[]> = {
    'Am': ['A3', 'C4', 'E4'], 'F': ['A3', 'C4', 'F4'], 'E': ['G#3', 'B3', 'E4'], 'Dm': ['A3', 'D4', 'F4'], 'C': ['G3', 'C4', 'E4'], 'A#': ['A#3', 'D4', 'F4'], 'Bo': ['G#3', 'B3', 'F4']
}
const ROOT: Record<string, string> = { 'Am': 'A2', 'F': 'F2', 'E': 'E2', 'Dm': 'D3', 'C': 'C3', 'A#': 'A#2', 'Bo': 'B2' }

/** 'E5:6 C5:2' → by step: the note, how long, and the one before it (a theremin slides). */
function tune(text: string) {
    const out = new Map<number, { freq: number, from: number, steps: number }>()
    let at = 0
    let last = 0
    for (const word of text.trim().split(/\s+/)) {
        const [name, length] = word.split(':') as [string, string]
        if (name !== '-') {
            const freq = hz(name)
            out.set(at, { freq, from: last || freq, steps: Number(length) })
            last = freq
        } else last = 0
        at += Number(length)
    }
    return out
}

const FARM = {
    chords: 'Am Am F E Am Am Dm E F F C C Dm Bo E E'.split(' '),
    // Eighths, sixteen bars: the thing in the corn hums to itself.
    lead: tune('E5:6 C5:2 A4:8 F5:4 E5:2 C5:2 B4:6 G#4:2 A4:2 C5:2 E5:4 A5:6 G5:2 F5:3 E5:1 D5:4 E5:8 C5:2 F5:2 A5:4 G5:2 F5:2 C5:4 E5:6 G5:2 E5:8 D5:2 F5:2 A5:4 G#5:4 F5:4 E5:4 D5:2 B4:2 G#4:4 -:4')
}
const RAID = {
    chords: 'Am Am A# Am Am Am A# E Dm Dm Am Am F E Am E'.split(' '),
    // Eighths: a surf guitar running for its life.
    guitar: tune('A3:1 A3:1 C4:1 A3:1 D4:1 A3:1 D#4:1 E4:1 A3:1 A3:1 C4:1 A3:1 D4:1 C4:1 A3:1 G3:1 A#3:1 A#3:1 D4:1 A#3:1 F4:1 D4:1 A#3:1 D4:1 A3:1 A3:1 C4:1 D4:1 D#4:1 D4:1 C4:1 A3:1 '
        + 'A3:1 A3:1 C4:1 A3:1 D4:1 A3:1 D#4:1 E4:1 A3:1 A3:1 C4:1 E4:1 A4:1 G4:1 E4:1 C4:1 A#3:1 D4:1 F4:1 A#4:1 A4:1 F4:1 D4:1 A#3:1 E4:2 G#4:2 B4:2 E4:2 '
        + 'D4:1 D4:1 F4:1 D4:1 A4:1 D4:1 G#4:1 A4:1 D4:1 D4:1 F4:1 A4:1 D5:1 C5:1 A4:1 F4:1 A3:1 A3:1 C4:1 A3:1 E4:1 A3:1 D#4:1 E4:1 A3:1 C4:1 E4:1 A4:1 G4:1 E4:1 C4:1 A3:1 '
        + 'F4:1 F4:1 A4:1 F4:1 C5:1 A4:1 F4:1 A4:1 E4:1 E4:1 G#4:1 E4:1 B4:1 G#4:1 E4:1 G#4:1 A4:3 A4:1 E4:2 C4:2 E4:1 E4:1 E4:1 E4:1 G#4:1 G#4:1 B4:1 B4:1'),
    lead: tune('A4:8 E5:8 F5:6 D5:2 E5:8 A4:4 C5:4 E5:4 A5:4 A#5:6 F5:2 G#5:8 A5:6 F5:2 D5:8 E5:6 C5:2 A4:8 C5:4 F5:4 E5:4 G#5:4 A5:8 G#5:4 -:4')
}
const PACE: Record<XenoTrack, number> = { farm: 60 / 98 / 2, raid: 60 / 158 / 2 }

/** A look-ahead scheduler the composable starts and stops. */
export class XenoBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null
    /** 0 to 1: how full the ship is. More drums, the choir, a touch faster. */
    heat = 0

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: XenoTrack) {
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
            const v = new SynthVoice(this.ctx, this.out, { level: this.track === 'farm' ? 0.85 : 1, start: this.at })
            if (this.track === 'farm') {
                this.farm(v, this.step)
                // A lazy swing.
                this.at += PACE.farm * (this.step % 2 ? 0.76 : 1.24)
            } else {
                this.raid(v, this.step)
                this.at += PACE.raid / (1 + this.heat * 0.05)
            }
            v.seal()
            this.step++
        }
    }

    private bass(v: SynthVoice, freq: number, gain: number, dur: number) {
        const f = v.filter({ freq: 1000, to: 240, glide: 0.12, q: 1.1 })
        v.tone({ type: 'triangle', freq, attack: 0.005, dur, gain, dest: f, fixed: true })
        v.tone({ type: 'sawtooth', freq, attack: 0.005, dur: dur * 0.4, gain: gain * 0.2, dest: f, fixed: true })
        v.tone({ freq, attack: 0.006, dur, gain: gain * 0.55, fixed: true })
    }

    private farm(v: SynthVoice, at: number) {
        const i = at % 128
        const beat = i % 8
        const bar = Math.floor(i / 8)
        const round = Math.floor(at / 128)
        const name = FARM.chords[bar]!
        const chord = CHORDS[name]!
        const root = hz(ROOT[name]!)
        // The walk.
        if (beat === 0) this.bass(v, root, 0.42, 0.5)
        else if (beat === 2) this.bass(v, hz(chord[1]!) / 2, 0.32, 0.36)
        else if (beat === 4) this.bass(v, hz(chord[2]!) / 2, 0.36, 0.42)
        else if (beat === 6) this.bass(v, root * (bar % 2 ? 1.06 : 1.5), 0.3, 0.32)
        // Brushes, and a bongo that is a little nervous.
        if (beat % 4 === 2) v.noise({ filter: 'bandpass', freq: 3000, q: 0.7, attack: 0.01, dur: 0.12, gain: 0.1 })
        if (beat % 2 === 0 || beat % 4 === 3) v.noise({ filter: 'highpass', freq: 6500, dur: 0.03, gain: beat % 2 ? 0.04 : 0.06 })
        const bongo = [0, 0, 0, 1, 0, 2, 0, 1][beat]!
        if (bongo) v.tone({ freq: bongo > 1 ? 410 : 300, to: bongo > 1 ? 360 : 255, dur: 0.1, gain: 0.13 })
        // Vibes: the chord on the off beat, with its motor on.
        if (beat === 1 || beat === 5) chord.forEach((n, s) => v.tone({ freq: hz(n) * 2, at: s * 0.014, dur: 1, gain: 0.052, fixed: true, tremolo: { rate: 5.4, depth: 0.7 } }))
        // Two bars of only the rhythm, and every other round without the hum.
        const note = FARM.lead.get(i)
        if (note && (round % 2 === 0 ? at >= 16 : bar >= 8)) theremin(v, note.from, note.freq, 0, note.steps * PACE.farm * 1.02, 0.115, 0.13)
        else if (round % 2 === 1 && bar < 8 && beat % 2 === 0) v.tone({ freq: hz(chord[beat / 2 % 3]!) * 4, dur: 0.4, gain: 0.05, fixed: true, tremolo: { rate: 5.4, depth: 0.7 } })
    }

    private raid(v: SynthVoice, at: number) {
        const i = at % 128
        const beat = i % 8
        const bar = Math.floor(i / 8)
        const round = Math.floor(at / 128)
        const name = RAID.chords[bar]!
        const chord = CHORDS[name]!
        const heat = this.heat
        this.bass(v, hz(ROOT[name]!) * (beat % 4 === 3 ? 1.5 : 1), 0.4, 0.16)
        if (beat === 0 || beat === 4 || (beat === 5 && bar % 2)) {
            v.tone({ freq: 130, to: 44, glide: 0.09, dur: 0.17, gain: 0.62, fixed: true })
            v.noise({ freq: 2400, dur: 0.01, gain: 0.2 })
        }
        if (beat === 2 || beat === 6) {
            v.noise({ filter: 'bandpass', freq: 2200, q: 0.6, dur: 0.12, gain: 0.34 })
            v.tone({ freq: 240, to: 165, dur: 0.07, gain: 0.3 })
        }
        // Toms at the end of every fourth bar.
        if (bar % 4 === 3 && beat >= 4) v.tone({ freq: 250 - beat * 18, to: 90, dur: 0.16, gain: 0.45 })
        v.noise({ filter: 'highpass', freq: 7600, dur: beat % 2 ? 0.03 : 0.05, gain: beat % 2 ? 0.06 : 0.09 + heat * 0.04 })
        const pick = RAID.guitar.get(i)
        const sings = round % 2 === 1 || heat > 0.55
        if (pick) {
            const f = v.filter({ freq: 3400, to: 900, glide: 0.16, q: 1.4 })
            const gain = sings ? 0.11 : 0.17
            v.tone({ type: 'sawtooth', freq: pick.freq, dur: 0.2 * pick.steps, gain, dest: f, fixed: true, tremolo: { rate: 11, depth: 0.5 } })
            v.tone({ type: 'triangle', freq: pick.freq * 2, dur: 0.14 * pick.steps, gain: gain * 0.6, fixed: true })
        }
        if (beat === 3 || beat === 6) {
            const f = v.filter({ freq: 1700, q: 0.8 })
            for (const n of chord) v.tone({ type: 'square', freq: hz(n) * 2, dur: 0.1, gain: 0.034 + heat * 0.02, dest: f, fixed: true })
        }
        const note = RAID.lead.get(i)
        if (note && sings) theremin(v, note.from, note.freq, 0, note.steps * PACE.raid * 1.02, 0.13 + heat * 0.03, 0.1)
        if (heat > 0.3 && beat === 0) {
            // The choir, far up.
            const f = v.filter({ type: 'bandpass', freq: 900, q: 0.8 })
            for (const n of chord) v.tone({ type: 'sawtooth', freq: hz(n) * 2, attack: 0.2, hold: 0.7, dur: 0.6, gain: 0.05 * heat, dest: f, fixed: true, wobble: { rate: 5.5, depth: 5 } })
        }
    }
}

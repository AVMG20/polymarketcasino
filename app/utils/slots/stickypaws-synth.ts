// Sticky Paws' sound, all synthesised on the shared SynthVoice: sticky paws (a slap and a peel), coins of three metals,
// a tin torch, a toy siren and the raccoon's own chatter. Three pieces of music, all in G minor: a tiptoe swing for the
// street, heist funk for the Night Shift, and the same funk with a brass section for the Big Score. The street's four-note
// creep (D C# D A#) comes back in all of them. Played through app/composables/stickypaws-sound.ts.
import { SynthVoice, synthWarmUp } from './synth-voice'

export type PawSound
    = 'click' | 'bet' | 'broke' | 'sweep' | 'drop' | 'siren' | 'torch' | 'tease' | 'win' | 'snatch' | 'print' | 'switch' | 'open' | 'coin' | 'honey'
        | 'times' | 'sack' | 'full' | 'collect' | 'title' | 'alarm' | 'extra' | 'tier' | 'tick' | 'finish' | 'laugh' | 'sniff' | 'lamp'

type Recipe = (v: SynthVoice, k: number) => void

const SEMI: Record<string, number> = { 'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11 }
/** 'G2' → Hz. */
const hz = (name: string) => 440 * 2 ** ((SEMI[name.slice(0, -1)]! + 12 * (Number(name.at(-1)) - 4) - 9) / 12)
/** G minor pentatonic (B flat major to a happy ear), up from G4. */
const G_MINOR = ['G4', 'A#4', 'C5', 'D5', 'F5', 'G5', 'A#5', 'C6', 'D6', 'F6', 'G6', 'A#6', 'C7', 'D7', 'F7', 'G7']
const scale = (step: number) => hz(G_MINOR[Math.max(0, Math.min(G_MINOR.length - 1, Math.round(step)))]!)

/** A finger on a gut string: a round note that is gone at once. */
function pizz(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.2) {
    const f = v.filter({ freq: Math.min(6000, freq * 7), to: freq * 1.6, at, glide: 0.07, q: 1 })
    v.tone({ type: 'triangle', freq, at, dur, gain, dest: f, fixed: true })
    v.tone({ type: 'sawtooth', freq, at, dur: dur * 0.5, gain: gain * 0.22, dest: f, fixed: true })
    v.noise({ filter: 'bandpass', freq: 1500, q: 1.2, at, dur: 0.014, gain: gain * 0.5 })
}

/** The bright pluck of the wins: a string with a bell on top. */
function pluck(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.5) {
    v.tone({ type: 'sawtooth', freq, at, dur, gain: gain * 0.4, dest: v.filter({ freq: Math.min(9000, freq * 9), to: freq * 1.8, at, glide: 0.16, q: 1.4 }), fixed: true })
    v.tone({ type: 'triangle', freq, at, dur: dur * 1.1, gain: gain * 0.7, fixed: true })
    v.tone({ freq: freq * 4, at, dur: dur * 0.35, gain: gain * 0.12, fixed: true })
}

/** A coin on its edge: two partials that beat, and the metal above them. 0 bronze, 1 silver, 2 gold. */
function ring(v: SynthVoice, freq: number, metal: number, at: number, gain: number, dur = 0.4) {
    if (metal < 1) {
        v.tone({ freq, at, dur: dur * 0.5, gain, fixed: true })
        v.tone({ freq: freq * 2.42, at, dur: dur * 0.3, gain: gain * 0.4, fixed: true })
        return
    }
    v.tone({ freq, at, dur, gain: gain * 0.7, fixed: true })
    v.tone({ freq: freq * 1.007, at, dur, gain: gain * 0.4, fixed: true })
    v.tone({ freq: freq * (metal > 1 ? 2 : 2.32), at, dur: dur * 0.7, gain: gain * 0.4, fixed: true })
    v.tone({ freq: freq * (metal > 1 ? 3.01 : 4.25), at, dur: dur * 0.4, gain: gain * 0.2, fixed: true })
}

/** Sheet metal: the torch, a bin lid. */
function tin(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.14) {
    for (const [ratio, level] of [[1, 1], [1.83, 0.6], [3.17, 0.4], [5.03, 0.2]] as const) v.tone({ freq: freq * ratio, at, dur: dur / Math.sqrt(ratio), gain: gain * level })
}

function brass(v: SynthVoice, notes: readonly string[], at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 600, to: 4200, at, glide: 0.07, q: 0.9 })
    for (const n of notes) {
        // Every note is scooped up from just under the pitch.
        v.tone({ type: 'sawtooth', freq: hz(n) * 0.965, to: hz(n), glide: 0.05, at, attack: 0.014, hold: dur * 0.5, dur: dur * 0.5, gain, dest: f, fixed: true })
        v.tone({ type: 'sawtooth', freq: hz(n) * 0.975, to: hz(n), glide: 0.07, detune: -11, at, attack: 0.02, hold: dur * 0.5, dur: dur * 0.5, gain: gain * 0.7, dest: f, fixed: true })
    }
}

function drum(v: SynthVoice, at: number, gain: number, freq = 120, dur = 0.3) {
    v.tone({ freq, to: 42, at, glide: dur * 0.5, dur, gain, drive: 2 })
    v.noise({ freq: 1800, to: 240, at, dur: 0.05, gain: gain * 0.5 })
}

function cymbal(v: SynthVoice, at: number, gain: number, dur = 1.3) {
    v.noise({ filter: 'highpass', freq: 5200, at, dur, gain })
    v.noise({ filter: 'bandpass', freq: 8600, to: 6200, q: 1.6, at, dur: dur * 0.6, gain: gain * 0.7 })
}

/** Something thick lets go: a wet band of noise that jumps up. */
function squelch(v: SynthVoice, at: number, gain: number, freq = 420, dur = 0.08) {
    v.noise({ filter: 'bandpass', freq, to: freq * 4.6, q: 5, at, attack: dur * 0.6, dur: dur * 0.5, gain: gain * 2 })
    v.tone({ freq: freq * 0.7, to: freq * 2.2, at, attack: dur * 0.5, dur: dur * 0.6, gain: gain * 0.55 })
}

/** One syllable of raccoon: a buzzing throat through two formants. */
function chit(v: SynthVoice, at: number, freq: number, dur: number, gain: number, open = 1) {
    for (const [formant, level] of [[820 * open, 1], [2100 * open, 0.75]] as const) {
        const mouth = v.filter({ type: 'bandpass', freq: formant, to: formant * 0.82, at, glide: dur, q: 4 })
        v.tone({ type: 'sawtooth', freq, to: freq * 0.84, at, attack: 0.008, hold: dur * 0.4, dur: dur * 0.8, gain: gain * level, dest: mouth, tremolo: { rate: 52, depth: 0.5 } })
    }
    v.noise({ filter: 'bandpass', freq: 2700 * open, q: 1.6, at, attack: 0.006, dur: dur * 0.6, gain: gain * 0.2 })
}

/** The toy police car: up in a swoop, and a little down again. */
function whoop(v: SynthVoice, at: number, freq: number, dur: number, gain: number) {
    const f = v.filter({ freq: 2600, q: 0.8 })
    for (const [type, level] of [['triangle', 1], ['square', 0.22]] as const) {
        v.tone({ type, freq, to: freq * 2.1, at, glide: dur * 0.72, attack: 0.02, hold: dur * 0.72 - 0.02, dur: 0.04, gain: gain * level, dest: f })
        v.tone({ type, freq: freq * 2.1, to: freq * 1.35, at: at + dur * 0.72, attack: 0.012, dur: dur * 0.5, gain: gain * level, dest: f })
    }
}

/** Level, cooldown (ms), recipe. `k` is the hint the caller gives: column, count, step, metal. */
export const PAW_SOUNDS: Record<PawSound, [number, number, Recipe]> = {
    click: [0.3, 30, (v) => {
        v.tone({ freq: 520, to: 260, dur: 0.045, gain: 0.8 })
        v.noise({ filter: 'bandpass', freq: 2600, q: 1.4, dur: 0.012, gain: 0.7 })
    }],
    bet: [0.4, 30, (v, k) => {
        pizz(v, hz(k ? 'A#4' : 'D5'), 0, 0.45, 0.1)
        pizz(v, hz(k ? 'D5' : 'A#4'), 0.055, 0.6, 0.15)
    }],
    broke: [0.5, 300, (v) => {
        // Turned-out pockets: a trombone in a hat, and the one button that was in them.
        for (const [at, from, to, dur] of [[0, 233, 220, 0.17], [0.22, 208, 165, 0.34]] as const) {
            const f = v.filter({ type: 'bandpass', freq: 480, to: 1150, at, glide: dur * 0.5, q: 1.8 })
            v.tone({ type: 'sawtooth', freq: from, to, at, attack: 0.03, hold: dur * 0.4, dur: dur * 0.7, gain: 0.7, dest: f, wobble: { rate: 6.5, depth: 5 } })
        }
        for (let i = 0; i < 3; i++) v.tone({ freq: 1500, at: 0.5 + [0, 0.09, 0.14][i]!, dur: 0.05, gain: 0.22 - i * 0.06 })
    }],
    sweep: [0.75, 120, (v) => {
        // Swag and paper, all pulled out from under.
        v.noise({ color: 'pink', filter: 'bandpass', freq: 2300, to: 320, q: 0.8, attack: 0.08, hold: 0.08, dur: 0.42, gain: 1.6 })
        v.noise({ filter: 'bandpass', freq: 5200, to: 1700, q: 0.9, attack: 0.05, hold: 0.06, dur: 0.34, gain: 0.34, tremolo: { rate: 33, depth: 0.8, type: 'square' } })
        v.tone({ freq: 230, to: 82, at: 0.02, dur: 0.24, gain: 0.6 })
        for (let i = 0; i < 4; i++) v.noise({ filter: 'bandpass', freq: 1100 * v.vary(0.4), q: 2, at: 0.06 + i * 0.06, dur: 0.03, gain: 0.5 })
    }],
    drop: [0.5, 14, (v, k) => {
        // Crate, tin and sack, each column a step up.
        const p = 1 + k * 0.055
        v.tone({ freq: 190 * p, to: 84 * p, dur: 0.12, gain: 1 })
        v.noise({ color: 'pink', freq: 1300 * p, to: 300, dur: 0.07, gain: 1.1 })
        v.tone({ type: 'triangle', freq: 430 * p, to: 390 * p, at: 0.003, dur: 0.05, gain: 0.5 })
        tin(v, 1080 * p, 0.012, 0.11, 0.09)
    }],
    siren: [0.42, 60, (v, k) => {
        const n = Math.min(4, k)
        const base = 350 * 2 ** (n * 3 / 12)
        whoop(v, 0, base, 0.34, 0.75)
        if (n > 0) whoop(v, 0.25, base * 1.12, 0.32, 0.6 + n * 0.05)
        if (n > 1) whoop(v, 0.48, base * 1.26, 0.4, 0.7)
        drum(v, 0, 0.6 + n * 0.1, 130, 0.18)
        ring(v, scale(5 + n * 2), 1, 0.01, 0.2, 0.4)
    }],
    torch: [0.5, 40, (v, k) => {
        tin(v, 560 + k * 30, 0, 0.5, 0.16)
        v.tone({ freq: 210, to: 76, dur: 0.11, gain: 0.9 })
        tin(v, 720 + k * 30, 0.085, 0.2, 0.08)
        // Click: on.
        for (const at of [0.15, 0.172]) v.noise({ filter: 'bandpass', freq: 3300, q: 1.6, at, dur: 0.012, gain: 0.9 })
        v.tone({ freq: scale(5), at: 0.17, attack: 0.03, dur: 0.24, gain: 0.2, fixed: true })
        v.tone({ freq: scale(8), at: 0.17, attack: 0.05, dur: 0.3, gain: 0.13, fixed: true })
    }],
    tease: [0.55, 300, (v) => {
        const dur = 1.4
        const toes = ['D4', 'D#4', 'D4', 'F4', 'F#4', 'F4', 'G4', 'G#4', 'G4', 'A4', 'A#4', 'B4', 'C5', 'C#5']
        toes.forEach((n, i) => pizz(v, hz(n), i * dur / toes.length, 0.34 + i * 0.022, 0.13))
        v.noise({ filter: 'bandpass', freq: 1500, to: 2500, q: 0.7, attack: dur * 0.9, dur: 0.1, gain: 0.55, tremolo: { rate: 24, depth: 0.85 } })
        for (let i = 0; i < 28; i++) v.tone({ freq: 165 + (i % 2) * 12, to: 112, at: i * dur / 28, dur: 0.05, gain: 0.08 + i * 0.014 })
        v.tone({ type: 'triangle', freq: hz('D3'), to: hz('D4'), glide: dur, attack: dur * 0.85, dur: dur * 0.15, gain: 0.2, fixed: true, tremolo: { rate: 12, depth: 0.7 } })
    }],
    win: [0.54, 90, (v, k) => {
        // Every tumble starts a step higher, plucks more strings and ends on a better coin.
        const n = Math.max(0, Math.min(9, Math.floor(k)))
        const notes = 3 + Math.min(3, Math.ceil(n / 2))
        const gap = 0.062 - n * 0.0022
        for (let i = 0; i < notes; i++) {
            pluck(v, scale(n + i * 1.5), i * gap, 0.46 + i * 0.03, 0.42 + n * 0.02)
            if (n > 3) pluck(v, scale(n + i * 1.5) / 2, i * gap, 0.2, 0.3)
        }
        const end = notes * gap
        v.tone({ type: 'triangle', freq: hz(['G2', 'A#2', 'C3', 'D3', 'F3'][n % 5]!) * (n > 4 ? 2 : 1), dur: 0.28, gain: 0.55, fixed: true })
        ring(v, scale(n + notes * 1.5 + 1), n > 4 ? 2 : n > 1 ? 1 : 0, end, 0.24 + n * 0.012, 0.5 + n * 0.04)
        if (n > 2) for (let i = 0; i < n; i++) v.tone({ freq: scale(6 + n * 0.6 + (i * 3) % 7), at: end + 0.05 + i * 0.03, dur: 0.24, gain: 0.09, fixed: true })
    }],
    snatch: [0.56, 28, (v, k) => {
        const p = 1 + (k % 12) * 0.045
        v.noise({ filter: 'bandpass', freq: 700, to: 4200 * p, q: 1.6, attack: 0.05, dur: 0.045, gain: 1.1 })
        v.tone({ freq: 330 * p, to: 940 * p, glide: 0.045, at: 0.075, dur: 0.075, gain: 0.9 })
        v.noise({ filter: 'bandpass', freq: 1500 * p, q: 2, at: 0.075, dur: 0.016, gain: 0.8 })
    }],
    print: [0.55, 28, (v, k) => {
        const tier = Math.max(1, Math.min(3, k || 1))
        // Slap, then the honey lets go.
        v.noise({ freq: 2600, to: 320, dur: 0.055, gain: 1.1 })
        v.tone({ freq: 270 + tier * 25, to: 86, dur: 0.1, gain: 1 })
        squelch(v, 0.055, 0.42, 380 + tier * 70, 0.085)
        if (tier === 2) ring(v, scale(8), 1, 0.05, 0.2, 0.32)
        if (tier === 3) for (let i = 0; i < 5; i++) ring(v, scale(8 + [0, 2, 3, 5, 7][i]!), i ? 1 : 2, 0.05 + i * 0.042, 0.24 - i * 0.02, 0.45)
    }],
    switch: [0.6, 300, (v) => {
        for (const [at, gain] of [[0, 1], [0.075, 0.75]] as const) {
            v.noise({ freq: 3400, to: 500, at, dur: 0.04, gain: gain * 1.1, drive: 2 })
            v.tone({ freq: 170, to: 52, at, dur: 0.12, gain })
            tin(v, 410, at, 0.26 * gain, 0.12)
        }
        const f = v.filter({ freq: 160, to: 1500, at: 0.08, glide: 0.55, q: 2 })
        v.tone({ type: 'sawtooth', freq: 49, to: 98, at: 0.08, glide: 0.5, attack: 0.42, dur: 0.55, gain: 0.5, dest: f, fixed: true })
        v.tone({ type: 'square', freq: 98, to: 196, at: 0.08, glide: 0.5, attack: 0.42, dur: 0.5, gain: 0.1, dest: f, fixed: true })
        // The light opens.
        for (const [i, n] of ['A#4', 'D5', 'F5', 'A5', 'D6'].entries()) v.tone({ type: i ? 'sine' : 'triangle', freq: hz(n), at: 0.28 + i * 0.03, attack: 0.22, dur: 0.75, gain: 0.17, fixed: true })
        v.noise({ filter: 'highpass', freq: 6500, at: 0.25, attack: 0.28, dur: 0.5, gain: 0.07 })
    }],
    open: [0.42, 20, (v, k) => {
        const f = 380 * 2 ** (Math.max(0, Math.min(30, k)) / 15)
        v.tone({ freq: f, to: f * 1.75, glide: 0.03, dur: 0.06, gain: 0.8, fixed: true })
        v.noise({ filter: 'bandpass', freq: 3000, q: 1.3, dur: 0.014, gain: 0.5 })
    }],
    coin: [0.6, 22, (v, k) => {
        const metal = Math.max(0, Math.min(2, k))
        v.noise({ filter: 'highpass', freq: 5000, dur: 0.012, gain: 0.35 })
        if (metal === 0) {
            ring(v, scale(8), 0, 0, 0.6, 0.34)
            ring(v, scale(8) * 1.06, 0, 0.07, 0.25, 0.24)
        } else if (metal === 1) {
            ring(v, scale(9), 1, 0, 0.5, 0.36)
            ring(v, scale(11), 1, 0.06, 0.4, 0.5)
        } else {
            ring(v, scale(6), 2, 0, 0.5, 0.7)
            ring(v, scale(8), 2, 0.055, 0.45, 0.8)
            ring(v, scale(11), 2, 0.11, 0.4, 1)
            v.tone({ type: 'triangle', freq: scale(1), dur: 0.35, gain: 0.35, fixed: true })
        }
    }],
    honey: [0.6, 60, (v) => {
        // It pours, it blubs, it lands.
        const f = v.filter({ freq: 520, to: 900, glide: 0.4, q: 5 })
        v.tone({ type: 'sawtooth', freq: 118, to: 92, attack: 0.09, hold: 0.18, dur: 0.18, gain: 0.32, dest: f, wobble: { rate: 9, depth: 14 } })
        for (let i = 0; i < 6; i++) {
            const p = (330 - i * 26) * v.vary(0.12)
            v.tone({ freq: p, to: p * 1.9, glide: 0.06, at: 0.02 + i * 0.065, attack: 0.012, dur: 0.07, gain: 0.55 })
        }
        v.noise({ freq: 1500, to: 200, at: 0.44, dur: 0.13, gain: 1.1 })
        v.tone({ freq: 185, to: 62, at: 0.44, dur: 0.2, gain: 1.1 })
        squelch(v, 0.51, 0.45, 300, 0.12)
        ring(v, scale(7), 2, 0.46, 0.16, 0.6)
    }],
    times: [0.5, 40, (v, k) => {
        const size = Math.max(0, Math.min(6, Math.log2(Math.max(1, k))))
        v.noise({ freq: 3600, to: 300, dur: 0.06, gain: 1.1, drive: 2 })
        v.tone({ freq: 260, to: 66, dur: 0.17, gain: 1.1, drive: 2 })
        squelch(v, 0.03, 0.25, 420, 0.06)
        const n = 2 + Math.ceil(size / 2)
        for (let i = 0; i < n; i++) ring(v, scale(4 + size + i * 2), 2, 0.045 + i * 0.05, 0.36, 0.4 + size * 0.07)
    }],
    sack: [0.7, 100, (v, k) => {
        // The rope runs, the coins follow it in.
        v.noise({ filter: 'bandpass', freq: 700, to: 1700, q: 2.6, attack: 0.05, dur: 0.2, gain: 1.6, tremolo: { rate: 38, depth: 0.85, type: 'square' } })
        v.tone({ type: 'sawtooth', freq: 88, to: 210, attack: 0.05, dur: 0.18, gain: 0.35, dest: v.filter({ type: 'bandpass', freq: 640, q: 2 }) })
        for (let i = 0; i < 13; i++) ring(v, scale(3 + k + i * 0.7) * v.vary(0.012), i % 3, 0.16 + i * 0.038, 0.3, 0.2)
        v.noise({ color: 'pink', freq: 900, at: 0.18, attack: 0.3, dur: 0.24, gain: 0.7 })
    }],
    full: [0.6, 100, (v, k) => {
        const size = Math.max(0, Math.min(3, k))
        v.tone({ freq: 150 - size * 10, to: 40, dur: 0.32 + size * 0.06, gain: 0.95 + size * 0.12, drive: 2 })
        v.noise({ color: 'pink', freq: 1200, to: 180, dur: 0.18, gain: 1.3 + size * 0.1 })
        for (let i = 0; i < 5 + size * 2; i++) ring(v, scale(7 + Math.random() * 7), i % 3, 0.03 + i * 0.024, 0.16, 0.2)
        const chime = ['A#4', 'D5', 'F5', 'A#5', 'D6', 'F6', 'A#6']
        for (let i = 0; i < 4 + size; i++) ring(v, hz(chime[i]!), 2, 0.12 + i * 0.055, 0.3, 0.7 + size * 0.15)
        if (size > 1) brass(v, ['A#3', 'F4', 'A#4', 'D5'], 0.12, 0.45 + size * 0.15, 0.1)
        if (size > 2) cymbal(v, 0.12, 0.22)
    }],
    collect: [0.36, 24, (v, k) => {
        const f = scale(3 + Math.min(12, k * 0.8))
        ring(v, f, 1, 0, 0.6, 0.18)
        pizz(v, f / 2, 0, 0.35, 0.1)
    }],
    title: [0.5, 200, (v) => {
        drum(v, 0, 0.9, 140, 0.16)
        brass(v, ['G3', 'D4', 'F4', 'A#4'], 0, 0.1, 0.16)
        drum(v, 0.17, 1.4, 120, 0.55)
        brass(v, ['G3', 'D4', 'G4', 'A#4', 'E5'], 0.17, 0.75, 0.16)
        brass(v, ['G2'], 0.17, 0.6, 0.2)
        cymbal(v, 0.17, 0.3, 1)
    }],
    alarm: [0.46, 500, (v) => {
        // The bell over the shop door, and the car that heard it.
        const bell = v.gain(1)
        for (const [ratio, gain] of [[1, 0.36], [1.48, 0.2], [2.09, 0.16], [2.86, 0.09]] as const) v.tone({ freq: 1175 * ratio, attack: 0.004, hold: 1.3, dur: 0.4, gain, dest: bell, fixed: true, tremolo: { rate: 15, depth: 0.85 } })
        for (let i = 0; i < 20; i++) v.noise({ filter: 'bandpass', freq: 4200, q: 1.2, at: i / 15, dur: 0.012, gain: 0.3 })
        const f = v.filter({ freq: 2200, q: 0.8 })
        for (const [at, dur] of [[0, 0.5], [0.52, 0.5], [1.04, 0.5]] as const) {
            for (const [type, level] of [['triangle', 0.7], ['square', 0.12]] as const) {
                v.tone({ type, freq: 440, to: 988, at, glide: dur * 0.5, attack: 0.03, hold: dur * 0.5 - 0.03, dur: 0.04, gain: level, dest: f, fixed: true })
                v.tone({ type, freq: 988, to: 466, at: at + dur * 0.5, glide: dur * 0.5, attack: 0.012, hold: dur * 0.36, dur: dur * 0.2, gain: level, dest: f, fixed: true })
            }
            drum(v, at, 1, 130, 0.24)
        }
    }],
    extra: [0.55, 200, (v) => {
        brass(v, ['A#4', 'D5'], 0, 0.13, 0.22)
        brass(v, ['D5', 'F5', 'A#5'], 0.17, 0.6, 0.2)
        drum(v, 0.17, 0.7, 130, 0.24)
        for (let i = 0; i < 6; i++) ring(v, scale(6 + i * 1.4), 2, 0.22 + i * 0.05, 0.16, 0.5)
    }],
    tier: [0.58, 300, (v, k) => {
        const n = Math.max(0, Math.min(3, k))
        const chord = [['A#3', 'F4', 'A#4', 'D5'], ['D4', 'A4', 'D5', 'F#5'], ['F4', 'C5', 'F5', 'A5'], ['A#4', 'F5', 'A#5', 'D6']][n]!
        brass(v, chord.slice(0, 2), 0, 0.09, 0.15)
        brass(v, chord.slice(0, 3), 0.12, 0.09, 0.15)
        brass(v, chord, 0.24, 0.8 + n * 0.1, 0.15)
        drum(v, 0, 0.6, 130, 0.12)
        drum(v, 0.12, 0.6, 130, 0.12)
        drum(v, 0.24, 1 + n * 0.12, 125, 0.5)
        v.tone({ type: 'triangle', freq: hz(chord[0]!) / 2, at: 0.24, hold: 0.3, dur: 0.5, gain: 0.3 + n * 0.03, fixed: true })
        cymbal(v, 0.24, 0.24 + n * 0.05, 1 + n * 0.15)
        for (let i = 0; i < 6 + n * 2; i++) ring(v, hz(chord[i % 4]!) * (i > 3 ? 4 : 2), 2, 0.3 + i * 0.05, 0.13, 0.4)
    }],
    tick: [0.3, 28, (v, k) => {
        const f = scale(2 + k * 0.85)
        v.tone({ type: 'triangle', freq: f, dur: 0.07, gain: 0.7, fixed: true })
        v.tone({ freq: f * 2.42, dur: 0.05, gain: 0.35, fixed: true })
    }],
    finish: [0.56, 500, (v, k) => {
        const n = Math.max(0, Math.min(4, k))
        // Three steps on the stairs and out of the door.
        for (const [i, chord] of [['D#4', 'G4', 'A#4'], ['F4', 'A4', 'C5'], ['F4', 'A4', 'D#5']].entries()) {
            brass(v, chord, i * 0.15, 0.1, 0.16)
            drum(v, i * 0.15, 0.7, 130, 0.13)
        }
        brass(v, ['A#3', 'F4', 'A#4', 'D5', 'G5'], 0.47, 1.3 + n * 0.12, 0.15)
        brass(v, ['A#2'], 0.47, 1.1, 0.18)
        drum(v, 0.47, 1.5, 125, 0.7)
        cymbal(v, 0.47, 0.42, 1.7)
        for (let i = 0; i < 12 + n * 4; i++) ring(v, scale(5 + Math.random() * 10), i % 3, 0.52 + i * 0.05, 0.17, 0.35)
    }],
    laugh: [1.3, 300, (v, k) => {
        const p = 1 + (k % 3) * 0.08
        for (let i = 0; i < 6; i++) chit(v, i * 0.098 + (i > 3 ? 0.03 : 0), (i % 2 ? 390 : 440) * p * (1 - i * 0.022), 0.075, 0.95 - i * 0.09, i % 2 ? 0.88 : 1.06)
        chit(v, 0.66, 330 * p, 0.14, 0.45, 0.8)
    }],
    sniff: [0.85, 200, (v) => {
        for (const [at, p] of [[0, 1], [0.17, 1.15]] as const) {
            v.noise({ filter: 'bandpass', freq: 1500 * p, to: 2800 * p, q: 2, at, attack: 0.055, dur: 0.05, gain: 1.1 })
            v.noise({ filter: 'bandpass', freq: 640 * p, to: 900 * p, q: 5, at, attack: 0.05, dur: 0.05, gain: 0.8 })
        }
    }],
    lamp: [0.26, 200, (v) => {
        // A tube that can't make up its mind.
        const f = v.filter({ type: 'bandpass', freq: 1700, q: 0.7 })
        for (const [at, dur] of [[0, 0.05], [0.11, 0.03], [0.17, 0.12], [0.38, 0.04], [0.45, 0.34]] as const) {
            v.tone({ type: 'sawtooth', freq: 100, at, attack: 0.004, hold: dur * 0.7, dur: dur * 0.4, gain: 0.7, dest: f, fixed: true })
            v.noise({ filter: 'highpass', freq: 4200, at, dur: 0.02, gain: 0.5 })
            tin(v, 2300, at, 0.12, 0.04)
        }
    }]
}

// --- music ----------------------------------------------------------------------------------------

export type PawTrack = 'street' | 'night' | 'score'

interface Note { freq: number, steps: number }

const row = (text: string) => text.trim().split(/\s+/)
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

const CHORDS: Record<string, string[]> = {
    Gm6: ['A#3', 'D4', 'E4'], Gm7: ['A#3', 'D4', 'F4'], G7: ['B3', 'F4', 'G#4'], Eb7: ['G3', 'C#4', 'F4'], D7: ['F#3', 'C4', 'D#4'],
    Cm7: ['A#3', 'D#4', 'G4'], F7: ['A3', 'D#4', 'G4'], Bb: ['A3', 'D4', 'F4'], Eb: ['G3', 'D4', 'F4'], Am: ['G3', 'C4', 'D#4'],
    // The funk plays them wider.
    Gm9: ['F3', 'A#3', 'D4', 'A4'], C13: ['E3', 'A#3', 'D4', 'A4'], Eb9: ['G3', 'C#4', 'F4', 'A#4'], D79: ['F#3', 'C4', 'F4', 'A4']
}

/** Sixteen bars of swung eighths. */
const STREET = {
    bass: line(`
        G2 . A#2 . D3 . C#3 .   C3 . A#2 . A2 . F#2 .   G2 . F#2 . F2 . E2 .    D#2 . G2 . D2 . F#2 .
        G2 . A#2 . D3 . F3 .    E3 . D#3 . D3 . B2 .    C3 . D#3 . G3 . D#3 .   D3 . C3 . A2 . F#2 .
        C3 . D#3 . G3 . F#3 .   F3 . D#3 . C3 . A2 .    A#2 . D3 . F3 . E3 .    D#3 . A#2 . G2 . D#2 .
        A2 . C3 . D#3 . A2 .    D3 . C3 . A2 . F#2 .    G2 . F2 . D#2 . G2 .    A2 . D#2 . D2 . F#2 .`),
    /** Two to a bar. */
    chords: row('Gm6 Gm6 Gm6 D7  Gm6 Gm7 Eb7 D7  Gm6 Gm7 Gm6 G7  Cm7 Cm7 D7 D7  Cm7 Cm7 F7 F7  Bb Bb Eb Eb  Am Am D7 D7  Gm6 Eb7 Am D7'),
    clarinet: line(`
        . . D5 C#5 D5 . A#4 .   G4 - - - . . . .        . . D5 C#5 D5 . E5 .    C#5 - - . C5 - A4 .
        A#4 . . G4 A#4 . D5 .   F5 - E5 - D5 . B4 .     D#5 - - - . D5 C5 .     A4 - - . F#4 - - -
        . . G5 F#5 G5 . D#5 .   C5 - - - . . A4 C5      . . F5 E5 F5 . D5 .     A#4 - - - . . . .
        . D#5 D5 C5 . A4 . .    F#4 . A4 . C5 - D#5 .   D5 - A#4 . G4 - - -     . . . . . . . .`),
    trumpet: line(`
        . . . . . G4 A#4 C5     C#5 - C5 A#4 . G4 . .   . . . . . G4 A#4 C5     C#5 - - . D5 - C5 .
        . . . . D5 F5 G5 .      . F5 D5 . F5 - - -      D#5 . . C5 . . G4 .     A4 C5 D#5 - - - D5 .
        . . . . . . . .         . A5 G5 . D#5 . C5 .    D5 - - - . . . .        . G5 F5 . D5 . A#4 .
        C5 - - - . . . .        . . D5 D#5 . C5 A4 F#4  G4 - - - . . . .        . . . . . . . .`)
}

/** Sixteen bars of straight sixteenths, shared by the Night Shift and the Big Score. */
const HEIST = {
    bass: line(`
        G2 . . G2 . . F2 G2 . . D2 . F2 . F#2 .     C3 . . C3 . . A#2 C3 . . G2 . E2 . F2 F#2
        G2 . . G2 . . F2 G2 . . D2 . F2 . F#2 .     C3 . . C3 . E3 . D3 C3 . A#2 . G2 . F2 F#2
        G2 . . G2 . . F2 G2 . . D2 . F2 . F#2 .     C3 . . C3 . . A#2 C3 . . G2 . E2 . F2 F#2
        G2 . . G2 . . F2 G2 . . A#2 . C3 . C#3 D3   C3 . . C3 . E3 . D3 C3 . A#2 . G2 . F2 E2
        D#2 . . D#2 . . A#2 . C#3 . . A#2 . . F2 .  D#2 . . D#2 . . A#2 . C#3 . D#3 . C#3 . A#2 .
        D2 . . D2 . . A2 . C3 . . A2 . . F#2 .      D2 . . D2 . . A2 . C3 . D3 . C3 . A2 F#2
        G2 . . G2 . . F2 G2 . . D2 . F2 . F#2 .     C3 . . C3 . . A#2 C3 . . G2 . E2 . F2 F#2
        G2 . . G2 . . F2 G2 . . D2 . F2 . F#2 .     D2 . . . D2 . . . . . . . D2 E2 F2 F#2`),
    /** One to a bar. */
    chords: row('Gm9 C13 Gm9 C13  Gm9 C13 Gm9 C13  Eb9 Eb9 D79 D79  Gm9 C13 Gm9 D79'),
    lead: line(`
        . . . . . . . . . . . . . . . .             . . . . . . . . . . . . . . . .
        . . D5 C#5 D5 . . A#4 . . G4 - - . . .      . . . . . . . . . . . . . . . .
        . . D5 C#5 D5 . . F5 . . E5 - - . C5 .      . . . . . . . . . . . . . . . .
        . . D5 C#5 D5 . . A#4 . . G4 . A#4 . C5 .   D5 - - - - - . . . . . . . . . .
        F5 - - - . . D#5 . C#5 . . A#4 . . . .      . . . . . . A#4 . C#5 . D#5 . F5 . . .
        F#5 - - - . . F5 . D5 . . C5 . . . .        . . . . . . A4 . C5 . D5 . F5 . F#5 .
        G5 - - - - - . . . . . . . . . .            . . . . . . . . . . . . . . . .
        . . D5 C#5 D5 . . A#4 . . G4 . A#4 . C5 .   D5 . . . D5 . . . . . . . . . . .`),
    brass: line(`
        G4 . . G4 . . A#4 . C5 . A#4 . G4 . . .     . . . . A#4 . C5 . C#5 - C5 . A#4 . G4 .
        G4 . . G4 . . A#4 . C5 . C#5 . D5 - - -     - - . . . . F5 . E5 . D5 . C5 . A#4 .
        G4 . . G4 . . A#4 . C5 . A#4 . G4 . . .     . . . . D5 . F5 . G5 - F5 . D5 . C5 .
        D5 . . D5 . . F5 . D5 . C5 . A#4 . G4 .     A4 - - - - - . . C5 . D5 . F5 . F#5 .
        G5 - - - F5 . D#5 . . . C#5 . D#5 . F5 .    G5 - - - - - . . A#4 . C#5 . D#5 . F5 .
        F#5 - - - F5 . D5 . . . C5 . D5 . F5 .      A5 - - - F#5 - - - D5 - - - C5 . A4 .
        . . D5 C#5 D5 . . A#4 . . G4 . . . . .      . . D5 C#5 D5 . . F5 . . E5 . C5 . . .
        . . D5 C#5 D5 . . A#4 . . G4 . A#4 . C5 .   D5 . . . D5 . . . . . . . . . . .`),
    /** x opens the pedal, g is only the pick. */
    wah: row('x . g x . g x . g . x g . x . g   . g x . x . g x . g . x . g x g'),
    keys: row('. . . x . . . . . . x . . . . .   . . . x . . . . . . . . x . . .'),
    kick: row('x . . x . . . . . . x . . . . .   x . . x . . . x . . x . . . . .'),
    snare: row('. . . . X . . g . g . . X . . .   . . . . X . . g . g . . X . . g')
}

/** The street stays behind the reels, the Big Score comes forward. */
const LOUD: Record<PawTrack, number> = { street: 0.8, night: 1, score: 1.1 }

/** A look-ahead scheduler the composable starts and stops. */
export class PawBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null
    /** 0 to 1: how close the bonus is to a great one. More drums, more players, a touch faster. */
    heat = 0

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: PawTrack) {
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
            if (this.track === 'street') {
                this.street(v, this.step)
                this.at += 60 / 104 / 2 * (this.step % 2 ? 0.7 : 1.3)
            } else {
                this.heist(v, this.step, this.track === 'score')
                this.at += 60 / ((this.track === 'score' ? 122 : 118) + this.heat * 4) / 4
            }
            v.seal()
            this.step++
        }
    }

    private street(v: SynthVoice, step: number) {
        const i = step % 128
        const beat = i % 8
        const bar = Math.floor(i / 8)
        const chorus = Math.floor(step / 128) % 4
        const eighth = 60 / 104 / 2
        const chord = CHORDS[STREET.chords[Math.floor(i / 4)]!]!
        // The walk. A quarter each, and now and then a skipped toe.
        const bass = STREET.bass[i]
        if (bass) this.upright(v, bass.freq, 0.44, 0.85)
        else if (beat === 5 && bar % 4 === 1) this.upright(v, STREET.bass[i - 1]!.freq, 0.24, 0.16)
        // Snaps on two and four, brushes around them.
        if (beat === 2 || beat === 6) {
            v.noise({ filter: 'bandpass', freq: 2100, q: 2.6, dur: 0.045, gain: 0.4 })
            v.noise({ filter: 'bandpass', freq: 3600, q: 1.5, at: 0.007, dur: 0.02, gain: 0.16 })
        }
        // The first two bars are only bass and fingers.
        if (step < 16) return
        if (beat % 4 === 0) v.noise({ filter: 'bandpass', freq: 3800, to: 5600, q: 0.6, attack: 0.14, dur: 0.24, gain: 0.05 })
        else if (beat % 2 === 0 || beat % 4 === 3) v.noise({ filter: 'highpass', freq: 5600, dur: beat % 2 ? 0.03 : 0.07, gain: beat % 2 ? 0.035 : 0.06 })
        // A muted guitar on the off side of the beat.
        const chunk = bar % 2 ? beat === 1 || beat === 4 : beat === 3 || beat === 7
        if (chunk) {
            const f = v.filter({ freq: 1500, to: 480, glide: 0.07, q: 1.2 })
            chord.forEach((n, s) => v.tone({ type: 'sawtooth', freq: hz(n), at: s * 0.007, dur: 0.12, gain: 0.125, dest: f, fixed: true }))
            v.noise({ filter: 'bandpass', freq: 1200, q: 1.4, dur: 0.018, gain: 0.07 })
        }
        // Who tells the story: nobody at first, then the clarinet, tiptoes, the trumpet in its hat, the clarinet again.
        const clarinet = chorus === 3 || (chorus === 0 && bar >= 8)
        if (clarinet || chorus === 2) {
            const note = (clarinet ? STREET.clarinet : STREET.trumpet)[i]
            if (note) this[clarinet ? 'clarinet' : 'trumpet'](v, note.freq, note.steps * eighth, clarinet ? 0.16 : 0.27)
        }
        if (chorus === 1 || (chorus === 0 && bar < 8)) {
            const toe = [-1, 0, -1, 1, -1, 2, -1, 1][beat]!
            if (toe >= 0 && bar % 2 === 1) pizz(v, hz(chord[toe]!) * 2, 0, 0.26, 0.2)
            if (chorus === 1 && bar % 4 === 2 && beat % 2 === 0) pizz(v, hz(chord[beat / 2 % 3]!) * 4, 0, 0.14, 0.18)
        }
    }

    private heist(v: SynthVoice, step: number, big: boolean) {
        const i = step % 256
        const beat = i % 16
        const bar = Math.floor(i / 16)
        const round = Math.floor(step / 256)
        const heat = big ? Math.max(0.5, this.heat) : this.heat
        const sixteenth = 60 / (big ? 122 : 118) / 4
        const chord = CHORDS[HEIST.chords[bar]!]!
        // The last bar stops dead, all but the fill.
        const stop = bar === 15 && beat > 5
        const bass = HEIST.bass[i]
        if (bass) {
            const f = v.filter({ freq: 1500 + heat * 700, to: 320, glide: 0.11, q: 2.6 })
            v.tone({ type: 'sawtooth', freq: bass.freq, attack: 0.003, dur: 0.24, gain: 0.3, dest: f, fixed: true })
            v.tone({ freq: bass.freq, attack: 0.003, dur: 0.28, gain: 0.3, fixed: true })
            // The Big Score slaps the octave under the loud ones.
            if (big && beat % 8 === 0) v.tone({ type: 'triangle', freq: bass.freq / 2, dur: 0.3, gain: 0.26, fixed: true })
        }
        if (!stop) {
            if (HEIST.kick[i % 32] === 'x') {
                v.tone({ freq: 125, to: 45, glide: 0.09, dur: 0.18, gain: 0.6, fixed: true })
                v.noise({ freq: 2400, dur: 0.01, gain: 0.2 })
            }
            const snare = HEIST.snare[i % 32]!
            if (snare === 'X') {
                v.noise({ filter: 'bandpass', freq: 2300, q: 0.6, dur: 0.12, gain: 0.34 })
                v.tone({ freq: 235, to: 165, dur: 0.07, gain: 0.3 })
            } else if (snare === 'g') v.noise({ filter: 'bandpass', freq: 2700, q: 0.8, dur: 0.035, gain: 0.07 + heat * 0.05 })
            const open = beat === 14 && bar % 2 === 1
            const hat = beat % 4 === 2 ? 0.12 : beat % 2 === 0 ? 0.075 : big || heat > 0.25 ? 0.03 + heat * 0.035 : 0
            if (hat) v.noise({ filter: 'highpass', freq: 7600, dur: open ? 0.16 : 0.026, gain: hat })
            // Double time: the ride skips between the sixteenths.
            if (big && beat % 4 === 3) v.noise({ filter: 'highpass', freq: 8600, at: sixteenth / 2, dur: 0.02, gain: 0.05 })
        } else {
            const roll = [0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1][beat]!
            if (roll) {
                v.tone({ freq: 300 - beat * 12, to: 110, dur: 0.11, gain: 0.4 })
                v.noise({ filter: 'bandpass', freq: 1900, q: 0.8, dur: 0.05, gain: 0.16 })
            }
        }
        // Wah guitar: the foot rocks the other way on every stroke.
        const pick = HEIST.wah[i % 32]!
        if (pick !== '.' && !stop && (big || step >= 32)) {
            const up = beat % 4 < 2
            const f = v.filter({ type: 'bandpass', freq: up ? 620 : 2100, to: up ? 2300 : 700, glide: 0.09, q: 3 })
            if (pick === 'x') for (const n of chord.slice(1)) v.tone({ type: 'sawtooth', freq: hz(n) * 2, dur: 0.12, gain: 0.17, dest: f, fixed: true })
            else v.noise({ freq: 5000, dur: 0.026, gain: 0.26, dest: f })
        }
        if (HEIST.keys[i % 32] === 'x' && !stop) for (const n of chord) this.rhodes(v, hz(n), 0.1)
        // Congas once it warms up.
        if (heat > 0.35 && !stop) {
            const conga = [0, 0, 1, 0, 0, 0, 2, 2, 0, 0, 1, 0, 0, 2, 2, 0][beat]!
            if (conga) v.tone({ freq: conga > 1 ? 330 : 235, to: conga > 1 ? 290 : 190, dur: 0.1, gain: 0.2 * heat })
        }
        if (big) {
            // The section plays one round, then only punches for half of the next.
            const tune = round % 2 === 0 || bar >= 8
            const note = HEIST.brass[i]
            if (tune && note) this.section(v, note.freq, chord, note.steps * sixteenth, 0.095 + this.heat * 0.015)
            const punch = !tune && ((bar % 2 === 0 && (beat === 0 || beat === 3)) || (bar % 4 === 3 && (beat === 10 || beat === 13)))
            if (punch) for (const n of chord.slice(1)) this.section(v, hz(n) * 2, null, 0.09, 0.07)
            if (beat === 0 && bar % 8 === 0) v.noise({ filter: 'highpass', freq: 5400, dur: 1.1, gain: 0.13 })
            return
        }
        const note = HEIST.lead[i]
        // Rounds one, three, five: a trumpet in a hat. Full heat brings it back every round.
        if (note && (round % 2 === 0 || heat > 0.6)) this.trumpet(v, note.freq, note.steps * sixteenth, 0.26)
        if (heat > 0.75 && bar % 2 === 1 && (beat === 6 || beat === 7) && !stop) for (const n of chord.slice(1)) this.section(v, hz(n) * 2, null, 0.08, 0.055)
    }

    private upright(v: SynthVoice, freq: number, gain: number, dur: number) {
        const f = v.filter({ freq: 1100, to: 260, glide: 0.12, q: 1.1 })
        v.tone({ type: 'triangle', freq: freq * 1.025, to: freq, glide: 0.04, attack: 0.005, dur, gain, dest: f, fixed: true })
        v.tone({ type: 'sawtooth', freq, attack: 0.005, dur: dur * 0.5, gain: gain * 0.2, dest: f, fixed: true })
        v.tone({ freq, attack: 0.006, dur: dur * 1.1, gain: gain * 0.6, fixed: true })
        v.noise({ filter: 'bandpass', freq: 900, q: 1.5, dur: 0.016, gain: gain * 0.25 })
    }

    /** A hollow reed: odd partials, a breath, and a shake on the long notes. */
    private clarinet(v: SynthVoice, freq: number, length: number, gain: number) {
        const f = v.filter({ freq: freq * 2.4, to: freq * 4, glide: 0.09, q: 0.8 })
        const shape = { attack: 0.03, hold: Math.max(0.02, length * 0.72 - 0.03), dur: 0.12, fixed: true, wobble: { rate: 5.2, depth: length > 0.5 ? freq * 0.006 : 0.01 } }
        v.tone({ ...shape, type: 'square', freq: freq * 0.985, to: freq, glide: 0.04, gain: gain * 0.6, dest: f })
        v.tone({ ...shape, freq, gain: gain * 0.7 })
        v.noise({ filter: 'bandpass', freq: 2600, q: 0.9, attack: 0.02, dur: 0.07, gain: gain * 0.14 })
    }

    /** Harmon mute: thin, nasal and close to the ear. */
    private trumpet(v: SynthVoice, freq: number, length: number, gain: number) {
        const shape = { attack: 0.018, hold: Math.max(0.015, length * 0.7 - 0.02), dur: 0.09, fixed: true, wobble: { rate: 5.6, depth: length > 0.4 ? freq * 0.008 : 0.01 } }
        const cup = v.filter({ type: 'bandpass', freq: 1250, to: 1900, glide: 0.09, q: 1.7 })
        v.tone({ ...shape, type: 'sawtooth', freq: freq * 0.97, to: freq, glide: 0.045, gain, dest: cup })
        v.tone({ ...shape, type: 'triangle', freq, gain: gain * 0.35 })
    }

    private rhodes(v: SynthVoice, freq: number, gain: number) {
        v.tone({ freq, attack: 0.003, dur: 0.75, gain, fixed: true, tremolo: { rate: 5, depth: 0.35 } })
        v.tone({ freq: freq * 2, dur: 0.22, gain: gain * 0.3, fixed: true })
        v.tone({ freq: freq * 7, dur: 0.06, gain: gain * 0.16, fixed: true })
    }

    /** Brass: the tune on top, the nearest chord note under it, and a trombone an octave down. */
    private section(v: SynthVoice, freq: number, chord: string[] | null, length: number, gain: number) {
        const f = v.filter({ freq: 900, to: 3600 + this.heat * 1000, glide: 0.06, q: 0.9 })
        const shape = { type: 'sawtooth', attack: 0.012, hold: Math.max(0.03, length * 0.65), dur: 0.09, fixed: true, dest: f } as const
        v.tone({ ...shape, freq: freq * 0.97, to: freq, glide: 0.04, gain })
        v.tone({ ...shape, freq: freq * 0.98, to: freq, glide: 0.05, detune: 9, gain: gain * 0.6 })
        if (!chord) return
        const under = chord.flatMap(n => [hz(n), hz(n) * 2]).filter(n => n < freq / 1.18).sort((a, b) => b - a)[0]
        if (under) v.tone({ ...shape, freq: under, gain: gain * 0.7 })
        v.tone({ ...shape, freq: freq / 2, detune: -6, gain: gain * 0.7 })
    }
}

// Candy Madness' sound, all synthesised on the shared SynthVoice: glassy sweets (marimba and bells), wet pops, Gob's rubber
// belly and voice (a wah over a buzzy throat), and a toy band that turns into a sugar-high chase in the free spins. Played
// through app/composables/candymadness-sound.ts.
import { SynthVoice, synthWarmUp } from './synth-voice'

const NOTES: Record<string, number> = { 'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11 }
/** 'D4' → Hz. */
function hz(name: string): number {
    return 440 * 2 ** ((NOTES[name.slice(0, -1)]! + (Number(name.at(-1)) + 1) * 12 - 69) / 12)
}

export type CandySound
    = 'click' | 'bet' | 'broke' | 'gulp' | 'drop' | 'lolly' | 'riser' | 'aww' | 'cluster' | 'burst' | 'pop' | 'spot' | 'jar' | 'word'
        | 'shake' | 'pour' | 'slam' | 'tick' | 'win' | 'trigger' | 'whoosh' | 'rush' | 'title' | 'cookie' | 'spin' | 'burp' | 'tier' | 'end' | 'fanfare' | 'giggle' | 'hunt'

type Recipe = (v: SynthVoice, k: number) => void

/** C major pentatonic from C4 up: nothing on it can clash. */
const PENTA = ['C', 'D', 'E', 'G', 'A']
const step = (n: number) => {
    const i = Math.max(0, Math.min(24, Math.round(n)))
    return hz(`${PENTA[i % 5]}${4 + Math.floor(i / 5)}`)
}

/** A hard sweet: marimba with a glassy click on top. */
function clink(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.24) {
    v.tone({ freq, at, dur, gain, fixed: true })
    v.tone({ freq: freq * 3.98, at, dur: dur * 0.35, gain: gain * 0.35, fixed: true })
    v.tone({ freq: freq * 9.1, at, dur: 0.03, gain: gain * 0.2, fixed: true })
}

function bell(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.7) {
    v.tone({ freq, at, dur, gain, fixed: true })
    v.tone({ freq: freq * 2.01, at, dur: dur * 0.7, gain: gain * 0.4, fixed: true })
    v.tone({ freq: freq * 5.43, at, dur: dur * 0.25, gain: gain * 0.22, fixed: true })
}

/** A bubble that bursts: a quick chirp up and a wet click. */
function blop(v: SynthVoice, freq: number, at: number, gain: number) {
    v.tone({ freq, to: freq * 2.7, at, dur: 0.075, gain })
    v.noise({ filter: 'bandpass', freq: 1900, to: 700, q: 2, at: at + 0.03, dur: 0.045, gain: gain * 0.6 })
}

/** Rubber: a tone that bends down and wobbles back. */
function boing(v: SynthVoice, freq: number, at: number, gain: number, dur = 0.4) {
    v.tone({ type: 'triangle', freq: freq * 1.7, to: freq, at, dur, glide: 0.07, gain, wobble: { rate: 15, depth: freq * 0.16 } })
}

/** Gob's voice: a buzz through an opening mouth. */
function voice(v: SynthVoice, at: number, dur: number, from: number, to: number, gain: number, wah: [number, number] = [420, 1300]) {
    const mouth = v.filter({ type: 'bandpass', freq: wah[0], to: wah[1], at, glide: dur * 0.7, q: 3 })
    v.tone({ type: 'sawtooth', freq: from, to, at, attack: 0.02, dur, gain, dest: mouth, tremolo: { rate: 27, depth: 0.5 } })
    v.tone({ type: 'square', freq: from * 0.5, to: to * 0.5, at, attack: 0.02, dur, gain: gain * 0.6, dest: mouth })
}

function horns(v: SynthVoice, notes: readonly string[], at: number, dur: number, gain: number) {
    const f = v.filter({ freq: 900, to: 3800, at, glide: 0.08, q: 0.8 })
    for (const n of notes) {
        v.tone({ type: 'sawtooth', freq: hz(n), at, attack: 0.014, hold: dur * 0.4, dur: dur * 0.6, gain, dest: f, fixed: true })
        v.tone({ type: 'square', freq: hz(n), detune: 7, at, attack: 0.014, hold: dur * 0.4, dur: dur * 0.6, gain: gain * 0.5, dest: f, fixed: true })
    }
}

/** Level, cooldown (ms), recipe. `k` is the hint the caller gives: column, chain, size. */
export const CANDY_SOUNDS: Record<CandySound, [number, number, Recipe]> = {
    click: [0.22, 30, v => clink(v, 1180, 0, 0.6, 0.06)],
    bet: [0.24, 30, (v, k) => clink(v, k ? 880 : 587, 0, 0.7, 0.12)],
    broke: [0.4, 300, (v) => {
        voice(v, 0, 0.18, 210, 170, 0.8, [900, 500])
        voice(v, 0.2, 0.3, 170, 110, 0.8, [800, 350])
    }],
    gulp: [0.42, 120, (v) => {
        v.tone({ freq: 330, to: 95, dur: 0.17, gain: 0.9 })
        v.noise({ filter: 'bandpass', freq: 700, to: 260, q: 2, attack: 0.04, dur: 0.18, gain: 0.45 })
        v.tone({ freq: 120, to: 240, at: 0.15, dur: 0.07, gain: 0.7 })
    }],
    drop: [0.34, 14, (v, k) => {
        v.tone({ freq: 170 + k * 9, to: 70, dur: 0.1, gain: 0.8 })
        clink(v, step(2 + k), 0.004, 0.32, 0.12)
        clink(v, step(4 + k), 0.03, 0.18, 0.1)
    }],
    lolly: [0.5, 60, (v, k) => {
        const n = [5, 7, 9, 10, 12][Math.min(4, k)]!
        for (let i = 0; i < 3; i++) bell(v, step(n + i * 2), i * 0.07, 0.5 - i * 0.08, 0.8)
        v.tone({ freq: 140, to: 60, dur: 0.2, gain: 0.8 })
    }],
    riser: [0.4, 300, (v, k) => {
        const dur = k > 2 ? 1.05 : 0.7
        const f = v.filter({ freq: 400, to: 5200, glide: dur, q: 4 })
        v.tone({ type: 'sawtooth', freq: 131, to: 392, attack: dur * 0.7, dur: dur * 0.35, glide: dur, gain: 0.32, dest: f, tremolo: { rate: 17, depth: 0.8 } })
        for (let i = 0; i < 9; i++) clink(v, step(4 + i), i * dur / 9, 0.14 + i * 0.025, 0.1)
    }],
    aww: [0.4, 400, v => voice(v, 0, 0.5, 230, 130, 0.8, [1100, 420])],
    cluster: [0.36, 60, (v, k) => {
        const n = Math.min(12, k * 2)
        for (let i = 0; i < 3; i++) clink(v, step(3 + n + i * 2), i * 0.055, 0.6, 0.26)
        boing(v, 150 + k * 14, 0, 0.35, 0.24)
    }],
    burst: [0.44, 60, (v, k) => {
        v.tone({ freq: 120 + k * 6, to: 40, dur: 0.2 + k * 0.02, gain: 1, drive: 1 + Math.min(k, 6) * 0.4 })
        v.noise({ freq: 2600 + k * 350, to: 300, dur: 0.14 + k * 0.02, gain: 0.5 })
        if (k > 2) v.noise({ filter: 'highpass', freq: 5000, dur: 0.3, gain: 0.12 })
    }],
    pop: [0.3, 14, (v, k) => {
        blop(v, step(k % 18) * 0.75, 0, 0.8)
        clink(v, step(5 + k % 15), 0.012, 0.2, 0.08)
    }],
    spot: [0.24, 30, (v, k) => {
        bell(v, step(4 + k * 1.4), 0, 0.5, 0.4)
        bell(v, step(6 + k * 1.4), 0.05, 0.4, 0.5)
        if (k > 5) v.noise({ filter: 'highpass', freq: 7000, attack: 0.05, dur: 0.3, gain: 0.12 })
    }],
    jar: [0.16, 34, (v, k) => {
        clink(v, 1500 + (k % 9) * 130, 0, 0.6, 0.07)
        clink(v, 2300 + (k % 7) * 90, 0.02, 0.3, 0.05)
    }],
    word: [0.5, 200, (v, k) => {
        const up = Math.min(4, k)
        voice(v, 0, 0.16, 180 + up * 30, 260 + up * 45, 0.8, [500, 1700])
        voice(v, 0.17, 0.3, 280 + up * 45, 210 + up * 30, 0.8, [1500, 600])
        for (let i = 0; i < 4 + up; i++) clink(v, step(6 + up + i), 0.05 + i * 0.045, 0.3, 0.2)
    }],
    shake: [0.34, 100, (v, k) => {
        const n = 6 + Math.round(k * 7)
        for (let i = 0; i < n; i++) clink(v, 1300 + Math.random() * 1500, i * 0.036, 0.3 + i / n * 0.3, 0.05)
    }],
    pour: [0.42, 100, (v, k) => {
        v.tone({ freq: 300, to: 1100, dur: 0.07, gain: 0.8 })
        for (let i = 0; i < 6 + k * 12; i++) clink(v, step(6 + Math.random() * 12), 0.05 + i * 0.03, 0.3, 0.1)
        v.noise({ filter: 'bandpass', freq: 900, to: 3400, q: 1.2, attack: 0.12, dur: 0.2, gain: 0.4 })
    }],
    slam: [0.56, 60, (v, k) => {
        v.tone({ freq: 150, to: 36, dur: 0.3 + k * 0.4, gain: 1.1, drive: 2 + k * 3 })
        v.noise({ freq: 3200, to: 240, dur: 0.18 + k * 0.2, gain: 0.6 + k * 0.3, drive: 2 })
        for (let i = 0; i < 3; i++) bell(v, step(5 + Math.round(k * 6) + i * 2), i * 0.03, 0.4, 0.6)
    }],
    tick: [0.18, 30, (v, k) => clink(v, step(8 + (k % 10)), 0, 0.6, 0.09)],
    win: [0.36, 100, (v, k) => {
        const n = 3 + Math.round(k)
        for (let i = 0; i < n; i++) clink(v, step(4 + k + i * 2), i * 0.07, 0.6, 0.34)
        if (k > 2) horns(v, ['C4', 'E4', 'G4'], n * 0.07, 0.34, 0.1)
    }],
    trigger: [0.56, 400, (v) => {
        for (let i = 0; i < 12; i++) bell(v, step(5 + i), i * 0.055, 0.36, 0.7)
        horns(v, ['C4', 'E4', 'G4'], 0, 0.16, 0.15)
        horns(v, ['F4', 'A4', 'C5'], 0.2, 0.16, 0.15)
        horns(v, ['G4', 'B4', 'D5'], 0.4, 0.5, 0.18)
        v.tone({ freq: 130, to: 45, dur: 0.5, gain: 1, drive: 2 })
    }],
    whoosh: [0.42, 60, (v) => {
        v.noise({ filter: 'bandpass', freq: 400, to: 3400, q: 1.4, attack: 0.3, dur: 0.24, gain: 0.7 })
        v.tone({ freq: 300, to: 1400, attack: 0.3, dur: 0.24, gain: 0.25, wobble: { rate: 19, depth: 60 } })
        boing(v, 170, 0.53, 0.9, 0.35)
    }],
    rush: [0.72, 600, (v) => {
        v.tone({ freq: 170, to: 26, dur: 1.1, gain: 1.2, drive: 5 })
        v.noise({ freq: 8000, to: 200, dur: 1, gain: 0.8, drive: 3 })
        for (let i = 0; i < 22; i++) bell(v, step(i), i * 0.028, 0.22, 0.6)
        v.tone({ type: 'sawtooth', freq: 130, to: 1046, attack: 0.05, dur: 0.7, gain: 0.16, wobble: { rate: 13, depth: 40 } })
    }],
    title: [0.6, 300, (v) => {
        v.tone({ freq: 110, to: 36, dur: 0.6, gain: 1, drive: 3 })
        horns(v, ['C4', 'G4', 'C5', 'E5'], 0.02, 0.24, 0.15)
        horns(v, ['A#3', 'F4', 'A#4', 'D5'], 0.3, 0.16, 0.15)
        horns(v, ['C4', 'G4', 'C5', 'G5'], 0.5, 0.9, 0.17)
    }],
    cookie: [0.4, 200, (v) => {
        boing(v, 220, 0, 0.7, 0.5)
        for (let i = 0; i < 5; i++) clink(v, step(6 + i * 2), 0.1 + i * 0.05, 0.4, 0.3)
    }],
    spin: [0.3, 100, (v, k) => {
        v.noise({ filter: 'bandpass', freq: 500, to: 2600, q: 1.2, attack: 0.08, dur: 0.2, gain: 0.5 })
        clink(v, step(3 + k), 0, 0.6, 0.2)
        clink(v, step(5 + k), 0.07, 0.6, 0.2)
    }],
    burp: [0.7, 500, (v) => {
        const mouth = v.filter({ type: 'bandpass', freq: 380, to: 620, glide: 0.4, q: 2.2 })
        v.tone({ type: 'sawtooth', freq: 96, to: 66, attack: 0.03, dur: 0.75, gain: 1, dest: mouth, tremolo: { rate: 34, depth: 0.9 }, wobble: { rate: 21, depth: 12 } })
        v.noise({ color: 'pink', filter: 'bandpass', freq: 500, q: 1.5, attack: 0.04, dur: 0.6, gain: 0.5, tremolo: { rate: 34, depth: 0.9 } })
        blop(v, 500, 0.74, 0.4)
    }],
    tier: [0.6, 300, (v, k) => {
        v.tone({ freq: 140, to: 38, dur: 0.55, gain: 1, drive: 3 })
        const chords = [['C4', 'E4', 'G4', 'C5'], ['D4', 'F#4', 'A4', 'D5'], ['E4', 'G#4', 'B4', 'E5'], ['G4', 'B4', 'D5', 'G5']]
        horns(v, chords[Math.min(3, k)]!, 0, 0.8, 0.15)
        for (let i = 0; i < 12; i++) bell(v, step(6 + k * 2 + i * 0.8), 0.06 + i * 0.04, 0.24, 0.5)
        voice(v, 0.1, 0.4, 240 + k * 40, 340 + k * 60, 0.5, [600, 2000])
    }],
    end: [0.44, 300, (v) => {
        horns(v, ['C4', 'E4', 'G4'], 0, 0.14, 0.14)
        horns(v, ['F4', 'A4', 'C5'], 0.17, 0.14, 0.14)
        horns(v, ['G4', 'C5', 'E5'], 0.34, 0.8, 0.16)
        for (let i = 0; i < 6; i++) bell(v, step(8 + i), 0.36 + i * 0.06, 0.3, 0.6)
    }],
    fanfare: [0.52, 300, (v) => {
        horns(v, ['C4', 'E4', 'G4'], 0, 0.12, 0.15)
        horns(v, ['C4', 'E4', 'G4'], 0.14, 0.1, 0.15)
        horns(v, ['F4', 'A4', 'C5'], 0.28, 0.2, 0.15)
        horns(v, ['D4', 'G4', 'B4'], 0.52, 0.2, 0.15)
        horns(v, ['E4', 'G4', 'C5', 'E5'], 0.76, 1.1, 0.17)
        for (let i = 0; i < 16; i++) bell(v, step(5 + i), 0.76 + i * 0.045, 0.22, 0.7)
    }],
    giggle: [0.6, 250, (v) => {
        for (let i = 0; i < 5; i++) voice(v, i * 0.1, 0.08, 330 - i * 22, 420 - i * 26, 0.8, [800, 1700])
        boing(v, 190, 0, 0.5, 0.45)
    }],
    hunt: [0.36, 100, (v, k) => {
        for (let i = 0; i < 3; i++) bell(v, step(k ? 6 + i * 2 : 10 - i * 2), i * 0.06, 0.5, 0.4)
    }]
}

// --- music ----------------------------------------------------------------------------------------

export type CandyTrack = 'valley' | 'rush'

/** One step is an eighth; '.' rests. Eight bars of four beats. */
const row = (text: string) => text.trim().split(/\s+/)
const SONG = {
    bass: row(`
        C2 . G2 . C2 . G2 .   A1 . E2 . A1 . E2 .   F2 . C2 . F2 . C2 .   G1 . D2 . G2 . B1 .
        C2 . G2 . E2 . G2 .   A1 . E2 . C2 . E2 .   D2 . A2 . G1 . D2 .   C2 . G1 . C2 . . .`),
    chords: row(`
        . C . C . C . C   . Am . Am . Am . Am   . F . F . F . F   . G . G . G . G
        . C . C . C . C   . Am . Am . Am . Am   . Dm . Dm . G . G   . C . G C . . .`),
    lead: row(`
        E5 . G5 E5 . C5 D5 .   E5 . . A5 . G5 E5 .   F5 . A5 F5 . D5 C5 .   D5 . . . G4 A4 B4 .
        C5 . E5 G5 . E5 C5 .   A5 . G5 E5 . . C5 .   D5 F5 . A5 G5 . B4 .   C5 . . G4 C5 . . .`)
}
const CHORDS: Record<string, string[]> = { C: ['E4', 'G4', 'C5'], Am: ['E4', 'A4', 'C5'], F: ['F4', 'A4', 'C5'], G: ['D4', 'G4', 'B4'], Dm: ['F4', 'A4', 'D5'] }

/** The band: a look-ahead scheduler the composable starts and stops. */
export class CandyBand {
    private step = 0
    private at = 0
    private timer: ReturnType<typeof setInterval> | null = null

    constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, readonly track: CandyTrack) {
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
            if (this.track === 'valley') this.stroll(this.step, this.at)
            else this.race(this.step, this.at)
            const eighth = 60 / (this.track === 'valley' ? 112 : 158) / 2
            // The valley skips, the rush runs straight.
            this.at += this.track === 'valley' ? eighth * (this.step % 2 ? 0.7 : 1.3) : eighth
            this.step++
        }
    }

    /** By day: a tuba, a plucked chord and a toy piano that sits out every other round. */
    private stroll(n: number, start: number) {
        const v = new SynthVoice(this.ctx, this.out, { level: 1, start })
        const i = n % SONG.bass.length
        const verse = Math.floor(n / SONG.bass.length) % 3
        const bass = SONG.bass[i]!
        if (bass !== '.') {
            v.tone({ type: 'triangle', freq: hz(bass), attack: 0.012, dur: 0.24, gain: 0.6 })
            v.tone({ freq: hz(bass) * 2, attack: 0.012, dur: 0.14, gain: 0.16 })
        }
        const chord = SONG.chords[i]!
        if (chord !== '.') for (const [j, name] of CHORDS[chord]!.entries()) v.tone({ type: 'triangle', freq: hz(name), at: j * 0.008, dur: 0.12, gain: 0.13 })
        const lead = SONG.lead[i]!
        if (lead !== '.' && verse > 0) {
            const freq = hz(lead) * (verse === 2 ? 2 : 1)
            v.tone({ freq, dur: 0.42, gain: 0.18 })
            v.tone({ freq: freq * 4.02, dur: 0.09, gain: 0.06 })
        }
        if (i % 4 === 2) v.noise({ filter: 'highpass', freq: 6000, dur: 0.035, gain: 0.07 })
        v.seal()
    }

    /** On sugar: four to the floor, the tune in double time an octave up, and arpeggios that never breathe. */
    private race(n: number, start: number) {
        const v = new SynthVoice(this.ctx, this.out, { level: 1, start })
        const i = n % SONG.bass.length
        const round = Math.floor(n / SONG.bass.length) % 2
        const chord = CHORDS[SONG.chords[i] === '.' ? SONG.chords[(i + 1) % SONG.chords.length]! : SONG.chords[i]!] ?? CHORDS.C!
        const root = SONG.bass[i - i % 4] === '.' ? 'C2' : SONG.bass[i - i % 4]!
        const f = v.filter({ freq: 700, to: 260, glide: 0.12, q: 4 })
        v.tone({ type: 'sawtooth', freq: hz(root) * (i % 2 ? 2 : 1), dur: 0.13, gain: 0.34, dest: f })
        for (const half of [0, 1]) {
            const note = hz(chord[(n * 2 + half) % 3]!) * (n % 4 > 1 ? 2 : 1)
            v.tone({ type: 'square', freq: note, at: half * 60 / 158 / 4, dur: 0.07, gain: 0.05 })
        }
        const lead = SONG.lead[i]!
        if (lead !== '.') {
            const g = v.filter({ freq: 1400, to: 3600, glide: 0.05, q: 1 })
            v.tone({ type: 'sawtooth', freq: hz(lead) * (round ? 2 : 1), attack: 0.008, dur: 0.2, gain: 0.12, dest: g })
            v.tone({ type: 'square', freq: hz(lead), attack: 0.008, dur: 0.16, gain: 0.06, dest: g })
        }
        if (i % 2 === 0) v.tone({ freq: 145, to: 44, dur: 0.15, gain: 0.8 })
        if (i % 4 === 2) v.noise({ filter: 'bandpass', freq: 2100, q: 0.7, dur: 0.11, gain: 0.3 })
        v.noise({ filter: 'highpass', freq: 8000, dur: i % 2 ? 0.05 : 0.02, gain: 0.13 })
        v.seal()
    }
}

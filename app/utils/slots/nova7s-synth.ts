// Supernova 7s sound design: everything is synthesised when it plays.
//
// The machine is steel, springs and bells: ratchets, pawls and coins are short
// inharmonic partials, thuds are pitch-dropping sines, the jackpot bell is a real
// struck gong with a hammer. The music is a small space-disco band that plays a
// slow lounge in the base game and lets go in the features.
import { SynthVoice, synthNote as note, synthWarmUp } from '~/utils/slots/synth-voice'

export type NovaSound
    = 'click' | 'bet' | 'error' | 'ratchet' | 'fire' | 'lever-home'
        | 'reel-start' | 'reel-stop' | 'nova-land' | 'bonus-land' | 'nudge-rattle' | 'nudge-step'
        | 'win-low' | 'win-mid' | 'win-high' | 'ignite' | 'multiply' | 'slam'
        | 'clamp' | 'unclamp' | 'arc' | 'crawl' | 'miss'
        | 'lift' | 'peg' | 'wheel-push' | 'wheel-win' | 'wheel-double' | 'wheel-extra' | 'wheel-arrow' | 'collapse' | 'expand'
        | 'feature' | 'heat' | 'alarm' | 'melt' | 'supernova'
        | 'coin' | 'coins' | 'bell' | 'tier' | 'win-end' | 'count' | 'flip'

export const NOVA_LEVELS: Record<NovaSound, number> = {
    'click': 0.2, 'bet': 0.24, 'error': 0.26, 'ratchet': 0.3, 'fire': 0.5, 'lever-home': 0.42,
    'reel-start': 0.55, 'reel-stop': 0.55, 'nova-land': 0.4, 'bonus-land': 0.5, 'nudge-rattle': 0.4, 'nudge-step': 0.55,
    'win-low': 0.3, 'win-mid': 0.36, 'win-high': 0.42, 'ignite': 0.5, 'multiply': 0.36, 'slam': 0.6,
    'clamp': 0.55, 'unclamp': 0.34, 'arc': 0.16, 'crawl': 0.62, 'miss': 0.26,
    'lift': 0.42, 'peg': 0.3, 'wheel-push': 0.4, 'wheel-win': 0.42, 'wheel-double': 0.46, 'wheel-extra': 0.42, 'wheel-arrow': 0.5, 'collapse': 0.6, 'expand': 0.5,
    'feature': 0.52, 'heat': 0.42, 'alarm': 0.34, 'melt': 0.6, 'supernova': 0.7,
    'coin': 0.13, 'coins': 0.26, 'bell': 0.34, 'tier': 0.5, 'win-end': 0.48, 'count': 0.12, 'flip': 0.6
}

/** Least time between two of the same, in ms. */
export const NOVA_GAPS: Partial<Record<NovaSound, number>> = {
    'peg': 14, 'coin': 24, 'ratchet': 18, 'count': 45, 'arc': 90, 'reel-stop': 25, 'error': 400, 'bell': 70, 'coins': 300
}

type Recipe = (v: SynthVoice, power: number) => void

/** Struck metal: a stack of inharmonic partials that die at their own pace. */
function metal(v: SynthVoice, freq: number, dur: number, gain: number, at = 0, ratios: readonly number[] = [1, 2.76, 5.4, 8.93]) {
    ratios.forEach((ratio, i) => v.tone({ freq: freq * ratio, dur: dur / (1 + i * 0.8), gain: gain / (1 + i * 0.9), at }))
}

function thud(v: SynthVoice, freq: number, gain: number, dur = 0.16, at = 0) {
    v.tone({ freq: freq * 2.4, to: freq, glide: 0.05, dur, gain, at, drive: 2 })
    v.noise({ freq: 900, to: 200, dur: dur * 0.5, gain: gain * 0.5, at })
}

function brass(v: SynthVoice, semis: number, at: number, dur: number, gain: number) {
    const low = v.filter({ freq: 500, to: 2600, at, glide: 0.08, q: 1.2 })
    for (const detune of [-9, 0, 8]) v.tone({ type: 'sawtooth', freq: note(semis), detune, at, attack: 0.018, hold: dur * 0.55, dur: dur * 0.6, gain, dest: low })
}

function chime(v: SynthVoice, semis: number, at: number, dur: number, gain: number) {
    v.tone({ freq: note(semis), at, dur, gain })
    v.tone({ freq: note(semis) * 3.01, at, dur: dur * 0.4, gain: gain * 0.35 })
    v.tone({ type: 'triangle', freq: note(semis) * 2, at, dur: dur * 0.6, gain: gain * 0.3 })
}

export const NOVA_RECIPES: Record<NovaSound, Recipe> = {
    'click': (v) => {
        v.noise({ filter: 'bandpass', freq: 3200, q: 2, dur: 0.03, gain: 1 })
        v.tone({ freq: 420, to: 240, dur: 0.05, gain: 0.6 })
    },
    'bet': (v, p) => {
        v.noise({ filter: 'bandpass', freq: 2600, q: 3, dur: 0.02, gain: 0.8 })
        v.tone({ type: 'triangle', freq: 520 + p * 380, dur: 0.09, gain: 0.8 })
    },
    'error': (v) => {
        for (const at of [0, 0.13]) v.tone({ type: 'square', freq: 116, dur: 0.1, hold: 0.03, gain: 0.35, at, drive: 1.5 })
    },
    'ratchet': (v, p) => {
        v.noise({ filter: 'bandpass', freq: 2200 + p * 1600, q: 5, dur: 0.025, gain: 1.1 })
        metal(v, 980 + p * 700, 0.05, 0.35)
    },
    'fire': (v) => {
        thud(v, 58, 1, 0.22)
        metal(v, 310, 0.3, 0.5, 0, [1, 1.71, 2.9, 4.3])
        v.noise({ filter: 'bandpass', freq: 1400, q: 1, dur: 0.07, gain: 0.9 })
    },
    'lever-home': (v) => {
        thud(v, 80, 0.8, 0.12)
        metal(v, 520, 0.5, 0.4, 0, [1, 1.9, 3.4])
        // The spring sings after it.
        v.tone({ freq: 190, dur: 0.6, gain: 0.35, wobble: { rate: 23, depth: 26 } })
    },
    'reel-start': (v) => {
        v.tone({ type: 'sawtooth', freq: 48, to: 128, glide: 0.35, dur: 0.4, gain: 0.4, dest: v.filter({ freq: 260, to: 900, glide: 0.35 }) })
        for (let i = 0; i < 7; i++) v.noise({ filter: 'bandpass', freq: 1500 + i * 120, q: 4, at: 0.04 + 0.26 * (1 - (1 - i / 7) ** 0.6), dur: 0.02, gain: 0.5 })
    },
    'reel-stop': (v, p) => {
        // Pawl into the star wheel, then the drum's own weight.
        v.noise({ filter: 'bandpass', freq: 2400 - p * 300, q: 1.4, dur: 0.028, gain: 1.2 })
        thud(v, 66 - p * 7, 1, 0.15)
        metal(v, 420 + p * 60, 0.13, 0.4, 0.004, [1, 2.3, 3.9])
        v.noise({ filter: 'bandpass', freq: 1800, q: 3, dur: 0.02, gain: 0.35, at: 0.085 })
    },
    'nova-land': (v, p) => {
        chime(v, 3 + p * 4, 0, 0.7, 0.7)
        chime(v, 10 + p * 4, 0.05, 0.6, 0.5)
        v.noise({ filter: 'highpass', freq: 5200, dur: 0.35, gain: 0.25 })
    },
    'bonus-land': (v) => {
        for (let i = 0; i < 3; i++) {
            brass(v, [-9, -2, 3][i]!, i * 0.11, i === 2 ? 0.7 : 0.14, 0.22)
            metal(v, note([3, 10, 15][i]!), 0.5, 0.3, i * 0.11)
        }
        thud(v, 50, 1, 0.3)
    },
    'nudge-rattle': (v) => {
        for (let i = 0; i < 9; i++) {
            v.noise({ filter: 'bandpass', freq: 1700 + (i % 2) * 700, q: 5, at: i * 0.043, dur: 0.022, gain: 0.4 + i * 0.07 })
            metal(v, 640 + (i % 2) * 120, 0.04, 0.2, i * 0.043)
        }
        v.tone({ freq: 60, to: 140, glide: 0.4, dur: 0.42, gain: 0.5, tremolo: { rate: 23, depth: 0.8 } })
    },
    'nudge-step': (v) => {
        thud(v, 52, 1.1, 0.24)
        metal(v, 360, 0.35, 0.55, 0, [1, 1.6, 2.7, 4.4])
        v.noise({ filter: 'bandpass', freq: 2100, q: 1.2, dur: 0.04, gain: 1.1 })
    },
    'win-low': (v) => {
        for (const [i, s] of [-2, 3, 7].entries()) chime(v, s, i * 0.075, 0.34, 0.6)
    },
    'win-mid': (v) => {
        for (const [i, s] of [-2, 3, 7, 10, 15].entries()) chime(v, s, i * 0.07, 0.42, 0.55)
        brass(v, -9, 0, 0.3, 0.12)
    },
    'win-high': (v) => {
        for (const [i, s] of [-9, -2, 3, 7, 10, 15, 19].entries()) chime(v, s, i * 0.06, 0.55, 0.5)
        for (const s of [-9, -5, -2, 3]) brass(v, s, 0.4, 0.7, 0.1)
        thud(v, 48, 0.8, 0.3, 0.4)
    },
    'ignite': (v, p) => {
        v.noise({ filter: 'bandpass', freq: 400, to: 5200, glide: 0.22, q: 0.8, attack: 0.02, dur: 0.6, gain: 0.9 })
        thud(v, 44, 1.1, 0.5)
        chime(v, 3 + p * 3, 0.03, 1.2, 0.55)
        chime(v, 10 + p * 3, 0.07, 1.1, 0.4)
        v.tone({ type: 'sawtooth', freq: 90, to: 740 + p * 200, glide: 0.3, dur: 0.35, gain: 0.18, dest: v.filter({ freq: 500, to: 4200, glide: 0.3, q: 3 }) })
    },
    'multiply': (v, p) => {
        v.tone({ type: 'triangle', freq: 220, to: 880 + p * 440, glide: 0.32, dur: 0.36, gain: 0.6 })
        v.noise({ filter: 'bandpass', freq: 700, to: 5000, glide: 0.35, q: 2, attack: 0.2, dur: 0.18, gain: 0.5 })
    },
    'slam': (v) => {
        thud(v, 36, 1.4, 0.8)
        v.noise({ freq: 5000, to: 160, dur: 0.6, gain: 0.8 })
        for (const s of [-21, -9, -2, 3, 7]) brass(v, s, 0.01, 0.9, 0.11)
        metal(v, 230, 1.4, 0.4, 0, [1, 1.48, 2.2, 3.1, 4.6])
    },
    'clamp': (v) => {
        for (const at of [0, 0.055]) {
            thud(v, 56, 1, 0.2, at)
            metal(v, 260, 0.5, 0.5, at, [1, 1.41, 2.13, 3.7])
        }
        v.noise({ filter: 'highpass', freq: 3000, at: 0.06, dur: 0.4, gain: 0.35 })
    },
    'unclamp': (v) => {
        v.noise({ filter: 'bandpass', freq: 3600, to: 900, q: 0.8, dur: 0.35, gain: 0.8 })
        metal(v, 330, 0.2, 0.35, 0.05)
    },
    'arc': (v) => {
        v.noise({ filter: 'bandpass', freq: 3400, q: 1, dur: 0.14, gain: 1, tremolo: { rate: 71, depth: 1, type: 'square' } })
        v.tone({ type: 'sawtooth', freq: 100, dur: 0.14, gain: 0.3, tremolo: { rate: 50, depth: 1 } })
    },
    'crawl': (v, p) => {
        // One long breath in: p is how long the drum takes, in seconds.
        const time = Math.max(0.6, p)
        for (const s of [-21, -14, -9]) {
            v.tone({ type: 'sawtooth', freq: note(s), to: note(s + 5), glide: time, attack: time * 0.8, dur: 0.25, gain: 0.2, dest: v.filter({ freq: 240, to: 2600, glide: time, q: 2 }) })
        }
        v.noise({ filter: 'bandpass', freq: 500, to: 3800, glide: time, q: 1.5, attack: time * 0.9, dur: 0.2, gain: 0.3 })
        for (let t = 0, gap = 0.09; t < time; t += gap, gap *= 1.11) v.noise({ filter: 'bandpass', freq: 1900, q: 5, at: t, dur: 0.02, gain: 0.5 })
    },
    'miss': (v) => {
        v.tone({ type: 'triangle', freq: 196, to: 122, glide: 0.4, dur: 0.45, gain: 0.7 })
        v.tone({ type: 'triangle', freq: 147, to: 92, glide: 0.4, dur: 0.45, gain: 0.5 })
    },
    'lift': (v, p) => {
        const time = Math.max(0.8, p)
        // Motor, chain and the bell that says you are going up.
        v.tone({ type: 'sawtooth', freq: 52, to: 110, glide: time * 0.8, attack: 0.1, hold: time * 0.6, dur: time * 0.4, gain: 0.35, dest: v.filter({ freq: 300, to: 1500, glide: time }) })
        for (let i = 0; i < 26; i++) {
            const at = time * (0.5 - 0.5 * Math.cos(i / 26 * Math.PI))
            v.noise({ filter: 'bandpass', freq: 1300 + i * 60, q: 5, at, dur: 0.025, gain: 0.6 })
        }
        v.noise({ filter: 'bandpass', freq: 240, to: 2200, glide: time, q: 0.7, attack: time * 0.6, dur: time * 0.4, gain: 0.4 })
        for (const [i, s] of [-9, -2, 3, 7, 10, 15].entries()) chime(v, s, i * time / 6.5, 0.6, 0.3)
        thud(v, 46, 1.2, 0.4, time)
    },
    'peg': (v, p) => {
        // Leather on brass: slower pegs speak up.
        v.noise({ filter: 'bandpass', freq: 2300 + p * 900, q: 3, dur: 0.018 + (1 - p) * 0.02, gain: 0.8 })
        v.tone({ freq: 760 + p * 240, to: 460, dur: 0.03 + (1 - p) * 0.04, gain: 0.7 - p * 0.3 })
        if (p < 0.25) metal(v, 1240, 0.1, 0.25)
    },
    'wheel-push': (v) => {
        v.noise({ filter: 'bandpass', freq: 180, to: 1500, glide: 0.6, q: 0.7, attack: 0.25, dur: 0.7, gain: 1 })
        thud(v, 48, 0.8, 0.3)
    },
    'wheel-win': (v, p) => {
        for (const [i, s] of [-2, 3, 7, 10].entries()) chime(v, s + Math.round(p * 5), i * 0.08, 0.6, 0.55)
        for (const s of [-14, -9, -5]) brass(v, s, 0.3, 0.5, 0.12)
        thud(v, 52, 0.9, 0.3)
    },
    'wheel-double': (v) => {
        v.tone({ type: 'square', freq: note(-9), dur: 0.12, gain: 0.3 })
        v.tone({ type: 'square', freq: note(3), at: 0.12, dur: 0.4, gain: 0.3 })
        chime(v, 15, 0.12, 0.9, 0.7)
        chime(v, 22, 0.2, 0.9, 0.5)
        thud(v, 45, 1, 0.4, 0.12)
    },
    'wheel-extra': (v) => {
        for (const [i, s] of [3, 7, 10, 15, 19].entries()) chime(v, s, i * 0.055, 0.35, 0.6)
    },
    'wheel-arrow': (v) => {
        for (let i = 0; i < 3; i++) brass(v, -9 + i * 5, i * 0.13, i === 2 ? 0.8 : 0.16, 0.24)
        thud(v, 46, 1, 0.3)
        thud(v, 40, 1.1, 0.4, 0.26)
    },
    'collapse': (v) => {
        v.noise({ filter: 'bandpass', freq: 6000, to: 120, glide: 0.8, q: 0.8, attack: 0.3, dur: 0.6, gain: 1 })
        v.tone({ type: 'sawtooth', freq: 880, to: 40, glide: 0.8, attack: 0.1, dur: 0.8, gain: 0.35, dest: v.filter({ freq: 4000, to: 200, glide: 0.8, q: 4 }) })
        metal(v, 190, 1.2, 0.5, 0.05, [1, 1.33, 1.9, 2.7])
    },
    'expand': (v) => {
        thud(v, 34, 1.4, 0.9)
        v.noise({ freq: 4000, to: 120, dur: 0.8, gain: 0.8 })
        for (const s of [-21, -14, -9, -5, 3]) brass(v, s, 0, 0.8, 0.12)
    },
    'feature': (v) => {
        for (const [i, s] of [-21, -14, -9, -2, 3, 10, 15].entries()) brass(v, s, i * 0.09, i === 6 ? 1.3 : 0.2, 0.18)
        v.noise({ filter: 'bandpass', freq: 200, to: 7000, glide: 0.8, q: 0.7, attack: 0.6, dur: 0.5, gain: 0.7 })
        thud(v, 36, 1.4, 0.9, 0.63)
    },
    'heat': (v, p) => {
        v.tone({ type: 'sawtooth', freq: note(-21 + p * 4), dur: 0.5, gain: 0.4, dest: v.filter({ freq: 300, to: 1400 + p * 500, glide: 0.2, q: 6 }) })
        chime(v, -2 + p * 3, 0, 0.7, 0.6)
        v.noise({ filter: 'highpass', freq: 3800, dur: 0.3, gain: 0.25 })
    },
    'alarm': (v) => {
        for (let i = 0; i < 4; i++) {
            v.tone({ type: 'square', freq: i % 2 ? 494 : 659, at: i * 0.22, hold: 0.14, dur: 0.06, gain: 0.35, dest: v.filter({ type: 'bandpass', freq: 1200, q: 0.8 }) })
        }
    },
    'melt': (v) => {
        v.noise({ freq: 200, to: 3000, glide: 1.4, attack: 1.2, dur: 0.7, gain: 0.8 })
        v.tone({ type: 'sawtooth', freq: 42, to: 210, glide: 1.4, attack: 0.8, dur: 0.8, gain: 0.5, drive: 3, wobble: { rate: 11, depth: 8 } })
        thud(v, 30, 1.6, 1.2, 1.4)
        metal(v, 160, 2, 0.6, 1.4, [1, 1.31, 1.93, 2.44, 3.6])
    },
    'supernova': (v) => {
        // Everything is sucked in, silence, then the star goes.
        v.noise({ filter: 'bandpass', freq: 200, to: 6000, glide: 1, q: 1, attack: 0.95, dur: 0.06, gain: 0.9 })
        thud(v, 26, 1.8, 2.4, 1.12)
        v.noise({ freq: 9000, to: 90, at: 1.12, dur: 2.6, gain: 1 })
        for (const s of [-33, -21, -14, -9, -5, -2, 3, 7, 10]) brass(v, s, 1.14, 2.6, 0.08)
        for (let i = 0; i < 16; i++) chime(v, [3, 7, 10, 15, 19, 22][i % 6]! + (i > 8 ? 12 : 0), 1.5 + i * 0.11, 1, 0.22)
    },
    'coin': (v, p) => {
        metal(v, 2300 * v.vary(0.14), 0.12 + p * 0.1, 0.8, 0, [1, 1.52, 2.37])
    },
    'coins': (v) => {
        for (let i = 0; i < 9; i++) metal(v, 2300 * v.vary(0.2), 0.16, 0.4, i * 0.045 * v.vary(0.4), [1, 1.52, 2.37])
        v.noise({ filter: 'bandpass', freq: 5200, q: 1, dur: 0.4, gain: 0.25 })
    },
    'bell': (v) => {
        // The jackpot bell on the wall: a hammer on a gong.
        v.noise({ filter: 'bandpass', freq: 3000, q: 2, dur: 0.012, gain: 0.8 })
        metal(v, 1046, 0.7, 0.8, 0, [1, 1.51, 2.02, 2.74, 3.76])
    },
    'tier': (v, p) => {
        const root = -9 + p * 2
        for (const s of [root - 12, root, root + 4, root + 7, root + 12]) brass(v, s, 0, 1.1, 0.12)
        for (const [i, s] of [12, 16, 19, 24].entries()) chime(v, root + s, 0.1 + i * 0.07, 0.8, 0.4)
        thud(v, 40, 1.3, 0.6)
        v.noise({ filter: 'highpass', freq: 5000, dur: 1.2, gain: 0.35 })
    },
    'win-end': (v) => {
        for (const [i, chord] of [[-9, -5, -2], [-7, -2, 1], [-9, -5, -2, 3]].entries()) {
            for (const s of chord) brass(v, s, i * 0.2, i === 2 ? 1.6 : 0.2, 0.15)
        }
        for (let i = 0; i < 7; i++) metal(v, 1046, 0.6, 0.3, 0.42 + i * 0.07, [1, 1.51, 2.02, 2.74])
        thud(v, 38, 1.2, 0.7, 0.4)
    },
    'count': (v, p) => {
        v.tone({ type: 'square', freq: note(3 + Math.floor(p * 24)), dur: 0.045, gain: 0.5, dest: v.filter({ freq: 2600 }) })
    },
    'flip': (v) => {
        v.noise({ filter: 'bandpass', freq: 1500, q: 2, dur: 0.05, gain: 0.8 })
        v.noise({ filter: 'bandpass', freq: 2600, q: 3, at: 0.1, dur: 0.03, gain: 0.9 })
    }
}

// ── loops ────────────────────────────────────────────────────────────────

export interface NovaLoop {
    set: (value: number) => void
    stop: (fade?: number) => void
}

/** A steady layer of sources behind one gain. */
function layer(ctx: AudioContext, dest: AudioNode, build: (out: GainNode, add: <T extends AudioScheduledSourceNode>(src: T) => T) => (value: number, t: number) => void, level: number): NovaLoop {
    const out = ctx.createGain()
    out.gain.value = 0
    out.connect(dest)
    const sources: AudioScheduledSourceNode[] = []
    const tune = build(out, (src) => {
        sources.push(src)
        src.start()
        return src
    })
    let gone = false
    return {
        set(value) {
            if (gone) return
            const t = ctx.currentTime
            out.gain.setTargetAtTime(level * Math.min(1, value), t, 0.06)
            tune(value, t)
        },
        stop(fade = 0.15) {
            if (gone) return
            gone = true
            out.gain.setTargetAtTime(0, ctx.currentTime, fade / 3)
            for (const src of sources) src.stop(ctx.currentTime + fade * 2)
            setTimeout(() => out.disconnect(), fade * 2000 + 100)
        }
    }
}

function noiseSource(ctx: AudioContext, pink: boolean): AudioBufferSourceNode {
    const kit = synthWarmUp(ctx)
    const src = ctx.createBufferSource()
    src.buffer = pink ? kit.pink : kit.white
    src.loop = true
    return src
}

/** Drums turning on their shaft: bearings, air and the film's slap. `set` takes how many run (0-1). */
export function reelLoop(ctx: AudioContext, dest: AudioNode): NovaLoop {
    return layer(ctx, dest, (out, add) => {
        const band = ctx.createBiquadFilter()
        band.type = 'bandpass'
        band.frequency.value = 620
        band.Q.value = 0.8
        band.connect(out)
        add(noiseSource(ctx, true)).connect(band)
        // The slap of every stop passing the window.
        const slap = ctx.createGain()
        slap.gain.value = 0.5
        const chop = ctx.createGain()
        chop.gain.value = 0.5
        const rate = add(ctx.createOscillator())
        rate.type = 'square'
        rate.frequency.value = 27
        rate.connect(chop)
        chop.connect(slap.gain)
        const tick = ctx.createBiquadFilter()
        tick.type = 'bandpass'
        tick.frequency.value = 1900
        tick.Q.value = 2
        add(noiseSource(ctx, false)).connect(tick)
        const quiet = ctx.createGain()
        quiet.gain.value = 0.22
        tick.connect(quiet)
        quiet.connect(slap)
        slap.connect(out)
        const motor = add(ctx.createOscillator())
        motor.type = 'triangle'
        motor.frequency.value = 74
        const low = ctx.createGain()
        low.gain.value = 0.5
        motor.connect(low)
        low.connect(out)
        return (value, t) => {
            band.frequency.setTargetAtTime(420 + 300 * value, t, 0.1)
            motor.frequency.setTargetAtTime(58 + 18 * value, t, 0.15)
        }
    }, 0.2)
}

/** The wheel's bearing: `set` takes its speed (0-1). */
export function wheelLoop(ctx: AudioContext, dest: AudioNode): NovaLoop {
    return layer(ctx, dest, (out, add) => {
        const low = ctx.createBiquadFilter()
        low.type = 'lowpass'
        low.frequency.value = 300
        low.connect(out)
        add(noiseSource(ctx, true)).connect(low)
        const hum = add(ctx.createOscillator())
        hum.type = 'sawtooth'
        hum.frequency.value = 50
        const quiet = ctx.createGain()
        quiet.gain.value = 0.12
        hum.connect(quiet)
        quiet.connect(low)
        return (value, t) => {
            low.frequency.setTargetAtTime(160 + 1500 * value, t, 0.08)
            hum.frequency.setTargetAtTime(36 + 70 * value, t, 0.08)
        }
    }, 0.32)
}

/** The room: transformers behind the neon and the air of a long tunnel. */
export function roomLoop(ctx: AudioContext, dest: AudioNode): NovaLoop {
    return layer(ctx, dest, (out, add) => {
        const low = ctx.createBiquadFilter()
        low.type = 'lowpass'
        low.frequency.value = 240
        low.connect(out)
        add(noiseSource(ctx, true)).connect(low)
        for (const [freq, gain] of [[100, 0.05], [200, 0.028], [50, 0.09]] as const) {
            const osc = add(ctx.createOscillator())
            osc.frequency.value = freq
            const g = ctx.createGain()
            g.gain.value = gain
            osc.connect(g)
            g.connect(out)
        }
        return () => {}
    }, 0.16)
}

// ── music ────────────────────────────────────────────────────────────────

export type NovaTrack = 'lounge' | 'wheel' | 'nova' | 'melt'

const TEMPO: Record<NovaTrack, number> = { lounge: 84, wheel: 112, nova: 122, melt: 136 }
/** Four bars each: root and chord tones in semitones from A4, C minor with a lift to A flat. */
const BARS: readonly { root: number, chord: readonly number[] }[] = [
    { root: -45, chord: [-9, -6, -2, 1] },
    { root: -45, chord: [-9, -6, -2, 3] },
    { root: -49, chord: [-13, -9, -6, -2] },
    { root: -47, chord: [-11, -7, -4, 0] }
]

/** The band: schedules a sixteenth at a time, a little ahead of the clock. */
export class NovaBand {
    private track: NovaTrack = 'lounge'
    private next = 0
    private step = 0
    private timer: ReturnType<typeof setInterval> | null = null
    private readonly out: GainNode

    constructor(private readonly ctx: AudioContext, dest: AudioNode) {
        this.out = ctx.createGain()
        this.out.gain.value = 0
        this.out.connect(dest)
    }

    play(track: NovaTrack) {
        if (this.timer && track === this.track) return
        this.track = track
        if (!this.timer) {
            this.step = 0
            this.next = this.ctx.currentTime + 0.08
            this.out.gain.setTargetAtTime(1, this.ctx.currentTime, 0.4)
            this.timer = setInterval(() => this.fill(), 60)
        } else {
            // Change on the next bar line.
            this.step = Math.ceil(this.step / 16) * 16
        }
    }

    duck(level: number) {
        this.out.gain.setTargetAtTime(level, this.ctx.currentTime, 0.12)
    }

    stop() {
        if (this.timer) clearInterval(this.timer)
        this.timer = null
        this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12)
        setTimeout(() => this.out.disconnect(), 900)
    }

    private fill() {
        if (this.ctx.state !== 'running') return
        const now = this.ctx.currentTime
        // A tab that slept: drop what it missed.
        if (this.next < now - 0.3) this.next = now + 0.05
        while (this.next < now + 0.22) {
            this.sixteenth(this.next, this.step)
            this.next += 60 / TEMPO[this.track] / 4
            this.step++
        }
    }

    private voice(at: number, level: number, pan: number, recipe: (v: SynthVoice) => void) {
        const v = new SynthVoice(this.ctx, this.out, { level, pan, start: at })
        recipe(v)
        v.seal()
    }

    private sixteenth(at: number, step: number) {
        const bar = BARS[Math.floor(step / 16) % 4]!
        const s = step % 16
        const lounge = this.track === 'lounge'
        const full = this.track === 'nova' || this.track === 'melt'
        const lift = this.track === 'melt' ? 2 : 0

        if (lounge) {
            // Electric piano, brushes and a lazy bass.
            if (s === 0 || s === 10) {
                bar.chord.forEach((n, i) => this.voice(at + i * 0.012, 0.055, (i - 1.5) * 0.3, (v) => {
                    v.tone({ freq: note(n), dur: 1.9, attack: 0.01, gain: 0.8, tremolo: { rate: 4.6, depth: 0.35 } })
                    v.tone({ freq: note(n) * 4, dur: 0.35, gain: 0.12 })
                }))
            }
            if (s === 0 || s === 6 || s === 10) this.voice(at, 0.17, 0, v => v.tone({ type: 'triangle', freq: note(bar.root + (s === 6 ? 12 : s === 10 ? 7 : 0) + 12), dur: 0.55, gain: 0.8 }))
            if (s % 4 === 2) this.voice(at, 0.03, 0.3, v => v.noise({ filter: 'highpass', freq: 6500, dur: 0.07, gain: 1 }))
            if (s === 4 || s === 12) this.voice(at, 0.035, -0.2, v => v.noise({ color: 'pink', filter: 'bandpass', freq: 2400, q: 0.7, attack: 0.02, dur: 0.16, gain: 1 }))
            return
        }

        // Four on the floor.
        if (s % 4 === 0) {
            this.voice(at, full ? 0.4 : 0.26, 0, (v) => {
                v.tone({ freq: 150, to: 46, glide: 0.07, dur: 0.2, gain: 1 })
                v.noise({ freq: 2200, dur: 0.012, gain: 0.3 })
            })
        }
        if (s % 4 === 2) this.voice(at, full ? 0.085 : 0.05, 0.15, v => v.noise({ filter: 'highpass', freq: 7200, dur: full ? 0.11 : 0.06, gain: 1 }))
        if (full && s % 2 === 1) this.voice(at, 0.03, -0.25, v => v.noise({ filter: 'highpass', freq: 8800, dur: 0.03, gain: 1 }))
        if (full && (s === 4 || s === 12)) {
            this.voice(at, 0.16, 0, (v) => {
                v.noise({ filter: 'bandpass', freq: 1700, q: 0.7, dur: 0.16, gain: 1 })
                v.tone({ freq: 210, to: 150, dur: 0.09, gain: 0.5 })
            })
        }
        // Octave bass in eighths, the engine of the thing.
        if (full ? s % 2 === 0 : s % 4 !== 1) {
            const up = s % 4 === 2 || s % 4 === 3
            this.voice(at, full ? 0.17 : 0.12, 0, v => v.tone({
                type: 'sawtooth', freq: note(bar.root + lift + (up ? 24 : 12)), dur: 0.13, gain: 1,
                dest: v.filter({ freq: full ? 1500 : 700, to: 220, glide: 0.12, q: 5 })
            }))
        }
        // A running arpeggio on glassy squares.
        if (full || s % 2 === 0) {
            const n = bar.chord[(s * 3 + Math.floor(step / 16)) % 4]! + lift + (s % 8 > 3 ? 12 : 0)
            this.voice(at, full ? 0.034 : 0.022, Math.sin(step * 0.7) * 0.6, v => v.tone({
                type: 'square', freq: note(n + 12), dur: 0.16, gain: 1, dest: v.filter({ freq: 1000 + 900 * Math.sin(step / 21) ** 2 + (full ? 1200 : 0), q: 3 })
            }))
        }
        // Strings.
        if (s === 0) {
            const time = 60 / TEMPO[this.track] * 4
            for (const [i, n] of bar.chord.entries()) {
                this.voice(at, full ? 0.03 : 0.02, (i - 1.5) * 0.4, (v) => {
                    const low = v.filter({ freq: 700, to: 2400, glide: time, q: 0.8 })
                    for (const detune of [-11, 10]) v.tone({ type: 'sawtooth', freq: note(n + lift), detune, attack: 0.25, hold: time * 0.6, dur: 0.4, gain: 0.6, dest: low })
                })
            }
        }
        // Brass stabs answer every second bar.
        if (full && Math.floor(step / 16) % 2 === 1 && (s === 6 || s === 9 || s === 12)) {
            for (const n of bar.chord.slice(0, 3)) {
                this.voice(at, 0.045, 0, v => v.tone({ type: 'sawtooth', freq: note(n + lift + 12), dur: 0.14, hold: 0.03, gain: 1, dest: v.filter({ freq: 900, to: 3600, glide: 0.06, q: 1.4 }) }))
            }
        }
    }
}

// Xeno Slot sound playback: one-shot recipes and the two bands of app/utils/slots/xenoslot-synth.ts. Everything is
// synthesised, nothing is fetched.
//
// effects → effects gain ──────┬→ spring reverb ┐
// music → fade → music gain ───┴────────────────┴→ compressor → limiter → speakers
//
// Mute, effects volume and music volume persist per browser.
import { XENO_SOUNDS, XenoBand, type XenoSound, type XenoTrack } from '~/utils/slots/xenoslot-synth'
import { SynthVoice, synthWarmUp } from '~/utils/slots/synth-voice'

const STORE = { enabled: 'xenoslot-sound-enabled', volume: 'xenoslot-sound-volume', music: 'xenoslot-music-volume' }
const MAX_VOICES = 26
const MUSIC_LEVEL = 0.42

const soundOn = ref(true)
const volume = ref(75)
const musicVolume = ref(50)

let ctx: AudioContext | null = null
let effects: GainNode | null = null
let music: GainNode | null = null
let duckGain: GainNode | null = null
let band: XenoBand | null = null
let bandFade: GainNode | null = null
let wanted: XenoTrack | null = null
let heat = 0
let active = false
let initialized = false
const voices: SynthVoice[] = []
const last = new Map<XenoSound, number>()

const effectsLevel = () => (soundOn.value ? volume.value / 100 : 0)
const musicLevel = () => (soundOn.value ? (musicVolume.value / 100) * MUSIC_LEVEL : 0)

/** A spring tank: it dribbles, and the high notes arrive late. */
function spring(context: AudioContext): AudioBuffer {
    const rate = context.sampleRate
    const buffer = context.createBuffer(2, Math.floor(rate * 1.3), rate)
    for (let c = 0; c < 2; c++) {
        const data = buffer.getChannelData(c)
        for (let bounce = 1; bounce <= 9; bounce++) {
            const from = Math.floor(rate * (0.037 + c * 0.004) * bounce)
            const length = Math.floor(rate * (0.02 + bounce * 0.012))
            for (let i = 0; i < length && from + i < data.length; i++) {
                const t = i / length
                data[from + i]! += Math.sin(i * i * (0.0009 / bounce)) * (1 - t) * 0.7 ** bounce * 0.5
            }
        }
        let smooth = 0
        for (let i = 0; i < data.length; i++) {
            const f = i / data.length
            smooth = smooth * 0.55 + (Math.random() * 2 - 1) * 0.45
            data[i]! += smooth * (1 - f) ** 4 * 0.1
        }
    }
    return buffer
}

/** The compressor lets the first few milliseconds of a hit through: round those off instead of clipping them. */
function limiter(context: AudioContext): AudioNode {
    const range = 3
    const knee = 0.7
    const curve = new Float32Array(4097)
    for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1) * 2 - 1) * range
        const over = Math.abs(x) - knee
        curve[i] = over <= 0 ? x : Math.sign(x) * (knee + (0.97 - knee) * Math.tanh(over / (0.97 - knee)))
    }
    const into = context.createGain()
    into.gain.value = 1 / range
    const shaper = context.createWaveShaper()
    shaper.curve = curve
    into.connect(shaper).connect(context.destination)
    return into
}

function ensure(): AudioContext | null {
    if (!import.meta.client) return null
    if (ctx) return ctx
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return null
    ctx = new Ctx()
    const squash = ctx.createDynamicsCompressor()
    squash.threshold.value = -13
    squash.ratio.value = 8
    squash.attack.value = 0.003
    squash.release.value = 0.2
    squash.connect(limiter(ctx))
    effects = ctx.createGain()
    effects.gain.value = effectsLevel()
    effects.connect(squash)
    const tank = ctx.createConvolver()
    tank.buffer = spring(ctx)
    const wet = ctx.createGain()
    wet.gain.value = 0.3
    effects.connect(tank)
    tank.connect(wet).connect(squash)
    music = ctx.createGain()
    music.gain.value = musicLevel()
    music.connect(squash)
    // The bands play in the same tank, further off.
    const send = ctx.createGain()
    send.gain.value = 0.5
    music.connect(send).connect(tank)
    duckGain = ctx.createGain()
    duckGain.connect(music)
    synthWarmUp(ctx)
    return ctx
}

/** Play an effect. `k` is its hint (column, count, step), `pan` −1 to 1. */
function play(sound: XenoSound, k = 0, pan = 0) {
    if (!active || !soundOn.value || volume.value <= 0) return
    const context = ensure()
    if (!context || !effects || context.state !== 'running') return
    const [level, cooldown, recipe] = XENO_SOUNDS[sound]
    const now = performance.now()
    if (now - (last.get(sound) ?? -Infinity) < cooldown) return
    last.set(sound, now)
    while (voices.length >= MAX_VOICES) voices.shift()!.release()
    const voice = new SynthVoice(context, effects, { level, pan: Math.max(-0.7, Math.min(0.7, pan)), pitch: 1 + (Math.random() - 0.5) * 0.05, start: context.currentTime + 0.004 })
    voice.onDone = () => {
        const i = voices.indexOf(voice)
        if (i >= 0) voices.splice(i, 1)
    }
    voices.push(voice)
    try {
        recipe(voice, k)
    } catch {
        // A sound never stops the show.
        voice.release(0)
    }
    voice.seal()
}

function dropBand(fade = 0.5) {
    if (!band || !bandFade || !ctx) return
    const [old, gain] = [band, bandFade]
    band = null
    bandFade = null
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade)
    old.stop()
    setTimeout(() => gain.disconnect(), fade * 1000 + 400)
}

function syncMusic() {
    const on = active && soundOn.value && musicVolume.value > 0 && !document.hidden && ctx?.state === 'running'
    if (!on || !wanted) return dropBand(0.25)
    if (band?.track === wanted) return
    dropBand()
    bandFade = ctx!.createGain()
    bandFade.gain.setValueAtTime(0, ctx!.currentTime)
    bandFade.gain.linearRampToValueAtTime(1, ctx!.currentTime + 0.5)
    bandFade.connect(duckGain!)
    band = new XenoBand(ctx!, bandFade, wanted)
    band.heat = heat
    band.start()
}

function setMusic(track: XenoTrack | null) {
    // A new piece starts cool.
    if (track !== wanted) heat = 0
    wanted = track
    if (import.meta.client) syncMusic()
}

/** 0 to 1: how hard the band plays. Call it after setMusic; it survives a mute. */
function setHeat(level: number) {
    heat = Math.max(0, Math.min(1, level))
    if (band) band.heat = heat
}

/** Pull the music down under a moment (1 is full). */
function duck(level: number, seconds = 0.15) {
    if (ctx && duckGain) duckGain.gain.setTargetAtTime(level, ctx.currentTime, seconds)
}

/** Call on a user gesture: browsers start audio muted. */
function unlock() {
    const context = ensure()
    if (!context) return
    if (context.state === 'running') return syncMusic()
    void context.resume().then(syncMusic).catch(() => {})
}

function start() {
    active = true
    wanted = 'farm'
    document.addEventListener('visibilitychange', syncMusic)
}

function stop() {
    active = false
    wanted = null
    heat = 0
    document.removeEventListener('visibilitychange', syncMusic)
    for (const voice of voices.splice(0)) voice.release(0.05)
    dropBand(0.1)
    duck(1)
    // Nothing plays between visits: let the device sleep.
    setTimeout(() => {
        if (!active) void ctx?.suspend().catch(() => {})
    }, 600)
}

function initialize() {
    if (!import.meta.client || initialized) return
    initialized = true
    try {
        const [on, vol, mus] = [localStorage.getItem(STORE.enabled), localStorage.getItem(STORE.volume), localStorage.getItem(STORE.music)]
        if (on !== null) soundOn.value = on === 'true'
        if (vol !== null && Number.isFinite(Number(vol))) volume.value = Math.max(0, Math.min(100, Number(vol)))
        // The oldest version only had a switch.
        if (mus === null && localStorage.getItem('xenoslot-music-enabled') === 'false') musicVolume.value = 0
        if (mus !== null && Number.isFinite(Number(mus))) musicVolume.value = Math.max(0, Math.min(100, Number(mus)))
    } catch { /* storage blocked */ }
    // A detached scope: watchers of the first visit would stop with it.
    effectScope(true).run(() => {
        watch([soundOn, volume, musicVolume], () => {
            try {
                localStorage.setItem(STORE.enabled, String(soundOn.value))
                localStorage.setItem(STORE.volume, String(volume.value))
                localStorage.setItem(STORE.music, String(musicVolume.value))
            } catch { /* storage blocked */ }
            if (!ctx) return
            effects?.gain.setTargetAtTime(effectsLevel(), ctx.currentTime, 0.02)
            music?.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.02)
            syncMusic()
        })
    })
}

export function useXenoSlotSound() {
    initialize()
    return { soundOn, volume, musicVolume, play, setMusic, setHeat, duck, unlock, start, stop }
}

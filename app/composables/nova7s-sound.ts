// Supernova 7s sound playback: the synth's voices through one master bus with
// a touch of a steel room, the running loops, the band and the saved settings.
import {
    NOVA_GAPS,
    NOVA_LEVELS,
    NOVA_RECIPES,
    NovaBand,
    reelLoop,
    roomLoop,
    wheelLoop,
    type NovaLoop,
    type NovaSound,
    type NovaTrack
} from '~/utils/slots/nova7s-synth'
import { SynthVoice, synthWarmUp } from '~/utils/slots/synth-voice'

const STORAGE = { on: 'nova7s-sound-enabled', effects: 'nova7s-sound-volume', music: 'nova7s-music-volume' }
const MAX_VOICES = 40

const soundOn = ref(true)
const volume = ref(70)
const musicVolume = ref(45)

interface Bus {
    effects: GainNode
    music: GainNode
    out: DynamicsCompressorNode
}

let ctx: AudioContext | null = null
let bus: Bus | null = null
let band: NovaBand | null = null
let room: NovaLoop | null = null
let reels: NovaLoop | null = null
let wheel: NovaLoop | null = null
const voices: SynthVoice[] = []
const last = new Map<NovaSound, number>()
let playing = false
let track: NovaTrack = 'lounge'
let ready = false

const level = (percent: number) => (Math.max(0, Math.min(100, percent)) / 100) ** 1.4

function context(): AudioContext | null {
    if (!import.meta.client) return null
    if (!ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Ctx) return null
        ctx = new Ctx()
    }
    return ctx
}

/** A short, bright, metallic room, made of noise. */
function impulse(c: AudioContext): AudioBuffer {
    const length = Math.floor(c.sampleRate * 1.3)
    const buffer = c.createBuffer(2, length, c.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel)
        for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.4
    }
    return buffer
}

function buses(c: AudioContext): Bus {
    if (bus) return bus
    const out = c.createDynamicsCompressor()
    out.threshold.value = -16
    out.knee.value = 12
    out.ratio.value = 7
    out.attack.value = 0.004
    out.release.value = 0.22
    out.connect(c.destination)
    const effects = c.createGain()
    const music = c.createGain()
    effects.gain.value = level(volume.value)
    music.gain.value = level(musicVolume.value)
    effects.connect(out)
    music.connect(out)
    const verb = c.createConvolver()
    verb.buffer = impulse(c)
    const wet = c.createGain()
    wet.gain.value = 0.16
    effects.connect(verb)
    verb.connect(wet)
    wet.connect(out)
    bus = { effects, music, out }
    return bus
}

/** The context, but only while it really runs: sounds never queue up on a frozen clock. */
function running(): AudioContext | null {
    if (!soundOn.value) return null
    const c = context()
    if (!c) return null
    if (c.state !== 'running') {
        void c.resume().catch(() => {})
        return null
    }
    return c
}

function play(sound: NovaSound, options: { power?: number, pan?: number, gain?: number } = {}) {
    const c = running()
    if (!c || volume.value <= 0) return
    const now = performance.now()
    if (now - (last.get(sound) ?? -Infinity) < (NOVA_GAPS[sound] ?? 40)) return
    last.set(sound, now)
    while (voices.length >= MAX_VOICES) voices.shift()!.release()
    const voice = new SynthVoice(c, buses(c).effects, {
        level: NOVA_LEVELS[sound] * (options.gain ?? 1),
        pan: options.pan,
        pitch: 1 + (Math.random() - 0.5) * 0.03,
        start: c.currentTime + 0.004
    })
    voice.onDone = () => {
        const at = voices.indexOf(voice)
        if (at >= 0) voices.splice(at, 1)
    }
    voices.push(voice)
    NOVA_RECIPES[sound](voice, options.power ?? 0)
    voice.seal()
}

/** How much of the drums runs (0-1). */
function setReels(amount: number) {
    const c = running()
    if (!c) return
    if (amount <= 0) {
        reels?.stop()
        reels = null
        return
    }
    reels ??= reelLoop(c, buses(c).effects)
    reels.set(amount)
}

/** How fast the wheel turns (0-1). */
function setWheel(speed: number) {
    const c = running()
    if (!c) return
    if (speed <= 0.004) {
        wheel?.stop(0.4)
        wheel = null
        return
    }
    wheel ??= wheelLoop(c, buses(c).effects)
    wheel.set(speed)
}

function startBand() {
    const c = running()
    if (!c || !playing) return
    synthWarmUp(c)
    const b = buses(c)
    if (!room) {
        room = roomLoop(c, b.effects)
        room.set(1)
    }
    if (musicVolume.value <= 0) return
    band ??= new NovaBand(c, b.music)
    band.play(track)
}

function silence() {
    band?.stop()
    band = null
    for (const loop of [room, reels, wheel]) loop?.stop()
    room = reels = wheel = null
    for (const voice of voices.splice(0)) voice.release(0.03)
}

/** Call from any gesture: browsers only start audio then. */
function unlock() {
    if (!soundOn.value) return
    const c = context()
    if (!c) return
    if (c.state === 'running') {
        startBand()
        return
    }
    void c.resume().then(startBand).catch(() => {})
}

function start() {
    playing = true
    track = 'lounge'
    startBand()
}

function stop() {
    playing = false
    silence()
}

function setTrack(next: NovaTrack) {
    track = next
    startBand()
}

/** Turn the music down under something bigger (1 = back). */
function duck(amount: number) {
    band?.duck(amount)
}

function restore() {
    if (!import.meta.client || ready) return
    ready = true
    try {
        const on = localStorage.getItem(STORAGE.on)
        if (on !== null) soundOn.value = on === 'true'
        for (const [key, target] of [[STORAGE.effects, volume], [STORAGE.music, musicVolume]] as const) {
            const saved = localStorage.getItem(key)
            if (saved !== null && Number.isFinite(Number(saved))) target.value = Math.max(0, Math.min(100, Number(saved)))
        }
    } catch { /* storage blocked: the defaults will do */ }
    const save = (key: string, value: unknown) => {
        try {
            localStorage.setItem(key, String(value))
        } catch { /* storage blocked */ }
    }
    // Detached, or these watchers would stop with the first game that made them.
    effectScope(true).run(() => {
        watch(soundOn, (on) => {
            save(STORAGE.on, on)
            if (on) unlock()
            else silence()
        })
        watch(volume, (value) => {
            save(STORAGE.effects, value)
            if (ctx && bus) bus.effects.gain.setTargetAtTime(level(value), ctx.currentTime, 0.03)
        })
        watch(musicVolume, (value) => {
            save(STORAGE.music, value)
            if (ctx && bus) bus.music.gain.setTargetAtTime(level(value), ctx.currentTime, 0.03)
            if (value > 0) startBand()
            else {
                band?.stop()
                band = null
            }
        })
    })
}

export function useNova7sSound() {
    restore()
    return { soundOn, volume, musicVolume, play, setReels, setWheel, setTrack, duck, unlock, start, stop }
}

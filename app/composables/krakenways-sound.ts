// Kraken Ways' sound: effects and music from app/utils/slots/krakenways-synth.ts,
// both sent through a cold, long echo. Mute and the two volumes are remembered.
import { SynthVoice } from '~/utils/slots/synth-voice'
import { KW_COOLDOWNS, KW_LEVELS, KW_RECIPES, KwMusic, type KwMood, type KwSoundEvent } from '~/utils/slots/krakenways-synth'

const KEYS = { enabled: 'krakenways-sound-enabled', volume: 'krakenways-sound-volume', music: 'krakenways-music-volume' }
const MAX_VOICES = 26

const soundEnabled = ref(true)
const soundVolume = ref(70)
const musicVolume = ref(55)

interface Bus { effects: GainNode, music: GainNode, nodes: AudioNode[] }

let ctx: AudioContext | null = null
let bus: Bus | null = null
let music: KwMusic | null = null
let musicWanted = false
let mood: KwMood = 'idle'
let depth = 0
let initialized = false
const voices: SynthVoice[] = []
const lastAt = new Map<KwSoundEvent, number>()

const level = (v: number) => Math.max(0, Math.min(1, v / 100)) ** 1.4

/** A steel sphere full of air: a short, dense tail that darkens quickly. */
function echo(context: AudioContext): AudioBuffer {
    const length = Math.floor(context.sampleRate * 2.1)
    const buffer = context.createBuffer(2, length, context.sampleRate)
    for (let c = 0; c < 2; c++) {
        const data = buffer.getChannelData(c)
        let last = 0
        for (let i = 0; i < length; i++) {
            const f = i / length
            const soft = 0.25 + f * 0.7
            last = last * soft + (Math.random() * 2 - 1) * (1 - soft)
            data[i] = last * (1 - f) ** 3
        }
    }
    return buffer
}

function ensureBus(context: AudioContext): Bus {
    if (bus) return bus
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.knee.value = 12
    compressor.ratio.value = 9
    compressor.attack.value = 0.004
    compressor.release.value = 0.24
    compressor.connect(context.destination)
    const reverb = context.createConvolver()
    reverb.buffer = echo(context)
    const wet = context.createGain()
    wet.gain.value = 0.5
    reverb.connect(wet).connect(compressor)
    const effects = context.createGain()
    const musicBus = context.createGain()
    for (const input of [effects, musicBus]) {
        input.connect(compressor)
        input.connect(reverb)
    }
    effects.gain.value = level(soundVolume.value)
    musicBus.gain.value = level(musicVolume.value)
    bus = { effects, music: musicBus, nodes: [compressor, reverb, wet, effects, musicBus] }
    return bus
}

function running(): AudioContext | null {
    if (!import.meta.client || !soundEnabled.value) return null
    if (!ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Ctx) return null
        ctx = new Ctx()
    }
    if (ctx.state !== 'running') {
        // Scheduling on a frozen clock would play it all at once on resume.
        void ctx.resume().catch(() => {})
        return null
    }
    return ctx
}

function play(event: KwSoundEvent, options: { reel?: number, step?: number } = {}) {
    if (soundVolume.value <= 0) return
    const context = running()
    if (!context) return
    const now = performance.now()
    if (now - (lastAt.get(event) ?? -Infinity) < (KW_COOLDOWNS[event] ?? 0)) return
    lastAt.set(event, now)
    while (voices.length >= MAX_VOICES) voices.shift()!.release()
    const pan = options.reel === undefined ? 0 : (options.reel - 2.5) * 0.2
    const voice = new SynthVoice(context, ensureBus(context).effects, {
        level: KW_LEVELS[event] ?? 0.4, pan, pitch: event === 'stop' || event === 'thud' ? 0.94 + Math.random() * 0.12 : 1, start: context.currentTime + 0.005
    })
    voices.push(voice)
    voice.onDone = () => {
        const i = voices.indexOf(voice)
        if (i >= 0) voices.splice(i, 1)
    }
    KW_RECIPES[event](voice, options.step ?? 0)
    voice.seal()
}

function startMusic() {
    musicWanted = true
    if (music || musicVolume.value <= 0) return
    const context = running()
    if (!context) return
    music = new KwMusic(context, ensureBus(context).music)
    music.set(mood, depth)
}

function stopMusic() {
    music?.stop()
    music = null
}

function setMood(next: KwMood, at = 0) {
    mood = next
    depth = at
    music?.set(next, at)
}

/** From a gesture: browsers only let sound start there. */
function unlock() {
    if (!soundEnabled.value) return
    const context = running()
    if (context) {
        if (musicWanted && !music) startMusic()
    } else if (ctx) {
        void ctx.resume().then(() => {
            if (musicWanted && !music) startMusic()
        }).catch(() => {})
    }
}

function silence() {
    for (const voice of voices.splice(0)) voice.release(0.04)
    lastAt.clear()
}

/** Leaving the game: music off, effects off, the audio device released. */
function leave() {
    musicWanted = false
    mood = 'idle'
    depth = 0
    silence()
    stopMusic()
    const old = ctx
    const nodes = bus?.nodes ?? []
    ctx = null
    bus = null
    setTimeout(() => {
        for (const node of nodes) node.disconnect()
        void old?.close().catch(() => {})
    }, 500)
}

function initialize() {
    if (!import.meta.client || initialized) return
    initialized = true
    try {
        const enabled = localStorage.getItem(KEYS.enabled)
        if (enabled !== null) soundEnabled.value = enabled === 'true'
        for (const [key, target] of [[KEYS.volume, soundVolume], [KEYS.music, musicVolume]] as const) {
            const stored = localStorage.getItem(key)
            if (stored !== null && Number.isFinite(Number(stored))) target.value = Math.max(0, Math.min(100, Number(stored)))
        }
    } catch {
        // Storage blocked: keep the defaults.
    }
    const save = (key: string, value: unknown) => {
        try {
            localStorage.setItem(key, String(value))
        } catch { /* storage blocked */ }
    }
    // Detached: these outlive the component that first called this.
    effectScope(true).run(() => {
        watch(soundEnabled, (on) => {
            save(KEYS.enabled, on)
            if (!on) {
                silence()
                stopMusic()
            } else {
                unlock()
            }
        })
        watch(soundVolume, (v) => {
            save(KEYS.volume, v)
            if (ctx && bus) bus.effects.gain.setTargetAtTime(level(v), ctx.currentTime, 0.02)
        })
        watch(musicVolume, (v) => {
            save(KEYS.music, v)
            if (ctx && bus) bus.music.gain.setTargetAtTime(level(v), ctx.currentTime, 0.02)
            if (v > 0 && musicWanted && !music) startMusic()
        })
    })
}

export function useKrakenWaysSound() {
    initialize()
    return { soundEnabled, soundVolume, musicVolume, play, unlock, silence, startMusic, setMood, leave }
}

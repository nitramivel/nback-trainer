import { LETTERS } from '../engine'

/** Bluetooth can report large latencies; beyond this, shifting the sound does more harm than good. */
const MAX_LATENCY_S = 0.3
const LOAD_TIMEOUT_MS = 8000
const RESUME_TIMEOUT_MS = 1500

const timeout = (ms: number) =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))

/**
 * Plays the letter clips on the Web Audio clock. Files are fetched at startup, before any audio
 * context exists; the context itself is only created inside a user gesture, as iOS requires.
 */
export class AudioPlayer {
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private files: Promise<ArrayBuffer[]> | null = null
  private buffers: AudioBuffer[] | null = null
  private playing = new Set<AudioBufferSourceNode>()
  private volume = 0.8
  /** After an interruption iOS can report "running" yet stay silent, so the context is rebuilt. */
  private stale = false
  onInterrupted: (() => void) | null = null

  preload(): Promise<ArrayBuffer[]> {
    this.files ??= Promise.all(
      LETTERS.map(async (letter) => {
        const res = await fetch(`${import.meta.env.BASE_URL}audio/${letter.toLowerCase()}.wav`)
        if (!res.ok) throw new Error(`Could not load the clip for ${letter}`)
        return res.arrayBuffer()
      }),
    ).catch((error) => {
      this.files = null // allow a retry
      throw error
    })
    return this.files
  }

  setVolume(volume: number): void {
    this.volume = volume
    if (this.gain) this.gain.gain.value = volume
  }

  markStale(): void {
    this.stale = true
  }

  /** Must be called synchronously from a tap or key press. Safe to call repeatedly. */
  unlock(): void {
    if (this.context && (this.stale || this.context.state === 'closed')) {
      const old = this.context
      old.onstatechange = null
      if (old.state !== 'closed') void old.close().catch(() => {})
      this.context = null
      this.playing.clear()
    }
    this.stale = false
    if (!this.context) {
      if (typeof AudioContext === 'undefined') return
      const context = new AudioContext({ latencyHint: 'interactive' })
      this.gain = context.createGain()
      this.gain.gain.value = this.volume
      this.gain.connect(context.destination)
      context.onstatechange = () => {
        if (context === this.context && context.state !== 'running') this.onInterrupted?.()
      }
      this.context = context
      // Playing one silent sample inside the gesture is what actually unlocks output on iOS.
      const silent = context.createBufferSource()
      silent.buffer = context.createBuffer(1, 1, context.sampleRate)
      silent.connect(context.destination)
      silent.start()
    }
    if (this.context.state !== 'running') void this.context.resume().catch(() => {})
  }

  /** Resolves once clips are decoded and the audio clock is running; rejects if sound can't work. */
  async ready(): Promise<void> {
    const context = this.context
    if (!context) throw new Error('This browser has no Web Audio support')
    // iOS 17+: play through the silent switch, as media apps do.
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'playback'
    if (!this.buffers) {
      const files = await Promise.race([this.preload(), timeout(LOAD_TIMEOUT_MS)])
      // decodeAudioData takes ownership of its input, so hand it a copy.
      this.buffers = await Promise.all(files.map((f) => context.decodeAudioData(f.slice(0))))
    }
    if (context.state !== 'running') await Promise.race([context.resume(), timeout(RESUME_TIMEOUT_MS)])
  }

  /** Plays a letter so that it is heard at `atMs` on the performance.now() clock. */
  play(letter: number, atMs: number = performance.now()): void {
    const { context, gain } = this
    const buffer = this.buffers?.[letter]
    if (!context || !gain || !buffer) return
    const latency = Math.min(context.outputLatency || context.baseLatency || 0, MAX_LATENCY_S)
    const when = context.currentTime + (atMs - performance.now()) / 1000 - latency
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(gain)
    source.onended = () => this.playing.delete(source)
    this.playing.add(source)
    source.start(Math.max(context.currentTime, when))
  }

  /** Silences everything, including clips that are scheduled but not yet audible. */
  stopAll(): void {
    for (const source of this.playing) {
      source.onended = null
      source.stop()
    }
    this.playing.clear()
  }
}

export const audio = new AudioPlayer()

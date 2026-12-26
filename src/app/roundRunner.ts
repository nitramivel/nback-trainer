import {
  createRound,
  finish,
  interrupt,
  isMatch,
  missedOn,
  momentAt,
  pause,
  respond,
  resume,
  trialOnset,
  type Modality,
  type RoundResults,
  type RoundState,
  type RoundTiming,
  type Sequence,
} from '../engine'

export const LEAD_IN_MS = 3000
/** Clips are handed to the audio clock this far ahead, which also leaves room to offset latency. */
const AUDIO_LOOKAHEAD_MS = 500
/** Showing "missed" overlaps the next trial, so it is brief. */
const MISSED_MARK_MS = 800
/** With no frame for this long the screen was frozen or asleep, even if no event told us. */
const FROZEN_MS = 1000

export type Mark = 'idle' | 'pressed' | 'hit' | 'false-alarm' | 'missed'

/** Everything the game screen draws. A new object is published only when something changes. */
export interface RoundView {
  status: RoundState['status']
  /** 3, 2, 1 before the first trial or after resuming; otherwise 0. */
  countdown: number
  trial: number
  stimulusOn: boolean
  marks: Partial<Record<Modality, Mark>>
}

export interface RunnerDeps {
  now(): number
  requestFrame(callback: () => void): number
  cancelFrame(id: number): void
  playLetter(letter: number, atMs: number): void
  stopAudio(): void
  onView(view: RoundView): void
  onFinish(results: RoundResults): void
}

/** Drives the pure round engine from a clock and animation frames. Knows nothing about React or the DOM. */
export class RoundRunner {
  private round: RoundState
  private view: RoundView
  private frame: number | null = null
  private lastFrameAt: number
  private audioScheduledUpTo = -1

  constructor(
    private sequence: Sequence,
    timing: RoundTiming,
    private options: { feedback: boolean },
    private deps: RunnerDeps,
  ) {
    this.lastFrameAt = deps.now()
    this.round = createRound(sequence, timing, this.lastFrameAt + LEAD_IN_MS)
    this.view = this.currentView(this.lastFrameAt)
  }

  start(): void {
    this.deps.onView(this.view)
    this.schedule()
  }

  /** Returns true if the press was accepted. */
  press(modality: Modality, at: number): boolean {
    const { state, outcome } = respond(this.round, modality, at)
    if (outcome === 'ignored') return false
    this.round = state
    this.publish(this.deps.now())
    return true
  }

  pause(): void {
    this.round = pause(this.round, this.deps.now())
    if (this.round.status === 'paused') this.halt()
  }

  resume(): void {
    if (this.round.status !== 'paused') return
    const now = this.deps.now()
    this.audioScheduledUpTo = this.round.firstTrial - 1
    this.round = resume(this.round, now + LEAD_IN_MS)
    this.lastFrameAt = now
    this.publish(now)
    this.schedule()
  }

  interrupt(): void {
    if (this.round.status !== 'running') return
    this.round = interrupt(this.round)
    this.halt()
  }

  /** Abandons the round without reporting anything. */
  dispose(): void {
    this.cancelFrame()
    this.deps.stopAudio()
  }

  private halt(): void {
    this.dispose()
    this.publish(this.deps.now())
  }

  private cancelFrame(): void {
    if (this.frame !== null) this.deps.cancelFrame(this.frame)
    this.frame = null
  }

  private schedule(): void {
    this.frame = this.deps.requestFrame(this.tick)
  }

  private tick = (): void => {
    this.frame = null
    const now = this.deps.now()
    if (now - this.lastFrameAt > FROZEN_MS) {
      this.interrupt()
      return
    }
    this.lastFrameAt = now

    const finished = finish(this.round, now)
    if (finished) {
      this.round = finished.state
      this.deps.onFinish(finished.results)
      return
    }
    this.scheduleAudio(now)
    this.publish(now)
    this.schedule()
  }

  private scheduleAudio(now: number): void {
    const letters = this.sequence.stimuli.audio
    const next = this.audioScheduledUpTo + 1
    if (!letters || next >= letters.length) return
    const onset = trialOnset(this.round, next)
    if (onset - now > AUDIO_LOOKAHEAD_MS) return
    this.audioScheduledUpTo = next
    this.deps.playLetter(letters[next]!, onset)
  }

  private currentView(now: number): RoundView {
    const { round, sequence } = this
    const { phase, trial, elapsedMs } = momentAt(round, now)
    const running = round.status === 'running'
    const counting = phase === 'lead-in'
    const showMissed =
      this.options.feedback && !counting && trial > round.firstTrial && elapsedMs < MISSED_MARK_MS
    const missed = showMissed ? missedOn(round, trial - 1) : []

    const marks: RoundView['marks'] = {}
    for (const m of sequence.modalities) {
      const answered = !counting && (round.responses[m]![trial] ?? null) !== null
      if (!answered) marks[m] = missed.includes(m) ? 'missed' : 'idle'
      else if (!this.options.feedback) marks[m] = 'pressed'
      else marks[m] = isMatch(sequence.stimuli[m]!, trial, sequence.level) ? 'hit' : 'false-alarm'
    }
    return {
      status: round.status,
      countdown: running && counting ? Math.ceil(-elapsedMs / (LEAD_IN_MS / 3)) : 0,
      trial: Math.max(trial, round.firstTrial),
      stimulusOn: running && phase === 'stimulus',
      marks,
    }
  }

  private publish(now: number): void {
    const next = this.currentView(now)
    if (sameView(this.view, next)) return
    this.view = next
    this.deps.onView(next)
  }
}

function sameView(a: RoundView, b: RoundView): boolean {
  return (
    a.status === b.status &&
    a.countdown === b.countdown &&
    a.trial === b.trial &&
    a.stimulusOn === b.stimulusOn &&
    Object.keys(b.marks).every((m) => a.marks[m as Modality] === b.marks[m as Modality])
  )
}

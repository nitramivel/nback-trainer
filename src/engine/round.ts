import { scoreRound, type Responses, type RoundResults } from './scoring'
import { isMatch, type Sequence } from './sequence'
import type { Modality } from './types'

/**
 * A round as a pure state machine. It never reads a clock: callers pass `now` in milliseconds
 * from any monotonic source. Every onset is startAt + trial * intervalMs, so errors in when the
 * caller happens to run never accumulate.
 */
export interface RoundTiming {
  stimulusMs: number
  intervalMs: number
}

export type RoundStatus = 'running' | 'paused' | 'interrupted' | 'finished'

export interface RoundState {
  readonly sequence: Sequence
  readonly timing: RoundTiming
  /** Clock time of trial 0's onset. Shifts forward when the round resumes from a pause. */
  readonly startAt: number
  readonly status: RoundStatus
  /** Where this run began: 0, or the replayed trial after a resume. Earlier trials are closed. */
  readonly firstTrial: number
  readonly responses: Readonly<Responses>
}

export interface RoundMoment {
  phase: 'lead-in' | 'stimulus' | 'gap' | 'over'
  /** Index of the current trial; firstTrial - 1 during the lead-in, sequence.length once over. */
  trial: number
  /** Milliseconds since this trial's onset; during the lead-in, the (negative) time until the first. */
  elapsedMs: number
}

export type ResponseOutcome = 'hit' | 'false-alarm' | 'ignored'

export function createRound(sequence: Sequence, timing: RoundTiming, startAt: number): RoundState {
  if (!(timing.stimulusMs > 0 && timing.stimulusMs < timing.intervalMs)) {
    throw new Error('The stimulus must be shorter than the trial interval')
  }
  const responses: Responses = {}
  for (const m of sequence.modalities) responses[m] = Array<number | null>(sequence.length).fill(null)
  return { sequence, timing, startAt, status: 'running', firstTrial: 0, responses }
}

export function trialOnset(state: RoundState, trial: number): number {
  return state.startAt + trial * state.timing.intervalMs
}

export function endTime(state: RoundState): number {
  return trialOnset(state, state.sequence.length)
}

export function momentAt(state: RoundState, now: number): RoundMoment {
  const { intervalMs, stimulusMs } = state.timing
  const untilFirst = trialOnset(state, state.firstTrial) - now
  if (untilFirst > 0) return { phase: 'lead-in', trial: state.firstTrial - 1, elapsedMs: -untilFirst }
  const t = now - state.startAt
  const trial = Math.floor(t / intervalMs)
  if (trial >= state.sequence.length) {
    return { phase: 'over', trial: state.sequence.length, elapsedMs: now - endTime(state) }
  }
  const elapsedMs = t - trial * intervalMs
  return { phase: elapsedMs < stimulusMs ? 'stimulus' : 'gap', trial, elapsedMs }
}

/** Records a response at `now`. Only the first one per modality per trial counts. */
export function respond(
  state: RoundState,
  modality: Modality,
  now: number,
): { state: RoundState; outcome: ResponseOutcome; trial: number } {
  const { trial, elapsedMs } = momentAt(state, now)
  const row = state.responses[modality]
  if (state.status !== 'running' || !row || trial < state.firstTrial || trial >= row.length || row[trial] !== null) {
    return { state, outcome: 'ignored', trial }
  }
  const next = row.slice()
  next[trial] = elapsedMs
  const hit = isMatch(state.sequence.stimuli[modality]!, trial, state.sequence.level)
  return {
    state: { ...state, responses: { ...state.responses, [modality]: next } },
    outcome: hit ? 'hit' : 'false-alarm',
    trial,
  }
}

/** Modalities that matched on `trial` but got no response. */
export function missedOn(state: RoundState, trial: number): Modality[] {
  return state.sequence.modalities.filter(
    (m) =>
      isMatch(state.sequence.stimuli[m]!, trial, state.sequence.level) && state.responses[m]![trial] === null,
  )
}

/** A pause the user asked for. The round can be resumed. */
export function pause(state: RoundState, now: number): RoundState {
  if (state.status !== 'running') return state
  const { phase, trial } = momentAt(state, now)
  if (phase === 'over') return state
  return { ...state, status: 'paused', firstTrial: Math.max(state.firstTrial, trial) }
}

/** Replays the paused trial from its onset at `resumeAt`, discarding any response to it. */
export function resume(state: RoundState, resumeAt: number): RoundState {
  if (state.status !== 'paused') return state
  const trial = state.firstTrial
  const responses: Responses = {}
  for (const m of state.sequence.modalities) {
    responses[m] = state.responses[m]!.map((rt, i) => (i >= trial ? null : rt))
  }
  return { ...state, status: 'running', startAt: resumeAt - trial * state.timing.intervalMs, responses }
}

/** A call, lock screen or app switch. Final: the round can only be restarted and is never scored. */
export function interrupt(state: RoundState): RoundState {
  return state.status === 'running' ? { ...state, status: 'interrupted' } : state
}

/** Scores the round once its last trial's response window has closed; otherwise returns null. */
export function finish(state: RoundState, now: number): { state: RoundState; results: RoundResults } | null {
  if (state.status !== 'running' || momentAt(state, now).phase !== 'over') return null
  return { state: { ...state, status: 'finished' }, results: scoreRound(state.sequence, state.responses) }
}

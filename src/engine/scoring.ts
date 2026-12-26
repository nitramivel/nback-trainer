import { isMatch, type Sequence } from './sequence'
import type { Modality } from './types'

export interface ModalityResult {
  hits: number
  misses: number
  falseAlarms: number
  correctRejections: number
  /** Milliseconds from stimulus onset to response, for hits only, in trial order. */
  hitTimesMs: number[]
}

/** Response times in ms from trial onset; null where the user did not respond. */
export type Responses = Partial<Record<Modality, (number | null)[]>>
export type RoundResults = Partial<Record<Modality, ModalityResult>>

export function scoreModality(
  values: readonly number[],
  responses: readonly (number | null)[],
  level: number,
): ModalityResult {
  const r: ModalityResult = { hits: 0, misses: 0, falseAlarms: 0, correctRejections: 0, hitTimesMs: [] }
  values.forEach((_, trial) => {
    const rt = responses[trial] ?? null
    if (isMatch(values, trial, level)) {
      if (rt === null) r.misses++
      else {
        r.hits++
        r.hitTimesMs.push(Math.round(rt))
      }
    } else if (rt === null) r.correctRejections++
    else r.falseAlarms++
  })
  return r
}

export function scoreRound(seq: Sequence, responses: Responses): RoundResults {
  const out: RoundResults = {}
  for (const m of seq.modalities) out[m] = scoreModality(seq.stimuli[m]!, responses[m] ?? [], seq.level)
  return out
}

type Counts = Pick<ModalityResult, 'hits' | 'misses' | 'falseAlarms'>

/** hits / (hits + misses + false alarms), or null ("n/a") when there is nothing to divide by. */
export function score(r: Counts): number | null {
  const denominator = r.hits + r.misses + r.falseAlarms
  return denominator === 0 ? null : r.hits / denominator
}

export function errors(r: Counts): number {
  return r.misses + r.falseAlarms
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

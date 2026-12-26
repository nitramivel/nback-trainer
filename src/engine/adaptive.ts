import { errors, type RoundResults } from './scoring'
import { clampLevel, MAX_LEVEL, MIN_LEVEL, MODALITIES, type Modality } from './types'

export const MAX_ERRORS_TO_LEVEL_UP = 2
export const MAX_ERRORS_TO_STAY = 5

export type LevelReason =
  | 'manual'
  | 'mastered' // every modality has 2 or fewer errors
  | 'mastered-at-max'
  | 'struggled' // some modality has more than 5 errors
  | 'struggled-at-min'
  | 'steady'

export interface LevelDecision {
  from: number
  to: number
  reason: LevelReason
  /** The modalities whose error counts drove the decision. */
  because: Modality[]
}

export function decideLevel(level: number, results: RoundResults, adaptive: boolean): LevelDecision {
  const from = clampLevel(level)
  const active = MODALITIES.filter((m) => results[m])
  if (!adaptive || active.length === 0) return { from, to: from, reason: 'manual', because: [] }

  const over = (limit: number) => active.filter((m) => errors(results[m]!) > limit)

  const struggling = over(MAX_ERRORS_TO_STAY)
  if (struggling.length > 0) {
    return from === MIN_LEVEL
      ? { from, to: from, reason: 'struggled-at-min', because: struggling }
      : { from, to: from - 1, reason: 'struggled', because: struggling }
  }
  const holdingBack = over(MAX_ERRORS_TO_LEVEL_UP)
  if (holdingBack.length === 0) {
    return from === MAX_LEVEL
      ? { from, to: from, reason: 'mastered-at-max', because: active }
      : { from, to: from + 1, reason: 'mastered', because: active }
  }
  return { from, to: from, reason: 'steady', because: holdingBack }
}

import {
  MODALITIES,
  MODES,
  decideLevel,
  type LevelDecision,
  type LevelReason,
  type Modality,
  type ModalityResult,
  type Mode,
  type RoundResults,
} from '../engine'
import { toDay, type Day } from './dates'
import { isRecord } from './settings'

/** One completed, scored round. Interrupted or abandoned rounds are never turned into one. */
export interface RoundRecord {
  id: string
  /** When the round was completed, epoch ms. */
  completedAt: number
  day: Day
  mode: Mode
  modalities: Modality[]
  level: number
  trials: number
  stimulusMs: number
  intervalMs: number
  lures: boolean
  results: RoundResults
  decision: LevelDecision
}

export interface RoundInfo {
  mode: Mode
  modalities: Modality[]
  level: number
  adaptive: boolean
  trials: number
  stimulusMs: number
  intervalMs: number
  lures: boolean
}

export function buildRecord(info: RoundInfo, results: RoundResults, completedAt: Date): RoundRecord {
  const { adaptive, ...rest } = info
  return {
    // randomUUID needs a secure context; fall back so plain-http LAN testing still works.
    id: globalThis.crypto?.randomUUID?.() ?? `${completedAt.getTime()}-${Math.random().toString(36).slice(2)}`,
    completedAt: completedAt.getTime(),
    day: toDay(completedAt),
    ...rest,
    results,
    decision: decideLevel(info.level, results, adaptive),
  }
}

const REASONS: LevelReason[] = [
  'manual',
  'mastered',
  'mastered-at-max',
  'struggled',
  'struggled-at-min',
  'steady',
]
const int = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max

function parseResult(raw: unknown): ModalityResult | null {
  if (!isRecord(raw)) return null
  const { hits, misses, falseAlarms, correctRejections, hitTimesMs } = raw
  if (![hits, misses, falseAlarms, correctRejections].every((x) => int(x, 0, 1000))) return null
  if (!Array.isArray(hitTimesMs) || hitTimesMs.length > 1000 || !hitTimesMs.every((x) => int(x, 0, 60_000))) return null
  return { hits, misses, falseAlarms, correctRejections, hitTimesMs } as ModalityResult
}

/** Validates an untrusted record from a backup file, copying only known fields. Null if malformed. */
export function parseRecord(raw: unknown): RoundRecord | null {
  if (!isRecord(raw) || !isRecord(raw.results) || !isRecord(raw.decision)) return null
  const { id, completedAt, day, mode, modalities, level, trials, stimulusMs, intervalMs, lures, decision } = raw
  if (typeof id !== 'string' || id.length === 0 || id.length > 80) return null
  if (!int(completedAt, 0, 8.64e15)) return null
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return null
  if (!MODES.includes(mode as Mode) || typeof lures !== 'boolean') return null
  if (!Array.isArray(modalities) || modalities.length === 0) return null
  const active = MODALITIES.filter((m) => modalities.includes(m))
  if (active.length !== modalities.length) return null
  if (!int(level, 1, 9) || !int(trials, 1, 1000) || !int(stimulusMs, 1, 60_000) || !int(intervalMs, 1, 60_000)) {
    return null
  }
  const results: RoundResults = {}
  for (const m of active) {
    const r = parseResult(raw.results[m])
    if (!r) return null
    results[m] = r
  }
  const { from, to, reason, because } = decision
  if (!int(from, 1, 9) || !int(to, 1, 9) || !REASONS.includes(reason as LevelReason) || !Array.isArray(because)) {
    return null
  }
  return {
    id,
    completedAt,
    day,
    mode: mode as Mode,
    modalities: active,
    level,
    trials,
    stimulusMs,
    intervalMs,
    lures,
    results,
    decision: { from, to, reason: reason as LevelReason, because: active.filter((m) => because.includes(m)) },
  }
}

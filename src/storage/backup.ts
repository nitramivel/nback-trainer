import { errors, median, score } from '../engine'
import { parseRecord, type RoundRecord } from './records'
import { isRecord, sanitizeLevels, sanitizeSettings, type Levels, type Settings } from './settings'

const APP_ID = 'nback-trainer'
const FORMAT = 1

export interface AppData {
  settings: Settings
  levels: Levels
  rounds: RoundRecord[]
}

export function toJson(data: AppData, exportedAt: Date): string {
  return JSON.stringify({ app: APP_ID, format: FORMAT, exportedAt: exportedAt.toISOString(), ...data }, null, 2)
}

export interface ParsedBackup extends AppData {
  /** Rounds in the file that were malformed and left out. */
  skipped: number
}

/** Throws an Error with a user-readable message when the file isn't a usable backup. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!isRecord(raw) || raw.app !== APP_ID || !Array.isArray(raw.rounds)) {
    throw new Error('This file is not an N-Back Trainer backup.')
  }
  if (typeof raw.format !== 'number' || raw.format > FORMAT) {
    throw new Error('This backup was made by a newer version of the app. Update the app and try again.')
  }
  const byId = new Map<string, RoundRecord>()
  let skipped = 0
  for (const item of raw.rounds) {
    const record = parseRecord(item)
    if (record) byId.set(record.id, record)
    else skipped++
  }
  return {
    settings: sanitizeSettings(raw.settings),
    levels: sanitizeLevels(raw.levels),
    rounds: sortRounds([...byId.values()]),
    skipped,
  }
}

export function sortRounds(rounds: RoundRecord[]): RoundRecord[] {
  return rounds.sort((a, b) => a.completedAt - b.completedAt)
}

const CSV_COLUMNS = [
  'round_id',
  'completed_at',
  'day',
  'mode',
  'level',
  'level_after',
  'level_reason',
  'trials',
  'stimulus_ms',
  'interval_ms',
  'lures',
  'modality',
  'hits',
  'misses',
  'false_alarms',
  'correct_rejections',
  'errors',
  'score',
  'median_reaction_ms',
] as const

/** One row per round and modality. An undefined score or reaction time is written as "n/a". */
export function toCsv(rounds: readonly RoundRecord[]): string {
  const rows = rounds.flatMap((r) =>
    r.modalities.map((m) => {
      const x = r.results[m]!
      return [
        r.id,
        new Date(r.completedAt).toISOString(),
        r.day,
        r.mode,
        r.level,
        r.decision.to,
        r.decision.reason,
        r.trials,
        r.stimulusMs,
        r.intervalMs,
        r.lures,
        m,
        x.hits,
        x.misses,
        x.falseAlarms,
        x.correctRejections,
        errors(x),
        score(x)?.toFixed(4) ?? 'n/a',
        median(x.hitTimesMs) ?? 'n/a',
      ]
    }),
  )
  return [CSV_COLUMNS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

function csvCell(value: string | number | boolean): string {
  let s = String(value)
  // An imported id could start a formula in a spreadsheet; neutralise it.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

import { median, MODALITIES, score, type Modality } from '../engine'
import { addDays, formatDay, weekday, type Day } from './dates'
import { modeKey, type Settings } from './settings'
import type { RoundRecord } from './records'

/** Up to this many rounds, each gets its own point; beyond it they are grouped. */
const MAX_POINTS = 40

/** A point on the time axis: one round, one day or one week of rounds. */
export interface Bucket {
  label: string
  rounds: RoundRecord[]
}

export const roundKey = (r: RoundRecord) => modeKey(r.mode, r.modalities)

/** Mode groups that have data, the current mode first, then most played. */
export function playedKeys(rounds: readonly RoundRecord[], current: string): string[] {
  const counts = new Map<string, number>()
  for (const r of rounds) counts.set(roundKey(r), (counts.get(roundKey(r)) ?? 0) + 1)
  return [...counts.keys()].sort(
    (a, b) => Number(b === current) - Number(a === current) || counts.get(b)! - counts.get(a)!,
  )
}

export function bucketRounds(rounds: readonly RoundRecord[]): { unit: 'round' | 'day' | 'week'; buckets: Bucket[] } {
  if (rounds.length <= MAX_POINTS) {
    return {
      unit: 'round',
      buckets: rounds.map((r, i) => ({ label: `Round ${i + 1}, ${formatDay(r.day)}`, rounds: [r] })),
    }
  }
  const byDay = groupBy(rounds, (r) => r.day)
  if (byDay.size <= MAX_POINTS * 2) {
    return { unit: 'day', buckets: [...byDay].map(([day, rs]) => ({ label: formatDay(day), rounds: rs })) }
  }
  const byWeek = groupBy(rounds, (r) => addDays(r.day, -weekday(r.day)))
  return {
    unit: 'week',
    buckets: [...byWeek].map(([day, rs]) => ({ label: `Week of ${formatDay(day)}`, rounds: rs })),
  }
}

function groupBy(rounds: readonly RoundRecord[], key: (r: RoundRecord) => Day): Map<Day, RoundRecord[]> {
  const out = new Map<Day, RoundRecord[]>()
  for (const r of rounds) {
    const k = key(r)
    const list = out.get(k)
    if (list) list.push(r)
    else out.set(k, [r])
  }
  return new Map([...out].sort(([a], [b]) => (a < b ? -1 : 1)))
}

export function averageLevel({ rounds }: Bucket): number {
  return rounds.reduce((sum, r) => sum + r.level, 0) / rounds.length
}

/** Score over all the bucket's trials pooled together, so short days don't count double. */
export function pooledScore({ rounds }: Bucket, m: Modality): number | null {
  const total = { hits: 0, misses: 0, falseAlarms: 0 }
  for (const r of rounds) {
    const x = r.results[m]
    if (!x) continue
    total.hits += x.hits
    total.misses += x.misses
    total.falseAlarms += x.falseAlarms
  }
  return score(total)
}

export function medianReaction({ rounds }: Bucket, m: Modality): number | null {
  return median(rounds.flatMap((r) => r.results[m]?.hitTimesMs ?? []))
}

export function modalitiesIn(rounds: readonly RoundRecord[]): Modality[] {
  return MODALITIES.filter((m) => rounds.some((r) => r.results[m]))
}

export interface CalendarDay {
  day: Day
  rounds: number
  /** Whether that day's rounds reach the current daily goal. */
  goal: boolean
}

/** The days of a month ("YYYY-MM"), with blanks so the first lands on its weekday (Monday first). */
export function monthDays(
  month: string,
  rounds: readonly RoundRecord[],
  goal: Settings['roundsPerDay'],
): (CalendarDay | null)[] {
  const counts = new Map<Day, number>()
  for (const r of rounds) counts.set(r.day, (counts.get(r.day) ?? 0) + 1)
  const first = `${month}-01`
  const out: (CalendarDay | null)[] = Array(weekday(first)).fill(null)
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) {
    const n = counts.get(day) ?? 0
    out.push({ day, rounds: n, goal: n >= goal })
  }
  return out
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}

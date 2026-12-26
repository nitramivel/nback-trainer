import { describe, expect, it } from 'vitest'
import { levelHeadline, levelReason } from '../../src/app/labels'
import type { ModalityResult } from '../../src/engine'
import { buildRecord, type RoundRecord } from '../../src/storage/records'
import { averageLevel, bucketRounds, medianReaction, monthDays, playedKeys, pooledScore, shiftMonth } from '../../src/storage/stats'

const result = (hits: number, falseAlarms: number, ms: number[] = []): ModalityResult => ({
  hits,
  misses: 6 - hits,
  falseAlarms,
  correctRejections: 16 - falseAlarms,
  hitTimesMs: ms,
})
const round = (date: Date, level: number, position: ModalityResult, audio = result(6, 0)): RoundRecord =>
  buildRecord(
    { mode: 'dual', modalities: ['position', 'audio'], level, adaptive: true, trials: 20 + level, stimulusMs: 500, intervalMs: 3000, lures: false },
    { position, audio },
    date,
  )

describe('trends', () => {
  it('pools trials rather than averaging percentages', () => {
    const bucket = { label: '', rounds: [round(new Date(2026, 0, 1), 2, result(6, 0, [500, 900])), round(new Date(2026, 0, 1), 3, result(0, 6, []))] }
    expect(pooledScore(bucket, 'position')).toBeCloseTo(6 / 18)
    expect(pooledScore(bucket, 'color')).toBeNull()
    expect(medianReaction(bucket, 'position')).toBe(700)
    expect(averageLevel(bucket)).toBe(2.5)
  })

  it('shows rounds, then days, then weeks as history grows', () => {
    const perDay = (days: number, each: number) =>
      Array.from({ length: days * each }, (_, i) => round(new Date(2026, 0, 1 + Math.floor(i / each), 12), 2, result(6, 0)))
    expect(bucketRounds(perDay(4, 10))).toMatchObject({ unit: 'round', buckets: { length: 40 } })
    expect(bucketRounds(perDay(10, 5))).toMatchObject({ unit: 'day', buckets: { length: 10 } })
    const weeks = bucketRounds(perDay(140, 1))
    expect(weeks.unit).toBe('week')
    expect(weeks.buckets.reduce((n, b) => n + b.rounds.length, 0)).toBe(140)
  })

  it('lists the current mode first', () => {
    const custom = { ...round(new Date(), 2, result(6, 0)), mode: 'position' as const, modalities: ['position' as const] }
    const rounds = [round(new Date(), 2, result(6, 0)), round(new Date(), 2, result(6, 0)), custom]
    expect(playedKeys(rounds, 'position')).toEqual(['position', 'dual'])
    expect(playedKeys(rounds, 'audio')).toEqual(['dual', 'position'])
  })
})

it('lays out a month from Monday and marks goal days', () => {
  const days = monthDays('2026-02', [round(new Date(2026, 1, 28, 8), 2, result(6, 0))], 1) // starts on a Sunday
  expect(days.slice(0, 7).map((d) => d?.day ?? null)).toEqual([null, null, null, null, null, null, '2026-02-01'])
  expect(days).toHaveLength(6 + 28)
  expect(days.at(-1)).toEqual({ day: '2026-02-28', rounds: 1, goal: true })
  expect(shiftMonth('2026-01', -1)).toBe('2025-12')
})

it('explains level changes in plain words', () => {
  const up = round(new Date(), 2, result(5, 0))
  expect(levelHeadline(up)).toBe('Up to 3-back')
  expect(levelReason(up)).toBe('Position had 1 error and Audio had 0 errors. 2 or fewer in each moves you up.')
  const down = round(new Date(), 2, result(3, 4))
  expect(levelHeadline(down)).toBe('Down to 1-back')
  expect(levelReason(down)).toBe('Position had 7 errors. More than 5 moves you down.')
  const same = round(new Date(), 2, result(3, 0))
  expect(levelHeadline(same)).toBe('Staying at 2-back')
  expect(levelReason(same)).toBe('Position had 3 errors. You need 2 or fewer in each to move up.')
})

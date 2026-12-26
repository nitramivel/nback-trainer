import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { parseBackup, toCsv, toJson } from '../../src/storage/backup'
import { addDays, streak, toDay, weekday } from '../../src/storage/dates'
import { openStore } from '../../src/storage/db'
import { buildRecord, type RoundRecord } from '../../src/storage/records'
import { DEFAULT_SETTINGS, modeKey, sanitizeLevels, sanitizeSettings } from '../../src/storage/settings'

const record = (day: number, hits = 6): RoundRecord =>
  buildRecord(
    { mode: 'position', modalities: ['position'], level: 2, adaptive: true, trials: 22, stimulusMs: 500, intervalMs: 3000, lures: false },
    { position: { hits, misses: 6 - hits, falseAlarms: 0, correctRejections: 16, hitTimesMs: Array(hits).fill(640) } },
    new Date(2026, 2, day, 23, 59),
  )

describe('database', () => {
  it('stores rounds, levels and settings, and clears them all', async () => {
    const store = await openStore('t1')
    expect(store.persistent).toBe(true)
    expect(await store.load()).toEqual({ settings: DEFAULT_SETTINGS, levels: {}, rounds: [] })
    const [b, a] = [record(2), record(1)]
    await store.saveRound(b)
    await store.addRounds([a])
    await store.saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark' })
    const data = await store.load()
    expect(data.rounds.map((r) => r.id)).toEqual([a.id, b.id])
    expect(data.levels).toEqual({ position: 3 })
    expect(data.settings.theme).toBe('dark')
    await store.clear()
    expect((await store.load()).rounds).toEqual([])
  })
})

describe('backup', () => {
  const data = { settings: { ...DEFAULT_SETTINGS, volume: 0.3 }, levels: { dual: 4 }, rounds: [record(1), record(2, 0)] }

  it('round-trips through JSON', () => {
    expect(parseBackup(toJson(data, new Date()))).toEqual({ ...data, skipped: 0 })
  })

  it('skips malformed rounds and repairs bad settings', () => {
    const raw = JSON.parse(toJson(data, new Date()))
    raw.rounds.push({ id: 'x' }, null, { ...raw.rounds[0], id: 'y', level: 99 })
    raw.settings.intervalMs = -5
    raw.settings.mode = '<script>'
    raw.levels = { dual: 40, evil: 3 }
    const parsed = parseBackup(JSON.stringify(raw))
    expect(parsed.skipped).toBe(3)
    expect(parsed.rounds).toHaveLength(2)
    expect(parsed.settings).toMatchObject({ mode: 'dual', intervalMs: 1500 })
    expect(parsed.levels).toEqual({ dual: 9 })
  })

  it.each([
    ['nonsense', /not valid JSON/],
    ['{}', /not an N-Back/],
    ['{"app":"nback-trainer","format":99,"rounds":[]}', /newer version/],
  ])('explains why %s is rejected', (text, message) => {
    expect(() => parseBackup(text)).toThrow(message)
  })

  it('writes one CSV row per modality, with n/a where nothing is defined', () => {
    const lines = toCsv(data.rounds).trimEnd().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatch(/^round_id,completed_at,/)
    expect(lines[1]).toContain(',position,6,0,0,16,0,1.0000,640')
    expect(lines[2]).toContain(',position,0,6,0,16,6,0.0000,n/a')
    expect(toCsv([{ ...data.rounds[0]!, id: '=1+1,"' }])).toContain(`"'=1+1,"""`)
  })
})

describe('settings', () => {
  it('falls back to defaults and keeps a gap after the stimulus', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings({ intervalMs: 1500, stimulusMs: 1500 }).stimulusMs).toBe(1000)
    expect(sanitizeSettings({ customModalities: [] }).customModalities).toEqual(DEFAULT_SETTINGS.customModalities)
    expect(sanitizeSettings({ keys: { position: 'l' } }).keys).toEqual(DEFAULT_SETTINGS.keys) // duplicate key
  })

  it('keeps a separate level per custom mix', () => {
    expect(modeKey('custom', ['audio', 'color'])).toBe('custom:color+audio')
    expect(sanitizeLevels({ 'custom:color+audio': 3, dual: 'x' })).toEqual({ 'custom:color+audio': 3 })
  })
})

describe('days', () => {
  it('uses the local calendar day', () => {
    expect(toDay(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01')
    expect(toDay(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })
  it('does calendar arithmetic across months and years', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
    expect(weekday('2026-12-28')).toBe(0)
  })
  it('counts streaks, forgiving a day that is not over yet', () => {
    const days = ['2026-03-01', '2026-03-03', '2026-03-04', '2026-03-04']
    expect(streak(days, '2026-03-04')).toBe(2)
    expect(streak(days, '2026-03-05')).toBe(2)
    expect(streak(days, '2026-03-06')).toBe(0)
    expect(streak([], '2026-03-06')).toBe(0)
  })
})

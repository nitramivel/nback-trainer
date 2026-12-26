import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { generateSequence, isMatch, score, seededRng, trialOnset, createRound, type RoundResults } from '../../src/engine'
import { LEAD_IN_MS, RoundRunner, type RoundView } from '../../src/app/roundRunner'
import { openStore } from '../../src/storage/db'
import { buildRecord } from '../../src/storage/records'

/** A clock and frame loop under test control. Frames arrive unevenly, as on a busy phone. */
function harness(options: { level?: number; feedback?: boolean } = {}) {
  const level = options.level ?? 2
  const sequence = generateSequence({ level, modalities: ['position', 'audio'], lures: true, rng: seededRng(42) })
  const timing = { stimulusMs: 500, intervalMs: 3000 }
  const T0 = 123_456.7
  let now = T0
  let queued: (() => void) | null = null
  const jitter = seededRng(1)
  const played: { letter: number; at: number; scheduledWhen: number }[] = []
  const views: { at: number; view: RoundView }[] = []
  const onFinish = vi.fn<(r: RoundResults) => void>()
  const stopAudio = vi.fn()
  const runner = new RoundRunner(sequence, timing, { feedback: options.feedback ?? true }, {
    now: () => now,
    requestFrame: (cb) => ((queued = cb), 1),
    cancelFrame: () => (queued = null),
    playLetter: (letter, at) => played.push({ letter, at, scheduledWhen: now }),
    stopAudio,
    onView: (view) => views.push({ at: now, view }),
    onFinish,
  })
  const frame = (ms = 8 + jitter() * 40) => {
    now += ms
    const cb = queued
    queued = null
    cb?.()
  }
  const runUntil = (t: number, each?: () => void) => {
    while (now < t && queued) {
      frame()
      each?.()
    }
  }
  const model = createRound(sequence, timing, T0 + LEAD_IN_MS)
  return { sequence, runner, frame, runUntil, played, views, onFinish, stopAudio, model, now: () => now, idle: () => !queued }
}

describe('one full simulated round', () => {
  it('runs from start to a saved, reloadable result', async () => {
    const h = harness()
    h.runner.start()

    // Player: perfect on position; on audio misses the first match and adds one false alarm.
    const letters = h.sequence.stimuli.audio!
    const firstAudioMatch = letters.findIndex((_, i) => isMatch(letters, i, 2))
    const falseAlarmAt = letters.findIndex((_, i) => i > 2 && !isMatch(letters, i, 2))
    let answered = -1
    h.runUntil(Infinity, () => {
      const view = h.views.at(-1)!.view
      const onset = trialOnset(h.model, view.trial)
      if (view.countdown || view.trial === answered || h.now() < onset + 700) return
      answered = view.trial
      if (isMatch(h.sequence.stimuli.position!, view.trial, 2)) {
        expect(h.runner.press('position', h.now())).toBe(true)
        expect(h.runner.press('position', h.now())).toBe(false)
      }
      const pressAudio = isMatch(letters, view.trial, 2) ? view.trial !== firstAudioMatch : view.trial === falseAlarmAt
      if (pressAudio) h.runner.press('audio', h.now())
    })

    expect(h.onFinish).toHaveBeenCalledTimes(1)
    const results = h.onFinish.mock.calls[0]![0]
    expect(results.position).toMatchObject({ hits: 6, misses: 0, falseAlarms: 0, correctRejections: 16 })
    expect(results.audio).toMatchObject({ hits: 5, misses: 1, falseAlarms: 1, correctRejections: 15 })
    expect(score(results.audio!)).toBeCloseTo(5 / 7)
    for (const t of results.position!.hitTimesMs) expect(t).toBeGreaterThanOrEqual(700)

    // Every trial's letter was scheduled once, ahead of time, at its exact onset.
    expect(h.played.map((p) => p.letter)).toEqual(letters)
    h.played.forEach((p, i) => {
      expect(p.at).toBe(trialOnset(h.model, i))
      expect(p.scheduledWhen).toBeLessThan(p.at)
    })
    // Every stimulus appeared within one (jittery) frame of its onset, right to the last trial.
    const shown = h.views.filter((v, i) => v.view.stimulusOn && !h.views[i - 1]?.view.stimulusOn)
    expect(shown).toHaveLength(22)
    shown.forEach((v, i) => expect(v.at - trialOnset(h.model, i)).toBeLessThan(49))

    const store = await openStore('full-round')
    const record = buildRecord(
      { mode: 'dual', modalities: ['position', 'audio'], level: 2, adaptive: true, trials: 22, stimulusMs: 500, intervalMs: 3000, lures: true },
      results,
      new Date(2026, 0, 5, 9, 30),
    )
    await store.saveRound(record)
    const reloaded = await (await openStore('full-round')).load()
    expect(reloaded.rounds).toEqual([record])
    expect(reloaded.rounds[0]).toMatchObject({ day: '2026-01-05', decision: { from: 2, to: 3, reason: 'mastered' } })
    expect(reloaded.levels).toEqual({ dual: 3 })
  })
})

describe('runner', () => {
  it('counts down 3, 2, 1', () => {
    const h = harness()
    h.runner.start()
    h.runUntil(trialOnset(h.model, 0))
    expect([...new Set(h.views.map((v) => v.view.countdown))]).toEqual([3, 2, 1, 0])
  })

  it('marks hits, false alarms and misses, or only presses when feedback is off', () => {
    const seen = (feedback: boolean) => {
      const h = harness({ feedback })
      h.runner.start()
      const marks = new Set<string>()
      h.runUntil(trialOnset(h.model, 15), () => {
        const v = h.views.at(-1)!.view
        if (!v.countdown && v.trial % 2 === 0) h.runner.press('position', h.now())
        Object.values(h.views.at(-1)!.view.marks).forEach((m) => marks.add(m))
      })
      return marks
    }
    expect(seen(true)).toEqual(new Set(['idle', 'hit', 'false-alarm', 'missed']))
    expect(seen(false)).toEqual(new Set(['idle', 'pressed']))
  })

  it('stops for good on an interruption and never reports a result', () => {
    const h = harness()
    h.runner.start()
    h.runUntil(trialOnset(h.model, 5) + 100)
    h.runner.interrupt()
    expect(h.idle()).toBe(true)
    expect(h.stopAudio).toHaveBeenCalled()
    expect(h.views.at(-1)!.view).toMatchObject({ status: 'interrupted', stimulusOn: false })
    h.runner.resume()
    expect(h.idle()).toBe(true)
    expect(h.onFinish).not.toHaveBeenCalled()
  })

  it('treats a long gap between frames as an interruption', () => {
    const h = harness()
    h.runner.start()
    h.runUntil(trialOnset(h.model, 5))
    h.frame(5000)
    expect(h.views.at(-1)!.view.status).toBe('interrupted')
    expect(h.idle()).toBe(true)
  })

  it('replays the paused trial, letter included, after a new countdown', () => {
    const h = harness()
    h.runner.start()
    h.runUntil(trialOnset(h.model, 5) + 200)
    h.runner.pause()
    const pausedAt = h.now()
    expect(h.views.at(-1)!.view).toMatchObject({ status: 'paused', stimulusOn: false })
    h.frame(60_000)
    h.runner.resume()
    expect(h.views.at(-1)!.view).toMatchObject({ status: 'running', countdown: 3, trial: 5 })
    expect(h.runner.press('audio', h.now() + 10)).toBe(false)
    h.runUntil(h.now() + LEAD_IN_MS + 100)
    expect(h.views.at(-1)!.view).toMatchObject({ trial: 5, stimulusOn: true, countdown: 0 })
    expect(h.played.at(-1)).toMatchObject({ letter: h.sequence.stimuli.audio![5], at: pausedAt + 60_000 + LEAD_IN_MS })
    h.runUntil(Infinity)
    expect(h.onFinish).toHaveBeenCalledTimes(1)
  })
})

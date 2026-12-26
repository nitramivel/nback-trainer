import { describe, expect, it } from 'vitest'
import {
  createRound,
  endTime,
  finish,
  generateSequence,
  interrupt,
  isMatch,
  missedOn,
  momentAt,
  pause,
  respond,
  resume,
  seededRng,
  trialOnset,
} from '../../src/engine'

const START = 10_000
const timing = { stimulusMs: 500, intervalMs: 3000 }
const sequence = generateSequence({
  level: 2,
  modalities: ['position', 'audio'],
  lures: false,
  rng: seededRng(3),
})
const round = () => createRound(sequence, timing, START)
const matchTrial = sequence.stimuli.position!.findIndex((_, i, v) => isMatch(v, i, 2))
const nonMatch = sequence.stimuli.position!.findIndex((_, i, v) => i >= 2 && !isMatch(v, i, 2))

describe('timing', () => {
  it('derives phases from absolute time', () => {
    const s = round()
    expect(momentAt(s, START - 1)).toMatchObject({ phase: 'lead-in', trial: -1 })
    expect(momentAt(s, START)).toEqual({ phase: 'stimulus', trial: 0, elapsedMs: 0 })
    expect(momentAt(s, START + 499.9)).toMatchObject({ phase: 'stimulus', trial: 0 })
    expect(momentAt(s, START + 500)).toMatchObject({ phase: 'gap', trial: 0 })
    expect(momentAt(s, START + 3000)).toMatchObject({ phase: 'stimulus', trial: 1 })
    expect(momentAt(s, START + 22 * 3000 - 1)).toMatchObject({ phase: 'gap', trial: 21 })
    expect(momentAt(s, START + 22 * 3000)).toMatchObject({ phase: 'over', trial: 22 })
  })

  it('does not drift: the last onset is exact', () => {
    expect(trialOnset(round(), 21)).toBe(START + 21 * 3000)
    expect(endTime(round())).toBe(START + 66_000)
  })

  it('rejects a stimulus as long as the interval', () => {
    expect(() => createRound(sequence, { stimulusMs: 3000, intervalMs: 3000 }, 0)).toThrow()
  })
})

describe('responses', () => {
  const at = (trial: number, ms: number) => START + trial * 3000 + ms

  it('accepts one per modality per trial', () => {
    const first = respond(round(), 'position', at(matchTrial, 600))
    expect(first.outcome).toBe('hit')
    expect(first.state.responses.position![matchTrial]).toBe(600)
    const second = respond(first.state, 'position', at(matchTrial, 900))
    expect(second.outcome).toBe('ignored')
    expect(second.state).toBe(first.state)
    expect(respond(first.state, 'audio', at(matchTrial, 900)).outcome).not.toBe('ignored')
  })

  it('stays open until the next trial starts', () => {
    expect(respond(round(), 'position', at(matchTrial, 2999)).outcome).toBe('hit')
    expect(respond(round(), 'position', at(matchTrial + 1, 0)).trial).toBe(matchTrial + 1)
  })

  it('reports false alarms, including during the first n trials', () => {
    expect(respond(round(), 'position', at(nonMatch, 400)).outcome).toBe('false-alarm')
    expect(respond(round(), 'position', at(0, 400)).outcome).toBe('false-alarm')
  })

  it('ignores presses before the start, after the end and for inactive modalities', () => {
    expect(respond(round(), 'position', START - 1).outcome).toBe('ignored')
    expect(respond(round(), 'position', endTime(round())).outcome).toBe('ignored')
    expect(respond(round(), 'color', at(3, 100)).outcome).toBe('ignored')
  })

  it('lists what was missed on a trial', () => {
    expect(missedOn(round(), matchTrial)).toContain('position')
    expect(missedOn(respond(round(), 'position', at(matchTrial, 1)).state, matchTrial)).not.toContain('position')
  })
})

describe('pausing and interruptions', () => {
  it('resumes by replaying the paused trial and keeps earlier answers', () => {
    let s = respond(round(), 'position', START + matchTrial * 3000 + 700).state
    const pausedTrial = matchTrial + 1
    s = respond(s, 'audio', START + pausedTrial * 3000 + 100).state
    s = pause(s, START + pausedTrial * 3000 + 200)
    expect(s.status).toBe('paused')
    expect(respond(s, 'position', START + pausedTrial * 3000 + 300).outcome).toBe('ignored')

    const later = START + 500_000
    s = resume(s, later)
    // The countdown before the replay must not accept answers for the trial before it.
    expect(momentAt(s, later - 100)).toEqual({ phase: 'lead-in', trial: pausedTrial - 1, elapsedMs: -100 })
    expect(respond(s, 'audio', later - 100).outcome).toBe('ignored')
    expect(pause(s, later - 100).firstTrial).toBe(pausedTrial)
    expect(momentAt(s, later)).toEqual({ phase: 'stimulus', trial: pausedTrial, elapsedMs: 0 })
    expect(s.responses.position![matchTrial]).toBe(700)
    expect(s.responses.audio![pausedTrial]).toBeNull()
  })

  it('can never resume or score an interrupted round', () => {
    const s = interrupt(round())
    expect(s.status).toBe('interrupted')
    expect(resume(s, START)).toBe(s)
    expect(finish(s, endTime(s) + 1)).toBeNull()
    expect(respond(s, 'position', START + 100).outcome).toBe('ignored')
  })

  it('does not score a paused or unfinished round', () => {
    expect(finish(round(), endTime(round()) - 1)).toBeNull()
    expect(finish(pause(round(), START + 100), endTime(round()))).toBeNull()
  })
})

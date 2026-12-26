import { describe, expect, it } from 'vitest'
import {
  decideLevel,
  errors,
  median,
  modalitiesFor,
  score,
  scoreModality,
  type ModalityResult,
  type RoundResults,
} from '../../src/engine'

const result = (misses: number, falseAlarms: number): ModalityResult => ({
  hits: 6 - misses,
  misses,
  falseAlarms,
  correctRejections: 16 - falseAlarms,
  hitTimesMs: [],
})

describe('scoring', () => {
  //                 match at 2, 3 and 5 for n = 2
  const values = [1, 4, 1, 4, 3, 4, 0, 1]

  it('sorts every trial into exactly one of the four outcomes', () => {
    const r = scoreModality(values, [null, 300, 412.4, null, 500, 650, null, null], 2)
    expect(r).toEqual({ hits: 2, misses: 1, falseAlarms: 2, correctRejections: 3, hitTimesMs: [412, 650] })
    expect(r.hits + r.misses + r.falseAlarms + r.correctRejections).toBe(values.length)
    expect(score(r)).toBeCloseTo(2 / 5)
    expect(errors(r)).toBe(3)
  })

  it('counts a response at 0 ms as a response', () => {
    expect(scoreModality([1, 1], [null, 0], 1).hits).toBe(1)
  })

  it('has no score when the denominator is 0', () => {
    expect(score({ hits: 0, misses: 0, falseAlarms: 0 })).toBeNull()
    expect(score({ hits: 0, misses: 6, falseAlarms: 0 })).toBe(0)
    expect(score({ hits: 6, misses: 0, falseAlarms: 0 })).toBe(1)
  })

  it('takes medians', () => {
    expect(median([])).toBeNull()
    expect(median([500, 300, 900])).toBe(500)
    expect(median([400, 300, 900, 500])).toBe(450)
  })
})

describe('level changes', () => {
  const dual = (p: [number, number], a: [number, number]): RoundResults => ({
    position: result(...p),
    audio: result(...a),
  })

  it.each([
    ['no errors', dual([0, 0], [0, 0]), 4, 'mastered'],
    ['exactly 2 errors in each', dual([1, 1], [0, 2]), 4, 'mastered'],
    ['3 errors in one', dual([0, 0], [3, 0]), 3, 'steady'],
    ['exactly 5 errors in one', dual([0, 0], [2, 3]), 3, 'steady'],
    ['6 errors in one, none in the other', dual([0, 0], [1, 5]), 2, 'struggled'],
    ['6 errors in both', dual([6, 0], [0, 6]), 2, 'struggled'],
  ])('%s', (_, results, to, reason) => {
    expect(decideLevel(3, results, true)).toMatchObject({ from: 3, to, reason })
  })

  it('stays between 1 and 9', () => {
    expect(decideLevel(1, dual([6, 0], [0, 0]), true)).toMatchObject({ to: 1, reason: 'struggled-at-min' })
    expect(decideLevel(9, dual([0, 0], [0, 0]), true)).toMatchObject({ to: 9, reason: 'mastered-at-max' })
  })

  it('names the modalities responsible', () => {
    expect(decideLevel(3, dual([0, 0], [3, 3]), true).because).toEqual(['audio'])
    expect(decideLevel(3, dual([3, 0], [0, 0]), true).because).toEqual(['position'])
  })

  it('never changes in manual mode', () => {
    expect(decideLevel(3, dual([0, 0], [0, 0]), false)).toMatchObject({ to: 3, reason: 'manual' })
    expect(decideLevel(3, dual([6, 9], [6, 9]), false)).toMatchObject({ to: 3, reason: 'manual' })
  })
})

it('maps modes to modalities in a fixed order', () => {
  expect(modalitiesFor('dual', [])).toEqual(['position', 'audio'])
  expect(modalitiesFor('custom', ['audio', 'color'])).toEqual(['color', 'audio'])
})

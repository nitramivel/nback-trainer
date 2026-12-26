import { describe, expect, it } from 'vitest'
import {
  ALPHABET_SIZE,
  generateSequence,
  isLure,
  isMatch,
  matchTrials,
  seededRng,
  verifySequence,
  type Modality,
} from '../../src/engine'

const RULES = { matches: 6, sharedMatches: 2, scorableTrials: 20 }
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const SETS: Modality[][] = [
  ['position'],
  ['audio'],
  ['position', 'audio'],
  ['color', 'shape'],
  ['position', 'color', 'audio'],
  ['position', 'color', 'shape', 'audio'],
]

describe('match detection', () => {
  it('compares with the item exactly n steps back', () => {
    const v = [1, 2, 1, 1, 2, 1]
    expect(matchTrials(v, 1)).toEqual([3])
    expect(matchTrials(v, 2)).toEqual([2, 5])
    expect(matchTrials(v, 3)).toEqual([3, 4, 5])
  })

  it('never reports a match in the first n trials or past the end', () => {
    const v = [0, 0, 0, 0]
    expect([0, 1, 2, 3, 4].map((i) => isMatch(v, i, 2))).toEqual([false, false, true, true, false])
  })

  it('recognises n-1 and n+1 lures, but not when the trial is a real match', () => {
    expect(isLure([1, 2, 2], 2, 2)).toBe(true) // n-1
    expect(isLure([1, 2, 3, 1], 3, 2)).toBe(true) // n+1
    expect(isLure([2, 2, 2], 2, 2)).toBe(false) // real match
    expect(isLure([1, 2, 3], 2, 2)).toBe(false)
  })
})

describe.each([false, true])('generateSequence, lures=%s', (lures) => {
  it.each(SETS.map((s) => [s.join('+'), s] as const))('%s obeys the round rules at every level', (_, modalities) => {
    for (const level of LEVELS) {
      for (let seed = 0; seed < 150; seed++) {
        const seq = generateSequence({ level, modalities, lures, rng: seededRng(seed * 31 + level) })
        expect(seq.length).toBe(20 + level)
        // Count by hand rather than through the engine's own helpers.
        const matches = modalities.map((m) => {
          const v = seq.stimuli[m]!
          expect(v).toHaveLength(20 + level)
          expect(v.every((x) => x >= 0 && x < ALPHABET_SIZE[m])).toBe(true)
          return v.flatMap((x, i) => (i >= level && x === v[i - level] ? [i] : []))
        })
        for (const trials of matches) expect(trials).toHaveLength(6)
        if (modalities.length === 2) {
          expect(matches[0]!.filter((t) => matches[1]!.includes(t))).toHaveLength(2)
        }
      }
    }
  })
})

describe('randomness', () => {
  it('spreads matches over all 20 eligible trials', () => {
    const counts = Array<number>(22).fill(0)
    const rng = seededRng(7)
    for (let i = 0; i < 4000; i++) {
      const seq = generateSequence({ level: 2, modalities: ['position', 'audio'], lures: false, rng })
      for (const t of matchTrials(seq.stimuli.audio!, 2)) counts[t]!++
    }
    expect(counts.slice(0, 2)).toEqual([0, 0])
    // Expect 4000 * 6/20 = 1200 each.
    for (const c of counts.slice(2)) expect(Math.abs(c - 1200)).toBeLessThan(150)
  })

  it('uses the whole alphabet about evenly', () => {
    const counts = Array<number>(8).fill(0)
    const rng = seededRng(8)
    for (let i = 0; i < 1000; i++) {
      for (const v of generateSequence({ level: 3, modalities: ['position'], lures: false, rng }).stimuli.position!) {
        counts[v]!++
      }
    }
    for (const c of counts) expect(Math.abs(c / 23000 - 1 / 8)).toBeLessThan(0.01)
  })

  it('adds clearly more near-misses when lures are on', () => {
    const average = (lures: boolean, level: number) => {
      const rng = seededRng(9)
      let total = 0
      for (let i = 0; i < 400; i++) {
        const v = generateSequence({ level, modalities: ['position'], lures, rng }).stimuli.position!
        total += v.filter((_, t) => isLure(v, t, level)).length
      }
      return total / 400
    }
    for (const level of LEVELS) expect(average(true, level)).toBeGreaterThan(average(false, level) + 1.5)
  })

  it('is reproducible from a seed', () => {
    const make = () => generateSequence({ level: 2, modalities: ['audio'], lures: true, rng: seededRng(5) })
    expect(make()).toEqual(make())
  })
})

describe('verifySequence', () => {
  it('rejects a sequence with the wrong counts', () => {
    const seq = generateSequence({ level: 2, modalities: ['position', 'audio'], lures: false, rng: seededRng(1) })
    expect(verifySequence(seq, RULES)).toEqual([])
    const broken = structuredClone(seq)
    const t = matchTrials(broken.stimuli.position!, 2).at(-1)!
    broken.stimuli.position![t] = (broken.stimuli.position![t]! + 1) % 8
    expect(verifySequence(broken, RULES)).not.toEqual([])
  })

  it('refuses impossible requests', () => {
    expect(() => generateSequence({ level: 1, modalities: [], lures: false, rng: seededRng(1) })).toThrow()
    expect(() =>
      generateSequence({ level: 1, modalities: ['audio'], lures: false, rng: seededRng(1), scorableTrials: 4 }),
    ).toThrow()
  })
})

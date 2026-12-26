import { randomInt, shuffled, type Rng } from './rng'
import {
  ALPHABET_SIZE,
  LURES_PER_MODALITY,
  MATCHES_PER_MODALITY,
  SCORABLE_TRIALS,
  SHARED_MATCHES,
  type Modality,
} from './types'

export interface SequenceOptions {
  level: number
  modalities: readonly Modality[]
  lures: boolean
  rng: Rng
  /** The tutorial uses shorter rounds; real rounds leave these at their defaults. */
  scorableTrials?: number
  matches?: number
  sharedMatches?: number
}

export interface Sequence {
  level: number
  length: number
  modalities: Modality[]
  /** stimuli[modality][trial] is an index into that modality's alphabet. */
  stimuli: Partial<Record<Modality, number[]>>
}

/** The one definition of a match. Everything else (scoring, checks, UI) goes through it. */
export function isMatch(values: readonly number[], trial: number, level: number): boolean {
  return trial >= level && trial < values.length && values[trial] === values[trial - level]
}

/** Matches n-1 or n+1 steps back, but not n steps back. */
export function isLure(values: readonly number[], trial: number, level: number): boolean {
  if (isMatch(values, trial, level)) return false
  return lureOffsets(trial, level).some((offset) => values[trial] === values[trial - offset])
}

function lureOffsets(trial: number, level: number): number[] {
  return [level - 1, level + 1].filter((offset) => offset >= 1 && trial - offset >= 0)
}

export function matchTrials(values: readonly number[], level: number): number[] {
  return values.map((_, i) => i).filter((i) => isMatch(values, i, level))
}

/** Picks which trials are matches, per modality. */
function planMatches(o: Required<Omit<SequenceOptions, 'lures'>>): Map<Modality, Set<number>> {
  const { level, modalities, matches, sharedMatches, scorableTrials, rng } = o
  const eligible = Array.from({ length: scorableTrials }, (_, i) => i + level)
  const plan = new Map<Modality, Set<number>>()

  if (modalities.length === 2) {
    // Exactly `sharedMatches` trials match in both; the rest never coincide.
    const order = shuffled(eligible, rng)
    const shared = order.slice(0, sharedMatches)
    const own = matches - sharedMatches
    modalities.forEach((m, i) => {
      const start = sharedMatches + i * own
      plan.set(m, new Set([...shared, ...order.slice(start, start + own)]))
    })
  } else {
    for (const m of modalities) plan.set(m, new Set(shuffled(eligible, rng).slice(0, matches)))
  }
  return plan
}

function fillValues(
  modality: Modality,
  length: number,
  level: number,
  matchSet: ReadonlySet<number>,
  lures: boolean,
  rng: Rng,
): number[] {
  const size = ALPHABET_SIZE[modality]
  const values: number[] = []
  // Non-match trials in random order; the first few that can hold a lure will get one.
  const nonMatches = Array.from({ length }, (_, i) => i).filter((i) => i >= level && !matchSet.has(i))
  const lureSet = new Set(lures ? shuffled(nonMatches, rng).slice(0, LURES_PER_MODALITY) : [])
  let owedLures = 0

  for (let i = 0; i < length; i++) {
    if (matchSet.has(i)) {
      values.push(values[i - level]!)
      continue
    }
    const forbidden = i >= level ? values[i - level]! : -1
    if (lureSet.has(i)) owedLures++
    if (owedLures > 0 && i >= level) {
      const candidates = lureOffsets(i, level)
        .map((offset) => values[i - offset]!)
        .filter((v) => v !== forbidden)
      if (candidates.length > 0) {
        values.push(candidates[randomInt(rng, candidates.length)]!)
        owedLures--
        continue
      }
      // Nothing usable here (a neighbour equals the n-back item); carry it to the next trial.
    }
    // Uniform over the alphabet minus the forbidden value, so no accidental matches.
    let v = randomInt(rng, forbidden >= 0 ? size - 1 : size)
    if (forbidden >= 0 && v >= forbidden) v++
    values.push(v)
  }
  return values
}

/** Lists every way a sequence breaks the round rules. Empty means valid. */
export function verifySequence(
  seq: Sequence,
  rules: { matches: number; sharedMatches: number; scorableTrials: number },
): string[] {
  const problems: string[] = []
  if (seq.length !== rules.scorableTrials + seq.level) problems.push(`length is ${seq.length}`)
  const perModality = seq.modalities.map((m) => {
    const values = seq.stimuli[m]
    if (!values || values.length !== seq.length) {
      problems.push(`${m}: missing stimuli`)
      return new Set<number>()
    }
    if (values.some((v) => !Number.isInteger(v) || v < 0 || v >= ALPHABET_SIZE[m])) {
      problems.push(`${m}: value out of range`)
    }
    const found = matchTrials(values, seq.level)
    if (found.length !== rules.matches) problems.push(`${m}: ${found.length} matches`)
    return new Set(found)
  })
  if (perModality.length === 2) {
    const shared = [...perModality[0]!].filter((t) => perModality[1]!.has(t)).length
    if (shared !== rules.sharedMatches) problems.push(`${shared} shared matches`)
  }
  return problems
}

export function generateSequence(options: SequenceOptions): Sequence {
  const o = {
    scorableTrials: SCORABLE_TRIALS,
    matches: MATCHES_PER_MODALITY,
    sharedMatches: SHARED_MATCHES,
    ...options,
  }
  if (o.modalities.length === 0) throw new Error('A round needs at least one modality')
  const needed = o.modalities.length === 2 ? 2 * o.matches - o.sharedMatches : o.matches
  if (needed > o.scorableTrials) throw new Error('Too many matches for the number of trials')

  const length = o.scorableTrials + o.level
  const plan = planMatches(o)
  const stimuli: Sequence['stimuli'] = {}
  for (const m of o.modalities) {
    stimuli[m] = fillValues(m, length, o.level, plan.get(m)!, o.lures, o.rng)
  }
  const seq: Sequence = { level: o.level, length, modalities: [...o.modalities], stimuli }

  // Construction guarantees the counts. Check the finished sequence anyway, independently of the plan.
  const problems = verifySequence(seq, o)
  if (problems.length > 0) throw new Error(`Invalid sequence: ${problems.join('; ')}`)
  return seq
}

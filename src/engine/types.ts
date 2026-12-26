export const MODALITIES = ['position', 'color', 'shape', 'audio'] as const
export type Modality = (typeof MODALITIES)[number]

export const MODES = ['dual', 'position', 'audio', 'custom'] as const
export type Mode = (typeof MODES)[number]

export const MIN_LEVEL = 1
export const MAX_LEVEL = 9
/** Trials that follow the first n. A round is SCORABLE_TRIALS + n trials long. */
export const SCORABLE_TRIALS = 20
export const MATCHES_PER_MODALITY = 6
/** Trials that match in both modalities when exactly two are active. */
export const SHARED_MATCHES = 2
/** Deliberate near-misses per modality when lures are switched on. */
export const LURES_PER_MODALITY = 4

export const LETTERS = ['C', 'H', 'K', 'L', 'Q', 'R', 'S', 'T'] as const

/** How many distinct values each modality draws from. Values are indices 0..size-1. */
export const ALPHABET_SIZE: Record<Modality, number> = {
  position: 8,
  audio: LETTERS.length,
  color: 6,
  shape: 8,
}

export function clampLevel(level: number): number {
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(level)))
}

/** Active modalities for a mode, always in canonical order. */
export function modalitiesFor(mode: Mode, custom: readonly Modality[]): Modality[] {
  switch (mode) {
    case 'position':
      return ['position']
    case 'audio':
      return ['audio']
    case 'dual':
      return ['position', 'audio']
    case 'custom':
      return MODALITIES.filter((m) => custom.includes(m))
  }
}

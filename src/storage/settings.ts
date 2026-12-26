import { clampLevel, MODALITIES, MODES, modalitiesFor, type Modality, type Mode } from '../engine'

export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

export const ACTIONS = [...MODALITIES, 'start', 'pause'] as const
export type Action = (typeof ACTIONS)[number]
/** Values are KeyboardEvent.key, lower-cased. */
export type KeyMap = Record<Action, string>

export interface Settings {
  mode: Mode
  customModalities: Modality[]
  adaptive: boolean
  /** Rounds in a day's session. */
  roundsPerDay: number
  lures: boolean
  stimulusMs: number
  intervalMs: number
  volume: number
  vibration: boolean
  feedback: boolean
  theme: Theme
  keys: KeyMap
  tutorialDone: boolean
}

/** Current level per mode; each mode (and each custom mix) keeps its own. */
export type Levels = Record<string, number>

export const LIMITS = {
  stimulusMs: { min: 200, max: 1500, step: 100 },
  intervalMs: { min: 1500, max: 6000, step: 250 },
  roundsPerDay: { min: 1, max: 40, step: 1 },
} as const
/** The gap that must remain after the stimulus, so two trials never run together. */
export const MIN_GAP_MS = 500

export const DEFAULT_LEVEL = 2
export const DEFAULT_KEYS: KeyMap = {
  position: 'a',
  color: 's',
  shape: 'k',
  audio: 'l',
  start: ' ',
  pause: 'escape',
}
export const DEFAULT_SETTINGS: Settings = {
  mode: 'dual',
  customModalities: ['position', 'color'],
  adaptive: true,
  roundsPerDay: 10,
  lures: false,
  stimulusMs: 500,
  intervalMs: 3000,
  volume: 0.8,
  vibration: false,
  feedback: true,
  theme: 'system',
  keys: DEFAULT_KEYS,
  tutorialDone: false,
}

export function activeModalities(s: Pick<Settings, 'mode' | 'customModalities'>): Modality[] {
  return modalitiesFor(s.mode, s.customModalities)
}

/** Key under which a mode's level and history are grouped, e.g. "dual" or "custom:color+audio". */
export function modeKey(mode: Mode, modalities: readonly Modality[]): string {
  return mode === 'custom' ? `custom:${MODALITIES.filter((m) => modalities.includes(m)).join('+')}` : mode
}

export function settingsModeKey(s: Pick<Settings, 'mode' | 'customModalities'>): string {
  return modeKey(s.mode, activeModalities(s))
}

export function levelFor(levels: Levels, key: string): number {
  return levels[key] ?? DEFAULT_LEVEL
}

export const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)

const clampTo = (x: unknown, l: { min: number; max: number }, fallback: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(l.max, Math.max(l.min, Math.round(x))) : fallback

/** Turns anything (an old version's data, an edited backup) into valid settings. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = isRecord(raw) ? raw : {}
  const d = DEFAULT_SETTINGS
  const bool = (k: keyof Settings) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : (d[k] as boolean))
  const oneOf = <T extends string>(x: unknown, all: readonly T[], fallback: T) =>
    all.includes(x as T) ? (x as T) : fallback

  const picked = r.customModalities
  const custom = Array.isArray(picked) ? MODALITIES.filter((m) => picked.includes(m)) : []
  const intervalMs = clampTo(r.intervalMs, LIMITS.intervalMs, d.intervalMs)
  const stimulusMs = Math.min(clampTo(r.stimulusMs, LIMITS.stimulusMs, d.stimulusMs), intervalMs - MIN_GAP_MS)

  const rawKeys = isRecord(r.keys) ? r.keys : {}
  const keys = { ...DEFAULT_KEYS }
  for (const a of ACTIONS) {
    const k = rawKeys[a]
    if (typeof k === 'string' && k.length > 0 && k.length < 24) keys[a] = k.toLowerCase()
  }
  const unique = new Set(Object.values(keys)).size === ACTIONS.length

  return {
    mode: oneOf(r.mode, MODES, d.mode),
    customModalities: custom.length > 0 ? custom : d.customModalities,
    adaptive: bool('adaptive'),
    roundsPerDay: clampTo(r.roundsPerDay, LIMITS.roundsPerDay, d.roundsPerDay),
    lures: bool('lures'),
    stimulusMs,
    intervalMs,
    volume:
      typeof r.volume === 'number' && Number.isFinite(r.volume) ? Math.min(1, Math.max(0, r.volume)) : d.volume,
    vibration: bool('vibration'),
    feedback: bool('feedback'),
    theme: oneOf(r.theme, THEMES, d.theme),
    keys: unique ? keys : { ...DEFAULT_KEYS },
    tutorialDone: bool('tutorialDone'),
  }
}

export function sanitizeLevels(raw: unknown): Levels {
  const out: Levels = {}
  if (!isRecord(raw)) return out
  for (const [k, v] of Object.entries(raw)) {
    const known = (MODES as readonly string[]).includes(k) || k.startsWith('custom:')
    if (known && typeof v === 'number' && Number.isFinite(v)) out[k] = clampLevel(v)
  }
  return out
}

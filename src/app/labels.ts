import { errors, type Modality, type Mode } from '../engine'
import type { RoundRecord } from '../storage/records'
import type { KeyMap } from '../storage/settings'

export const MODALITY_LABEL: Record<Modality, string> = {
  position: 'Position',
  audio: 'Audio',
  color: 'Color',
  shape: 'Shape',
}
export const MODE_LABEL: Record<Mode, string> = {
  dual: 'Dual',
  position: 'Position',
  audio: 'Audio',
  custom: 'Custom',
}

export function describeMode(mode: Mode, modalities: readonly Modality[]): string {
  if (mode !== 'custom') return MODE_LABEL[mode]
  return modalities.map((m, i) => (i === 0 ? MODALITY_LABEL[m] : MODALITY_LABEL[m].toLowerCase())).join(' + ')
}

export function formatScore(score: number | null): string {
  return score === null ? 'n/a' : `${Math.round(score * 100)}%`
}

export function formatMs(ms: number | null): string {
  return ms === null ? 'n/a' : `${(ms / 1000).toFixed(2)} s`
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const joinList = (items: string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

export function levelHeadline({ decision, level }: RoundRecord): string {
  if (decision.to > decision.from) return `Up to ${decision.to}-back`
  if (decision.to < decision.from) return `Down to ${decision.to}-back`
  return `Staying at ${level}-back`
}

export function levelReason({ decision, results, modalities }: RoundRecord): string {
  const counts = joinList(
    decision.because.map((m) => `${MODALITY_LABEL[m]} had ${plural(errors(results[m]!), 'error')}`),
  )
  const each = modalities.length > 1 ? ' in each' : ''
  switch (decision.reason) {
    case 'manual':
      return 'Manual mode keeps the level where you set it.'
    case 'mastered':
      return `${counts}. 2 or fewer${each} moves you up.`
    case 'mastered-at-max':
      return `${counts}. That would move you up, but 9 is the top level.`
    case 'struggled':
      return `${counts}. More than 5 moves you down.`
    case 'struggled-at-min':
      return `${counts}. That would move you down, but 1 is the lowest level.`
    case 'steady':
      return `${counts}. You need 2 or fewer${each} to move up.`
  }
}

const KEY_NAMES: Record<string, string> = {
  ' ': 'Space',
  escape: 'Esc',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  backspace: 'Backspace',
  delete: 'Delete',
}
export function keyName(key: KeyMap[keyof KeyMap]): string {
  return KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key[0]!.toUpperCase() + key.slice(1))
}

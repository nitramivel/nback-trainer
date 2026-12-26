import type { ReactNode } from 'react'
import type { Modality, Sequence } from '../engine'
import { SoundIcon } from './icons'

/** Position index 0-7 → [row, column], clockwise from the top left. The centre is never used. */
const CELLS = [
  [1, 1],
  [1, 2],
  [1, 3],
  [2, 3],
  [3, 3],
  [3, 2],
  [3, 1],
  [2, 1],
] as const

/** On a 100 × 100 canvas. Chosen to have clearly different outlines from one another. */
const SHAPES = [
  { name: 'circle', d: 'M50 8a42 42 0 1 0 0 84a42 42 0 1 0 0-84Z' },
  { name: 'square', d: 'M14 14H86V86H14Z' },
  { name: 'triangle', d: 'M50 8 94 88H6Z' },
  { name: 'star', d: 'M50 4 61.8 35.8 95.6 37.2 69 58.2 78.2 90.8 50 72 21.8 90.8 31 58.2 4.4 37.2 38.2 35.8Z' },
  { name: 'cross', d: 'M35 8H65V35H92V65H65V92H35V65H8V35H35Z' },
  { name: 'heart', d: 'M50 90C16 66 6 48 6 32A22 22 0 0 1 50 26A22 22 0 0 1 94 32C94 48 84 66 50 90Z' },
  { name: 'moon', d: 'M64 8A43 43 0 1 0 92 66A35 35 0 0 1 64 8Z' },
  { name: 'hourglass', d: 'M14 8H86L58 50 86 92H14L42 50Z' },
] as const

export type StimulusValues = Partial<Record<Modality, number>>

export function valuesAt(sequence: Sequence, trial: number): StimulusValues {
  const out: StimulusValues = {}
  for (const m of sequence.modalities) out[m] = sequence.stimuli[m]![trial]
  return out
}

/** The visible part of a stimulus: a filled shape. Unused modalities fall back to neutral defaults. */
export function Token({ values }: { values: StimulusValues }) {
  const fill = values.color === undefined ? 'var(--accent)' : `var(--stim-${values.color})`
  return (
    <svg viewBox="0 0 100 100" className="token" aria-hidden="true">
      {values.shape === undefined ? (
        <rect x="4" y="4" width="92" height="92" rx="16" fill={fill} />
      ) : (
        <path d={SHAPES[values.shape]!.d} fill={fill} stroke={fill} strokeWidth="4" strokeLinejoin="round" />
      )}
    </svg>
  )
}

/**
 * Draws the current item. Nothing here names the letter: the DOM only shows that a sound is
 * playing, so the audio task can't be read off the screen.
 */
export function Board(props: {
  modalities: readonly Modality[]
  values: StimulusValues
  on: boolean
  /** Shown in the unused centre, e.g. the countdown. */
  center?: ReactNode
}) {
  const { modalities, values, on, center } = props
  const hasPosition = modalities.includes('position')
  const audioOnly = modalities.length === 1 && modalities[0] === 'audio'

  if (!hasPosition) {
    return (
      <div className="board board-single">
        <div className="cell" />
        <div className="stimulus" data-on={on}>
          {audioOnly ? <SoundIcon /> : <Token values={values} />}
        </div>
        <div className="board-center">{center}</div>
      </div>
    )
  }
  const [row, col] = CELLS[values.position ?? 0]!
  return (
    <div className="board">
      {CELLS.map(([r, c]) => (
        <div key={`${r}${c}`} className="cell" style={{ gridArea: `${r} / ${c}` }} />
      ))}
      <div className="stimulus" data-on={on} data-cell={on ? values.position : undefined} style={{ gridArea: `${row} / ${col}` }}>
        <Token values={values} />
      </div>
      <div className="board-center" style={{ gridArea: '2 / 2' }}>
        {center ?? <span className="fixation" />}
      </div>
    </div>
  )
}

/** The home screen's mark: the board, with as many cells lit as the level. */
export function LevelBoard({ level, caption }: { level: number; caption: string }) {
  return (
    <div className="board level-board" role="img" aria-label={`Level ${level}, ${caption}`}>
      {CELLS.map(([r, c], i) => (
        <div key={i} className="cell" data-lit={i < level} style={{ gridArea: `${r} / ${c}` }} />
      ))}
      <div className="board-center" style={{ gridArea: '2 / 2' }}>
        <strong>{level}</strong>
        <span>back</span>
      </div>
    </div>
  )
}

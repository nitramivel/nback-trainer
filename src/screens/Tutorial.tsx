import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatScore, MODALITY_LABEL } from '../app/labels'
import { navigate } from '../app/router'
import { useApp } from '../app/store'
import { LETTERS, MODALITIES, score, type Modality, type RoundResults } from '../engine'
import { audio } from '../platform/audio'
import { Board, valuesAt } from '../ui/Board'
import { ScreenTitle } from '../ui/controls'
import { CheckIcon, CloseIcon, CrossIcon, SoundIcon } from '../ui/icons'
import { SoundCheck } from '../ui/SoundCheck'
import { RoundPlayer } from './RoundPlayer'

const letter = (l: (typeof LETTERS)[number]) => LETTERS.indexOf(l)

interface PracticeStep {
  kind: 'practice'
  title: string
  intro: ReactNode
  level: number
  stimuli: Partial<Record<Modality, number[]>>
}
type Step = { kind: 'intro' } | PracticeStep | { kind: 'timed' } | { kind: 'done' }

const STEPS: Step[] = [
  { kind: 'intro' },
  {
    kind: 'practice',
    title: 'Position, 1-back',
    intro: 'Watch where the square is. Press Position if it’s in the same place as the one just before it.',
    level: 1,
    stimuli: { position: [1, 4, 4, 7, 2, 2, 5] },
  },
  {
    kind: 'practice',
    title: 'Audio, 1-back',
    intro: 'Now listen. Press Audio if the letter is the same as the one just before it.',
    level: 1,
    stimuli: { audio: [letter('K'), letter('R'), letter('R'), letter('S'), letter('S'), letter('H')] },
  },
  {
    kind: 'practice',
    title: 'Both at once, 1-back',
    intro: 'Track the square and the letter separately. Press either button, both, or neither.',
    level: 1,
    stimuli: {
      position: [0, 0, 3, 6, 6, 1],
      audio: [letter('L'), letter('Q'), letter('Q'), letter('C'), letter('C'), letter('T')],
    },
  },
  {
    kind: 'practice',
    title: 'Position, 2-back',
    intro: 'One step harder. Compare each square with the one two steps back, not the last one.',
    level: 2,
    stimuli: { position: [2, 5, 2, 7, 7, 7, 1] },
  },
  { kind: 'timed' },
  { kind: 'done' },
]

export default function Tutorial() {
  const { settings, updateSettings } = useApp()
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [timed, setTimed] = useState<RoundResults | null>(null)
  const step = STEPS[index]!
  const next = () => setIndex((i) => Math.min(STEPS.length - 1, i + 1))
  const leave = () => {
    audio.stopAll()
    updateSettings({ tutorialDone: true })
    navigate('home', { replace: true })
  }

  if (playing) {
    return (
      <RoundPlayer
        setup={{
          mode: 'dual',
          modalities: ['position', 'audio'],
          level: 1,
          timing: { stimulusMs: 500, intervalMs: 3000 },
          lures: false,
          feedback: true,
          vibration: settings.vibration,
          keys: settings.keys,
          short: { scorableTrials: 9, matches: 3, sharedMatches: 1 },
        }}
        onQuit={() => setPlaying(false)}
        onFinish={(results) => {
          setTimed(results)
          setPlaying(false)
        }}
      />
    )
  }

  return (
    <main className="tutorial">
      <header className="tutorial-bar">
        <p className="hint">
          Step {index + 1} of {STEPS.length}
        </p>
        <button type="button" className="icon-btn" aria-label="Close tutorial" onClick={leave}>
          <CloseIcon />
        </button>
      </header>

      {step.kind === 'intro' && (
        <section className="tutorial-text">
          <ScreenTitle>How n-back works</ScreenTitle>
          <p>
            Items appear one after another. For each one, decide whether it matches the item <strong>n steps
            earlier</strong>.
          </p>
          <p>
            In 1-back you compare with the item just before. In 2-back, with the one before that. The further back, the
            more you have to hold in mind.
          </p>
          <p>If it matches, press the button. If it doesn’t, do nothing.</p>
          <button type="button" className="btn btn-primary btn-large" onClick={next}>
            Try 1-back
          </button>
        </section>
      )}

      {step.kind === 'practice' && <Practice key={index} step={step} onDone={next} />}

      {step.kind === 'timed' && (
        <section className="tutorial-text">
          <ScreenTitle>Now at full speed</ScreenTitle>
          {timed ? (
            <>
              <p>
                {MODALITIES.filter((m) => timed[m])
                  .map((m) => `${MODALITY_LABEL[m]} ${formatScore(score(timed[m]!))}`)
                  .join(', ')}
                . Hits count for you; misses and false alarms count against you.
              </p>
              <button type="button" className="btn btn-primary btn-large" onClick={next}>
                Continue
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => startTimed()}>
                Practice again
              </button>
            </>
          ) : (
            <>
              <p>
                In a real round a new item comes every 3 seconds, whether or not you pressed. This practice round has 10
                items at 1-back and isn’t saved.
              </p>
              <SoundCheck />
              <button type="button" className="btn btn-primary btn-large" onClick={() => startTimed()}>
                Start practice round
              </button>
              <button type="button" className="btn btn-secondary" onClick={next}>
                Skip
              </button>
            </>
          )}
        </section>
      )}

      {step.kind === 'done' && (
        <section className="tutorial-text">
          <ScreenTitle>You’re ready</ScreenTitle>
          <p>
            Training starts at Dual 2-back: position and audio together, two steps back. It’s meant to feel hard at
            first.
          </p>
          <p>
            Make 2 or fewer errors in each and you go up a level. Make more than 5 in either and you go down. You can
            add color and shape in Settings.
          </p>
          <button type="button" className="btn btn-primary btn-large" onClick={leave}>
            Finish
          </button>
        </section>
      )}
    </main>
  )

  function startTimed() {
    audio.unlock()
    setPlaying(true)
  }
}

type Verdict = { good: boolean; text: string }

/** Untimed practice: items wait for the user, and every answer is explained. */
function Practice({ step, onDone }: { step: PracticeStep; onDone: () => void }) {
  const modalities = MODALITIES.filter((m) => step.stimuli[m])
  const length = step.stimuli[modalities[0]!]!.length
  const [trial, setTrial] = useState(-1) // -1 until the user starts, which also unlocks sound
  const [pressed, setPressed] = useState<Modality[]>([])
  const [checked, setChecked] = useState(false)
  const [soundError, setSoundError] = useState(false)
  const nextButton = useRef<HTMLButtonElement>(null)
  const hasAudio = modalities.includes('audio')
  const { level } = step
  const sequence = { level, length, modalities, stimuli: step.stimuli }
  const back = level === 1 ? 'the one before' : `the one ${level} steps back`

  useEffect(() => () => audio.stopAll(), [])

  const playLetter = async (at: number) => {
    if (!hasAudio) return
    audio.unlock()
    try {
      await audio.ready()
      audio.stopAll()
      audio.play(step.stimuli.audio![at]!)
      setSoundError(false)
    } catch {
      setSoundError(true)
    }
  }

  const matches = (m: Modality) => trial >= level && step.stimuli[m]![trial] === step.stimuli[m]![trial - level]
  const verdictFor = (m: Modality): Verdict | null => {
    const what = m === 'audio' ? 'letter' : 'square'
    const same = m === 'audio' ? 'the same letter as' : 'in the same place as'
    if (pressed.includes(m)) {
      if (matches(m)) return { good: true, text: `Right. The ${what} is ${same} ${back}.` }
      return trial < level
        ? { good: false, text: `Not yet. There is nothing ${level === 1 ? 'before it' : `${level} steps back`} to compare with.` }
        : { good: false, text: `Not a match. The ${what} is different from ${back}.` }
    }
    if (!checked) return null
    return matches(m)
      ? { good: false, text: `Missed. The ${what} is ${same} ${back}.` }
      : { good: true, text: `Right not to press ${MODALITY_LABEL[m]}. It doesn’t match.` }
  }
  const verdicts = modalities.map(verdictFor).filter((v) => v !== null)

  const advance = () => {
    // First press checks the answer; the second moves on, once the feedback has been seen.
    if (!checked) {
      setChecked(true)
      return
    }
    if (trial + 1 >= length) return onDone()
    setTrial(trial + 1)
    setPressed([])
    setChecked(false)
    void playLetter(trial + 1)
  }

  if (trial < 0) {
    return (
      <section className="tutorial-text">
        <ScreenTitle>{step.title}</ScreenTitle>
        <p>{step.intro}</p>
        {hasAudio && <SoundCheck />}
        <button
          type="button"
          className="btn btn-primary btn-large"
          onClick={() => {
            setTrial(0)
            void playLetter(0)
          }}
        >
          Start
        </button>
      </section>
    )
  }

  return (
    <section className="practice">
      <ScreenTitle>{step.title}</ScreenTitle>
      <History sequence={sequence} trial={trial} />
      <div className="board-area">
        <Board modalities={modalities} values={valuesAt(sequence, trial)} on />
      </div>
      <div className="verdicts" role="status">
        {soundError && <p>Sound didn’t start. Check your volume, then tap Play letter.</p>}
        {verdicts.length > 0 ? (
          verdicts.map((v) => (
            <p key={v.text} data-good={v.good}>
              {v.good ? <CheckIcon size={18} /> : <CrossIcon size={18} />}
              {v.text}
            </p>
          ))
        ) : (
          <p className="hint">
            {trial < level
              ? `Item ${trial + 1}. Nothing to compare with yet, so just remember it.`
              : `Does it match ${back}? If not, don’t press.`}
          </p>
        )}
      </div>
      <div className="practice-buttons">
        {modalities.map((m) => (
          <button
            key={m}
            type="button"
            className="response"
            data-mark={pressed.includes(m) ? (matches(m) ? 'hit' : 'false-alarm') : 'idle'}
            aria-disabled={checked || pressed.includes(m)}
            onClick={() => {
              if (checked || pressed.includes(m)) return
              setPressed([...pressed, m])
              // With one thing to track, pressing is the whole answer.
              if (modalities.length === 1) {
                setChecked(true)
                nextButton.current?.focus()
              }
            }}
          >
            <span className="response-label">{MODALITY_LABEL[m]}</span>
          </button>
        ))}
      </div>
      <div className="practice-next">
        {hasAudio && (
          <button type="button" className="btn btn-quiet" onClick={() => void playLetter(trial)}>
            <SoundIcon size={20} /> Play letter
          </button>
        )}
        <button ref={nextButton} type="button" className="btn btn-primary" onClick={advance}>
          {!checked ? (pressed.length > 0 ? 'Check' : 'No match') : trial + 1 < length ? 'Next item' : 'Continue'}
        </button>
      </div>
    </section>
  )
}

/** The items so far, with the one to compare against marked. Real rounds don't show this. */
function History({ sequence, trial }: { sequence: Parameters<typeof valuesAt>[0]; trial: number }) {
  const { level, modalities } = sequence
  const from = Math.max(0, trial - 3)
  const past = Array.from({ length: trial - from }, (_, i) => from + i)
  return (
    <div className="history" aria-hidden="true">
      {past.map((t) => (
        <div key={t} data-target={t === trial - level}>
          <div className="mini">
            {modalities.includes('position') && <Board modalities={['position']} values={valuesAt(sequence, t)} on />}
            {modalities.includes('audio') && <b>{LETTERS[sequence.stimuli.audio![t]!]}</b>}
          </div>
          <span>{t === trial - level ? `${level} back` : ''}</span>
        </div>
      ))}
      {past.length === 0 && <p className="hint">Earlier items will show here while you learn.</p>}
    </div>
  )
}

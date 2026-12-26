import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { describeMode, keyName, MODALITY_LABEL } from '../app/labels'
import { RoundRunner, type Mark, type RoundView } from '../app/roundRunner'
import { setBackGuard } from '../app/router'
import { generateSequence, type Modality, type Mode, type RoundResults, type RoundTiming, type Sequence } from '../engine'
import { audio } from '../platform/audio'
import { eventTime, keepAwake, vibrate, watchInterruptions } from '../platform/device'
import type { KeyMap } from '../storage/settings'
import { Board, valuesAt } from '../ui/Board'
import { Dialog } from '../ui/controls'
import { CheckIcon, CloseIcon, CrossIcon, MissedIcon, PauseIcon } from '../ui/icons'

export interface RoundSetup {
  mode: Mode
  modalities: Modality[]
  level: number
  timing: RoundTiming
  lures: boolean
  feedback: boolean
  vibration: boolean
  keys: KeyMap
  /** Shorter rounds for the tutorial. */
  short?: { scorableTrials: number; matches: number; sharedMatches: number }
}

interface Props {
  setup: RoundSetup
  onFinish: (results: RoundResults, sequence: Sequence) => void
  onQuit: () => void
}

const MARKS: Record<Mark, { text: string; icon: React.ReactNode }> = {
  idle: { text: '', icon: null },
  pressed: { text: 'Pressed', icon: null },
  hit: { text: 'Match', icon: <CheckIcon size={18} /> },
  'false-alarm': { text: 'No match', icon: <CrossIcon size={18} /> },
  missed: { text: 'Missed', icon: <MissedIcon size={18} /> },
}

/** Suspends browser gestures while mounted. Everywhere else, pinch zoom and scrolling are normal. */
function useGestureLock() {
  useEffect(() => {
    const root = document.documentElement
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!
    const normal = viewport.content
    root.classList.add('in-round')
    viewport.content = `${normal}, maximum-scale=1` // also resets any zoom from the previous screen
    const inDialog = (e: Event) => e.target instanceof Element && e.target.closest('dialog')
    const block = (e: Event) => {
      if (!inDialog(e) && e.cancelable) e.preventDefault()
    }
    const active = { passive: false }
    const events = ['touchmove', 'gesturestart', 'contextmenu', 'selectstart', 'dblclick', 'dragstart']
    for (const type of events) document.addEventListener(type, block, active)
    return () => {
      root.classList.remove('in-round')
      viewport.content = normal
      for (const type of events) document.removeEventListener(type, block)
    }
  }, [])
}

/** Remounts for every attempt, so a restart is always a completely fresh round. */
export function RoundPlayer(props: Props) {
  const [attempt, setAttempt] = useState(0)
  return <Attempt key={attempt} {...props} onRestart={() => setAttempt((n) => n + 1)} />
}

function Attempt({ setup, onFinish, onQuit, onRestart }: Props & { onRestart: () => void }) {
  const { modalities, level, keys } = setup
  const hasAudio = modalities.includes('audio')
  const sequence = useMemo(
    () => generateSequence({ level, modalities, lures: setup.lures, rng: Math.random, ...setup.short }),
    // One sequence per attempt: settings can't change while a round is on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const [view, setView] = useState<RoundView | null>(null)
  const [soundFailed, setSoundFailed] = useState(false)
  const [quitting, setQuitting] = useState(false)
  const runner = useRef<RoundRunner | null>(null)
  const finishRef = useRef(onFinish)
  useEffect(() => {
    finishRef.current = onFinish
  })

  useGestureLock()
  useEffect(() => keepAwake(), [])

  useEffect(() => {
    let cancelled = false
    let mine: RoundRunner | null = null
    const begin = () => {
      if (cancelled) return
      mine = new RoundRunner(sequence, setup.timing, setup, {
        now: () => performance.now(),
        requestFrame: (cb) => requestAnimationFrame(cb),
        cancelFrame: (id) => cancelAnimationFrame(id),
        playLetter: (letter, at) => audio.play(letter, at),
        stopAudio: () => audio.stopAll(),
        // Commit inside this animation frame; a deferred render would show stimuli a frame late.
        onView: (next) => flushSync(() => setView(next)),
        onFinish: (results) => finishRef.current(results, sequence),
      })
      runner.current = mine
      mine.start()
    }
    const interrupted = () => {
      audio.markStale()
      if (mine) mine.interrupt()
      else if (!cancelled) {
        // Left while sound was still loading: treat it as a failed start rather than begin unseen.
        cancelled = true
        setSoundFailed(true)
      }
    }
    const unwatch = watchInterruptions(interrupted)
    if (hasAudio) audio.onInterrupted = interrupted

    // The deferral keeps begin() (and its flushSync) out of React's own commit phase.
    const prepared = hasAudio ? audio.ready() : Promise.resolve()
    prepared.then(begin).catch((error) => {
      if (cancelled) return
      console.error('Sound could not start', error)
      audio.markStale()
      setSoundFailed(true)
    })
    return () => {
      cancelled = true
      unwatch()
      audio.onInterrupted = null
      mine?.dispose()
      runner.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const press = (modality: Modality, at: number) => {
    if (runner.current?.press(modality, at) && setup.vibration) vibrate()
  }
  const pause = () => runner.current?.pause()
  const status = view?.status
  const running = status === 'running'

  // Keyboard. Bound to the window, so it works wherever focus happens to be.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !running) return
      const key = e.key.toLowerCase()
      const modality = modalities.find((m) => keys[m] === key)
      if (modality) press(modality, eventTime(e))
      else if (key === keys.pause) pause()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Back, or an accidental edge swipe, pauses instead of throwing the round away.
  useEffect(() => {
    if (!running) return
    setBackGuard(() => {
      runner.current?.pause()
      return true
    })
    return () => setBackGuard(null)
  }, [running])

  const restart = () => {
    audio.unlock()
    onRestart()
  }
  const resume = () => {
    setQuitting(false)
    if (hasAudio) audio.unlock()
    runner.current?.resume()
  }

  const trial = view?.trial ?? 0
  const shown = Math.min(trial, sequence.length - 1)
  const side = (m: Modality) => {
    // Landscape splits buttons between the thumbs: first half left, second half right.
    const i = modalities.indexOf(m)
    return modalities.length === 1 || i >= Math.ceil(modalities.length / 2) ? 'right' : 'left'
  }

  return (
    <main className="game" data-buttons={modalities.length} data-status={status ?? 'loading'}>
      <h1 className="sr-only">
        {describeMode(setup.mode, modalities)} {level}-back round
      </h1>
      <header className="game-bar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Quit round"
          onClick={() => {
            if (!running) return onQuit()
            pause()
            setQuitting(true)
          }}
        >
          <CloseIcon />
        </button>
        <p>
          <strong>
            {describeMode(setup.mode, modalities)} {level}-back
          </strong>
          <span>
            {shown + 1} of {sequence.length}
          </span>
        </p>
        <button type="button" className="icon-btn" aria-label="Pause" onClick={pause}>
          <PauseIcon />
        </button>
        <div
          className="progress"
          role="progressbar"
          aria-label="Round progress"
          aria-valuemin={0}
          aria-valuemax={sequence.length}
          aria-valuenow={trial}
        >
          <span style={{ transform: `scaleX(${trial / sequence.length})` }} />
        </div>
      </header>

      <div className="board-area">
        <Board
          modalities={modalities}
          values={valuesAt(sequence, shown)}
          on={view?.stimulusOn ?? false}
          center={view?.countdown ? <span className="countdown">{view.countdown}</span> : undefined}
        />
      </div>

      {modalities.map((m) => {
        const mark = view?.marks[m] ?? 'idle'
        return (
          <button
            key={m}
            type="button"
            className="response"
            data-modality={m}
            data-mark={mark}
            data-side={side(m)}
            onPointerDown={(e: PointerEvent) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return
              press(m, eventTime(e.nativeEvent))
            }}
            // Assistive tech and Enter/Space on a focused button arrive as clicks with no pointer.
            onClick={(e) => e.detail === 0 && press(m, eventTime(e.nativeEvent))}
          >
            <span className="response-label">{MODALITY_LABEL[m]}</span>
            <span className="response-mark">
              {mark === 'idle' ? (
                <kbd>{keyName(keys[m])}</kbd>
              ) : (
                <>
                  {MARKS[mark].icon}
                  {MARKS[mark].text}
                </>
              )}
            </span>
          </button>
        )
      })}

      {status === 'paused' && (
        <Dialog
          title={quitting ? 'Quit this round?' : 'Paused'}
          onCancel={resume}
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={resume}>
                Resume
              </button>
              <button type="button" className="btn btn-secondary" onClick={restart}>
                Restart round
              </button>
              <button type="button" className="btn btn-secondary" onClick={onQuit}>
                Quit
              </button>
            </>
          }
        >
          <p>Resuming replays the item you were on. If you restart or quit, this round isn’t saved.</p>
        </Dialog>
      )}
      {status === 'interrupted' && (
        <Dialog
          title="Round interrupted"
          onCancel={() => {}}
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={restart}>
                Restart round
              </button>
              <button type="button" className="btn btn-secondary" onClick={onQuit}>
                Quit
              </button>
            </>
          }
        >
          <p>You left the app or something took over the screen. This round won’t count.</p>
        </Dialog>
      )}
      {soundFailed && (
        <Dialog
          title="Sound didn’t start"
          onCancel={onQuit}
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={restart}>
                Try again
              </button>
              <button type="button" className="btn btn-secondary" onClick={onQuit}>
                Quit
              </button>
            </>
          }
        >
          <p>This round needs sound. Check your volume, then try again, or switch to Position mode in Settings.</p>
        </Dialog>
      )}
    </main>
  )
}

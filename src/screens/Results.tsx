import { useEffect, useRef } from 'react'
import { describeMode, formatMs, formatScore, keyName, levelHeadline, levelReason, MODALITY_LABEL } from '../app/labels'
import { navigate } from '../app/router'
import { useApp } from '../app/store'
import { median, score } from '../engine'
import { audio } from '../platform/audio'
import { toDay } from '../storage/dates'
import { ScreenTitle } from '../ui/controls'
import { DownIcon, SameIcon, UpIcon } from '../ui/icons'
import { SoundCheck } from '../ui/SoundCheck'
import { useShortcut } from '../ui/useKey'

/** A late tap meant for the last trial must not start the next round. */
const IGNORE_TAPS_MS = 600

export function Results() {
  const { rounds, settings } = useApp()
  const record = rounds.at(-1)
  const shownAt = useRef(0)
  useEffect(() => {
    shownAt.current = performance.now()
    if (!record) navigate('home', { replace: true })
  }, [record])

  const next = () => {
    if (performance.now() - shownAt.current < IGNORE_TAPS_MS) return
    audio.unlock()
    navigate('game', { replace: true })
  }
  useShortcut(settings.keys.start, next)
  if (!record) return null

  const { decision, results, modalities, level } = record
  const direction = Math.sign(decision.to - decision.from)
  const done = rounds.filter((r) => r.day === toDay(new Date())).length

  return (
    <div className="results">
      <header className="results-level">
        <span className="results-icon">{direction > 0 ? <UpIcon /> : direction < 0 ? <DownIcon /> : <SameIcon />}</span>
        <div>
          <ScreenTitle>{levelHeadline(record)}</ScreenTitle>
          <p>{levelReason(record)}</p>
        </div>
      </header>

      <p className="hint">
        {describeMode(record.mode, modalities)} {level}-back.{' '}
        {done >= settings.roundsPerDay
          ? `${done} rounds today, daily goal reached.`
          : `Round ${done} of ${settings.roundsPerDay} today.`}
      </p>

      <div className="score-cards">
        {modalities.map((m) => {
          const r = results[m]!
          return (
            <section key={m} className="card score-card" aria-label={`${MODALITY_LABEL[m]} results`}>
              <h2>{MODALITY_LABEL[m]}</h2>
              <p className="score">{formatScore(score(r))}</p>
              <dl>
                <div>
                  <dt>Hits</dt>
                  <dd>{r.hits}</dd>
                </div>
                <div>
                  <dt>Misses</dt>
                  <dd>{r.misses}</dd>
                </div>
                <div>
                  <dt>False alarms</dt>
                  <dd>{r.falseAlarms}</dd>
                </div>
                <div>
                  <dt>Correct rejections</dt>
                  <dd>{r.correctRejections}</dd>
                </div>
                <div>
                  <dt>Reaction time</dt>
                  <dd>{formatMs(median(r.hitTimesMs))}</dd>
                </div>
              </dl>
            </section>
          )
        })}
      </div>
      <div className="results-actions">
        <button type="button" className="btn btn-primary btn-large" onClick={next}>
          Next round <kbd className="on-accent">{keyName(settings.keys.start)}</kbd>
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('home', { replace: true })}>
          Done for now
        </button>
        {modalities.includes('audio') && <SoundCheck compact />}
      </div>
      <p className="hint">
        Score = hits ÷ (hits + misses + false alarms). Reaction time is the median of your hits.
      </p>
    </div>
  )
}

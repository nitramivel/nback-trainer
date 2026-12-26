import { describeMode, keyName } from '../app/labels'
import { updateNow, usePwa } from '../app/pwa'
import { navigate } from '../app/router'
import { useApp } from '../app/store'
import { audio } from '../platform/audio'
import { streak, toDay } from '../storage/dates'
import { activeModalities, levelFor, settingsModeKey } from '../storage/settings'
import { LevelBoard } from '../ui/Board'
import { ScreenTitle } from '../ui/controls'
import { SoundCheck } from '../ui/SoundCheck'
import { useShortcut } from '../ui/useKey'

export function Home() {
  const { settings, levels, rounds } = useApp()
  const { updateReady } = usePwa()
  const modalities = activeModalities(settings)
  const level = levelFor(levels, settingsModeKey(settings))
  const today = toDay(new Date())
  const done = rounds.filter((r) => r.day === today).length
  const days = streak(
    rounds.map((r) => r.day),
    today,
  )
  const mode = describeMode(settings.mode, modalities)

  const start = () => {
    audio.unlock()
    navigate('game')
  }
  useShortcut(settings.keys.start, start)

  return (
    <div className="home">
      <ScreenTitle hidden>N-Back Trainer</ScreenTitle>
      {updateReady && (
        <p className="notice">
          A new version is ready.{' '}
          <button type="button" className="link" onClick={updateNow}>
            Update now
          </button>
        </p>
      )}
      <LevelBoard level={level} caption={mode} />

      <div className="home-side">
        <div className="home-mode">
          <p className="home-level">
            {mode} {level}-back
          </p>
          <p className="hint">
            {settings.adaptive ? 'Level adapts to your results' : 'Fixed level'} ·{' '}
            <a
              href="#/settings"
              onClick={(e) => {
                e.preventDefault()
                navigate('settings')
              }}
            >
              Change
            </a>
          </p>
        </div>

        {!settings.tutorialDone && rounds.length === 0 && (
          <div className="card welcome">
            <p>
              <strong>New to n-back?</strong> Learn it step by step in about three minutes.
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('tutorial')}>
              Take the tutorial
            </button>
          </div>
        )}

        <button type="button" className="btn btn-primary btn-large" onClick={start}>
          Start round <kbd className="on-accent">{keyName(settings.keys.start)}</kbd>
        </button>

        {modalities.includes('audio') && <SoundCheck />}

        <dl className="home-stats">
          <div>
            <dt>Rounds today</dt>
            <dd>
              {done}
              <small> of {settings.roundsPerDay}</small>
            </dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd>
              {days}
              <small> {days === 1 ? 'day' : 'days'}</small>
            </dd>
          </div>
        </dl>

        {(settings.tutorialDone || rounds.length > 0) && (
          <button type="button" className="link home-tutorial" onClick={() => navigate('tutorial')}>
            How to play
          </button>
        )}
      </div>
      <p className="hint honesty">
        Practice makes you better at n-back. Evidence that it helps with anything else is mixed.
      </p>
    </div>
  )
}

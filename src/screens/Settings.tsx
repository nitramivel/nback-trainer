import { useRef, useState, type ReactNode } from 'react'
import { describeMode, keyName, MODALITY_LABEL, MODE_LABEL } from '../app/labels'
import { install, usePwa } from '../app/pwa'
import { useApp } from '../app/store'
import { MAX_LEVEL, MIN_LEVEL, MODALITIES, MODES } from '../engine'
import { canVibrate, saveFile, vibrate } from '../platform/device'
import { parseBackup, toCsv, toJson, type ParsedBackup } from '../storage/backup'
import { toDay } from '../storage/dates'
import {
  ACTIONS,
  activeModalities,
  DEFAULT_KEYS,
  levelFor,
  LIMITS,
  MIN_GAP_MS,
  settingsModeKey,
  THEMES,
  type Action,
} from '../storage/settings'
import { Dialog, ScreenTitle, Segmented, Stepper, Switch } from '../ui/controls'
import { SoundCheck } from '../ui/SoundCheck'

const seconds = (ms: number) => `${(ms / 1000).toFixed(2).replace(/0$/, '')} s`
const ACTION_LABEL: Record<Action, string> = { ...MODALITY_LABEL, start: 'Start round', pause: 'Pause' }
const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card settings-section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

export default function Settings() {
  const app = useApp()
  const { settings, levels, updateSettings, setLevel } = app
  const { installPrompt } = usePwa()
  const key = settingsModeKey(settings)
  const modalities = activeModalities(settings)

  return (
    <div className="settings">
      <ScreenTitle>Settings</ScreenTitle>

      <Section title="Training">
        <Segmented
          legend="Mode"
          options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
          value={settings.mode}
          onChange={(mode) => updateSettings({ mode })}
        />
        {settings.mode === 'custom' && (
          <fieldset className="checks">
            <legend>Track these together</legend>
            {MODALITIES.map((m) => {
              const checked = settings.customModalities.includes(m)
              const last = checked && settings.customModalities.length === 1
              return (
                <label key={m}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={last}
                    onChange={() =>
                      updateSettings({
                        customModalities: checked
                          ? settings.customModalities.filter((x) => x !== m)
                          : [...settings.customModalities, m],
                      })
                    }
                  />
                  {MODALITY_LABEL[m]}
                </label>
              )
            })}
          </fieldset>
        )}
        <Switch
          label="Adaptive level"
          hint="Up a level when every modality has 2 or fewer errors, down when any has more than 5. Turn off to stay at one level."
          checked={settings.adaptive}
          onChange={(adaptive) => updateSettings({ adaptive })}
        />
        <Stepper
          label="Level"
          hint={`For ${describeMode(settings.mode, modalities)}. Each mode keeps its own level.`}
          value={levelFor(levels, key)}
          min={MIN_LEVEL}
          max={MAX_LEVEL}
          onChange={(level) => setLevel(key, level)}
        />
        <Stepper
          label="Rounds per day"
          hint="Your daily goal. You can always play more."
          value={settings.roundsPerDay}
          {...LIMITS.roundsPerDay}
          onChange={(roundsPerDay) => updateSettings({ roundsPerDay })}
        />
        <Switch
          label="Near-miss lures"
          hint="Adds items that match one step too early or too late, to catch guessing."
          checked={settings.lures}
          onChange={(lures) => updateSettings({ lures })}
        />
      </Section>

      <Section title="Timing">
        <Stepper
          label="Time per trial"
          hint="From one item to the next."
          value={settings.intervalMs}
          {...LIMITS.intervalMs}
          format={seconds}
          onChange={(intervalMs) => updateSettings({ intervalMs })}
        />
        <Stepper
          label="Item stays visible"
          value={settings.stimulusMs}
          min={LIMITS.stimulusMs.min}
          max={Math.min(LIMITS.stimulusMs.max, settings.intervalMs - MIN_GAP_MS)}
          step={LIMITS.stimulusMs.step}
          format={seconds}
          onChange={(stimulusMs) => updateSettings({ stimulusMs })}
        />
      </Section>

      <Section title="Sound and feedback">
        <div className="row">
          <label className="row-text" htmlFor="volume">
            Volume
          </label>
          <input
            id="volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(settings.volume * 100)}
            aria-valuetext={`${Math.round(settings.volume * 100)}%`}
            onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
          />
        </div>
        <SoundCheck compact />
        <Switch
          label="Show right and wrong"
          hint="Marks each response during a round, and matches you missed."
          checked={settings.feedback}
          onChange={(feedback) => updateSettings({ feedback })}
        />
        {canVibrate && (
          <Switch
            label="Vibrate on tap"
            checked={settings.vibration}
            onChange={(vibration) => {
              updateSettings({ vibration })
              if (vibration) vibrate()
            }}
          />
        )}
      </Section>

      <Section title="Appearance">
        <Segmented
          legend="Theme"
          options={THEMES.map((t) => ({ value: t, label: THEME_LABEL[t] }))}
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
        />
      </Section>

      <Section title="Keyboard">
        <KeyBindings />
      </Section>

      <Section title="Your data">
        <DataControls />
      </Section>

      <Section title="About">
        <p>
          Regular practice improves your n-back performance. Evidence for wider benefits is mixed: many studies find
          little or no carry-over to other abilities. This app is not a medical product and does not diagnose or treat
          anything.
        </p>
        <p>Everything you do stays on this device. There are no accounts, ads or tracking.</p>
        {installPrompt ? (
          <button type="button" className="btn btn-secondary" onClick={() => void install()}>
            Install app
          </button>
        ) : (
          !matchMedia('(display-mode: standalone)').matches && (
            <p className="hint">
              To install, use your browser’s menu. On iPhone and iPad: Share, then Add to Home Screen. There, the installed
              app keeps its own data, so export a backup first if you have progress here.
            </p>
          )
        )}
        <p className="hint">Version {__APP_VERSION__}</p>
      </Section>
    </div>
  )
}

function KeyBindings() {
  const { settings, updateSettings } = useApp()
  const [listening, setListening] = useState<Action | null>(null)
  const [message, setMessage] = useState('')
  const swallowKeyUp = useRef(false)
  const { keys } = settings

  const capture = (action: Action, e: React.KeyboardEvent) => {
    if (listening !== action || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    swallowKeyUp.current = true
    const key = e.key.toLowerCase()
    if (['shift', 'control', 'alt', 'meta', 'enter', 'capslock', 'dead', 'process', 'unidentified'].includes(key)) {
      setMessage(`${keyName(key)} can’t be used. Press another key.`)
      return
    }
    // Taking a key that is already in use swaps the two, so every action always has a key.
    const other = ACTIONS.find((a) => a !== action && keys[a] === key)
    updateSettings({ keys: { ...keys, [action]: key, ...(other && { [other]: keys[action] }) } })
    setMessage(
      other
        ? `${ACTION_LABEL[action]} is now ${keyName(key)}, and ${ACTION_LABEL[other]} is ${keyName(keys[action])}.`
        : `${ACTION_LABEL[action]} is now ${keyName(key)}.`,
    )
    setListening(null)
  }

  return (
    <>
      <p className="hint">Choose an action, then press the key you want.</p>
      <ul className="keys">
        {ACTIONS.map((a) => (
          <li key={a}>
            <span>{ACTION_LABEL[a]}</span>
            <button
              type="button"
              className="key-btn"
              data-keys
              aria-label={`${ACTION_LABEL[a]}: ${listening === a ? 'press a key' : keyName(keys[a])}. Change`}
              aria-pressed={listening === a}
              onClick={() => {
                setListening(listening === a ? null : a)
                setMessage('')
              }}
              onKeyDown={(e) => capture(a, e)}
              onKeyUp={(e) => {
                // Space clicks a button on key-up, which would start listening again right after binding it.
                if (swallowKeyUp.current) e.preventDefault()
                swallowKeyUp.current = false
              }}
              onBlur={() => setListening(null)}
            >
              {listening === a ? 'Press a key' : keyName(keys[a])}
            </button>
          </li>
        ))}
      </ul>
      <p className="hint" role="status">
        {message}
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          updateSettings({ keys: DEFAULT_KEYS })
          setMessage('Default keys restored.')
        }}
      >
        Restore default keys
      </button>
    </>
  )
}

function DataControls() {
  const { settings, levels, rounds, mergeRounds, replaceAll, resetAll } = useApp()
  const fileInput = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [backup, setBackup] = useState<ParsedBackup | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const stamp = toDay(new Date())

  const run = async (work: Promise<void>, done: string) => {
    try {
      await work
      setMessage(done)
    } catch {
      setMessage('That didn’t work, and nothing was changed. Your browser may be out of storage space.')
    }
  }

  const readFile = async (file: File | undefined) => {
    if (!file) return
    setMessage('')
    try {
      setBackup(parseBackup(await file.text()))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The file could not be read.')
    }
    fileInput.current!.value = '' // so the same file can be chosen again
  }

  const known = new Set(rounds.map((r) => r.id))
  const fresh = backup?.rounds.filter((r) => !known.has(r.id)) ?? []
  const count = (n: number) => `${n} ${n === 1 ? 'round' : 'rounds'}`

  return (
    <>
      <p className="hint">{count(rounds.length)} saved on this device.</p>
      <div className="data-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            void saveFile(
              `nback-backup-${stamp}.json`,
              'application/json',
              toJson({ settings, levels, rounds }, new Date()),
            )
          }
        >
          Export backup (JSON)
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={rounds.length === 0}
          onClick={() => void saveFile(`nback-rounds-${stamp}.csv`, 'text/csv', toCsv(rounds))}
        >
          Export rounds (CSV)
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => fileInput.current!.click()}>
          Import backup (JSON)
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Backup file"
          onChange={(e) => void readFile(e.target.files?.[0])}
        />
        <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
          Delete all data
        </button>
      </div>
      <p className="hint" role="status">
        {message}
      </p>

      {backup && (
        <Dialog
          title="Import backup"
          onCancel={() => setBackup(null)}
          actions={
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setBackup(null)
                  void run(mergeRounds(fresh), `Added ${count(fresh.length)}.`)
                }}
              >
                Add missing rounds
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const { settings, levels, rounds } = backup
                  setBackup(null)
                  void run(replaceAll({ settings, levels, rounds }), `Backup restored with ${count(rounds.length)}.`)
                }}
              >
                Replace everything
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setBackup(null)}>
                Cancel
              </button>
            </>
          }
        >
          <p>
            This file has {count(backup.rounds.length)}, {fresh.length} of them not on this device yet.
            {backup.skipped > 0 && ` ${count(backup.skipped)} in the file could not be read and will be left out.`}
          </p>
          <p>
            Adding keeps your current settings and level. Replacing deletes what is on this device and restores the
            backup’s rounds, settings and levels.
          </p>
        </Dialog>
      )}

      {confirmReset && (
        <Dialog
          title="Delete all data?"
          onCancel={() => setConfirmReset(false)}
          actions={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmReset(false)}>
                Keep my data
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setConfirmReset(false)
                  void run(resetAll(), 'All data deleted.')
                }}
              >
                Delete everything
              </button>
            </>
          }
        >
          <p>
            This permanently deletes {count(rounds.length)}, your levels and your settings from this device. Export a
            backup first if you might want them back.
          </p>
        </Dialog>
      )}
    </>
  )
}

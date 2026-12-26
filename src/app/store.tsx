import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { clampLevel } from '../engine'
import { audio } from '../platform/audio'
import { sortRounds, type AppData } from '../storage/backup'
import type { Store } from '../storage/db'
import type { RoundRecord } from '../storage/records'
import { DEFAULT_SETTINGS, modeKey, sanitizeSettings, type Settings } from '../storage/settings'

interface AppStore extends AppData {
  /** Set when data can't be written, so the user knows it won't survive. */
  storageProblem: string | null
  updateSettings(patch: Partial<Settings>): void
  setLevel(key: string, level: number): void
  saveRound(record: RoundRecord): void
  mergeRounds(rounds: RoundRecord[]): Promise<void>
  replaceAll(data: AppData): Promise<void>
  resetAll(): Promise<void>
}

const Context = createContext<AppStore | null>(null)

const NOT_PERSISTENT = 'This browser is blocking storage, so your progress will be lost when you close the app.'
const WRITE_FAILED = 'Your last change could not be saved. Free up some space, then export a backup from Settings.'

export function AppProvider({ store, initial, children }: { store: Store; initial: AppData; children: ReactNode }) {
  const [data, setData] = useState(initial)
  const [storageProblem, setProblem] = useState(store.persistent ? null : NOT_PERSISTENT)
  // The latest data, so several updates in one tick build on each other.
  const latest = useRef(initial)

  const commit = useCallback((next: AppData) => {
    latest.current = next
    audio.setVolume(next.settings.volume)
    setData(next)
  }, [])

  const actions = useMemo(() => {
    const write = async (work: Promise<void>) => {
      try {
        await work
        if (store.persistent) setProblem(null)
      } catch (error) {
        console.error('Saving failed', error)
        setProblem(WRITE_FAILED)
        throw error
      }
    }
    const background = (work: Promise<void>) => void write(work).catch(() => {})

    return {
      updateSettings(patch: Partial<Settings>) {
        const settings = sanitizeSettings({ ...latest.current.settings, ...patch })
        commit({ ...latest.current, settings })
        background(store.saveSettings(settings))
      },
      setLevel(key: string, level: number) {
        const levels = { ...latest.current.levels, [key]: clampLevel(level) }
        commit({ ...latest.current, levels })
        background(store.saveLevels(levels))
      },
      saveRound(record: RoundRecord) {
        const { rounds, levels } = latest.current
        // Ask once, after real use, that the browser not evict this data under storage pressure.
        if (rounds.length === 0) void navigator.storage?.persist?.().catch(() => {})
        commit({
          ...latest.current,
          rounds: [...rounds, record],
          levels: { ...levels, [modeKey(record.mode, record.modalities)]: record.decision.to },
        })
        background(store.saveRound(record))
      },
      async mergeRounds(incoming: RoundRecord[]) {
        await write(store.addRounds(incoming))
        const byId = new Map([...latest.current.rounds, ...incoming].map((r) => [r.id, r]))
        commit({ ...latest.current, rounds: sortRounds([...byId.values()]) })
      },
      async replaceAll(next: AppData) {
        await write(store.replaceAll(next))
        commit(next)
      },
      async resetAll() {
        await write(store.clear())
        commit({ settings: DEFAULT_SETTINGS, levels: {}, rounds: [] })
      },
    }
  }, [store, commit])

  const value = useMemo(() => ({ ...data, storageProblem, ...actions }), [data, storageProblem, actions])
  return <Context value={value}>{children}</Context>
}

export function useApp(): AppStore {
  const app = use(Context)
  if (!app) throw new Error('useApp must be used inside AppProvider')
  return app
}

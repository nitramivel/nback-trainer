import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { sortRounds, type AppData } from './backup'
import { parseRecord, type RoundRecord } from './records'
import { modeKey, sanitizeLevels, sanitizeSettings, type Levels, type Settings } from './settings'

interface Schema extends DBSchema {
  rounds: { key: string; value: RoundRecord }
  kv: { key: string; value: unknown }
}

export interface Store {
  /** False when IndexedDB is unavailable and data lives only until the app closes. */
  readonly persistent: boolean
  load(): Promise<AppData>
  /** Saves the round and the level it led to in one transaction. */
  saveRound(record: RoundRecord): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  saveLevels(levels: Levels): Promise<void>
  addRounds(rounds: RoundRecord[]): Promise<void>
  replaceAll(data: AppData): Promise<void>
  clear(): Promise<void>
}

class IdbStore implements Store {
  readonly persistent = true
  constructor(private db: IDBPDatabase<Schema>) {}

  async load(): Promise<AppData> {
    const tx = this.db.transaction(['rounds', 'kv'])
    const [rounds, settings, levels] = await Promise.all([
      tx.objectStore('rounds').getAll(),
      tx.objectStore('kv').get('settings'),
      tx.objectStore('kv').get('levels'),
    ])
    return {
      settings: sanitizeSettings(settings),
      levels: sanitizeLevels(levels),
      rounds: sortRounds(rounds.map(parseRecord).filter((r) => r !== null)),
    }
  }

  async saveRound(record: RoundRecord): Promise<void> {
    const tx = this.db.transaction(['rounds', 'kv'], 'readwrite')
    const kv = tx.objectStore('kv')
    await tx.objectStore('rounds').put(record)
    const levels = sanitizeLevels(await kv.get('levels'))
    await kv.put({ ...levels, [modeKey(record.mode, record.modalities)]: record.decision.to }, 'levels')
    await tx.done
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.db.put('kv', settings, 'settings')
  }

  async saveLevels(levels: Levels): Promise<void> {
    await this.db.put('kv', levels, 'levels')
  }

  async addRounds(rounds: RoundRecord[]): Promise<void> {
    const tx = this.db.transaction('rounds', 'readwrite')
    await Promise.all([...rounds.map((r) => tx.store.put(r)), tx.done])
  }

  async replaceAll(data: AppData): Promise<void> {
    const tx = this.db.transaction(['rounds', 'kv'], 'readwrite')
    const rounds = tx.objectStore('rounds')
    const kv = tx.objectStore('kv')
    await Promise.all([
      rounds.clear(),
      ...data.rounds.map((r) => rounds.put(r)),
      kv.put(data.settings, 'settings'),
      kv.put(data.levels, 'levels'),
      tx.done,
    ])
  }

  async clear(): Promise<void> {
    const tx = this.db.transaction(['rounds', 'kv'], 'readwrite')
    await Promise.all([tx.objectStore('rounds').clear(), tx.objectStore('kv').clear(), tx.done])
  }
}

/** Used when the browser refuses IndexedDB. The UI keeps state in memory and warns the user. */
class MemoryStore implements Store {
  readonly persistent = false
  async load(): Promise<AppData> {
    return { settings: sanitizeSettings(null), levels: {}, rounds: [] }
  }
  async saveRound() {}
  async saveSettings() {}
  async saveLevels() {}
  async addRounds() {}
  async replaceAll() {}
  async clear() {}
}

export async function openStore(name = 'nback-trainer'): Promise<Store> {
  try {
    const db = await openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('rounds', { keyPath: 'id' })
        db.createObjectStore('kv')
      },
      blocking(_current, _blocked, event) {
        // Another tab runs a newer version: let it upgrade.
        ;(event.target as IDBDatabase).close()
      },
    })
    return new IdbStore(db)
  } catch (error) {
    console.warn('IndexedDB is unavailable; data will not be kept.', error)
    return new MemoryStore()
  }
}

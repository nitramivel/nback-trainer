import { expect, type Page } from '@playwright/test'
import { DEFAULT_SETTINGS, type Settings } from '../../src/storage/settings'
import type { RoundRecord } from '../../src/storage/records'

export interface Seen {
  letters: { index: number; wanted: number; at: number }[]
  stimuli: { cell: number; at: number }[]
}
declare global {
  interface Window {
    seen: Seen
  }
}

const LETTERS = 'chklqrst'

/** Loads the app with a backup already restored through the real import screen. */
export async function open(
  page: Page,
  data: { settings?: Partial<Settings>; levels?: Record<string, number>; rounds?: RoundRecord[] } = {},
  route = '',
) {
  await page.goto('/#/settings')
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        app: 'nback-trainer',
        format: 1,
        settings: { ...DEFAULT_SETTINGS, tutorialDone: true, ...data.settings },
        levels: data.levels ?? {},
        rounds: data.rounds ?? [],
      }),
    ),
  })
  await page.getByRole('button', { name: 'Replace everything' }).click()
  await expect(page.getByText('Backup restored')).toBeVisible()
  await page.goto(`/#/${route}`)
}

/**
 * Records what a player would see and hear. Letters aren't in the DOM, so they are identified at
 * the Web Audio boundary: every clip has a different length.
 */
export async function observe(page: Page) {
  const durations: Record<string, number> = {}
  for (const [i, l] of [...LETTERS].entries()) {
    const bytes = (await (await page.request.get(`/audio/${l}.wav`)).body()).length
    durations[((bytes - 44) / 2 / 16000).toFixed(3)] = i
  }
  await page.addInitScript((lookup: Record<string, number>) => {
    window.seen = { letters: [], stimuli: [] }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
      const index = lookup[this.buffer!.duration.toFixed(3)]
      if (index !== undefined) {
        window.seen.letters.push({
          index,
          wanted: performance.now() + (when - this.context.currentTime) * 1000,
          at: performance.now(),
        })
      }
      return start.call(this, when, ...rest)
    }
    new MutationObserver((changes) => {
      for (const c of changes) {
        const el = c.target as HTMLElement
        if (el.dataset.cell !== undefined && el.closest('.game')) {
          window.seen.stimuli.push({ cell: Number(el.dataset.cell), at: performance.now() })
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-cell'] })
  }, durations)
}

export async function savedRounds(page: Page): Promise<RoundRecord[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('nback-trainer')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const all = req.result.transaction('rounds').objectStore('rounds').getAll()
          all.onsuccess = () => {
            req.result.close()
            resolve(all.result)
          }
        }
      }),
  )
}

/** Waits until the first trial is on screen. */
export async function startRound(page: Page) {
  await page.getByRole('button', { name: 'Start round' }).click()
  await expect(page.locator('.stimulus[data-on=true]')).toBeVisible({ timeout: 10_000 })
}

export const FAST = { intervalMs: 1500, stimulusMs: 500 } satisfies Partial<Settings>

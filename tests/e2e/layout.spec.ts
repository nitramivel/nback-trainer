import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { Modality } from '../../src/engine'
import type { RoundRecord } from '../../src/storage/records'
import { open, startRound } from './helpers'

const SIZES = [
  [360, 640],
  [640, 360],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
] as const
const MIXES: Modality[][] = [
  ['audio'],
  ['position', 'audio'],
  ['position', 'color', 'shape'],
  ['position', 'color', 'shape', 'audio'],
]

const rounds = Array.from({ length: 12 }, (_, i): RoundRecord => {
  const at = new Date(Date.now() - i * 36e5 * 20)
  const pad = (n: number) => String(n).padStart(2, '0')
  const r = { hits: 5, misses: 1, falseAlarms: i % 4, correctRejections: 16 - (i % 4), hitTimesMs: [700, 800, 900, 650, 1200] }
  return {
    id: `r${i}`,
    completedAt: at.getTime(),
    day: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
    mode: 'dual',
    modalities: ['position', 'audio'],
    level: 2,
    trials: 22,
    stimulusMs: 500,
    intervalMs: 3000,
    lures: false,
    results: { position: r, audio: r },
    decision: { from: 2, to: 2, reason: 'steady', because: ['position'] },
  }
})

const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

for (const [width, height] of SIZES) {
  const mobile = width !== 1440
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })

    test('the game fits without scrolling and buttons are big enough', async ({ page }) => {
      for (const mix of MIXES) {
        await open(page, { settings: { mode: 'custom', customModalities: mix } })
        await startRound(page)
        const boxes = await page.evaluate(() => {
          const box = (el: Element) => {
            const { left, top, right, bottom, width, height } = el.getBoundingClientRect()
            return { left, top, right, bottom, width, height }
          }
          return {
            board: box(document.querySelector('.board')!),
            bar: box(document.querySelector('.game-bar')!),
            buttons: [...document.querySelectorAll('.response')].map(box),
            clipped: [...document.querySelectorAll('.response')].some((b) => b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1),
            scroll: document.documentElement.scrollHeight - innerHeight,
          }
        })
        const label = mix.join('+')
        expect(boxes.scroll, label).toBeLessThanOrEqual(0)
        expect(boxes.clipped, label).toBe(false)
        expect(boxes.buttons).toHaveLength(mix.length)
        const all = [boxes.bar, boxes.board, ...boxes.buttons]
        for (const b of all) {
          expect(b.left, label).toBeGreaterThanOrEqual(0)
          expect(b.top, label).toBeGreaterThanOrEqual(0)
          expect(b.right, label).toBeLessThanOrEqual(width + 0.5)
          expect(b.bottom, label).toBeLessThanOrEqual(height + 0.5)
        }
        for (const b of boxes.buttons) {
          expect(b.height, label).toBeGreaterThanOrEqual(64)
          expect(b.width, label).toBeGreaterThanOrEqual(64)
          expect(b.bottom, label).toBeGreaterThan(height / 2) // within thumb reach
        }
        // Nothing overlaps anything else.
        all.forEach((a, i) =>
          all.slice(i + 1).forEach((b) => {
            const apart = a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1
            expect(apart, `${label}: ${JSON.stringify([a, b])}`).toBe(true)
          }),
        )
        if (mix.length === 2) {
          expect(boxes.buttons[0]!.right).toBeLessThan(width / 2)
          expect(boxes.buttons[1]!.left).toBeGreaterThan(width / 2)
        }
        expect(boxes.board.width, label).toBeGreaterThan(110)
        await page.getByRole('button', { name: 'Pause' }).click()
        await page.getByRole('dialog').getByRole('button', { name: 'Quit' }).click()
        await page.locator('.home').waitFor()
      }
    })

    for (const theme of ['light', 'dark'] as const) {
      test(`other screens fit sideways and pass WCAG AA checks, ${theme}`, async ({ page }) => {
        const check = async (name: string, inRound = false) => {
          await noSidewaysScroll(page)
          const { violations } = await new AxeBuilder({ page })
            // Zoom is deliberately locked during a round, and only then.
            .disableRules(inRound ? ['meta-viewport'] : [])
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .analyze()
          expect(violations.map((v) => `${name}: ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
        }
        await open(page, { settings: { theme, mode: 'custom' }, rounds })
        await page.locator('.home').waitFor()
        await check('home')
        for (const route of ['results', 'stats', 'settings', 'tutorial']) {
          await page.goto(`/#/${route}`)
          await page.locator(route === 'stats' ? '.charts' : `.${route}`).waitFor()
          await check(route)
        }
        await page.goto('/#/')
        await startRound(page)
        await check('game', true)
        await page.getByRole('button', { name: 'Pause' }).click()
        await check('paused', true)
      })
    }
  })
}

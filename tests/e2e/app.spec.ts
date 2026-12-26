import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { FAST, open, savedRounds, startRound } from './helpers'

test('a new user lands on Dual 2-back and can finish the tutorial', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Dual 2-back')).toBeVisible()
  await page.getByRole('button', { name: 'Take the tutorial' }).click()
  await page.getByRole('button', { name: 'Try 1-back' }).click()

  // Position, 1-back: [1, 4, 4, 7, 2, 2, 5]
  await page.getByRole('button', { name: 'Start' }).click()
  const step = async (press: string[], expected: string) => {
    for (const name of press) await page.getByRole('button', { name, exact: true }).click()
    const check = page.getByRole('button', { name: /^(No match|Check)$/ })
    if (await check.isVisible()) await check.click()
    await expect(page.locator('.verdicts')).toContainText(expected)
    await page.getByRole('button', { name: /^(Next item|Continue)$/ }).click()
  }
  await step(['Position'], 'Not yet.')
  await step([], 'Right not to press Position')
  await step(['Position'], 'Right. The square is in the same place as the one before.')
  await step(['Position'], 'Not a match.')
  await step([], 'Right not')
  await step([], 'Missed.')
  await step([], 'Right not')

  await expect(page.getByRole('heading', { name: 'Audio, 1-back' })).toBeVisible()
  await page.getByRole('button', { name: 'Start' }).click()
  for (let i = 0; i < 6; i++) await step([], i === 2 || i === 4 ? 'Missed.' : 'Right not')
  await expect(page.getByRole('heading', { name: 'Both at once, 1-back' })).toBeVisible()
  await page.getByRole('button', { name: 'Start' }).click()
  await step([], 'Right not')
  await step(['Position'], 'Right. The square')
  await step(['Audio'], 'Right. The letter')
  await step([], 'Right not')
  await step(['Position', 'Audio'], 'Right. The letter is the same letter as the one before.')
  await step([], 'Right not')
  await expect(page.getByRole('heading', { name: 'Position, 2-back' })).toBeVisible()
  await page.getByRole('button', { name: 'Start' }).click()
  for (let i = 0; i < 7; i++) await step([], i === 2 || i === 5 ? 'Missed.' : 'Right not')

  await page.getByRole('button', { name: 'Start practice round' }).click()
  await expect(page.locator('.game-bar')).toContainText('1 of 10')
  await expect(page.getByText('Position 0%, Audio 0%')).toBeVisible({ timeout: 40_000 })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText('Dual 2-back')).toBeVisible()
  expect(await savedRounds(page)).toEqual([]) // practice is never saved
})

test('works offline after the first visit, sound included', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByRole('heading', { name: 'Stats' })).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.getByRole('link', { name: 'Train' }).click()
  await page.getByRole('button', { name: 'Test sound' }).click()
  await expect(page.getByText(/You should have heard “[CHKLQRST]”/)).toBeVisible()
  await startRound(page)
})

test('is installable', async ({ page, context }) => {
  await page.goto('/')
  const cdp = await context.newCDPSession(page)
  const { errors, data } = await cdp.send('Page.getAppManifest')
  expect(errors).toEqual([])
  const manifest = JSON.parse(data!)
  expect(manifest).toMatchObject({ display: 'standalone', name: 'N-Back Trainer' })
  for (const icon of manifest.icons) expect((await page.request.get(`/${icon.src}`)).ok()).toBe(true)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([])
})

test('keys can be remapped, swap on conflict, and drive the game', async ({ page }) => {
  await open(page, { settings: { mode: 'position', ...FAST } }, 'settings')
  const bind = async (action: string, key: string) => {
    await page.getByRole('button', { name: new RegExp(`^${action}:`) }).click()
    await page.keyboard.press(key)
  }
  await bind('Position', 'l') // taken by Audio
  await expect(page.getByText('Position is now L, and Audio is A.')).toBeVisible()
  await bind('Position', 'j')
  await bind('Start round', 'g')
  await bind('Color', 'Space')
  await expect(page.getByRole('button', { name: /^Color: Space/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Color:/ })).toHaveAttribute('aria-pressed', 'false')
  await page.goto('/#/')
  await page.reload()
  await page.locator('.home').waitFor()
  await page.keyboard.press('g')
  await expect(page.locator('.stimulus[data-on=true]')).toBeVisible({ timeout: 6000 })
  await page.keyboard.press('l')
  await expect(page.locator('.response')).toHaveAttribute('data-mark', 'idle')
  await page.keyboard.press('j')
  await expect(page.locator('.response')).toHaveAttribute('data-mark', 'false-alarm')
})

test('feedback off shows only that a press registered', async ({ page }) => {
  await open(page, { settings: { mode: 'position', feedback: false } })
  await startRound(page)
  await page.keyboard.press('a')
  await expect(page.locator('.response')).toHaveText('PositionPressed')
})

test('exports, resets with confirmation, and imports', async ({ page }) => {
  await open(page, { levels: { dual: 5 }, settings: { theme: 'dark' } }, 'settings')
  const [json] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export backup (JSON)' }).click(),
  ])
  const text = await readFile(await json.path(), 'utf8')
  expect(JSON.parse(text)).toMatchObject({ app: 'nback-trainer', levels: { dual: 5 }, settings: { theme: 'dark' } })

  await page.getByRole('button', { name: 'Delete all data' }).click()
  await page.getByRole('button', { name: 'Keep my data' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Delete all data' }).click()
  await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByText('All data deleted.')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') })
  await expect(page.getByText('This file is not valid JSON.')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await page.getByRole('button', { name: 'Replace everything' }).click()
  await expect(page.getByText('Backup restored')).toBeVisible() // shown once the write has finished
  await page.goto('/#/')
  await page.reload()
  await expect(page.getByText('Dual 5-back')).toBeVisible()
})

test('zoom and scrolling are blocked only during a round', async ({ page }) => {
  await open(page)
  const viewport = page.locator('meta[name=viewport]')
  await expect(viewport).not.toHaveAttribute('content', /maximum-scale|user-scalable/)
  await startRound(page)
  await expect(viewport).toHaveAttribute('content', /maximum-scale=1/)
  const blocked = () =>
    page.evaluate(() =>
      ['touchmove', 'contextmenu', 'selectstart'].map((type) => {
        const event = new Event(type, { bubbles: true, cancelable: true })
        document.querySelector('main')!.dispatchEvent(event)
        return event.defaultPrevented
      }),
    )
  expect(await blocked()).toEqual([true, true, true])
  expect(await page.locator('.response').first().evaluate((e) => getComputedStyle(e).touchAction)).toBe('none')
  await page.getByRole('button', { name: 'Quit round' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quit' }).click()
  await page.locator('.home').waitFor()
  expect(await blocked()).toEqual([false, false, false])
  await expect(viewport).not.toHaveAttribute('content', /maximum-scale/)
})

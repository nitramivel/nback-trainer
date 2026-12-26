import { expect, test } from '@playwright/test'
import { FAST, observe, open, savedRounds, startRound } from './helpers'

test('a perfect Dual 2-back round, by keyboard, is scored, saved and levels up', async ({ page }) => {
  await observe(page)
  await open(page, { settings: FAST })
  await page.reload()
  await page.locator('.home').waitFor()
  await page.keyboard.press('Space')
  await expect(page.locator('.game')).toBeVisible()

  // Answer from what was shown and played, two steps back, exactly as a person would.
  for (let trial = 0; trial < 22; trial++) {
    await page.waitForFunction((t) => window.seen.stimuli.length > t && window.seen.letters.length > t, trial, {
      polling: 30,
    })
    const [cells, letters] = await page.evaluate(() => [
      window.seen.stimuli.map((s) => s.cell),
      window.seen.letters.map((l) => l.index),
    ])
    if (trial < 2) continue
    if (cells![trial] === cells![trial - 2]) await page.keyboard.press('a')
    if (letters![trial] === letters![trial - 2]) await page.keyboard.press('l')
  }

  await expect(page.getByRole('heading', { name: 'Up to 3-back' })).toBeVisible({ timeout: 5000 })
  await expect(page.getByText('Position had 0 errors and Audio had 0 errors. 2 or fewer in each moves you up.')).toBeVisible()
  await expect(page.getByText('100%')).toHaveCount(2)

  const [record, ...others] = await savedRounds(page)
  expect(others).toEqual([])
  expect(record).toMatchObject({
    mode: 'dual',
    level: 2,
    trials: 22,
    results: {
      position: { hits: 6, misses: 0, falseAlarms: 0, correctRejections: 16 },
      audio: { hits: 6, misses: 0, falseAlarms: 0, correctRejections: 16 },
    },
    decision: { from: 2, to: 3, reason: 'mastered' },
  })

  await page.goto('/')
  await page.reload()
  await expect(page.getByText('Dual 3-back')).toBeVisible()
  await expect(page.locator('.home-stats')).toContainText('1 of 10')
  await expect(page.locator('.home-stats')).toContainText('1 day')
})

test('at default timing the round does not drift', async ({ page }) => {
  await observe(page)
  await open(page)
  await page.reload()
  await startRound(page)
  await expect(page.locator('.results')).toBeVisible({ timeout: 75_000 })
  const { stimuli, letters } = await page.evaluate(() => window.seen)
  expect(stimuli).toHaveLength(22)
  expect(letters).toHaveLength(22)
  const slip = (xs: number[]) => xs.map((x, i) => x - xs[0]! - i * 3000)
  const visual = slip(stimuli.map((s) => s.at))
  const audible = slip(letters.map((l) => l.wanted))
  console.log('max visual slip', Math.max(...visual.map(Math.abs)).toFixed(1), 'ms; audio', Math.max(...audible.map(Math.abs)).toFixed(1), 'ms')
  for (const s of visual) expect(Math.abs(s)).toBeLessThan(50)
  for (const s of audible) expect(Math.abs(s)).toBeLessThan(50)
  // Nothing was pressed: 6 misses each, so the level drops and scores are 0%, not n/a.
  await expect(page.getByRole('heading', { name: 'Down to 1-back' })).toBeVisible()
  await expect(page.getByText('0%', { exact: true })).toHaveCount(2)
})

test('two buttons pressed at once both count', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await open(page)
  await startRound(page)
  const centre = async (name: string) => {
    const b = (await page.getByRole('button', { name }).boundingBox())!
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const points = [
    { ...(await centre('Position')), id: 0 },
    { ...(await centre('Audio')), id: 1 },
  ]
  const cdp = await context.newCDPSession(page)
  // Only touch-down: responses must not wait for the finger to lift.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
  await expect(page.locator('.response[data-mark=false-alarm]')).toHaveCount(2)
  await expect(page.locator('.response').first()).toContainText('No match')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await context.close()
})

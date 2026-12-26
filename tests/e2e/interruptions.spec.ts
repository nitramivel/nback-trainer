import { expect, test } from '@playwright/test'
import { FAST, open, savedRounds, startRound } from './helpers'

test('hiding the app ends the round, offers a restart and saves nothing', async ({ page }) => {
  await open(page, { settings: FAST })
  await startRound(page)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('dialog', { name: 'Round interrupted' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0)
  await page.evaluate(() => Reflect.deleteProperty(document, 'hidden'))
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape') // can't be dismissed, however often
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.getByRole('button', { name: 'Restart round' }).click()
  await expect(page.locator('.countdown')).toBeVisible()
  await expect(page.locator('.stimulus[data-on=true]')).toBeVisible({ timeout: 6000 })
  await expect(page.locator('.game-bar')).toContainText('1 of 22')

  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.getByRole('dialog').getByRole('button', { name: 'Quit' }).click()
  await expect(page.locator('.home')).toBeVisible()
  expect(await savedRounds(page)).toEqual([])
})

test('losing the audio output counts as an interruption', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.AudioContext
    window.AudioContext = class extends Real {
      constructor(options?: AudioContextOptions) {
        super(options)
        ;(window as never as { ctx: AudioContext }).ctx = this
      }
    }
  })
  await open(page)
  await startRound(page)
  await page.evaluate(() => (window as never as { ctx: AudioContext }).ctx.suspend())
  await expect(page.getByRole('dialog', { name: 'Round interrupted' })).toBeVisible()
})

test('Esc and Back pause; resuming replays the same trial', async ({ page }) => {
  await open(page, { settings: FAST })
  await startRound(page)
  await expect(page.locator('.game-bar')).toContainText('3 of 22', { timeout: 5000 })
  await page.keyboard.press('Escape')
  const dialog = page.getByRole('dialog', { name: 'Paused' })
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(400) // the same key press must not also dismiss the dialog
  await expect(dialog).toBeVisible()
  await expect(page.locator('.stimulus')).toHaveAttribute('data-on', 'false')
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.locator('.countdown')).toBeVisible()
  await expect(page.locator('.game-bar')).toContainText('3 of 22')
  await expect(page.locator('.stimulus[data-on=true]')).toBeVisible({ timeout: 6000 })

  await page.goBack()
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(/#\/game$/)
  await dialog.getByRole('button', { name: 'Quit' }).click()
  await expect(page.locator('.home')).toBeVisible()
  expect(await savedRounds(page)).toEqual([])
})

test('a sound failure is explained instead of starting a silent round', async ({ page }) => {
  await page.route('**/audio/*.wav', (r) => r.abort())
  await open(page)
  await page.getByRole('button', { name: 'Start round' }).click()
  await expect(page.getByRole('dialog', { name: 'Sound didn’t start' })).toBeVisible()
  await page.unroute('**/audio/*.wav')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.stimulus[data-on=true]')).toBeVisible({ timeout: 8000 })
})

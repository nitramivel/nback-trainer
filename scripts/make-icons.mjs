// Renders the PNG app icons from public/favicon.svg. Run with `npm run icons` after changing it.
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('public/favicon.svg', 'utf8')
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
const page = await browser.newPage()

async function render(path, size, { bleed = false, scale = 1 } = {}) {
  await page.setViewportSize({ width: size, height: size })
  // iOS and maskable icons are cropped by the system, so their background must fill the square.
  const art = bleed ? svg.replace('rx="21"', 'rx="0"') : svg
  const inner = size * scale
  await page.setContent(
    `<style>body{margin:0;background:${bleed ? '#17212b' : 'transparent'};display:grid;place-items:center;height:100vh}svg{width:${inner}px;height:${inner}px}</style>${art}`,
  )
  await page.screenshot({ path, omitBackground: true })
}

await render('public/icon-192.png', 192)
await render('public/icon-512.png', 512)
await render('public/icon-maskable-512.png', 512, { bleed: true, scale: 0.86 })
await render('public/apple-touch-icon.png', 180, { bleed: true })
await browser.close()

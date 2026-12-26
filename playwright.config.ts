import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// Cloud images ship a browser at this path; elsewhere Playwright uses its own.
const preinstalled = '/opt/pw-browsers/chromium'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // Rounds run in real time, so tests spend most of their time waiting rather than using the CPU.
  workers: 8,
  timeout: 100_000,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:4174',
    launchOptions: {
      executablePath: existsSync(preinstalled) ? preinstalled : undefined,
      args: ['--autoplay-policy=user-gesture-required'],
    },
  },
  webServer: { command: 'npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: false },
})

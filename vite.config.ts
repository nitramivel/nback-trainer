import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the build works from a domain root or any sub-folder.
  base: './',
  plugins: [
    react(),
    VitePWA({
      // The app decides when to apply an update, so a new version never reloads the page mid-round.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'audio/*.wav'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wav,webmanifest}'],
        cleanupOutdatedCaches: true,
      },
      manifest: {
        id: './',
        name: 'N-Back Trainer',
        short_name: 'N-Back',
        description: 'Practice the n-back working memory task. Works offline; your data stays on your device.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f4f6f8',
        theme_color: '#f4f6f8',
        categories: ['education', 'games'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? 'dev') },
  build: { target: ['es2022', 'safari16.4', 'chrome111', 'firefox114', 'edge111'] },
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'], environment: 'node' },
})

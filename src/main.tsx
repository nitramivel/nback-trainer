import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { startPwa } from './app/pwa'
import { AppProvider } from './app/store'
import { audio } from './platform/audio'
import { openStore } from './storage/db'
import './ui/styles.css'

async function main() {
  const store = await openStore()
  const initial = await store.load()
  audio.setVolume(initial.settings.volume)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProvider store={store} initial={initial}>
        <App />
      </AppProvider>
    </StrictMode>,
  )
  startPwa()
  // Fetch clips now so the first round starts at once. A failure is retried when a round needs them.
  audio.preload().catch(() => {})
}

void main()

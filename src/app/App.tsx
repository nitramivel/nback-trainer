import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Game } from '../screens/Game'
import { Home } from '../screens/Home'
import { Results } from '../screens/Results'
import { audio } from '../platform/audio'
import { HomeIcon, SettingsIcon, StatsIcon } from '../ui/icons'
import { navigate, useRoute, type Route } from './router'
import { useApp } from './store'

const Stats = lazy(() => import('../screens/Stats'))
const Settings = lazy(() => import('../screens/Settings'))
const Tutorial = lazy(() => import('../screens/Tutorial'))

const THEME_COLOR = { light: '#f4f6f8', dark: '#10161c' }

function useTheme() {
  const { theme } = useApp().settings
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const resolved = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = resolved
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[resolved])
    }
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])
}

/** iOS only lets sound start from a gesture, so the very first tap or key press unlocks it. */
function useFirstTapUnlock() {
  useEffect(() => {
    const unlock = () => {
      audio.unlock()
      window.removeEventListener('pointerup', unlock)
      window.removeEventListener('keydown', unlock)
    }
    window.addEventListener('pointerup', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerup', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])
}

const TABS: { route: Route; label: string; icon: ReactNode }[] = [
  { route: 'home', label: 'Train', icon: <HomeIcon /> },
  { route: 'stats', label: 'Stats', icon: <StatsIcon /> },
  { route: 'settings', label: 'Settings', icon: <SettingsIcon /> },
]

export function App() {
  const route = useRoute()
  const { storageProblem } = useApp()
  useTheme()
  useFirstTapUnlock()

  if (route === 'game') return <Game />
  if (route === 'tutorial') {
    return (
      <Suspense fallback={<main className="screen" aria-busy="true" />}>
        <Tutorial />
      </Suspense>
    )
  }
  return (
    <div className="shell">
      <nav className="tabs" aria-label="Main">
        {TABS.map((t) => (
          <a
            key={t.route}
            href={t.route === 'home' ? '#/' : `#/${t.route}`}
            aria-current={t.route === route ? 'page' : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return
              e.preventDefault()
              navigate(t.route)
            }}
          >
            {t.icon}
            {t.label}
          </a>
        ))}
      </nav>
      <main className="screen" key={route}>
        {storageProblem && (
          <p className="notice" role="alert">
            {storageProblem}
          </p>
        )}
        <Suspense fallback={<p className="hint">Loading…</p>}>
          {route === 'home' && <Home />}
          {route === 'results' && <Results />}
          {route === 'stats' && <Stats />}
          {route === 'settings' && <Settings />}
        </Suspense>
      </main>
    </div>
  )
}

import { useSyncExternalStore } from 'react'

export const ROUTES = ['home', 'tutorial', 'game', 'results', 'stats', 'settings'] as const
export type Route = (typeof ROUTES)[number]

/** Hash routes work on any static host and offline, and keep the phone's Back button meaningful. */
function parse(): Route {
  const name = location.hash.replace(/^#\/?/, '')
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'home'
}
const urlFor = (route: Route) => (route === 'home' ? '#/' : `#/${route}`)

let current: Route = parse()
// A round must start from a tap (sound needs it), so a reload on the game goes home.
if (current === 'game') {
  current = 'home'
  history.replaceState(null, '', urlFor('home'))
}

const listeners = new Set<() => void>()
let backGuard: (() => boolean) | null = null

function set(route: Route) {
  if (route === current) return
  current = route
  window.scrollTo(0, 0)
  listeners.forEach((l) => l())
}

window.addEventListener('popstate', () => {
  if (backGuard?.()) {
    history.pushState(null, '', urlFor(current)) // stay here
    return
  }
  set(parse())
})

export function navigate(route: Route, options: { replace?: boolean } = {}): void {
  if (options.replace) history.replaceState(null, '', urlFor(route))
  else if (route !== current) history.pushState(null, '', urlFor(route))
  set(route)
}

/** While set, Back calls the guard; returning true cancels the navigation. */
export function setBackGuard(guard: (() => boolean) | null): void {
  backGuard = guard
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
}

interface PwaState {
  updateReady: boolean
  installPrompt: InstallPromptEvent | null
}

let state: PwaState = { updateReady: false, installPrompt: null }
const listeners = new Set<() => void>()
const patch = (p: Partial<PwaState>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}

let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null

export function startPwa(): void {
  applyUpdate = registerSW({ onNeedRefresh: () => patch({ updateReady: true }) })
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    patch({ installPrompt: event as InstallPromptEvent })
  })
  window.addEventListener('appinstalled', () => patch({ installPrompt: null }))
}

export function updateNow(): void {
  void applyUpdate?.(true)
}

export async function install(): Promise<void> {
  await state.installPrompt?.prompt()
  patch({ installPrompt: null }) // each event can be used only once
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

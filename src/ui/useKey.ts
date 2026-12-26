import { useEffect, useRef } from 'react'

/** Runs `handler` when `key` is pressed, unless a control that uses the keyboard has focus. */
export function useShortcut(key: string, handler: () => void): void {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== key) return
      const target = e.target as Element | null
      if (target?.closest('button, a, input, select, textarea, summary, dialog, [data-keys]')) return
      e.preventDefault() // Space would scroll
      latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [key])
}

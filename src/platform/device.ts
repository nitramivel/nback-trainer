/** True only on touch devices with the API; desktop Chrome has vibrate() but no motor. */
export const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator && navigator.maxTouchPoints > 0

export function vibrate(ms = 12): void {
  if (canVibrate) navigator.vibrate(ms)
}

/** Keeps the screen on until the returned function is called. Does nothing where unsupported. */
export function keepAwake(): () => void {
  let released = false
  let lock: WakeLockSentinel | null = null
  const request = async () => {
    if (released || document.hidden || !('wakeLock' in navigator)) return
    try {
      const next = await navigator.wakeLock.request('screen')
      if (released) void next.release()
      else lock = next
    } catch {
      // Low-power mode or policy can refuse; the round still works.
    }
  }
  // The browser drops the lock whenever the page is hidden, so take it again on return.
  const onVisible = () => void request()
  document.addEventListener('visibilitychange', onVisible)
  void request()
  return () => {
    released = true
    document.removeEventListener('visibilitychange', onVisible)
    void lock?.release().catch(() => {})
  }
}

/** Calls back when a call, lock screen, app switch or hidden tab takes the user away. */
export function watchInterruptions(onInterrupt: () => void): () => void {
  const onVisibility = () => {
    if (document.hidden) onInterrupt()
  }
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('freeze', onInterrupt)
  window.addEventListener('pagehide', onInterrupt)
  window.addEventListener('blur', onInterrupt)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    document.removeEventListener('freeze', onInterrupt)
    window.removeEventListener('pagehide', onInterrupt)
    window.removeEventListener('blur', onInterrupt)
  }
}

/** Event time on the performance.now() clock, falling back to now if the browser reports nonsense. */
export function eventTime(event: { timeStamp: number }): number {
  const now = performance.now()
  return event.timeStamp > 0 && event.timeStamp <= now && now - event.timeStamp < 1000 ? event.timeStamp : now
}

/** Saves a file: through the share sheet on phones that accept the type, else as a download. */
export async function saveFile(name: string, type: string, text: string): Promise<void> {
  const file = new File([text], name, { type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return // the user closed the sheet
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

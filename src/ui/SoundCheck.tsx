import { useState } from 'react'
import { LETTERS, randomInt } from '../engine'
import { audio } from '../platform/audio'
import { SoundIcon } from './icons'

export function SoundCheck({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<string | null>(null)

  const test = async () => {
    audio.unlock() // inside the tap, before any await
    try {
      await audio.ready()
      const letter = randomInt(Math.random, LETTERS.length)
      audio.stopAll()
      audio.play(letter)
      setStatus(`You should have heard “${LETTERS[letter]}”.`)
    } catch {
      setStatus('Sound did not start. Check your connection and tap again.')
    }
  }

  return (
    <div className="sound-check">
      <button type="button" className="btn btn-quiet" onClick={test}>
        <SoundIcon size={20} /> Test sound
      </button>
      <p className="hint" role="status">
        {status ?? (compact ? 'Volume up, silent mode off.' : 'This mode uses sound. Turn the volume up and silent mode off.')}
      </p>
    </div>
  )
}

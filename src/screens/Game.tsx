import { useMemo } from 'react'
import { navigate } from '../app/router'
import { useApp } from '../app/store'
import { activeModalities, levelFor, settingsModeKey } from '../storage/settings'
import { buildRecord } from '../storage/records'
import { RoundPlayer, type RoundSetup } from './RoundPlayer'

export function Game() {
  const { settings, levels, saveRound } = useApp()
  const setup = useMemo<RoundSetup>(
    () => ({
      mode: settings.mode,
      modalities: activeModalities(settings),
      level: levelFor(levels, settingsModeKey(settings)),
      timing: { stimulusMs: settings.stimulusMs, intervalMs: settings.intervalMs },
      lures: settings.lures,
      feedback: settings.feedback,
      vibration: settings.vibration,
      keys: settings.keys,
    }),
    [settings, levels],
  )
  return (
    <RoundPlayer
      setup={setup}
      onQuit={() => navigate('home', { replace: true })}
      onFinish={(results, sequence) => {
        const { mode, modalities, level, timing, lures } = setup
        saveRound(
          buildRecord(
            { mode, modalities, level, adaptive: settings.adaptive, trials: sequence.length, ...timing, lures },
            results,
            new Date(),
          ),
        )
        navigate('results', { replace: true })
      }}
    />
  )
}

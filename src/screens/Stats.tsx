import { useMemo, useState } from 'react'
import { describeMode, formatMs, formatScore, MODALITY_LABEL } from '../app/labels'
import { navigate } from '../app/router'
import { useApp } from '../app/store'
import type { Modality } from '../engine'
import { addDays, formatDay, streak, toDay } from '../storage/dates'
import { settingsModeKey } from '../storage/settings'
import {
  averageLevel,
  bucketRounds,
  medianReaction,
  modalitiesIn,
  monthDays,
  playedKeys,
  pooledScore,
  roundKey,
  shiftMonth,
} from '../storage/stats'
import { ScreenTitle, Segmented } from '../ui/controls'
import { LineChart } from '../ui/LineChart'

/** Fixed per modality, so a line keeps its color whatever else is on the chart. */
const SERIES_COLOR: Record<Modality, string> = {
  position: 'var(--series-1)',
  audio: 'var(--series-2)',
  color: 'var(--series-3)',
  shape: 'var(--series-4)',
}
const RANGES = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: 'all', label: 'All' },
] as const
type Range = (typeof RANGES)[number]['value']

export default function Stats() {
  const { rounds, settings } = useApp()
  const today = toDay(new Date())

  if (rounds.length === 0) {
    return (
      <div className="stats">
        <ScreenTitle>Stats</ScreenTitle>
        <div className="card empty">
          <p>Finish a round to see your level, scores and reaction times here.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
            Go to training
          </button>
        </div>
      </div>
    )
  }
  const days = new Set(rounds.map((r) => r.day))
  return (
    <div className="stats">
      <ScreenTitle>Stats</ScreenTitle>
      <dl className="tiles">
        <div className="card">
          <dt>Rounds</dt>
          <dd>{rounds.length.toLocaleString()}</dd>
        </div>
        <div className="card">
          <dt>Days</dt>
          <dd>{days.size}</dd>
        </div>
        <div className="card">
          <dt>Streak</dt>
          <dd>
            {streak(days, today)} <small>{streak(days, today) === 1 ? 'day' : 'days'}</small>
          </dd>
        </div>
      </dl>
      <Trends currentKey={settingsModeKey(settings)} today={today} />
      <Calendar today={today} />
    </div>
  )
}

function Trends({ currentKey, today }: { currentKey: string; today: string }) {
  const { rounds } = useApp()
  const keys = useMemo(() => playedKeys(rounds, currentKey), [rounds, currentKey])
  const [chosen, setChosen] = useState<string | null>(null)
  const [range, setRange] = useState<Range>('30')
  const key = chosen && keys.includes(chosen) ? chosen : keys[0]!

  const selected = useMemo(() => {
    const from = range === 'all' ? '' : addDays(today, 1 - Number(range))
    return rounds.filter((r) => roundKey(r) === key && r.day >= from)
  }, [rounds, key, range, today])
  const { unit, buckets } = useMemo(() => bucketRounds(selected), [selected])

  const nameOf = (k: string) => {
    const r = rounds.find((x) => roundKey(x) === k)!
    return describeMode(r.mode, r.modalities)
  }
  const modalities = modalitiesIn(selected)
  const labels = buckets.map((b) => b.label)
  const first = selected[0]
  const lastRound = selected.at(-1)
  const axisLabels: [string, string] =
    unit === 'round' ? ['Round 1', `Round ${buckets.length}`] : [first ? formatDay(first.day) : '', lastRound ? formatDay(lastRound.day) : '']
  const per = { round: 'Each round', day: 'Daily', week: 'Weekly' }[unit]
  const perModality = (value: (bucket: (typeof buckets)[number], m: Modality) => number | null) =>
    modalities.map((m) => ({
      name: MODALITY_LABEL[m],
      color: SERIES_COLOR[m],
      values: buckets.map((b) => value(b, m)),
    }))
  const reaction = perModality(medianReaction)

  return (
    <>
      <div className="filters">
        {keys.length > 1 && (
          <label className="select">
            <span className="sr-only">Mode</span>
            <select value={key} onChange={(e) => setChosen(e.target.value)}>
              {keys.map((k) => (
                <option key={k} value={k}>
                  {nameOf(k)}
                </option>
              ))}
            </select>
          </label>
        )}
        <Segmented legend="Period" hideLegend options={RANGES} value={range} onChange={setRange} />
      </div>
      {selected.length === 0 ? (
        <p className="card empty">No {nameOf(key)} rounds in the last {range} days.</p>
      ) : (
        <div className="charts">
          <LineChart
            title="Level"
            subtitle={`${nameOf(key)}. ${unit === 'round' ? per : `${per} average`}`}
            labels={labels}
            axisLabels={axisLabels}
            series={[{ name: 'Level', color: 'var(--series-1)', values: buckets.map(averageLevel) }]}
            ticks={[1, 3, 5, 7, 9]}
            format={(v) => (v === null ? 'n/a' : `${Number(v.toFixed(1))}-back`)}
            axisFormat={String}
          />
          <LineChart
            title="Accuracy"
            subtitle={`${per} score: hits ÷ (hits + misses + false alarms)`}
            labels={labels}
            axisLabels={axisLabels}
            series={perModality(pooledScore)}
            ticks={[0, 0.25, 0.5, 0.75, 1]}
            format={formatScore}
          />
          <LineChart
            title="Reaction time"
            subtitle={`${per} median, correct matches only`}
            labels={labels}
            axisLabels={axisLabels}
            series={reaction}
            ticks={reactionTicks(reaction.flatMap((s) => s.values))}
            format={formatMs}
            axisFormat={(v) => `${v / 1000} s`}
          />
        </div>
      )}
    </>
  )
}

function reactionTicks(values: (number | null)[]): number[] {
  const max = Math.max(1000, ...values.filter((v) => v !== null))
  const step = max <= 2000 ? 500 : 1000
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function Calendar({ today }: { today: string }) {
  const { rounds, settings } = useApp()
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const days = monthDays(month, rounds, settings.roundsPerDay)
  const title = formatDay(`${month}-01`, { month: 'long', year: 'numeric' })
  const trained = days.filter((d) => d && d.rounds > 0).length
  const firstMonth = rounds.reduce((min, r) => (r.day < min ? r.day : min), today).slice(0, 7)

  return (
    <section className="card calendar">
      <header>
        <h2>Days trained</h2>
        <div className="month-nav">
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous month"
            disabled={month <= firstMonth}
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            ‹
          </button>
          <span aria-live="polite">{title}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Next month"
            disabled={month >= thisMonth}
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            ›
          </button>
        </div>
      </header>
      <p className="hint">
        {trained} {trained === 1 ? 'day' : 'days'} this month, all modes. The number under a date is rounds played;
        a solid day reached your goal of {settings.roundsPerDay}.
      </p>
      <div className="month" role="list" aria-label={title}>
        {WEEKDAYS.map((d) => (
          <span key={d} className="weekday" aria-hidden="true">
            {d}
          </span>
        ))}
        {days.map((d, i) =>
          d ? (
            <div
              key={d.day}
              role="listitem"
              className="day"
              data-state={d.rounds === 0 ? 'none' : d.goal ? 'goal' : 'some'}
              data-today={d.day === today}
              aria-label={`${formatDay(d.day, { month: 'long', day: 'numeric' })}: ${d.rounds} rounds${d.goal ? ', goal reached' : ''}`}
            >
              <span>{Number(d.day.slice(8))}</span>
              {d.rounds > 0 && <small>{d.rounds}</small>}
            </div>
          ) : (
            <span key={i} aria-hidden="true" />
          ),
        )}
      </div>
    </section>
  )
}

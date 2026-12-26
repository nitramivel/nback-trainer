import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

export interface Series {
  name: string
  color: string
  values: (number | null)[]
}

const HEIGHT = 190
const PAD = { top: 12, right: 14, bottom: 26, left: 44 }

/** A small line chart with a crosshair readout, arrow-key access and a table of the same data. */
export function LineChart(props: {
  title: string
  subtitle: string
  labels: string[]
  axisLabels: [string, string]
  series: Series[]
  ticks: number[]
  format: (value: number | null) => string
  axisFormat?: (value: number) => string
}) {
  const { title, subtitle, labels, axisLabels, series, ticks, format, axisFormat = format } = props
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry!.contentRect.width)))
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])

  const n = labels.length
  const [min, max] = [ticks[0]!, ticks.at(-1)!]
  const innerWidth = width - PAD.left - PAD.right
  const x = (i: number) => PAD.left + (n === 1 ? innerWidth / 2 : (i / (n - 1)) * innerWidth)
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * (HEIGHT - PAD.top - PAD.bottom)
  const last = (s: Series) => s.values.findLastIndex((v) => v !== null)

  const path = (values: (number | null)[]) => {
    let pen = false
    return values
      .map((v, i) => {
        if (v === null) {
          pen = false
          return ''
        }
        const cmd = pen ? 'L' : 'M'
        pen = true
        return `${cmd}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
      })
      .join('')
  }

  const onPointer = (e: PointerEvent) => {
    const box = plot.current!.getBoundingClientRect()
    const ratio = (e.clientX - box.left - PAD.left) / innerWidth
    setActive(Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1)))))
  }
  const onKey = (e: KeyboardEvent) => {
    const at = active ?? n - 1
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: n - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setActive(Math.min(n - 1, Math.max(0, next)))
  }

  const tipLeft = active === null ? 0 : x(active)

  return (
    <figure className="card chart">
      <figcaption>
        <h2>{title}</h2>
        <p className="hint">{subtitle}</p>
      </figcaption>
      {series.length > 1 && (
        <ul className="legend">
          {series.map((s) => (
            <li key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={plot}
        className="plot"
        tabIndex={0}
        role="group"
        aria-label={`${title}. Use the left and right arrow keys to read values.`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        onKeyDown={onKey}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setActive((a) => a ?? n - 1)}
        onBlur={() => setActive(null)}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid-line" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {axisFormat(t)}
              </text>
            </g>
          ))}
          <text className="tick" x={n === 1 ? x(0) : PAD.left} y={HEIGHT - 6} textAnchor={n === 1 ? 'middle' : 'start'}>
            {axisLabels[0]}
          </text>
          {n > 1 && (
            <text className="tick" x={width - PAD.right} y={HEIGHT - 6} textAnchor="end">
              {axisLabels[1]}
            </text>
          )}
          {active !== null && (
            <line className="crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
          )}
          {series.map((s) => (
            <g key={s.name}>
              <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) => {
                // Mark the end, the inspected point, and points with no neighbour to draw a line to.
                const alone = (s.values[i - 1] ?? null) === null && (s.values[i + 1] ?? null) === null
                return v !== null && (i === last(s) || i === active || alone) ? (
                  <circle key={i} cx={x(i)} cy={y(v)} r="5" fill={s.color} stroke="var(--surface)" strokeWidth="2" />
                ) : null
              })}
            </g>
          ))}
        </svg>
        {active !== null && (
          <div
            className="tooltip"
            role="status"
            style={
              tipLeft < width / 2 ? { left: tipLeft + 10 } : { right: width - tipLeft + 10 }
            }
          >
            <p>{labels[active]}</p>
            {series.map((s) => (
              <p key={s.name}>
                <i style={{ background: s.color }} />
                <strong>{format(s.values[active] ?? null)}</strong> {series.length > 1 && s.name}
              </p>
            ))}
          </div>
        )}
      </div>
      <details>
        <summary>Show as table</summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={`${title} table`}>
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                {series.map((s) => (
                  <th scope="col" key={s.name}>
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label, i) => (
                <tr key={i}>
                  <th scope="row">{label}</th>
                  {series.map((s) => (
                    <td key={s.name}>{format(s.values[i] ?? null)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

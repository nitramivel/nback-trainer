import { useEffect, useId, useRef, type ReactNode } from 'react'

export function Switch(props: {
  label: string
  hint?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className="row">
      <div className="row-text">
        <label htmlFor={id}>{props.label}</label>
        {props.hint && (
          <p id={`${id}-hint`} className="hint">
            {props.hint}
          </p>
        )}
      </div>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="switch"
        checked={props.checked}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
        onChange={(e) => props.onChange(e.target.checked)}
      />
    </div>
  )
}

export function Stepper(props: {
  label: string
  hint?: ReactNode
  value: number
  min: number
  max: number
  step?: number
  format?: (value: number) => string
  onChange: (value: number) => void
}) {
  const id = useId()
  const { value, min, max, step = 1, format = String } = props
  const move = (to: number) => props.onChange(Math.min(max, Math.max(min, to)))
  // aria-disabled rather than disabled, so reaching a limit doesn't throw away keyboard focus.
  return (
    <div className="row">
      <div className="row-text">
        <span id={id}>{props.label}</span>
        {props.hint && <p className="hint">{props.hint}</p>}
      </div>
      <div className="stepper" role="group" aria-labelledby={id}>
        <button
          type="button"
          aria-label={`Decrease ${props.label.toLowerCase()}`}
          aria-disabled={value <= min}
          onClick={() => move(value - step)}
        >
          −
        </button>
        <output aria-live="polite">{format(value)}</output>
        <button
          type="button"
          aria-label={`Increase ${props.label.toLowerCase()}`}
          aria-disabled={value >= max}
          onClick={() => move(value + step)}
        >
          +
        </button>
      </div>
    </div>
  )
}

export function Segmented<T extends string>(props: {
  legend: string
  hideLegend?: boolean
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="segmented">
      <legend className={props.hideLegend ? 'sr-only' : undefined}>{props.legend}</legend>
      <div className="segments">
        {props.options.map((o) => (
          <label key={o.value}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === props.value}
              onChange={() => props.onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** A modal built on <dialog>, which gives focus trapping, focus return and Esc for free. */
export function Dialog(props: { title: string; children: ReactNode; actions: ReactNode; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const unmounting = useRef(false)
  useEffect(() => {
    const dialog = ref.current!
    unmounting.current = false
    dialog.showModal()
    return () => {
      unmounting.current = true
      dialog.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault() // React owns whether it's open
        props.onCancel()
      }}
      onClose={() => {
        // Chrome closes a dialog on repeated Esc even when cancel is prevented. If React still
        // wants it open, put it back so nobody is left on a dead screen.
        if (!unmounting.current && !ref.current!.open) ref.current!.showModal()
      }}
    >
      <h2 id={titleId}>{props.title}</h2>
      <div className="dialog-body">{props.children}</div>
      <div className="dialog-actions">{props.actions}</div>
    </dialog>
  )
}

/** Page heading that takes focus on arrival, so screen readers announce the new screen. */
export function ScreenTitle({ children, hidden }: { children: ReactNode; hidden?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <h1 ref={ref} tabIndex={-1} className={hidden ? 'sr-only' : undefined}>
      {children}
    </h1>
  )
}

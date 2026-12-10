import { useRef, type KeyboardEvent } from 'react'
import { cx } from './cx'

export type SegmentOption<T extends string> = { value: T; label: string; disabled?: boolean }

type Props<T extends string> = {
  label: string
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
}

/** Segmented control (radio group): Auto / Low / High, Mix / Voice / Music … */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  const move = (e: KeyboardEvent, from: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    for (let i = 1; i <= options.length; i++) {
      const next = (from + step * i + options.length) % options.length
      if (!options[next].disabled) {
        onChange(options[next].value)
        refs.current[next]?.focus()
        return
      }
    }
  }

  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-ctl border border-rule bg-bg-deep p-[3px]">
      {options.map((opt, i) => {
        const on = opt.value === value
        return (
          <button
            key={opt.value}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => move(e, i)}
            className={cx(
              'rounded-[3px] px-3.5 py-1.5 text-sm font-medium transition',
              on ? 'bg-panel-hi text-ink shadow-[inset_0_-2px_0_var(--tune)]' : 'text-ink-2 hover:text-ink',
              'disabled:cursor-not-allowed disabled:opacity-40',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

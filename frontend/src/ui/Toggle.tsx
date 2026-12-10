import { cx } from './cx'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  className?: string
}

/** On/off switch with a lit amber knob. `label` is for screen readers. */
export function Toggle({ checked, onChange, label, className }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[22px] w-10 flex-none rounded-full border transition-colors',
        checked ? 'border-tune/40 bg-tune/15' : 'border-rule bg-bg-deep',
        className,
      )}
    >
      <span
        aria-hidden
        className={cx(
          'absolute top-[3px] left-[3px] size-3.5 rounded-full transition-transform',
          checked ? 'translate-x-[18px] bg-tune shadow-[0_0_8px_var(--tune)]' : 'bg-ink-3',
        )}
      />
    </button>
  )
}

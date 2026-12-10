import type { ModeId, Modes } from '../../lib/api'
import { formatEstimate, formatTime } from '../../lib/format'
import { cx } from '../../ui'
import { estimateSeconds } from './estimate'

const TYPICAL_SONG_S = 210 // 3:30, used for estimates before a file is dropped

type Props = {
  modes: Modes | undefined
  loading: boolean
  value: ModeId | undefined
  onChange: (id: ModeId) => void
  durationS: number | null
  hasBacking: boolean
}

/** Fast / Medium / Slow cards with processing-time estimates (scope §5.8). */
export function ModePicker({ modes, loading, value, onChange, durationS, hasBacking }: Props) {
  const dur = durationS ?? TYPICAL_SONG_S

  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-4">
        <h2 className="eyebrow" id="mode-label">Accuracy mode</h2>
        <span className="num text-xs text-ink-3">
          Estimates for {durationS ? 'a' : 'a typical'} {formatTime(dur)} song
        </span>
      </div>

      {!modes ? (
        <p className="rounded-panel border border-rule px-4 py-5 text-sm text-ink-2">
          {loading ? 'Loading modes…' : 'Modes show up once the backend is running.'}
        </p>
      ) : (
        <div role="radiogroup" aria-labelledby="mode-label" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {modes.modes.map((m) => {
            const on = m.id === value
            const est = estimateSeconds(modes, m.id, dur, hasBacking)
            const sameAsMedium = hasBacking && m.id === 'slow' && modes.backing_replaces_slow
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!m.available}
                onClick={() => onChange(m.id)}
                className={cx(
                  'flex flex-col items-stretch justify-start rounded-panel border px-4 py-3.5 text-left transition-colors',
                  on ? 'border-tune bg-tune/10 shadow-[inset_0_0_0_1px_var(--tune)]' : 'border-rule hover:border-ink-3',
                  'disabled:cursor-not-allowed disabled:opacity-40',
                )}
              >
                <span className="flex min-h-[18px] items-center justify-between font-wide text-sm font-bold tracking-[0.1em] uppercase">
                  {m.label}
                  {m.id === modes.default && <span className="text-[10px] tracking-[0.1em] text-ink-3">Default</span>}
                </span>
                <span className="num mt-1.5 mb-0.5 block text-lg font-semibold">{est == null ? '—' : formatEstimate(est)}</span>
                <span className="block text-xs text-ink-2">
                  {!m.available ? 'Needs a CUDA GPU.' : sameAsMedium ? 'Same as Medium with a backing track.' : m.description}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

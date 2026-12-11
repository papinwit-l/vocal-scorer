import type { Moment } from '../../lib/api'
import { formatCents, formatTime, prettyNote } from '../../lib/format'
import { cx } from '../../ui'

const KIND = {
  flat: { arrow: '▼', cls: 'text-flat', word: 'flat' },
  sharp: { arrow: '▲', cls: 'text-sharp', word: 'sharp' },
  unsteady: { arrow: '≈', cls: 'text-tune-ink', word: 'unsteady' },
} as const

type Props = {
  moments: Moment[]
  /** Jump the player to 1 s before the moment. Without it rows are read-only. */
  onSeek?: (seconds: number) => void
  /** Index of the moment playing now, highlighted. */
  activeIndex?: number
}

/** Moments to work on (scope §8). */
export function MomentList({ moments, onSeek, activeIndex = -1 }: Props) {
  return (
    <section aria-labelledby="moments-h">
      <div className="mb-3.5 flex items-baseline justify-between gap-4">
        <h2 id="moments-h" className="eyebrow">Moments to work on</h2>
        <span className="text-xs text-ink-3">{onSeek ? 'Click to listen from 1 s before' : `${moments.length} found`}</span>
      </div>
      {moments.length === 0 ? (
        <p className="border-t border-rule py-4 text-sm text-ink-2">Nothing stood out. Every note landed within range.</p>
      ) : (
        <ul>
          {moments.map((m, i) => {
            const k = KIND[m.type]
            const row = (
              <>
                <span className="num text-ink-2">{formatTime(m.time)}</span>
                <span aria-hidden className={cx('text-xs', k.cls)}>{k.arrow}</span>
                <span className="font-wide font-bold">{prettyNote(m.note)}</span>
                <span className={cx('num', k.cls)}>
                  {m.type === 'unsteady' ? `±${Math.round(m.cents)} c wobble` : formatCents(m.cents)}
                  <span className="text-ink-3"> · {k.word} for {m.dur.toFixed(1)} s</span>
                  {m.wobble ? <span className="text-tune-ink"> · also ±{Math.round(m.wobble)} c wobble</span> : null}
                </span>
              </>
            )
            const grid = 'grid w-full grid-cols-[52px_16px_auto_1fr] items-center gap-2.5 border-t border-rule px-1.5 py-2.5 text-left text-sm'
            return (
              <li key={`${m.time}-${m.type}`} aria-current={i === activeIndex ? 'true' : undefined}>
                {onSeek ? (
                  <button type="button" onClick={() => onSeek(Math.max(0, m.time - 1))}
                    className={cx(grid, 'transition-colors hover:bg-[rgb(60_45_25/0.05)]', i === activeIndex && 'bg-tune/15')}>
                    {row}
                  </button>
                ) : (
                  <div className={cx(grid, i === activeIndex && 'bg-tune/15')}>{row}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

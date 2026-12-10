import { formatTime } from '../../lib/format'
import { cx } from '../../ui'
import type { StageRow } from './stages'

/** Stage checklist with lamps: lit = done, pulsing = running, ring = waiting. */
export function StageList({ rows, elapsed }: { rows: StageRow[]; elapsed: number }) {
  return (
    <ol className="list-none">
      {rows.map((row) => (
        <li
          key={row.stage}
          aria-current={row.state === 'running' ? 'step' : undefined}
          className={cx(
            'grid grid-cols-[28px_1fr_auto] items-center gap-2.5 border-t border-rule py-3.5',
            row.state === 'pending' && 'text-ink-3',
            row.state === 'done' && 'text-ink-2',
            row.state === 'running' && 'text-ink',
          )}
        >
          <span
            aria-hidden
            className={cx(
              'ml-1.5 size-2.5 rounded-full border-[1.5px]',
              row.state === 'pending' && 'border-ink-3',
              row.state === 'done' && 'border-tune bg-tune',
              row.state === 'running' && 'animate-lamp border-tune',
            )}
          />
          <div>
            <div>
              {row.label}
              <span className="sr-only">
                {row.state === 'done' ? ' (done)' : row.state === 'running' ? ' (in progress)' : ''}
              </span>
            </div>
            {row.detail && <div className="mt-0.5 text-xs text-ink-3">{row.detail}</div>}
          </div>
          <span className="num text-sm text-ink-3">
            {row.state === 'done' && row.took != null && formatTime(row.took)}
            {row.state === 'running' && row.startAt != null && formatTime(Math.max(0, elapsed - row.startAt))}
          </span>
        </li>
      ))}
    </ol>
  )
}

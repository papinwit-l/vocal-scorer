import type { Result } from '../../lib/api'
import { cx } from '../../ui'

const MATCH = {
  good: { text: 'Good', cls: 'text-ok bg-ok/10' },
  fair: { text: 'Fair', cls: 'text-tune-ink bg-tune/15' },
  none: { text: 'Not matched', cls: 'text-sharp bg-sharp/10' },
} as const

const USED_FOR: Record<string, string> = {
  tuning: 'tuning',
  key: 'key',
  chords: 'chords',
  beats: 'beats',
  bleed_removal: 'bleed removal',
}

const secs = (ms: number) => `${ms < 0 ? '−' : ''}${(Math.abs(ms) / 1000).toFixed(3)} s`

/** Alignment report (scope §5.3), or where the music analysis came from without a backing track. */
export function BackingReport({ result, hadBacking }: { result: Result; hadBacking: boolean }) {
  const b = result.backing

  return (
    <section aria-labelledby="backing-h">
      <h2 id="backing-h" className="eyebrow mb-3.5">Backing track</h2>

      {!hadBacking ? (
        <p className="text-sm text-ink-2">
          No backing track. Key, tuning and beat came from the separated music. Add the backing next time for a cleaner
          analysis and higher timing confidence.
        </p>
      ) : (
        <>
          <dl className="num grid grid-cols-[auto_1fr] gap-x-4.5 gap-y-1.5 text-sm">
            <dt className="text-ink-2">Match</dt>
            <dd>
              {b.match && (
                <span className={cx('mr-2 rounded-[3px] px-1.5 py-0.5 font-wide text-[11px] font-semibold tracking-[0.1em] uppercase', MATCH[b.match].cls)}>
                  {MATCH[b.match].text}
                </span>
              )}
              {b.match_score != null && <span className="text-ink-3">{b.match_score.toFixed(1)}</span>}
            </dd>
            {b.used && b.offset_ms != null && (
              <>
                <dt className="text-ink-2">Offset</dt>
                <dd>
                  {b.offset_ms >= 0
                    ? `Your recording starts ${secs(b.offset_ms)} into the backing`
                    : `The backing starts ${secs(-b.offset_ms)} into your recording`}
                </dd>
              </>
            )}
            {b.used && (
              <>
                <dt className="text-ink-2">Key shift</dt>
                <dd>{!b.key_shift ? 'None' : `${b.key_shift > 0 ? '+' : '−'}${Math.abs(b.key_shift)} semitones, adjusted`}</dd>
                <dt className="text-ink-2">Speed drift</dt>
                <dd>{(b.drift_ms ?? 0) <= 50 ? `${Math.round(b.drift_ms ?? 0)} ms, steady` : `${Math.round(b.drift_ms ?? 0)} ms`}</dd>
                <dt className="text-ink-2">Coverage</dt>
                <dd>{Math.round(b.coverage_pct ?? 0)}% of your recording</dd>
                <dt className="text-ink-2">Used for</dt>
                <dd>{(b.used_for ?? []).map((u) => USED_FOR[u] ?? u).join(', ') || 'Nothing'}</dd>
              </>
            )}
          </dl>
          {(b.warnings ?? []).length > 0 && (
            <ul className="mt-3">
              {b.warnings!.map((w) => (
                <li key={w} className="border-t border-rule py-2 text-sm text-sharp">
                  {w}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

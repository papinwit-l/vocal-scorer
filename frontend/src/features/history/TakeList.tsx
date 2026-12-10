import { Link } from 'react-router'
import type { JobSummary } from '../../lib/api'
import { formatDate, formatTime } from '../../lib/format'
import { useJobs } from '../../lib/queries'

const STATUS_TEXT: Record<Exclude<JobSummary['status'], 'done'>, string> = {
  queued: 'Waiting',
  running: 'Scoring…',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

/** Past takes, newest first. Trend line, rename and delete come in M4. */
export function TakeList() {
  const jobs = useJobs()

  return (
    <aside>
      <div className="mb-1.5 flex items-end justify-between">
        <h2 className="eyebrow">Your takes</h2>
        {jobs.data && jobs.data.length > 0 && <span className="text-xs text-ink-3">{jobs.data.length} takes</span>}
      </div>

      {jobs.isPending ? (
        <p className="py-9 text-sm text-ink-3">{jobs.isError ? '' : 'Loading…'}</p>
      ) : jobs.isError ? (
        <p className="py-9 text-sm text-ink-3">Your takes show up once the backend is running.</p>
      ) : jobs.data.length === 0 ? (
        <p className="py-9 text-sm text-ink-3">
          No takes yet. Your first score shows up here, with a trend line once you have a few.
        </p>
      ) : (
        <ul>
          {jobs.data.map((job) => (
            <li key={job.id}>
              <Link
                to={`/takes/${job.id}`}
                className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-t border-rule px-1 py-3.5 transition-colors hover:bg-[rgb(60_45_25/0.05)]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{job.name}</span>
                  <span className="num block text-xs text-ink-2">
                    {formatDate(job.created)}
                    {job.duration_s != null && ` · ${formatTime(job.duration_s)}`}
                  </span>
                </span>
                {job.mode_used ? (
                  <span className="rounded-[3px] border border-rule px-1.5 py-0.5 text-[11px] text-ink-2 capitalize">
                    {job.mode_used}
                  </span>
                ) : (
                  <span />
                )}
                <span className="num min-w-14 text-right font-wide text-lg font-bold">
                  {job.status === 'done' && job.total != null ? (
                    job.total.toFixed(1)
                  ) : (
                    <span className={job.status === 'failed' ? 'text-sm text-sharp' : 'text-sm font-medium text-ink-2'}>
                      {STATUS_TEXT[job.status as Exclude<JobSummary['status'], 'done'>]}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}

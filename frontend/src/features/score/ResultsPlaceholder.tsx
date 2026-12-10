import type { JobDetail } from '../../lib/api'
import { formatDate, formatTime } from '../../lib/format'

/** Stand-in until the results console lands (M2 Mon 21). */
export function ResultsPlaceholder({ job }: { job: JobDetail }) {
  return (
    <div>
      <p className="eyebrow mb-2">Take · {formatDate(job.created)}</p>
      <h1>{job.name}</h1>
      <p className="num mt-2.5 text-sm text-ink-2">
        {job.mode_used && <span className="capitalize">{job.mode_used}</span>}
        {job.duration_s != null && ` · ${formatTime(job.duration_s)}`}
      </p>
      <div className="mt-8 inline-flex flex-col rounded-panel border border-rule px-6 py-5">
        <span className="eyebrow">Total score</span>
        <span className="num font-wide text-[56px] leading-none font-bold">{job.total?.toFixed(1) ?? '–'}</span>
      </div>
      <p className="mt-6 text-sm text-ink-3">The results console (meters, pitch chart, moments) comes next.</p>
    </div>
  )
}

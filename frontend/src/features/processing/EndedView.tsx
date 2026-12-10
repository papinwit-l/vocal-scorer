import { Link } from 'react-router'
import type { JobDetail } from '../../lib/api'
import { buttonClass } from '../../ui'

/** Failed or cancelled take. */
export function EndedView({ job }: { job: JobDetail }) {
  const failed = job.status === 'failed'
  return (
    <div className="mx-auto mt-5 max-w-[620px]">
      <p className={failed ? 'eyebrow mb-2 text-sharp' : 'eyebrow mb-2'}>{failed ? 'Failed' : 'Cancelled'}</p>
      <h1 className="truncate">{job.name}</h1>
      <p className="mt-4 text-ink-2" role={failed ? 'alert' : undefined}>
        {failed ? job.error ?? 'Something went wrong while processing this take.' : 'This take was cancelled before it finished.'}
      </p>
      <div className="mt-7 flex gap-3">
        <Link to="/" className={buttonClass('primary')}>
          {failed ? 'Try again' : 'Score a take'}
        </Link>
      </div>
    </div>
  )
}

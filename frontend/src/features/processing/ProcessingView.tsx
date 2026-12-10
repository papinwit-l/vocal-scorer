import type { JobDetail } from '../../lib/api'
import { formatEstimate, formatTime, ordinal } from '../../lib/format'
import { useCancelJob, useModes } from '../../lib/queries'
import { Button } from '../../ui'
import { StageList } from './StageList'
import { stageRows } from './stages'
import { useNow } from './useNow'

type Props = {
  job: JobDetail
  /** When the job data was fetched (ms), to tick the timer between polls. */
  fetchedAt: number
  /** Estimate passed from the upload screen, if known. */
  estimateS?: number
}

/** Shown while a take is queued or running (scope §8, screen 2). */
export function ProcessingView({ job, fetchedAt, estimateS }: Props) {
  const modes = useModes()
  const cancel = useCancelJob(job.id)
  const running = job.status === 'running'
  const now = useNow(running)

  const elapsed = running && job.elapsed_s != null ? job.elapsed_s + Math.max(0, now - fetchedAt) / 1000 : 0
  const modeId = job.request.mode ?? modes.data?.default
  const modeLabel = modes.data?.modes.find((m) => m.id === modeId)?.label ?? 'Default mode'
  const cancelling = cancel.isSuccess || cancel.isPending

  const meta = [
    modeLabel,
    job.request.has_backing ? 'with backing track' : null,
    estimateS != null ? `est. ${formatEstimate(estimateS)}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className="mx-auto mt-5 max-w-[620px]">
      <div className="mb-7 flex items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="eyebrow mb-2">{running ? 'Scoring' : 'Waiting'}</p>
          <h1 className="truncate">{job.name}</h1>
          <p className="mt-1.5 text-sm text-ink-2">{meta}</p>
        </div>
        <div className="flex-none text-right">
          <div className="num font-wide text-[56px] leading-none font-light tracking-[0.02em]" aria-hidden>
            {formatTime(elapsed)}
          </div>
          <div className="eyebrow mt-1.5">Elapsed</div>
        </div>
      </div>

      {job.status === 'queued' && (
        <p role="status" className="mb-5 rounded-panel border border-rule bg-panel px-4 py-3 text-sm text-ink-2">
          {job.queue_position === 1 || job.queue_position == null
            ? 'Next in line. It starts when the take before it finishes.'
            : `${ordinal(job.queue_position)} in line. One take runs at a time.`}
        </p>
      )}

      <StageList rows={stageRows(job)} elapsed={elapsed} />

      <div className="mt-6.5 flex flex-wrap items-center justify-between gap-4">
        <span className="text-sm text-ink-2" role="status" aria-live="polite">
          {cancelling
            ? running
              ? 'Cancelling at the end of this step…'
              : 'Cancelling…'
            : 'You can leave this page. The take keeps processing.'}
        </span>
        <Button onClick={() => cancel.mutate()} disabled={cancelling}>
          Cancel
        </Button>
      </div>
      {cancel.isError && (
        <p role="alert" className="mt-3 text-sm text-sharp">
          {cancel.error.message}
        </p>
      )}
    </div>
  )
}

import { useEffect } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { EndedView } from '../features/processing/EndedView'
import { ProcessingView } from '../features/processing/ProcessingView'
import { ResultsView } from '../features/score/ResultsView'
import { ApiError } from '../lib/api'
import { useJob, useJobs } from '../lib/queries'
import { buttonClass } from '../ui'

/** /takes/:id — processing, results or the end state, depending on job status. */
export default function TakePage() {
  const { id = '' } = useParams()
  return id === 'latest' ? <LatestTake /> : <Take id={id} />
}

/** "Last result": jump to the newest finished take. */
function LatestTake() {
  const jobs = useJobs()
  const navigate = useNavigate()
  const latest = jobs.data?.find((j) => j.status === 'done')

  useEffect(() => {
    if (latest) navigate(`/takes/${latest.id}`, { replace: true })
  }, [latest, navigate])

  if (jobs.isError) return <Message title="Last result" text="Your takes show up once the backend is running." />
  if (jobs.isPending || latest) return <p className="text-sm text-ink-3">Loading…</p>
  return <Message title="No results yet" text="Score a take and its result shows up here." />
}

function Take({ id }: { id: string }) {
  const job = useJob(id)
  const location = useLocation()
  const estimateS = (location.state as { estimateS?: number } | null)?.estimateS

  if (job.isPending) return <p className="text-sm text-ink-3">Loading…</p>
  if (job.isError) {
    return job.error instanceof ApiError && job.error.status === 404 ? (
      <Message title="Take not found" text="It may have been deleted." />
    ) : (
      <Message title="Can't load this take" text={job.error.message} />
    )
  }

  const data = job.data
  switch (data.status) {
    case 'queued':
    case 'running':
      return <ProcessingView job={data} fetchedAt={job.dataUpdatedAt} estimateS={estimateS} />
    case 'done':
      return data.result ? (
        <ResultsView job={data} result={data.result} />
      ) : (
        <Message title="Result missing" text="This take finished, but its result file couldn't be read." />
      )
    default:
      return <EndedView job={data} />
  }
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex flex-col items-start gap-4">
      <h1>{title}</h1>
      <p className="text-ink-2">{text}</p>
      <Link to="/" className={buttonClass()}>
        Score a take
      </Link>
    </section>
  )
}

import type { JobDetail, Stage } from '../../lib/api'

export type StageRow = {
  stage: Stage
  label: string
  state: 'pending' | 'running' | 'done'
  /** Seconds since the job started when this stage began. */
  startAt: number | null
  /** Seconds the stage took (done rows). */
  took: number | null
  detail: string
}

const PIPELINE: Stage[] = ['converting', 'aligning', 'separating', 'analyzing_music', 'tracking_pitch', 'scoring']

function label(stage: Stage, hasBacking: boolean): string {
  switch (stage) {
    case 'converting': return 'Converting to WAV'
    case 'aligning': return 'Aligning the backing track'
    case 'separating': return 'Separating your voice'
    case 'analyzing_music': return hasBacking ? 'Analyzing the backing track' : 'Analyzing the music'
    case 'tracking_pitch': return 'Tracking your pitch'
    case 'scoring': return 'Scoring'
    default: return stage
  }
}

/** Checklist rows from the job's stage events (scope §5.6). */
export function stageRows(job: JobDetail): StageRow[] {
  const hasBacking = job.request.has_backing
  const stages = PIPELINE.filter((s) => s !== 'aligning' || hasBacking)

  // First event of each stage = when it started; separation can repeat its event with new details.
  const firstAt = new Map<Stage, number>()
  for (const e of job.events) if (!firstAt.has(e.stage)) firstAt.set(e.stage, e.at)
  const order = job.events.map((e) => e.stage)
  const current = job.status === 'running' ? job.stage : null

  return stages.map((stage, i) => {
    const startAt = firstAt.get(stage) ?? null
    // The stage ends when any later stage (or "done") starts.
    const later = [...stages.slice(i + 1), 'done' as Stage].map((s) => firstAt.get(s)).find((t) => t != null) ?? null
    const reached = order.includes(stage)
    const state: StageRow['state'] = stage === current ? 'running' : reached && later != null ? 'done' : 'pending'
    return {
      stage,
      label: label(stage, hasBacking),
      state,
      startAt,
      took: state === 'done' && startAt != null && later != null ? Math.max(0, later - startAt) : null,
      detail: state === 'running' ? job.stage_detail : '',
    }
  })
}

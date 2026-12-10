// The only module that talks to the backend (see docs/structure.md).
// Types are hand-written for now; they move to api-types.ts (generated from
// the backend's OpenAPI schema with `npm run gen:api`) once that is set up.

export type Device = 'gpu' | 'cpu'
export type ModeId = 'fast' | 'medium' | 'slow'

export type Health = {
  status: 'ok'
  version: string
  python: string
  model_ready: boolean
  device: Device
  gpu_name: string | null
  torch_cuda: boolean
  onnx_cuda: boolean
}

export type ModeInfo = {
  id: ModeId
  label: string
  description: string
  available: boolean
  /** Processing seconds per second of audio; null when the mode isn't available. */
  seconds_per_audio_second: number | null
}

export type Modes = {
  device: Device
  default: ModeId
  modes: ModeInfo[]
  backing_extra_seconds: number
  backing_replaces_slow: boolean
}

export type VoiceType = 'auto' | 'low' | 'high'
export type JobStatusName = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
export type Stage =
  | 'queued' | 'converting' | 'aligning' | 'separating' | 'analyzing_music'
  | 'tracking_pitch' | 'scoring' | 'done' | 'failed' | 'cancelled'

export type JobSummary = {
  id: string
  name: string
  created: string // ISO local time
  status: JobStatusName
  stage: Stage
  total: number | null
  mode_used: string | null
  duration_s: number | null
}

export type AudioKind = 'original' | 'vocals' | 'instrumental' | 'backing'

export type StageEvent = { stage: Stage; detail: string; at: number } // at = seconds since start

export type JobDetail = JobSummary & {
  stage_detail: string
  events: StageEvent[]
  started: number | null // unix seconds
  finished: number | null
  error: string | null
  request: {
    mode: ModeId | null // null = the PC's default mode
    voice_type: VoiceType
    recording_name: string
    has_backing: boolean
    backing_name: string | null
  }
  elapsed_s: number | null
  queue_position: number | null
  audio: AudioKind[]
  result: Record<string, unknown> | null // typed with the results screen (M2 Mon 21)
}

export type NewJob = {
  recording: File
  backing?: File | null
  mode?: ModeId
  voiceType: VoiceType
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** FastAPI errors carry a readable `detail`; fall back to the status code. */
async function errorFrom(res: Response): Promise<ApiError> {
  let message = `Backend answered ${res.status}`
  try {
    const body = (await res.json()) as { detail?: unknown }
    if (typeof body.detail === 'string') message = body.detail
  } catch {
    /* not JSON */
  }
  return new ApiError(res.status, message)
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal })
  if (!res.ok) throw await errorFrom(res)
  return res.json() as Promise<T>
}

export const getHealth = (signal?: AbortSignal) => getJson<Health>('/api/health', signal)
export const getModes = (signal?: AbortSignal) => getJson<Modes>('/api/system/modes', signal)
export const listJobs = (signal?: AbortSignal) => getJson<JobSummary[]>('/api/jobs', signal)

/** Upload a take. Resolves with the new job id. */
export async function createJob(job: NewJob): Promise<{ id: string }> {
  const form = new FormData()
  form.append('recording', job.recording)
  if (job.backing) form.append('backing', job.backing)
  if (job.mode) form.append('mode', job.mode)
  form.append('voice_type', job.voiceType)
  const res = await fetch('/api/jobs', { method: 'POST', body: form })
  if (!res.ok) throw await errorFrom(res)
  return res.json() as Promise<{ id: string }>
}

export const getJob = (id: string, signal?: AbortSignal) =>
  getJson<JobDetail>(`/api/jobs/${encodeURIComponent(id)}`, signal)

/** Cancel a queued take now, or a running one at its next stage. */
export async function cancelJob(id: string): Promise<JobSummary> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
  if (!res.ok) throw await errorFrom(res)
  return res.json() as Promise<JobSummary>
}

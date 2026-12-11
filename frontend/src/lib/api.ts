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
  result: Result | null
}

export type Moment = {
  time: number
  dur: number
  note: string
  type: 'flat' | 'sharp' | 'unsteady'
  cents: number
  /** Also unsteady: ± cents of wobble, on a flat/sharp moment (one row per note). */
  wobble?: number
}

export type ScoreKey = 'pitch_accuracy' | 'pitch_stability' | 'in_key' | 'dynamics' | 'vibrato'
export type Confidence = 'low' | 'medium' | 'high'

/** result.json (backend pipeline/run.py). Chart data is typed with the pitch chart (M3). */
export type Result = {
  version: string
  created: string
  input: { file: string; seconds: number }
  mode: { requested: string; used: string; note: string }
  music: {
    source: 'backing' | 'separated'
    key: string
    key_method: string
    tuning_cents: number
    tuning_source: string
    tempo_bpm: number
    beat_confidence: Confidence
  }
  backing: {
    used: boolean
    offset_ms?: number
    match?: 'good' | 'fair' | 'none'
    match_score?: number
    drift_ms?: number
    coverage_pct?: number
    key_shift?: number
    used_for?: string[]
    warnings?: string[]
  }
  total: number
  total_with_timing: number | null
  scores: Record<ScoreKey, number>
  weights: Record<ScoreKey, number>
  timing: {
    mean_abs_ms: number
    mean_signed_ms: number
    onsets: number
    random_level_ms: number
    tempo_bpm: number
    confidence: Confidence
    score: number | null // null when no note starts could be measured
  }
  metrics: {
    mean_abs_cents: number
    mean_signed_cents: number
    pct_within_25c: number
    pct_over_40c: number
    pct_in_key: number
    long_notes: number
    stability_cents_sd: number
    vibrato_notes: number
    vibrato_pct_of_long_notes: number
    vibrato_hz: number | null
    vibrato_cents: number | null
    vocal_dynamic_range_db: number
    vocal_vs_music_db: number
    range: [string, string]
    range_semitones: number
    sung_seconds: number
    notes: number
  }
  /** Up to 15, in time order. Flat/sharp: cents off the note. Unsteady: cents of wobble. */
  moments: Moment[]
  sections: { start: number; end: number; mean_abs_cents: number; notes: number }[]
  tips: { strengths: string[]; improve: string[] }
  chart: ChartData
}

export type ChartNote = { start: number; end: number; target: number; name: string; cents: number }

/** Pitch in MIDI numbers relative to the track's tuning (60 = C4 as the track hears it). */
export type ChartData = {
  pitch: [number, number | null][] // [time s, MIDI or null when silent], ~0.05 s apart
  notes: ChartNote[]
  vocal_envelope: [number, number][] // [time s, dB]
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

/** Stream URL for one stem of a take (range requests supported, so seeking is cheap). */
export const audioUrl = (id: string, kind: AudioKind) =>
  `/api/jobs/${encodeURIComponent(id)}/audio/${kind}`

export const getJob = (id: string, signal?: AbortSignal) =>
  getJson<JobDetail>(`/api/jobs/${encodeURIComponent(id)}`, signal)

/** Cancel a queued take now, or a running one at its next stage. */
export async function cancelJob(id: string): Promise<JobSummary> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
  if (!res.ok) throw await errorFrom(res)
  return res.json() as Promise<JobSummary>
}

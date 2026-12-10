import { useState } from 'react'
import type { JobDetail, Result } from '../../lib/api'
import { formatDate, formatTime } from '../../lib/format'
import { Console } from './Console'
import { MeterBridge } from './MeterBridge'

const signedCents = (c: number) => `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(Math.round(c))} c`
const prettyNote = (n: string) => n.replace('#', '♯')

/** Results for a finished take (scope §8, screen 3). Chart, player and moments follow in M2 Tue 22 / M3. */
export function ResultsView({ job, result }: { job: JobDetail; result: Result }) {
  const [timingOn, setTimingOn] = useState(false) // remembered per take + globally in M4

  const mode = result.mode.used.charAt(0).toUpperCase() + result.mode.used.slice(1)
  const modeNote = result.mode.requested !== result.mode.used ? result.mode.note : ''

  return (
    <div>
      <header className="mb-7.5">
        <p className="eyebrow mb-2">Take · {formatDate(job.created)}</p>
        <h1 className="break-words">{job.name}</h1>
        <dl className="num mt-2.5 flex flex-wrap gap-x-5.5 gap-y-1.5 text-sm text-ink-2">
          <Meta label="Mode" value={`${mode}${result.backing.used ? ' · with backing' : ''}`} title={modeNote || undefined} />
          <Meta label="Key" value={result.music.key.replace('#', '♯')} />
          <Meta label="Track tuning" value={signedCents(result.music.tuning_cents)} hint="vs A440" />
          <Meta label="Range" value={`${prettyNote(result.metrics.range[0])} – ${prettyNote(result.metrics.range[1])}`} />
          <Meta label="Tempo" value={`${Math.round(result.music.tempo_bpm)} BPM`} />
          <Meta label="Length" value={formatTime(result.input.seconds)} />
          <Meta label="Notes" value={String(result.metrics.notes)} />
        </dl>
      </header>

      <Console>
        <MeterBridge result={result} timingOn={timingOn} onTimingChange={setTimingOn} />
      </Console>
    </div>
  )
}

function Meta({ label, value, hint, title }: { label: string; value: string; hint?: string; title?: string }) {
  return (
    <div className="flex gap-1.5" title={title}>
      <dt>{label}</dt>
      <dd className="font-semibold text-ink">
        {value}
        {hint && <span className="ml-1 font-normal text-ink-3">{hint}</span>}
      </dd>
    </div>
  )
}

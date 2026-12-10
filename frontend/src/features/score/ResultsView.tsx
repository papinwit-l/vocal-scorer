import { useState } from 'react'
import type { JobDetail, Result } from '../../lib/api'
import { formatCents, formatDate, formatTime, prettyNote } from '../../lib/format'
import { BackingReport } from '../insights/BackingReport'
import { Tips } from '../insights/Tips'
import { MomentList } from '../moments/MomentList'
import { SectionStrip } from '../moments/SectionStrip'
import { Console } from './Console'
import { MeterBridge } from './MeterBridge'


/** Results for a finished take (scope §8, screen 3). Pitch chart and player join in M3. */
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
          <Meta label="Key" value={prettyNote(result.music.key)} />
          <Meta label="Track tuning" value={formatCents(result.music.tuning_cents)} hint="vs A440" />
          <Meta label="Range" value={`${prettyNote(result.metrics.range[0])} – ${prettyNote(result.metrics.range[1])}`} />
          <Meta label="Tempo" value={`${Math.round(result.music.tempo_bpm)} BPM`} />
          <Meta label="Length" value={formatTime(result.input.seconds)} />
          <Meta label="Notes" value={String(result.metrics.notes)} />
        </dl>
      </header>

      <Console>
        <MeterBridge result={result} timingOn={timingOn} onTimingChange={setTimingOn} />
      </Console>

      <div className="mt-11">
        <SectionStrip sections={result.sections} duration={result.input.seconds} />
      </div>

      <div className="mt-11 grid gap-14 lg:grid-cols-[1.1fr_1fr]">
        <MomentList moments={result.moments} />
        <div className="grid content-start gap-4">
          <Tips tips={result.tips} />
          <BackingReport result={result} hadBacking={job.request.has_backing} />
        </div>
      </div>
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

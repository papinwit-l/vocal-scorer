import { useState } from 'react'
import { useNavigate } from 'react-router'
import { TakeList } from '../features/history/TakeList'
import { estimateSeconds, resolveMode } from '../features/modes/estimate'
import { ModePicker } from '../features/modes/ModePicker'
import { BackingSlot } from '../features/upload/BackingSlot'
import { DropZone } from '../features/upload/DropZone'
import { checkDuration, checkFile } from '../features/upload/fileRules'
import { useAudioInfo } from '../features/upload/useAudioInfo'
import { VoiceTypePicker } from '../features/upload/VoiceTypePicker'
import type { ModeId, VoiceType } from '../lib/api'
import { formatEstimate } from '../lib/format'
import { useCreateJob, useModes } from '../lib/queries'
import { Button } from '../ui'

/** Upload a take (left) and past takes (right). */
export default function HomePage() {
  const navigate = useNavigate()
  const modes = useModes()
  const createJob = useCreateJob()

  const [recording, setRecording] = useState<File | null>(null)
  const [backing, setBacking] = useState<File | null>(null)
  const [voiceType, setVoiceType] = useState<VoiceType>('auto')
  const [pickedMode, setPickedMode] = useState<ModeId | null>(null)

  const info = useAudioInfo(recording)
  const duration = info.status === 'ready' ? info.duration : null
  const recordingError =
    (recording && checkFile(recording)) ||
    (duration != null ? checkDuration(duration) : null) ||
    (info.status === 'error' ? "This file couldn't be read as audio." : null)
  const backingError = backing ? checkFile(backing) : null

  const mode = modes.data ? resolveMode(modes.data, pickedMode) : undefined
  const ready = !!recording && !recordingError && !backingError && info.status === 'ready' && !!mode

  const estimateS =
    modes.data && mode && duration != null ? estimateSeconds(modes.data, mode, duration, !!backing) : null

  const hint = (() => {
    if (!recording) return 'Add a recording to start'
    if (recordingError || backingError) return 'Fix the file above to continue'
    if (info.status === 'loading') return 'Reading the recording…'
    if (!modes.data || !mode || duration == null) return 'Waiting for the backend…'
    const label = modes.data.modes.find((m) => m.id === mode)?.label
    return estimateS == null ? label : `${label} · ${formatEstimate(estimateS)}`
  })()

  const submit = () => {
    if (!ready || !recording) return
    createJob.mutate(
      { recording, backing, mode, voiceType },
      { onSuccess: ({ id }) => navigate(`/takes/${id}`, { state: { estimateS: estimateS ?? undefined } }) },
    )
  }

  return (
    <div className="grid gap-14 lg:grid-cols-[1.35fr_1fr]">
      <section>
        <h1>Score a take</h1>
        <p className="mt-2 mb-6.5 text-ink-2">Drop a recording of you singing over the music. Everything runs on this PC.</p>

        <DropZone
          file={recording}
          info={info}
          error={recordingError}
          onPick={(f) => {
            setRecording(f)
            createJob.reset()
          }}
        />

        <div className="mt-3.5">
          <BackingSlot file={backing} error={backingError} onPick={setBacking} onClear={() => setBacking(null)} />
        </div>

        <div className="mt-7.5">
          <VoiceTypePicker value={voiceType} onChange={setVoiceType} />
        </div>

        <div className="mt-7.5">
          <ModePicker
            modes={modes.data}
            loading={modes.isPending && !modes.isError}
            value={mode}
            onChange={setPickedMode}
            durationS={duration}
            hasBacking={!!backing}
          />
        </div>

        <div className="mt-8.5 flex flex-wrap items-center gap-4">
          <Button variant="primary" disabled={!ready || createJob.isPending} onClick={submit}>
            {createJob.isPending ? 'Uploading…' : 'Score this take'}
          </Button>
          <span className="num text-sm text-ink-2">{hint}</span>
        </div>
        {createJob.isError && (
          <p role="alert" className="mt-3 text-sm text-sharp">
            {createJob.error.message}
          </p>
        )}
      </section>

      <TakeList />
    </div>
  )
}

import { fileExt, formatBytes, formatTime } from '../../lib/format'
import { Button, cx } from '../../ui'
import { ACCEPT } from './fileRules'
import { MicIcon, UploadIcon } from './icons'
import type { AudioInfo } from './useAudioInfo'
import { useFilePicker } from './useFilePicker'
import { Waveform } from './Waveform'

type Props = {
  file: File | null
  info: AudioInfo
  error: string | null
  onPick: (file: File) => void
}

/** Recording drop zone: empty (dashed) or filled (file name, length, waveform). */
export function DropZone({ file, info, error, onPick }: Props) {
  const picker = useFilePicker(onPick)

  return (
    <div>
      <input {...picker.inputProps} accept={ACCEPT} />
      {file ? (
        <div
          {...picker.dropProps}
          className={cx(
            'flex items-center gap-4 rounded-panel border px-5 py-4.5 transition-colors',
            error ? 'border-sharp/60' : 'border-tune/40',
            picker.dragging && 'bg-tune/5',
          )}
        >
          <span className="grid size-10 flex-none place-items-center rounded-ctl bg-panel text-tune-ink">
            <MicIcon className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{file.name}</div>
            <div className="num text-xs text-ink-2">
              {info.status === 'ready' ? formatTime(info.duration) : info.status === 'loading' ? 'Reading…' : '–:––'} ·{' '}
              {formatBytes(file.size)} · {fileExt(file.name)}
            </div>
          </div>
          <div className="hidden h-9 min-w-0 flex-1 sm:block">
            {info.status === 'ready' && info.peaks && <Waveform peaks={info.peaks} className="size-full" />}
          </div>
          <Button size="sm" variant="ghost" onClick={picker.open} className="ml-auto">
            Replace
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={picker.open}
          {...picker.dropProps}
          className={cx(
            'flex w-full flex-col items-center rounded-panel border-[1.5px] border-dashed px-7 py-11 text-center transition-colors',
            picker.dragging ? 'border-tune bg-tune/5' : 'border-[#a89e8e] hover:border-tune hover:bg-tune/5',
          )}
        >
          <UploadIcon className="size-[34px] text-tune-ink" />
          <span className="mt-2.5 mb-1 font-wide text-lg font-bold">Drop your recording</span>
          <span className="text-sm text-ink-2">MP3, WAV or M4A · 10 s to 15 min · or click to browse</span>
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-sharp">
          {error}
        </p>
      )}
    </div>
  )
}

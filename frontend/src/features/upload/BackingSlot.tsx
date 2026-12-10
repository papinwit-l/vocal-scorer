import { formatBytes } from '../../lib/format'
import { Button } from '../../ui'
import { ACCEPT } from './fileRules'
import { MusicIcon } from './icons'
import { useFilePicker } from './useFilePicker'

type Props = {
  file: File | null
  error: string | null
  onPick: (file: File) => void
  onClear: () => void
}

/** Optional backing track. "From library" joins in M4b (backing track maker). */
export function BackingSlot({ file, error, onPick, onClear }: Props) {
  const picker = useFilePicker(onPick)

  return (
    <div>
      <div {...picker.dropProps} className="flex items-center gap-3.5 rounded-panel border border-rule px-4 py-3.5">
        <input {...picker.inputProps} accept={ACCEPT} />
        <span className="grid size-10 flex-none place-items-center rounded-ctl bg-panel text-ink-2">
          <MusicIcon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          {file ? (
            <>
              <div className="truncate text-sm font-semibold">
                {file.name} <span className="font-normal text-ink-3">· {formatBytes(file.size)}</span>
              </div>
              <div className="text-xs text-ink-2">It's aligned to your recording automatically.</div>
            </>
          ) : (
            <>
              <div className="text-sm font-semibold">
                Backing track <span className="font-normal text-ink-3">· optional</span>
              </div>
              <div className="text-xs text-ink-2">
                Adds cleaner key, tuning and beat analysis, and a Backing stem in the player.
              </div>
            </>
          )}
        </div>
        {file ? (
          <>
            <Button size="sm" onClick={picker.open}>Change</Button>
            <Button size="sm" variant="ghost" onClick={onClear}>Remove</Button>
          </>
        ) : (
          <Button size="sm" onClick={picker.open}>Upload file</Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-sharp">
          {error}
        </p>
      )}
    </div>
  )
}

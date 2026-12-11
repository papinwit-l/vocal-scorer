import type { Moment } from '../../lib/api'
import { formatTime } from '../../lib/format'
import { cx } from '../../ui'
import { STEM_LABEL, usePlayer } from './playerStore'
import { Scrub } from './Transport'

/**
 * Slim player pinned to the bottom of the window while the console's transport is
 * scrolled out of view, so the moments list and tips can be read while listening.
 */
export function MiniTransport({ visible, moments, onShowConsole }: { visible: boolean; moments: Moment[]; onShowConsole: () => void }) {
  const playing = usePlayer((s) => s.playing)
  const toggle = usePlayer((s) => s.toggle)
  const stem = usePlayer((s) => s.stem)

  return (
    <div
      data-surface="dark"
      inert={!visible}
      aria-hidden={!visible}
      className={cx(
        'fixed inset-x-0 bottom-0 z-30 border-t border-edge bg-[linear-gradient(180deg,#26211c,#1a1713)] shadow-[0_-8px_24px_rgb(0_0_0/0.25)]',
        'motion-safe:transition-transform motion-safe:duration-200',
        visible ? 'translate-y-0' : 'translate-y-full',
      )}
    >
      <div className="mx-auto flex max-w-[1240px] items-center gap-4 px-5 py-2">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause' : 'Play'}
          className="grid size-9 shrink-0 place-items-center rounded-[5px] bg-tune text-[#1a1406] shadow-[0_2px_0_#7a5510] active:translate-y-px"
        >
          <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
            {playing ? <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" /> : <path d="M4 2.5v11l9-5.5z" />}
          </svg>
        </button>
        <Clock />
        <div className="min-w-0 flex-1">
          <Scrub moments={moments} label="Position (mini player)" />
        </div>
        <span className="hidden shrink-0 text-xs text-ink-2 sm:inline">
          <span className="engrave mr-1.5">Listening to</span>
          <span className="font-semibold text-ink">{STEM_LABEL[stem]}</span>
        </span>
        <button type="button" onClick={onShowConsole} className="hw-button shrink-0 px-3 py-1.5 text-xs">
          Console ↑
        </button>
      </div>
    </div>
  )
}

function Clock() {
  const time = usePlayer((s) => s.time)
  const duration = usePlayer((s) => s.duration)
  return (
    <span className="num shrink-0 text-xs text-ink-2">
      <span className="text-ink">{formatTime(time)}</span> / {formatTime(duration)}
    </span>
  )
}

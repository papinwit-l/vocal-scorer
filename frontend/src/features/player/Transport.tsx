import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { Moment } from '../../lib/api'
import { formatTime } from '../../lib/format'
import { cx, Tooltip } from '../../ui'
import { STEM_HINT, STEM_LABEL, usePlayer } from './playerStore'

const MARKER: Record<Moment['type'], string> = {
  flat: 'bg-flat',
  sharp: 'bg-sharp',
  unsteady: 'bg-tune',
}

/** Console transport: play/pause, scrub bar with moment markers, stem buttons. */
export function Transport({ moments }: { moments: Moment[] }) {
  const playing = usePlayer((s) => s.playing)
  const toggle = usePlayer((s) => s.toggle)
  const error = usePlayer((s) => s.error)

  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3 rounded-b-[4px] border-t border-edge bg-[linear-gradient(180deg,#26211c,#1a1713)] px-4.5 py-3.5 md:grid-cols-[auto_1fr_auto]">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play'}
        className="grid size-11 place-items-center rounded-[6px] bg-tune text-[#1a1406] shadow-[0_3px_0_#7a5510,0_0_18px_rgb(242_179_61/0.4)] active:translate-y-px"
      >
        <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          {playing ? <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" /> : <path d="M4 2.5v11l9-5.5z" />}
        </svg>
      </button>

      <div className="min-w-0">
        <Scrub moments={moments} />
        <Times />
        {error && (
          <p role="alert" className="mt-1 text-xs text-sharp">
            {error}
          </p>
        )}
      </div>

      <div className="col-span-2 flex flex-wrap items-end gap-x-6 gap-y-3 md:col-span-1">
        <MasterVolume />
        <StemSwitch />
      </div>
    </div>
  )
}

function MasterVolume() {
  const volume = usePlayer((s) => s.volume)
  const muted = usePlayer((s) => s.muted)
  const setVolume = usePlayer((s) => s.setVolume)
  const toggleMute = usePlayer((s) => s.toggleMute)
  const shown = muted ? 0 : volume
  const pct = Math.round(shown * 100)

  return (
    <div>
      <div className="engrave mb-2" id="vol-label">Master</div>
      <div className="flex h-[30px] items-center gap-1.5">
        <Tooltip align="start" content={muted ? 'Unmute' : 'Mute all tracks. The volume applies to every track and is remembered in this browser.'}>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            aria-pressed={muted}
            className="grid size-[30px] place-items-center rounded-[3px] text-ink-2 hover:text-ink"
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none" />
              {shown === 0 ? (
                <path d="m16 9 5 6m0-6-5 6" />
              ) : (
                <>
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  {shown > 0.5 && <path d="M18.5 5.5a9 9 0 0 1 0 13" />}
                </>
              )}
            </svg>
          </button>
        </Tooltip>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
          aria-labelledby="vol-label"
          aria-valuetext={`${pct}%`}
          className="volume w-24"
          style={{ '--pct': `${pct}%` } as React.CSSProperties}
        />
        <span className="num w-8 text-right text-[11px] text-ink-3">{pct}</span>
      </div>
    </div>
  )
}

export function Scrub({ moments, label = 'Position' }: { moments: Moment[]; label?: string }) {
  const time = usePlayer((s) => s.time)
  const duration = usePlayer((s) => s.duration)
  const seek = usePlayer((s) => s.seek)
  const nudge = usePlayer((s) => s.nudge)
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const at = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect()
    return ((clientX - r.left) / r.width) * duration
  }
  const onDown = (e: PointerEvent) => {
    dragging.current = true
    ref.current!.setPointerCapture(e.pointerId)
    seek(at(e.clientX))
  }
  const onMove = (e: PointerEvent) => {
    if (dragging.current) seek(at(e.clientX))
  }
  const onUp = () => {
    dragging.current = false
  }
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 15 : 5
    if (e.key === 'ArrowRight') nudge(step)
    else if (e.key === 'ArrowLeft') nudge(-step)
    else if (e.key === 'Home') seek(0)
    else if (e.key === 'End') seek(duration)
    else return
    e.preventDefault()
  }

  const pct = duration ? (time / duration) * 100 : 0

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
      className="relative h-7 cursor-pointer touch-none"
    >
      <div className="absolute inset-x-0 top-3 h-1 rounded-full bg-rule" />
      <div className="absolute top-3 left-0 h-1 rounded-full bg-tune" style={{ width: `${pct}%` }} />
      {moments.map((m) => (
        <span
          key={`${m.time}-${m.type}`}
          aria-hidden
          className={cx('absolute top-0.5 h-2 w-0.5 rounded-[1px]', MARKER[m.type])}
          style={{ left: `${(m.time / (duration || 1)) * 100}%` }}
        />
      ))}
      <div
        aria-hidden
        className="absolute top-1.5 h-4 w-0.5 bg-ink shadow-[0_0_6px_var(--ink)]"
        style={{ left: `calc(${pct}% - 1px)` }}
      />
    </div>
  )
}

function Times() {
  const time = usePlayer((s) => s.time)
  const duration = usePlayer((s) => s.duration)
  return (
    <div className="num mt-0.5 flex justify-between text-xs text-ink-2">
      <span>{formatTime(time)}</span>
      <span className="hidden text-[11px] text-ink-3 sm:inline">Space play/pause · ← → seek 5 s</span>
      <span>{formatTime(duration)}</span>
    </div>
  )
}

function StemSwitch() {
  const stems = usePlayer((s) => s.stems)
  const stem = usePlayer((s) => s.stem)
  const setStem = usePlayer((s) => s.setStem)

  return (
    <div>
      <div className="engrave mb-2" id="stem-label">Listen to</div>
      <div role="radiogroup" aria-labelledby="stem-label" className="flex gap-1.5">
        {stems.map((s, idx) => (
          <Tooltip key={s} content={STEM_HINT[s]} align={idx === stems.length - 1 ? 'end' : 'center'}>
            <button
              type="button"
              role="radio"
              aria-checked={s === stem}
              onClick={() => setStem(s)}
              onKeyDown={(e) => {
                const i = stems.indexOf(s)
                const next = e.key === 'ArrowRight' ? stems[(i + 1) % stems.length] : e.key === 'ArrowLeft' ? stems[(i - 1 + stems.length) % stems.length] : null
                if (!next) return
                e.preventDefault()
                setStem(next)
                ;(e.currentTarget.closest('[role=radiogroup]')?.querySelectorAll<HTMLElement>('[role=radio]')[stems.indexOf(next)])?.focus()
              }}
              tabIndex={s === stem ? 0 : -1}
              className="hw-button px-3 py-2"
              data-lit={s === stem ? '' : undefined}
            >
              {STEM_LABEL[s]}
            </button>
          </Tooltip>
        ))}
      </div>
    </div>
  )
}

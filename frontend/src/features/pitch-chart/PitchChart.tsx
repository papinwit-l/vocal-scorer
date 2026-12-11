import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Result } from '../../lib/api'
import { formatTime } from '../../lib/format'
import { Tooltip } from '../../ui'
import { usePlayer } from '../player/playerStore'
import { draw, GUTTER, scales, type Hover, type Palette, type View } from './draw'
import { prepare } from './prepare'

const DEFAULT_SPAN = 20 // seconds visible at first
const MIN_SPAN = 3
const ZOOM = 0.6

/**
 * Canvas piano roll (scope §8, hero element): note lanes, target note bars, your
 * pitch line coloured by accuracy, moment markers, playhead synced to the player.
 * Redraws on the player clock without re-rendering React.
 */
export function PitchChart({ result }: { result: Result }) {
  const data = useMemo(() => prepare(result.chart, result.moments, result.input.seconds), [result])
  const duration = data.duration

  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<View>({ start: 0, span: Math.min(DEFAULT_SPAN, duration) })
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 })
  const hoverRef = useRef<Hover>(null)
  const paletteRef = useRef<Palette | null>(null)
  const followRef = useRef(true)
  const frame = useRef(0)
  const [follow, setFollow] = useState(true)
  const [spanLabel, setSpanLabel] = useState(() => Math.min(DEFAULT_SPAN, duration))
  const fitted = spanLabel >= duration - 0.01
  const closest = spanLabel <= Math.min(MIN_SPAN, duration) + 0.01

  useEffect(() => {
    followRef.current = follow
  }, [follow])

  const render = useCallback(() => {
    const canvas = canvasRef.current
    const pal = paletteRef.current
    const { w, h, dpr } = sizeRef.current
    if (!canvas || !pal || !w) return
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw(ctx, data, viewRef.current, w, h, usePlayer.getState().time, hoverRef.current, pal)
  }, [data])

  const requestDraw = useCallback(() => {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      render()
    })
  }, [render])

  const setView = useCallback(
    (start: number, span: number) => {
      const sp = Math.max(Math.min(MIN_SPAN, duration), Math.min(duration, span))
      viewRef.current = { start: Math.max(0, Math.min(duration - sp, start)), span: sp }
      setSpanLabel(sp)
      requestDraw()
    },
    [duration, requestDraw],
  )

  // Size + palette (colours come from the dark-surface tokens in globals.css)
  useEffect(() => {
    const wrap = wrapRef.current!
    const css = getComputedStyle(wrap)
    const v = (name: string) => css.getPropertyValue(name).trim()
    paletteRef.current = {
      tune: v('--tune'), flat: v('--flat'), sharp: v('--sharp'),
      ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), screen: v('--screen'),
    }
    const ro = new ResizeObserver(() => {
      const dpr = window.devicePixelRatio || 1
      const { width, height } = wrap.getBoundingClientRect()
      sizeRef.current = { w: width, h: height, dpr }
      const canvas = canvasRef.current!
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      render()
    })
    ro.observe(wrap)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [render])

  // Follow the player: re-centre on jumps outside the view, page forward while playing.
  useEffect(
    () =>
      usePlayer.subscribe((s, prev) => {
        if (s.time === prev.time && s.playing === prev.playing) return
        const v = viewRef.current
        const t = s.time
        if (t < v.start || t > v.start + v.span) setView(t - v.span * 0.35, v.span)
        else if (followRef.current && s.playing && t > v.start + v.span * 0.8) setView(t - v.span * 0.2, v.span)
        else requestDraw()
      }),
    [setView, requestDraw],
  )

  // Ctrl/⌘ + wheel zooms, Shift + wheel or a sideways swipe pans; a plain wheel scrolls the page.
  useEffect(() => {
    const canvas = canvasRef.current!
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current
      const s = scales(v, data, sizeRef.current.w, sizeRef.current.h)
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const anchor = s.t(e.offsetX)
        const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15
        const span = v.span * factor
        setView(anchor - ((anchor - v.start) / v.span) * span, span)
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault()
        const d = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX
        setView(v.start + (d / Math.max(1, sizeRef.current.w - GUTTER)) * v.span, v.span)
      }
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [data, setView])

  // Drag pans; a click without dragging seeks.
  const drag = useRef<{ x: number; start: number; moved: boolean } | null>(null)
  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    drag.current = { x: e.clientX, start: viewRef.current.start, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    hoverRef.current = { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY }
    const d = drag.current
    if (d) {
      const dx = e.clientX - d.x
      if (Math.abs(dx) > 3) d.moved = true
      if (d.moved) {
        const v = viewRef.current
        setView(d.start - (dx / Math.max(1, sizeRef.current.w - GUTTER)) * v.span, v.span)
        return
      }
    }
    requestDraw()
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved && e.nativeEvent.offsetX > GUTTER) {
      const v = viewRef.current
      const t = scales(v, data, sizeRef.current.w, sizeRef.current.h).t(e.nativeEvent.offsetX)
      usePlayer.getState().seek(t)
    }
  }
  const onPointerLeave = () => {
    hoverRef.current = null
    requestDraw()
  }

  const zoom = (factor: number) => {
    const v = viewRef.current
    const t = usePlayer.getState().time
    const anchor = t >= v.start && t <= v.start + v.span ? t : v.start + v.span / 2
    const span = v.span * factor
    setView(anchor - ((anchor - v.start) / v.span) * span, span)
  }

  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <span className="engrave">Pitch · your voice against the song's notes</span>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="flex gap-4 text-xs text-ink-2" aria-hidden>
            <Swatch cls="bg-tune shadow-[0_0_6px_var(--tune)]" text="In tune" />
            <Swatch cls="bg-flat" text="Flat" />
            <Swatch cls="bg-sharp" text="Sharp" />
            <Swatch cls="bg-ink-3" text="Between notes" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="num mr-1 text-[11px] text-ink-3">{formatTime(spanLabel)} shown</span>
            <Tooltip content={fitted ? 'Already showing the whole take' : 'Zoom out (Ctrl + wheel)'}>
              <button type="button" aria-label="Zoom out" disabled={fitted} onClick={() => zoom(1 / ZOOM)} className={TOOL}>−</button>
            </Tooltip>
            <Tooltip content={closest ? 'Zoomed in as far as it goes' : 'Zoom in (Ctrl + wheel)'}>
              <button type="button" aria-label="Zoom in" disabled={closest} onClick={() => zoom(ZOOM)} className={TOOL}>+</button>
            </Tooltip>
            <Tooltip content={fitted ? 'Already showing the whole take' : 'Zoom out to show the whole take. You can zoom in again after.'}>
              <button type="button" disabled={fitted} onClick={() => setView(0, duration)} className={`${TOOL} w-auto px-2.5 text-xs`}>Fit</button>
            </Tooltip>
            <Tooltip
              align="end"
              content={follow ? 'Follow is on: the chart keeps the playhead in view while playing. Click to turn off.' : 'Follow is off: the chart stays where you put it. Click to keep the playhead in view while playing.'}
            >
              <button
                type="button"
                aria-pressed={follow}
                onClick={() => setFollow((f) => !f)}
                className={`${TOOL} w-auto px-2.5 text-xs ${follow ? 'border-tune/50 text-tune' : ''}`}
              >
                Follow
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
      <div ref={wrapRef} className="relative h-[300px] overflow-hidden rounded-t-[4px] bg-screen shadow-[inset_0_0_0_1px_var(--edge)] md:h-[380px]">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Pitch chart: ${data.notes.length} notes over ${formatTime(duration)}. Click to play from a point; drag to move; Ctrl and scroll to zoom.`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (drag.current = null)}
          onPointerLeave={onPointerLeave}
          className="absolute inset-0 size-full cursor-crosshair touch-none"
        />
      </div>
    </div>
  )
}

const TOOL =
  'grid h-[30px] w-[30px] place-items-center rounded-[4px] border border-rule bg-panel text-ink-2 hover:text-ink disabled:cursor-default disabled:opacity-40 disabled:hover:text-ink-2'

function Swatch({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i className={`inline-block h-[3px] w-3.5 rounded-full ${cls}`} />
      {text}
    </span>
  )
}

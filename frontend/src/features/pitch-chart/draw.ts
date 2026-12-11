import { formatCents, formatTime, prettyNote } from '../../lib/format'
import type { Prepared } from './prepare'

export type View = { start: number; span: number }
export type Palette = { tune: string; flat: string; sharp: string; ink: string; ink2: string; ink3: string; screen: string }
export type Hover = { x: number; y: number } | null

export const GUTTER = 46 // note names
const BOTTOM = 18 // time axis
const TOP = 16 // moment markers
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const BLACK = new Set([1, 3, 6, 8, 10])
export const noteName = (m: number) => `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`

export function scales(view: View, data: Prepared, w: number, h: number) {
  const plotW = Math.max(1, w - GUTTER)
  const laneCount = data.hi - data.lo
  const plotH = Math.max(1, h - TOP - BOTTOM)
  return {
    x: (t: number) => GUTTER + ((t - view.start) / view.span) * plotW,
    t: (x: number) => view.start + ((x - GUTTER) / plotW) * view.span,
    y: (m: number) => TOP + plotH - ((m - data.lo) / laneCount) * plotH,
    m: (y: number) => data.lo + ((TOP + plotH - y) / plotH) * laneCount,
    lane: plotH / laneCount,
    plotH,
  }
}

/** Draws the piano roll, target notes, pitch line, moment markers, playhead and hover readout. */
export function draw(
  ctx: CanvasRenderingContext2D,
  data: Prepared,
  view: View,
  w: number,
  h: number,
  time: number,
  hover: Hover,
  c: Palette,
) {
  const s = scales(view, data, w, h)
  const t0 = view.start - 0.5
  const t1 = view.start + view.span + 0.5
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = c.screen
  ctx.fillRect(0, 0, w, h)

  // Lanes
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.font = '600 10px "Archivo Variable", system-ui, sans-serif'
  for (let m = data.lo; m <= data.hi; m++) {
    const y = s.y(m)
    const pc = ((m % 12) + 12) % 12
    ctx.fillStyle = BLACK.has(pc) ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.015)'
    ctx.fillRect(GUTTER, y - s.lane / 2, w - GUTTER, s.lane)
    if (pc === 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)'
      ctx.beginPath()
      ctx.moveTo(GUTTER, y + s.lane / 2)
      ctx.lineTo(w, y + s.lane / 2)
      ctx.stroke()
    }
    if (s.lane >= 9 || pc === 0) {
      ctx.fillStyle = pc === 0 ? c.ink2 : c.ink3
      ctx.fillText(noteName(m).replace('#', '♯'), GUTTER - 8, y)
    }
  }

  // Time grid
  const step = view.span > 120 ? 30 : view.span > 40 ? 10 : view.span > 15 ? 5 : view.span > 6 ? 2 : 1
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = '500 10px "Archivo Variable", system-ui, sans-serif'
  for (let t = Math.ceil(view.start / step) * step; t <= view.start + view.span; t += step) {
    const x = s.x(t)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    ctx.beginPath()
    ctx.moveTo(x, TOP)
    ctx.lineTo(x, h - BOTTOM)
    ctx.stroke()
    ctx.fillStyle = c.ink3
    ctx.fillText(formatTime(t), x, h - 4)
  }

  ctx.save()
  ctx.beginPath()
  ctx.rect(GUTTER, TOP, w - GUTTER, s.plotH)
  ctx.clip()

  // Target note bars
  ctx.lineWidth = 1
  for (const n of data.notes) {
    if (n.end < t0 || n.start > t1) continue
    const x = s.x(n.start)
    const bw = Math.max(2, s.x(n.end) - x)
    ctx.fillStyle = 'rgba(236,232,223,0.07)'
    ctx.strokeStyle = 'rgba(236,232,223,0.22)'
    ctx.beginPath()
    ctx.roundRect(x, s.y(n.target) - s.lane * 0.42, bw, s.lane * 0.84, 2)
    ctx.fill()
    ctx.stroke()
  }

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Pitch line: neutral slides first, then notes with glow
  ctx.lineWidth = 1.4
  ctx.strokeStyle = 'rgba(236,232,223,0.28)'
  for (const run of data.runs) if (run.tone === 'between') strokeRun(ctx, run.points, s, t0, t1)

  ctx.lineWidth = 2.4
  for (const run of data.runs) {
    if (run.tone === 'between') continue
    const col = c[run.tone]
    ctx.globalAlpha = run.strength
    ctx.strokeStyle = col
    ctx.shadowColor = col
    ctx.shadowBlur = 8
    strokeRun(ctx, run.points, s, t0, t1)
  }
  ctx.globalAlpha = 1
  ctx.shadowBlur = 0
  ctx.restore()

  // Moment markers along the top: triangles first, then labels on a dark backing
  const visible = data.moments.filter((mo) => mo.time >= t0 && mo.time <= t1 && s.x(mo.time) >= GUTTER)
  const toneOf = (type: string) => (type === 'flat' ? c.flat : type === 'sharp' ? c.sharp : c.tune)
  for (const mo of visible) {
    const x = s.x(mo.time)
    ctx.fillStyle = toneOf(mo.type)
    ctx.beginPath()
    ctx.moveTo(x - 5, 3)
    ctx.lineTo(x + 5, 3)
    ctx.lineTo(x, 10)
    ctx.fill()
  }
  if (view.span <= 40) {
    ctx.font = '700 10px "Archivo Variable", system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    let labelEnd = -Infinity // skip labels that would run into the previous one
    for (const mo of visible) {
      const x = s.x(mo.time) + 8
      if (x <= labelEnd) continue
      const label =
        mo.type === 'unsteady'
          ? `${prettyNote(mo.note)} ±${Math.round(mo.cents)} c`
          : `${prettyNote(mo.note)} ${formatCents(mo.cents)}${mo.wobble ? ' ≈' : ''}`
      const tw = ctx.measureText(label).width
      ctx.fillStyle = 'rgba(11,10,9,0.8)'
      ctx.beginPath()
      ctx.roundRect(x - 2, 1, tw + 6, 13, 2)
      ctx.fill()
      ctx.fillStyle = toneOf(mo.type)
      ctx.fillText(label, x + 1, 8)
      labelEnd = x + tw + 10
    }
  }

  // Playhead
  const px = s.x(time)
  if (px >= GUTTER && px <= w) {
    ctx.strokeStyle = c.ink
    ctx.lineWidth = 1.5
    ctx.shadowColor = c.ink
    ctx.shadowBlur = 6
    ctx.beginPath()
    ctx.moveTo(px, 0)
    ctx.lineTo(px, h - BOTTOM)
    ctx.stroke()
    ctx.shadowBlur = 0
  }

  // Hover readout: time and the note under the pointer
  if (hover && hover.x > GUTTER) {
    const ht = s.t(hover.x)
    const note = data.notes.find((n) => n.start <= ht && ht <= n.end)
    const label = note
      ? `${formatTime(ht)} · ${prettyNote(note.name)} ${formatCents(note.cents)}`
      : `${formatTime(ht)} · ${noteName(Math.round(s.m(hover.y)))}`
    ctx.strokeStyle = 'rgba(236,232,223,0.35)'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(hover.x, TOP)
    ctx.lineTo(hover.x, h - BOTTOM)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.font = '600 11px "Archivo Variable", system-ui, sans-serif'
    const tw = ctx.measureText(label).width + 14
    const bx = Math.min(w - tw - 4, hover.x + 8)
    ctx.fillStyle = 'rgba(11,10,9,0.85)'
    ctx.beginPath()
    ctx.roundRect(bx, TOP + 4, tw, 20, 3)
    ctx.fill()
    ctx.fillStyle = c.ink
    ctx.textBaseline = 'middle'
    ctx.fillText(label, bx + 7, TOP + 14)
  }

  // Gutter shade
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(0, 0, GUTTER - 2, h)
}

function strokeRun(
  ctx: CanvasRenderingContext2D,
  pts: Float32Array,
  s: ReturnType<typeof scales>,
  t0: number,
  t1: number,
) {
  const first = pts[0]
  const last = pts[pts.length - 2]
  if (last < t0 || first > t1) return
  ctx.beginPath()
  let pen = false
  for (let i = 0; i < pts.length; i += 2) {
    const t = pts[i]
    if (t < t0 - 1 || t > t1 + 1) {
      pen = false
      continue
    }
    const x = s.x(t)
    const y = s.y(pts[i + 1])
    if (pen) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
    pen = true
  }
  ctx.stroke()
}

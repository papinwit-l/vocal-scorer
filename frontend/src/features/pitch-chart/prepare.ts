import type { ChartData, Moment } from '../../lib/api'

export type ToneClass = 'tune' | 'flat' | 'sharp' | 'between'

/** One continuous run of pitch points with one colour. */
export type Run = { tone: ToneClass; strength: number; points: Float32Array } // [t0, m0, t1, m1, …]

export type Prepared = {
  runs: Run[]
  notes: ChartData['notes']
  moments: Moment[]
  lo: number // lowest lane (MIDI)
  hi: number // highest lane (MIDI)
  duration: number
}

/** Accuracy colour for a note's cents (scope §8: amber in tune, blue flat, rose sharp). */
export function toneFor(cents: number): { tone: ToneClass; strength: number } {
  const a = Math.abs(cents)
  if (a <= 15) return { tone: 'tune', strength: 1 }
  return { tone: cents < 0 ? 'flat' : 'sharp', strength: a <= 30 ? 0.6 : 1 }
}

/**
 * Split the pitch track into coloured runs: points inside a note take that
 * note's colour; slides and short sounds between notes are drawn neutral.
 */
export function prepare(chart: ChartData, moments: Moment[], duration: number): Prepared {
  const notes = [...chart.notes].sort((a, b) => a.start - b.start)
  const runs: Run[] = []
  let cur: { key: string; tone: ToneClass; strength: number; pts: number[] } | null = null
  let ni = 0

  const flush = () => {
    if (cur && cur.pts.length >= 4) runs.push({ tone: cur.tone, strength: cur.strength, points: Float32Array.from(cur.pts) })
    cur = null
  }

  for (const [t, m] of chart.pitch) {
    if (m == null) {
      flush()
      continue
    }
    while (ni < notes.length && notes[ni].end < t) ni++
    const note = ni < notes.length && notes[ni].start <= t && t <= notes[ni].end ? notes[ni] : null
    const { tone, strength } = note ? toneFor(note.cents) : { tone: 'between' as const, strength: 1 }
    const key = note ? `n${ni}` : 'between'
    if (!cur || cur.key !== key) {
      // Continue the line into the next run so it doesn't break at colour changes.
      const last: number[] = cur ? cur.pts.slice(-2) : []
      flush()
      cur = { key, tone, strength, pts: [...last] }
    }
    cur.pts.push(t, m)
  }
  flush()

  const targets = notes.map((n) => n.target)
  const lo = (targets.length ? Math.min(...targets) : 48) - 2
  const hi = (targets.length ? Math.max(...targets) : 72) + 2
  return { runs, notes, moments, lo, hi, duration }
}

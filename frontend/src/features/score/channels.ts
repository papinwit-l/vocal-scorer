import type { Confidence, Result, ScoreKey } from '../../lib/api'

/** Mirrors backend/config.yaml scoring.timing_weight (scope §6). */
export const TIMING_WEIGHT = 0.1

export type ChannelKey = ScoreKey | 'timing'

export type Channel = {
  key: ChannelKey
  short: string // engraved label under the meter
  name: string // display strip title
  value: number | null // 0–100; null = not measured
  weight: number // effective share of the total (0–1)
  explain: string // one line for the display strip
  optional?: boolean
}

const TIMING_TEXT =
  'Measures whether you start notes early or late compared to the beat. Leave it off for slow or free-flowing songs where singers often stretch the beat on purpose.'

const n1 = (x: number) => (Math.round(x * 10) / 10).toString()
const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${n1(Math.abs(x))}`

/** The total the backend computed, with or without timing. */
export function totalFor(r: Result, timingOn: boolean): number {
  return timingOn && r.total_with_timing != null ? r.total_with_timing : r.total
}

export function timingAvailable(r: Result): boolean {
  return r.timing.score != null && r.total_with_timing != null
}

/** Meter channels in console order, with weights for the current timing setting. */
export function channels(r: Result, timingOn: boolean): Channel[] {
  const m = r.metrics
  const scale = timingOn ? 1 - TIMING_WEIGHT : 1
  const ch = (key: ScoreKey, short: string, name: string, explain: string): Channel => ({
    key,
    short,
    name,
    value: r.scores[key],
    weight: r.weights[key] * scale,
    explain,
  })

  return [
    ch('pitch_accuracy', 'Pitch', 'Pitch accuracy',
      `Average ${n1(m.mean_abs_cents)} c off the nearest note (${signed(m.mean_signed_cents)} c overall) · ${n1(m.pct_within_25c)}% of the time within 25 c.`),
    ch('pitch_stability', 'Stability', 'Pitch stability',
      `About ${n1(m.stability_cents_sd)} c of wobble across ${m.long_notes} long notes, vibrato removed.`),
    ch('in_key', 'In key', 'In key',
      `${n1(m.pct_in_key)}% of your notes are in ${r.music.key}, after your overall offset.`),
    ch('dynamics', 'Dynamics', 'Dynamics',
      `${n1(m.vocal_dynamic_range_db)} dB of expressive range · your voice sits ${signed(m.vocal_vs_music_db)} dB against the music.`),
    ch('vibrato', 'Vibrato', 'Vibrato',
      m.vibrato_hz == null
        ? 'No vibrato found on your long notes.'
        : `${n1(m.vibrato_hz)} Hz, ±${n1(m.vibrato_cents ?? 0)} c, on ${n1(m.vibrato_pct_of_long_notes)}% of long notes (5–7 Hz is the natural range).`),
    {
      key: 'timing',
      short: 'Timing',
      name: 'Timing',
      value: r.timing.score,
      weight: timingOn ? TIMING_WEIGHT : 0,
      explain:
        r.timing.score == null
          ? `${TIMING_TEXT} No note starts could be measured on this take.`
          : `${TIMING_TEXT} Your notes start ${n1(r.timing.mean_abs_ms)} ms from the beat on average (random placement ≈ ${n1(r.timing.random_level_ms)} ms).`,
      optional: true,
    },
  ]
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = { low: 'Low', medium: 'Medium', high: 'High' }

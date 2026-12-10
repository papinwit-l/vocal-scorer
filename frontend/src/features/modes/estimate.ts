import type { ModeId, Modes } from '../../lib/api'

/** Processing seconds for a mode, or null when the mode isn't available on this PC. */
export function estimateSeconds(modes: Modes, id: ModeId, durationS: number, hasBacking: boolean): number | null {
  // With a backing track, Slow runs the Medium path (scope §5.8).
  const effective = hasBacking && id === 'slow' && modes.backing_replaces_slow ? 'medium' : id
  const factor = modes.modes.find((m) => m.id === effective)?.seconds_per_audio_second
  if (factor == null) return null
  return factor * durationS + (hasBacking ? modes.backing_extra_seconds : 0)
}

/** The mode to send: the user's pick if it's available, else the PC's default. */
export function resolveMode(modes: Modes, picked: ModeId | null): ModeId {
  const ok = picked && modes.modes.some((m) => m.id === picked && m.available)
  return ok ? picked : modes.default
}

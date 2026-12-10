/** "NVIDIA GeForce RTX 3060" → "RTX 3060" for the top-bar badge. */
export function shortGpuName(name: string): string {
  return name.replace(/^(NVIDIA\s+)?(GeForce\s+)?/i, '').trim() || name
}

/** 211.4 → "3:31" */
export function formatTime(seconds: number): string {
  const s = Math.round(Math.max(0, seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Processing-time estimate: "~45 s" under 90 s, else "~3.5 min". */
export function formatEstimate(seconds: number): string {
  if (seconds < 90) return `~${Math.max(5, Math.round(seconds / 5) * 5)} s`
  return `~${Math.round(seconds / 30) / 2} min`
}

/** 8_493_465 → "8.1 MB" */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** "2026-12-10T02:15:00" → "10 Dec 2026" */
export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** "song.M4A" → "M4A" */
export function fileExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toUpperCase() : ''
}

/** 1 → "1st", 2 → "2nd", 11 → "11th" */
export function ordinal(n: number): string {
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${suffix}`
}

/** "C#4" → "C♯4", "between D3 and D#3" → "between D3 and D♯3" */
export function prettyNote(name: string): string {
  return name.replace(/#/g, '♯')
}

/** -45 → "−45 c", 38 → "+38 c" */
export function formatCents(cents: number): string {
  const c = Math.round(cents)
  return `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(c)} c`
}

// Mirrors backend/config.yaml (input limits, api.max_upload_mb). The backend
// checks again; these give an instant message before uploading.
export const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a'] as const
export const ACCEPT = '.mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a'
export const MAX_UPLOAD_MB = 300
export const MIN_SECONDS = 10
export const MAX_SECONDS = 15 * 60

/** Problem with the file itself (type, size), or null. */
export function checkFile(file: File): string | null {
  const name = file.name.toLowerCase()
  if (!AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext))) return `${file.name} isn't supported. Use MP3, WAV or M4A.`
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `${file.name} is larger than ${MAX_UPLOAD_MB} MB.`
  return null
}

/** Problem with the length, or null. */
export function checkDuration(seconds: number): string | null {
  if (seconds < MIN_SECONDS) return `This recording is under ${MIN_SECONDS} seconds. Use a longer take.`
  if (seconds > MAX_SECONDS) return 'This recording is over 15 minutes. Trim it and try again.'
  return null
}

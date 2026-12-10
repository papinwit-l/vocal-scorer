import { useEffect, useState } from 'react'

export type AudioInfo =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; duration: number; peaks: number[] | null }
  | { status: 'error' }

const PEAK_COUNT = 120
const DECODE_LIMIT_BYTES = 80 * 1024 * 1024 // larger files: length only, no waveform

/** Length and a small waveform for a dropped file, read in the browser. */
export function useAudioInfo(file: File | null): AudioInfo {
  const [state, setState] = useState<{ file: File; info: AudioInfo } | null>(null)

  useEffect(() => {
    if (!file) return
    let cancelled = false
    readAudioInfo(file).then((info) => {
      if (!cancelled) setState({ file, info })
    })
    return () => {
      cancelled = true
    }
  }, [file])

  if (!file) return { status: 'idle' }
  if (state?.file !== file) return { status: 'loading' }
  return state.info
}

async function readAudioInfo(file: File): Promise<AudioInfo> {
  if (file.size <= DECODE_LIMIT_BYTES) {
    try {
      const ctx = new OfflineAudioContext(1, 1, 44100)
      const audio = await ctx.decodeAudioData(await file.arrayBuffer())
      return { status: 'ready', duration: audio.duration, peaks: peaks(audio.getChannelData(0)) }
    } catch {
      /* fall through to the <audio> element */
    }
  }
  try {
    return { status: 'ready', duration: await durationFromElement(file), peaks: null }
  } catch {
    return { status: 'error' }
  }
}

function peaks(samples: Float32Array): number[] {
  const size = Math.max(1, Math.floor(samples.length / PEAK_COUNT))
  const out: number[] = []
  let max = 0
  for (let i = 0; i < PEAK_COUNT; i++) {
    let peak = 0
    const end = Math.min(samples.length, (i + 1) * size)
    for (let j = i * size; j < end; j += 16) peak = Math.max(peak, Math.abs(samples[j]))
    out.push(peak)
    max = Math.max(max, peak)
  }
  return max > 0 ? out.map((p) => p / max) : out
}

function durationFromElement(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    const done = () => URL.revokeObjectURL(url)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      done()
      if (Number.isFinite(audio.duration)) resolve(audio.duration)
      else reject(new Error('Unknown length'))
    }
    audio.onerror = () => {
      done()
      reject(new Error('Unreadable audio'))
    }
    audio.src = url
  })
}

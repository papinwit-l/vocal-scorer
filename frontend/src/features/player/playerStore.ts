import { create } from 'zustand'
import { audioUrl, type AudioKind } from '../../lib/api'

/**
 * Player for one take: one <audio> element per stem, all pointing at the same
 * timeline. Switching stems pauses one element and continues on the next at the
 * same time, so it's instant and keeps the position (scope §8).
 *
 * Only this module touches the elements; components read state and call actions.
 */

export type Stem = AudioKind

export const STEM_LABEL: Record<Stem, string> = {
  original: 'Mix',
  vocals: 'Voice',
  instrumental: 'Music',
  backing: 'Backing',
}

export const STEM_HINT: Record<Stem, string> = {
  original: 'Your recording as uploaded: voice and music together.',
  vocals: 'Only your voice, separated from your recording.',
  instrumental: 'Only the music, separated from your recording. Small traces of your voice can remain.',
  backing: 'The backing track you uploaded, lined up with your recording.',
}

const STEM_ORDER: Stem[] = ['original', 'vocals', 'instrumental', 'backing']

type PlayerState = {
  volume: number // master, 0–1, applies to every stem
  muted: boolean
  jobId: string | null
  stems: Stem[]
  stem: Stem
  time: number
  duration: number
  playing: boolean
  error: string | null
}

type PlayerActions = {
  load: (jobId: string, available: Stem[], duration: number) => void
  unload: () => void
  play: () => void
  pause: () => void
  toggle: () => void
  /** Jump to `seconds`; `play: true` also starts playback. */
  seek: (seconds: number, opts?: { play?: boolean }) => void
  nudge: (deltaSeconds: number) => void
  setStem: (stem: Stem) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
}

const VOLUME_KEY = 'vocal-scorer.volume'

/** Master volume is remembered in this browser; storage can be unavailable, so never throw. */
function savedVolume(): { volume: number; muted: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? 'null') as { volume?: unknown; muted?: unknown } | null
    if (v && typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1) return { volume: v.volume, muted: v.muted === true }
  } catch {
    /* ignore */
  }
  return { volume: 0.8, muted: false }
}

function saveVolume(volume: number, muted: boolean) {
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify({ volume, muted }))
  } catch {
    /* ignore */
  }
}

type TakeState = Omit<PlayerState, 'volume' | 'muted'>
const IDLE: TakeState = { jobId: null, stems: [], stem: 'original', time: 0, duration: 0, playing: false, error: null }

// Engine state lives outside React.
let elements: Partial<Record<Stem, HTMLAudioElement>> = {}
let raf = 0

export const usePlayer = create<PlayerState & PlayerActions>()((set, get) => {
  const active = () => elements[get().stem]

  const tick = () => {
    const el = active()
    if (el) set({ time: el.currentTime })
    if (get().playing) raf = requestAnimationFrame(tick)
  }

  const stopTicking = () => {
    cancelAnimationFrame(raf)
    raf = 0
  }

  const applyVolume = () => {
    const { volume, muted } = get()
    for (const el of Object.values(elements)) {
      el.volume = volume
      el.muted = muted
    }
  }

  return {
    ...IDLE,
    ...savedVolume(),

    load: (jobId, available, duration) => {
      get().unload()
      const stems = STEM_ORDER.filter((s) => available.includes(s))
      elements = {}
      for (const stem of stems) {
        const el = new Audio()
        el.preload = stem === 'original' ? 'auto' : 'metadata'
        el.src = audioUrl(jobId, stem)
        el.addEventListener('ended', () => {
          if (get().stem !== stem) return
          stopTicking()
          set({ playing: false, time: get().duration })
        })
        el.addEventListener('error', () => {
          if (get().stem === stem) set({ playing: false, error: `Couldn't load the ${STEM_LABEL[stem].toLowerCase()} audio.` })
        })
        elements[stem] = el
      }
      set({ ...IDLE, jobId, stems, stem: stems[0] ?? 'original', duration })
      applyVolume()
    },

    unload: () => {
      stopTicking()
      for (const el of Object.values(elements)) {
        el.pause()
        el.removeAttribute('src')
        el.load() // release the connection
      }
      elements = {}
      set(IDLE)
    },

    play: () => {
      const el = active()
      if (!el || get().playing) return
      if (el.currentTime >= get().duration - 0.05) el.currentTime = 0
      set({ playing: true, error: null })
      el.play().then(
        () => {
          stopTicking()
          raf = requestAnimationFrame(tick)
        },
        (err: unknown) => {
          set({ playing: false, error: err instanceof Error ? err.message : 'Playback failed.' })
        },
      )
    },

    pause: () => {
      const el = active()
      stopTicking()
      el?.pause()
      set({ playing: false, time: el?.currentTime ?? get().time })
    },

    toggle: () => (get().playing ? get().pause() : get().play()),

    seek: (seconds, opts) => {
      const t = Math.max(0, Math.min(get().duration || seconds, seconds))
      const el = active()
      if (el) el.currentTime = t
      set({ time: t })
      if (opts?.play) get().play()
    },

    nudge: (delta) => get().seek(get().time + delta),

    setStem: (stem) => {
      const { stem: current, playing } = get()
      const from = elements[current]
      const to = elements[stem]
      if (stem === current || !to) return
      const t = from?.currentTime ?? get().time
      from?.pause()
      to.currentTime = t
      set({ stem, time: t })
      if (playing) {
        to.play().catch(() => set({ playing: false, error: `Couldn't play the ${STEM_LABEL[stem].toLowerCase()} audio.` }))
      }
    },

    setVolume: (volume) => {
      const v = Math.max(0, Math.min(1, volume))
      set({ volume: v, muted: v === 0 })
      applyVolume()
      saveVolume(v, v === 0)
    },

    toggleMute: () => {
      const { muted, volume } = get()
      const next = !muted
      const v = !next && volume === 0 ? 0.5 : volume // unmuting at 0 would stay silent
      set({ muted: next, volume: v })
      applyVolume()
      saveVolume(v, next)
    },
  }
})

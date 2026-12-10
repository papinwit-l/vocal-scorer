import { useEffect } from 'react'
import { usePlayer } from './playerStore'

/** Space = play/pause, ←/→ = seek 5 s, while the results page is open (scope §8, M5 keys). */
export function usePlayerKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const t = e.target as HTMLElement | null
      const tag = t?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return
      const { toggle, nudge } = usePlayer.getState()
      if (e.code === 'Space') {
        if (tag === 'BUTTON' || tag === 'A') return // let the focused control handle it
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const role = t?.getAttribute('role')
        if (role === 'slider' || role === 'radio') return // they handle arrows themselves
        e.preventDefault()
        nudge(e.key === 'ArrowRight' ? 5 : -5)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

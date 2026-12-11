import { useEffect, useState, type RefObject } from 'react'

/**
 * True once the element has scrolled up out of view, or under the sticky top bar
 * (not while it's still below the fold).
 * Checked on scroll/resize (one read per frame): an IntersectionObserver misses a jump
 * from below the viewport to above it, e.g. clicking a moment far down the page.
 */
export function useScrolledPast(ref: RefObject<HTMLElement | null>): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    let frame = 0
    const check = () => {
      frame = 0
      const el = ref.current
      const top = document.querySelector('header.sticky')?.getBoundingClientRect().bottom ?? 0
      if (el) setPast(el.getBoundingClientRect().bottom < top)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    check()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [ref])
  return past
}

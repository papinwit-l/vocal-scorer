import { useEffect, useRef, useState } from 'react'

const SEGMENTS = 25
const SCALE = [100, 80, 60, 40, 20, 0]

/** LED zone for a segment's top value: red ≤ 40, amber ≤ 72, green above (scope §8). */
function zone(v: number): string {
  return v <= 40 ? 'var(--led-red)' : v <= 72 ? 'var(--led-amber)' : 'var(--led-green)'
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Vertical 25-segment meter. Rises to `value` with a slight overshoot and keeps
 * the peak segment lit. `delay` staggers channels.
 */
export function LedMeter({ value, delay = 0 }: { value: number | null; delay?: number }) {
  const target = value == null ? 0 : Math.round(value / (100 / SEGMENTS))
  const [level, setLevel] = useState(0)
  const [peak, setPeak] = useState(false)
  const from = useRef(0)

  useEffect(() => {
    const start = from.current
    const instant = prefersReducedMotion()
    let raf = 0
    let t0: number | null = null
    const step = (now: number) => {
      t0 ??= now
      const k = instant ? 1 : Math.min(1, Math.max(0, (now - t0 - delay) / 950))
      // ease-out-back: a little past the target, then settle
      const e = k === 1 ? 1 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2
      const lvl = Math.max(0, Math.min(SEGMENTS, Math.round(start + (target - start) * e)))
      setLevel(lvl)
      setPeak(target > 0 && k > 0.35)
      from.current = lvl
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, delay])

  return (
    <div className="flex h-[196px] gap-1.5" aria-hidden>
      <div className="num -my-1 flex w-[18px] flex-col justify-between text-right text-[9px] leading-none text-plate-scale">
        {SCALE.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className="flex w-6 flex-col-reverse gap-0.5">
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <i
            key={i}
            className="led"
            style={{ '--led': zone(((i + 1) * 100) / SEGMENTS) } as React.CSSProperties}
            data-on={i < level ? '' : undefined}
            data-peak={peak && i === target - 1 ? '' : undefined}
          />
        ))}
      </div>
    </div>
  )
}

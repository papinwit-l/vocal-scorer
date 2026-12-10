import { useEffect, useRef, useState } from 'react'

// 16:9 face, 128° sweep (scope §8). Geometry in viewBox units.
const W = 640
const CX = 320
const CY = 290
const R = 232
const A0 = -64
const A1 = 64

const angle = (v: number) => A0 + ((A1 - A0) * Math.max(0, Math.min(100, v))) / 100
const pt = (a: number, r: number): [number, number] => [
  CX + r * Math.sin((a * Math.PI) / 180),
  CY - r * Math.cos((a * Math.PI) / 180),
]
const arc = (a: number, b: number, r: number) => {
  const [x1, y1] = pt(a, r)
  const [x2, y2] = pt(b, r)
  return `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Analog VU master meter. The needle swings to `value` on first show and on changes. */
export function VuMeter({ value }: { value: number }) {
  const [shown, setShown] = useState<number | null>(null) // needle target; null = resting at 0
  const [readout, setReadout] = useState(0)
  const fromRef = useRef(0)

  // Needle: move after first paint so the CSS transition plays.
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(value))
    return () => cancelAnimationFrame(raf)
  }, [value])

  // Readout counts up/down to the value.
  useEffect(() => {
    const from = fromRef.current
    const instant = prefersReducedMotion()
    let raf = 0
    let t0: number | null = null
    const step = (now: number) => {
      t0 ??= now
      const k = instant ? 1 : Math.min(1, (now - t0) / 1200)
      const v = from + (value - from) * (1 - (1 - k) ** 3)
      setReadout(v)
      fromRef.current = v
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])

  const ticks = []
  for (let v = 0; v <= 100; v += 5) {
    const a = angle(v)
    const big = v % 20 === 0
    const [x1, y1] = pt(a, R)
    const [x2, y2] = pt(a, R - (big ? 20 : 10))
    ticks.push(<line key={`t${v}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--vu-ink)" strokeWidth={big ? 2.4 : 1.3} />)
    if (big) {
      const [lx, ly] = pt(a, R + 26)
      ticks.push(
        <text key={`l${v}`} x={lx} y={ly + 6} textAnchor="middle" fontSize={19} fontWeight={700}
          fill={v >= 80 ? 'var(--vu-red)' : 'var(--vu-ink)'} style={{ fontStretch: '125%' }}>
          {v}
        </text>,
      )
    }
  }

  return (
    <div className="vu-face flex flex-col px-[22px] pt-5 pb-3" role="img" aria-label={`Total score ${value.toFixed(1)} out of 100`}>
      <svg viewBox={`0 0 ${W} 300`} className="min-h-0 w-full flex-1" aria-hidden>
        <path d={arc(A0, A1, R)} stroke="var(--vu-ink)" strokeWidth={2.2} fill="none" />
        <path d={arc(angle(80), A1, R + 8)} stroke="var(--vu-red)" strokeWidth={9} fill="none" />
        {ticks}
        <text x={CX} y={CY - 104} textAnchor="middle" fontSize={36} fontWeight={800} fill="var(--vu-ink)"
          style={{ fontStretch: '125%', letterSpacing: '0.2em' }}>VU</text>
        <text x={CX} y={CY - 78} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--vu-ink-2)"
          style={{ fontStretch: '125%', letterSpacing: '0.25em' }}>VOCAL SCORE</text>
        <g
          style={{
            transformOrigin: `${CX}px ${CY}px`,
            transform: `rotate(${angle(shown ?? 0)}deg)`,
            transition: 'transform 1.6s var(--ease-needle)',
          }}
        >
          <line x1={CX} y1={CY + 4} x2={CX} y2={CY - R - 6} stroke="#151515" strokeWidth={2.6} />
        </g>
        <rect x={0} y={CY - 10} width={W} height={40} fill="#0f0d0b" />
        <circle cx={CX} cy={CY - 4} r={13} fill="#0f0d0b" />
      </svg>
      <div className="flex items-baseline justify-between px-2 pt-1">
        <span className="font-wide text-[10px] font-bold tracking-[0.18em] text-vu-ink-2 uppercase">Total score</span>
        <span className="num font-wide text-[40px] leading-none font-extrabold">{readout.toFixed(1)}</span>
      </div>
    </div>
  )
}

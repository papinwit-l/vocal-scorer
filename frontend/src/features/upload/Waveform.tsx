/** Mini waveform from normalised peaks (0–1). Decorative. */
export function Waveform({ peaks, className }: { peaks: number[]; className?: string }) {
  const w = peaks.length * 3
  return (
    <svg aria-hidden viewBox={`0 0 ${w} 36`} preserveAspectRatio="none" className={className}>
      {peaks.map((p, i) => {
        const h = Math.max(2, p * 34)
        return <rect key={i} x={i * 3} y={18 - h / 2} width={2} height={h} rx={1} className="fill-tune/60" />
      })}
    </svg>
  )
}

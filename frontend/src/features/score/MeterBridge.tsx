import { useState } from 'react'
import type { Result } from '../../lib/api'
import { cx } from '../../ui'
import { channels, CONFIDENCE_LABEL, timingAvailable, totalFor, type Channel } from './channels'
import { LedMeter } from './LedMeter'
import { VuMeter } from './VuMeter'

type Props = {
  result: Result
  timingOn: boolean
  onTimingChange: (on: boolean) => void
}

const SCREWS = [
  { pos: 'left-[9px] top-[9px]', angle: '35deg' },
  { pos: 'right-[9px] top-[9px]', angle: '-20deg' },
  { pos: 'left-[9px] bottom-[9px]', angle: '80deg' },
  { pos: 'right-[9px] bottom-[9px]', angle: '10deg' },
]

/** Blue-grey meter plate: VU master on top, six LED channels, display strip (scope §8). */
export function MeterBridge({ result, timingOn, onTimingChange }: Props) {
  const [focus, setFocus] = useState<number | null>(null)
  const chs = channels(result, timingOn)
  const total = totalFor(result, timingOn)
  const canTime = timingAvailable(result)

  return (
    <div className="plate grid gap-[22px] px-[30px] pt-[26px] pb-[22px]">
      {SCREWS.map((s) => (
        <span key={s.pos} aria-hidden className={cx('screw', s.pos)} style={{ '--screw-angle': s.angle } as React.CSSProperties} />
      ))}

      <div className="w-full max-w-[640px] justify-self-center">
        <div className="engrave mb-2.5 text-center">Master</div>
        <VuMeter value={total} />
      </div>

      <div>
        <div className="engrave mb-2.5 flex justify-between gap-4">
          <span>Score breakdown</span>
          <span className="hidden sm:inline">Hover a channel for details</span>
        </div>
        <ul className="grid grid-cols-3 gap-2.5 md:grid-cols-6" onMouseLeave={() => setFocus(null)}>
          {chs.map((c, i) => (
            <ChannelStrip
              key={c.key}
              channel={c}
              index={i}
              timingOn={timingOn}
              canTime={canTime}
              onTimingChange={onTimingChange}
              onFocus={() => setFocus(i)}
            />
          ))}
        </ul>
        <DisplayStrip
          channel={focus == null ? null : chs[focus]}
          total={total}
          timingOn={timingOn}
          confidence={CONFIDENCE_LABEL[result.timing.confidence]}
        />
      </div>
    </div>
  )
}

function ChannelStrip(props: {
  channel: Channel
  index: number
  timingOn: boolean
  canTime: boolean
  onTimingChange: (on: boolean) => void
  onFocus: () => void
}) {
  const { channel: c, index, timingOn, canTime, onTimingChange, onFocus } = props
  const off = c.optional && !timingOn
  const label = c.value == null ? 'not measured' : `${c.value.toFixed(c.value % 1 ? 1 : 0)} out of 100`

  return (
    <li
      tabIndex={0}
      aria-label={`${c.name}: ${off ? 'not counted' : label}`}
      onMouseEnter={onFocus}
      onFocus={onFocus}
      className="well flex flex-col items-center gap-[9px] px-1 py-3 transition-shadow hover:shadow-[inset_0_2px_8px_rgb(0_0_0/0.85),0_0_0_1px_#8d97a8] focus-visible:outline-tune"
    >
      <LedMeter value={off ? null : c.value} delay={index * 90} />
      <div className={cx('num font-wide text-[19px] leading-none font-bold', off && 'text-[#5d6575]')}>
        {off ? 'OFF' : c.value == null ? '—' : c.value.toFixed(c.value % 1 ? 1 : 0)}
      </div>
      <div className="engrave">{c.short}</div>
      {c.optional ? (
        <button
          type="button"
          aria-pressed={timingOn}
          disabled={!canTime}
          title={canTime ? 'Include timing in score' : 'Timing could not be measured on this take'}
          onClick={() => onTimingChange(!timingOn)}
          className="hw-button h-[22px] px-3 disabled:cursor-not-allowed disabled:opacity-40"
          data-lit={timingOn ? '' : undefined}
        >
          In
        </button>
      ) : (
        <div className="num flex h-[22px] items-center text-[10px] text-[#7e8797]">{Math.round(c.weight * 1000) / 10}%</div>
      )}
    </li>
  )
}

function DisplayStrip(props: { channel: Channel | null; total: number; timingOn: boolean; confidence: string }) {
  const { channel: c, total, timingOn, confidence } = props
  return (
    <p aria-live="polite" className="lcd mt-3.5 min-h-11 px-3.5 py-[9px] text-[12.5px] tracking-[0.02em]">
      {c == null ? (
        <>
          <b className="mr-2 font-wide text-[11px] tracking-[0.12em] text-tune uppercase">Master</b>
          <span className="num">
            {total.toFixed(1)} · weighted from {timingOn ? 6 : 5} channels · timing {timingOn ? 'IN (10%)' : 'OFF'} · beat
            confidence {confidence}
          </span>
        </>
      ) : (
        <>
          <b className="mr-2 font-wide text-[11px] tracking-[0.12em] text-tune uppercase">{c.name}</b>
          <span className="num">
            {c.optional
              ? `${timingOn ? '10% of total' : 'not counted'} · beat confidence ${confidence} — `
              : `${Math.round(c.weight * 1000) / 10}% of total — `}
          </span>
          {c.explain}
        </>
      )}
    </p>
  )
}

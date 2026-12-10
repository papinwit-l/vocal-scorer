import type { Result } from '../../lib/api'
import { formatTime } from '../../lib/format'
import { cx } from '../../ui'

type Section = Result['sections'][number]
type Block = { start: number; end: number; section: Section | null }

const SECTION_S = 30 // backend/config.yaml scoring.sections_seconds

/** Blocks covering the whole song; gaps (no singing) become empty blocks. */
function blocks(sections: Section[], duration: number): Block[] {
  const out: Block[] = []
  for (let t = 0; t < duration; t += SECTION_S) {
    const end = Math.min(duration, t + SECTION_S)
    out.push({ start: t, end, section: sections.find((s) => s.start === t) ?? null })
  }
  return out
}

/** Accuracy bands: ≤ 15 c in tune, ≤ 25 c slightly off, above that off. */
function band(cents: number): 'good' | 'ok' | 'off' {
  return cents <= 15 ? 'good' : cents <= 25 ? 'ok' : 'off'
}

const BAND_CLASS = {
  good: 'bg-tune',
  ok: 'bg-tune/50',
  off: 'bg-led-red/75',
}

type Props = {
  sections: Section[]
  duration: number
  onSeek?: (seconds: number) => void
}

/** Song timeline coloured by pitch accuracy per 30 s, with best and worst marked. */
export function SectionStrip({ sections, duration, onSeek }: Props) {
  const list = blocks(sections, duration)
  const sung = sections.filter((s) => s.notes > 0)
  const best = sung.reduce<Section | null>((a, s) => (!a || s.mean_abs_cents < a.mean_abs_cents ? s : a), null)
  const worst = sung.reduce<Section | null>((a, s) => (!a || s.mean_abs_cents > a.mean_abs_cents ? s : a), null)

  return (
    <section aria-labelledby="sections-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="sections-h" className="eyebrow">Accuracy by section</h2>
        {best && worst && (
          <span className="num text-xs text-ink-2">
            Best {formatTime(best.start)}–{formatTime(best.end)} ({Math.round(best.mean_abs_cents)} c avg) · worst{' '}
            {formatTime(worst.start)}–{formatTime(worst.end)} ({Math.round(worst.mean_abs_cents)} c avg)
          </span>
        )}
      </div>
      <ol className="flex gap-0.5">
        {list.map((b) => {
          const s = b.section
          const label = s
            ? `${formatTime(b.start)}–${formatTime(b.end)}: ${Math.round(s.mean_abs_cents)} c average, ${s.notes} notes`
            : `${formatTime(b.start)}–${formatTime(b.end)}: no singing`
          const cls = cx(
            'block h-full w-full rounded-[2px]',
            s ? BAND_CLASS[band(s.mean_abs_cents)] : 'bg-rule/60',
            s === best && 'outline-2 outline-offset-1 outline-tune',
            s === worst && s !== best && 'outline-2 outline-offset-1 outline-led-red',
          )
          return (
            <li key={b.start} style={{ flex: b.end - b.start }} className="h-3">
              {onSeek ? (
                <button type="button" title={label} aria-label={label} onClick={() => onSeek(b.start)} className={cls} />
              ) : (
                <span title={label} aria-label={label} role="img" className={cls} />
              )}
            </li>
          )
        })}
      </ol>
      <div className="num mt-1.5 flex justify-between text-[11px] text-ink-3">
        <span>0:00</span>
        <span className="flex gap-3.5">
          <Key cls="bg-tune" text="≤ 15 c" />
          <Key cls="bg-tune/50" text="≤ 25 c" />
          <Key cls="bg-led-red/75" text="more" />
        </span>
        <span>{formatTime(duration)}</span>
      </div>
    </section>
  )
}

function Key({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i aria-hidden className={cx('inline-block h-2 w-3 rounded-[1px]', cls)} />
      {text}
    </span>
  )
}

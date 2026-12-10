import type { ReactNode } from 'react'
import { cx } from './cx'

export type BadgeTone = 'neutral' | 'ok' | 'warn' | 'off'

const DOT: Record<BadgeTone, string> = {
  neutral: 'bg-ink-3',
  ok: 'bg-ok shadow-[0_0_6px_var(--ok)]',
  warn: 'bg-sharp shadow-[0_0_6px_var(--sharp)]',
  off: 'bg-ink-3 animate-pulse',
}

/** Small engraved status label with an optional lamp dot (GPU badge, mode chip). */
export function Badge({ tone, children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-[3px] border border-rule px-2 py-1',
        'font-wide text-[11px] font-semibold tracking-[0.12em] text-ink-2 uppercase',
        className,
      )}
    >
      {tone && <span aria-hidden className={cx('size-1.5 rounded-full', DOT[tone])} />}
      {children}
    </span>
  )
}

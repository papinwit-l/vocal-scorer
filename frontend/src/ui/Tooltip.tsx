import { cloneElement, useId, type ReactElement, type ReactNode } from 'react'
import { cx } from './cx'

type Props = {
  content: ReactNode
  /** Which edge of the trigger the bubble lines up with. Use "end" near a right edge. */
  align?: 'start' | 'center' | 'end'
  children: ReactElement<{ 'aria-describedby'?: string }>
}

const ALIGN = {
  start: 'left-0',
  center: 'left-1/2 -translate-x-1/2',
  end: 'right-0',
}

/**
 * Small bubble above a control, shown on hover and on keyboard focus.
 * The text is linked with aria-describedby, so screen readers read it too.
 */
export function Tooltip({ content, align = 'center', children }: Props) {
  const id = useId()
  return (
    <span className="group/tip relative inline-flex">
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        role="tooltip"
        id={id}
        className={cx(
          'pointer-events-none absolute bottom-full z-30 mb-2 w-max max-w-[240px] rounded-ctl px-2.5 py-1.5',
          'bg-[#0b0a09] text-left text-xs leading-snug font-normal tracking-normal normal-case text-[#ece8df]',
          'shadow-[0_6px_18px_rgb(0_0_0/0.45)] ring-1 ring-white/10',
          'invisible opacity-0 transition-opacity duration-150',
          'group-hover/tip:visible group-hover/tip:opacity-100 group-hover/tip:delay-300',
          // keyboard focus only: a mouse click shouldn't leave the tooltip up
          'group-has-[:focus-visible]/tip:visible group-has-[:focus-visible]/tip:opacity-100',
          ALIGN[align],
        )}
      >
        {content}
      </span>
    </span>
  )
}

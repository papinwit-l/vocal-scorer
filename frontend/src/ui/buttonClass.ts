import { cx } from './cx'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost'
export type ButtonSize = 'sm' | 'md'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-tune text-[#1a1406] border-tune hover:brightness-105',
  secondary: 'bg-panel text-ink border-rule hover:bg-panel-hi shadow-[0_1px_0_rgb(60_45_25/0.08)]',
  ghost: 'bg-transparent text-ink border-rule hover:bg-panel-hi',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4.5 py-2.5 text-sm',
}

/** Button look, also for other elements such as a router <Link>. */
export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', className?: string) {
  return cx(
    'inline-flex items-center gap-2 rounded-ctl border font-semibold whitespace-nowrap transition',
    'disabled:cursor-not-allowed disabled:opacity-40',
    VARIANTS[variant],
    SIZES[size],
    className,
  )
}

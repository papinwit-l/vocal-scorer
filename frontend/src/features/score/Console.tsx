import type { ReactNode } from 'react'

/** Dark console desk with wood cheeks. Everything inside uses the dark tokens. */
export function Console({ children }: { children: ReactNode }) {
  return (
    <div data-surface="dark" className="console">
      <div aria-hidden className="wood" />
      <div className="min-w-0 bg-desk">{children}</div>
      <div aria-hidden className="wood" />
    </div>
  )
}

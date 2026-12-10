import { NavLink, Outlet } from 'react-router'
import { useHealth } from './lib/queries'
import { shortGpuName } from './lib/format'
import { Badge, cx } from './ui'

const NAV = [
  { to: '/', label: 'Score a take', end: true },
  { to: '/takes/latest', label: 'Last result', end: false },
  { to: '/backings', label: 'Backing tracks', end: false },
]

/** App shell: dark top bar (the "ceiling"), wood trim, then the room. */
export default function App() {
  return (
    <>
      <TopBar />
      <BackendBanner />
      <main className="mx-auto max-w-[1240px] px-4 pt-10 pb-30 sm:px-8">
        <Outlet />
      </main>
    </>
  )
}

function TopBar() {
  return (
    <header data-surface="dark" className="sticky top-0 z-20 bg-bg-deep">
      <div className="flex h-15 items-center gap-8 px-4 sm:px-8">
        <NavLink to="/" className="flex items-center gap-2.5 font-wide text-sm font-extrabold tracking-[0.18em] uppercase">
          <span aria-hidden className="size-[9px] rounded-full bg-tune shadow-[0_0_10px_var(--tune),0_0_2px_var(--tune)]" />
          Vocal Scorer
        </NavLink>
        <nav aria-label="Main" className="flex gap-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'rounded-ctl px-3.5 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-panel text-ink' : 'text-ink-2 hover:text-ink',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex-1" />
        <DeviceBadge />
      </div>
      <div aria-hidden className="wood-trim h-[5px]" />
    </header>
  )
}

function DeviceBadge() {
  const health = useHealth()

  if (health.isPending) return <Badge tone="off">Connecting</Badge>
  if (health.isError) return <Badge tone="warn">Backend offline</Badge>

  const { device, gpu_name } = health.data
  return device === 'gpu' ? (
    <Badge tone="ok" className="num">GPU · {gpu_name ? shortGpuName(gpu_name) : 'CUDA'}</Badge>
  ) : (
    <Badge tone="warn">CPU · Fast only</Badge>
  )
}

/** Shown under the top bar while the backend can't be reached. Retries every 3 s. */
function BackendBanner() {
  const health = useHealth()
  if (!health.isError) return null

  return (
    <div role="status" aria-live="polite" className="border-b border-rule bg-panel">
      <p className="mx-auto max-w-[1240px] px-4 py-3 text-sm text-ink-2 sm:px-8">
        <span className="font-semibold text-sharp">Backend not running.</span> Start it with{' '}
        <code className="text-ink">dev.bat</code> from the project folder. Retrying every few seconds.{' '}
        <span className="text-ink-3">({health.error.message})</span>
      </p>
    </div>
  )
}

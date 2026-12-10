import { useEffect, useState } from 'react'
import { getHealth, type Health } from './lib/api'

type State =
  | { kind: 'checking' }
  | { kind: 'offline'; message: string }
  | { kind: 'ready'; health: Health }

const RETRY_MS = 3000

export default function App() {
  const [state, setState] = useState<State>({ kind: 'checking' })

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined

    const check = async () => {
      try {
        const health = await getHealth(controller.signal)
        setState({ kind: 'ready', health })
      } catch (err) {
        if (controller.signal.aborted) return
        setState({
          kind: 'offline',
          message: err instanceof Error ? err.message : 'Unknown error',
        })
        timer = window.setTimeout(check, RETRY_MS)
      }
    }

    check()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-10 px-6 py-16">
      <h1 className="font-wide text-4xl font-semibold tracking-tight">Vocal Scorer</h1>
      <StatusPanel state={state} />
    </main>
  )
}

function StatusPanel({ state }: { state: State }) {
  if (state.kind === 'checking') {
    return <Lamp tone="off" title="Connecting to the backend" />
  }

  if (state.kind === 'offline') {
    return (
      <div className="flex flex-col gap-4">
        <Lamp tone="sharp" title="Backend not running" />
        <p className="text-ink-2 max-w-prose">
          Start it with <code className="text-ink">dev.bat</code> from the project folder. Retrying every few
          seconds. <span className="text-ink-2/70">({state.message})</span>
        </p>
      </div>
    )
  }

  const { health } = state
  const gpu = health.device === 'gpu'

  return (
    <div className="flex flex-col gap-6">
      <Lamp tone={gpu ? 'lamp' : 'flat'} title={gpu ? 'GPU ready' : 'CPU mode'} />
      <dl className="bg-panel border-rule grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 rounded-md border px-5 py-4 text-sm">
        <dt className="text-ink-2">Graphics card</dt>
        <dd>{health.gpu_name ?? 'None detected'}</dd>
        <dt className="text-ink-2">Python</dt>
        <dd className="tabular-nums">{health.python}</dd>
        <dt className="text-ink-2">Backend version</dt>
        <dd className="tabular-nums">{health.version}</dd>
      </dl>
      {!gpu && (
        <p className="text-ink-2 max-w-prose">
          Only Fast mode is available without a CUDA GPU. Run{' '}
          <code className="text-ink">python scripts/check-gpu.py</code> to see what is missing.
        </p>
      )}
    </div>
  )
}

const LAMP_COLORS = {
  off: 'bg-rule',
  lamp: 'bg-tune shadow-[0_0_18px_4px] shadow-tune/50',
  flat: 'bg-flat shadow-[0_0_14px_2px] shadow-flat/40',
  sharp: 'bg-sharp shadow-[0_0_14px_2px] shadow-sharp/40',
} as const

function Lamp({ tone, title }: { tone: keyof typeof LAMP_COLORS; title: string }) {
  return (
    <div className="flex items-center gap-4" role="status" aria-live="polite">
      <span aria-hidden className={`size-4 rounded-full ${LAMP_COLORS[tone]}`} />
      <span className="font-wide text-xl font-medium">{title}</span>
    </div>
  )
}

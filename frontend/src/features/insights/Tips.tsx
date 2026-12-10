import type { Result } from '../../lib/api'

/** Coaching: what went well / what to work on (from backend pipeline/tips.py). */
export function Tips({ tips }: { tips: Result['tips'] }) {
  return (
    <section aria-labelledby="tips-h">
      <h2 id="tips-h" className="eyebrow mb-3.5">Coaching</h2>
      <TipGroup title="What went well" dot="bg-tune" items={tips.strengths} empty="Keep going: strengths show up as your takes improve." />
      <TipGroup title="What to work on" dot="bg-sharp" items={tips.improve} empty="Nothing major. Try a harder song." />
    </section>
  )
}

function TipGroup({ title, dot, items, empty }: { title: string; dot: string; items: string[]; empty: string }) {
  return (
    <div className="mb-6.5">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
        <span aria-hidden className={`size-2 rounded-full ${dot}`} />
        {title}
      </h3>
      <ul>
        {(items.length ? items : [empty]).map((t) => (
          <li key={t} className="border-t border-rule py-2 text-sm text-ink-2">
            {t}
          </li>
        ))}
      </ul>
    </div>
  )
}

import { Link } from 'react-router'
import { buttonClass } from '../ui'

export default function NotFoundPage() {
  return (
    <section className="flex flex-col items-start gap-4">
      <h1>Nothing here</h1>
      <p className="text-ink-2">That page doesn't exist.</p>
      <Link to="/" className={buttonClass()}>Go to Score a take</Link>
    </section>
  )
}

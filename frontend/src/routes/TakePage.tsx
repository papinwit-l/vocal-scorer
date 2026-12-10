import { useParams } from 'react-router'

/** Processing or results for one take, depending on job status. "latest" = most recent take. */
export default function TakePage() {
  const { id } = useParams()
  return (
    <section>
      <p className="eyebrow mb-2">Take</p>
      <h1 className="num">{id === 'latest' ? 'Last result' : id}</h1>
    </section>
  )
}

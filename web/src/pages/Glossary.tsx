import { byTerm, inOrder } from "../order"
import type { SiteData } from "../types"

/** The words the painter explains, in alphabetical order. */
export function Glossary({ site }: { site: SiteData }) {
  const entries = inOrder(site.glossary, byTerm)
  return (
    <div className="glossary">
      <h1>Sözlük</h1>
      {entries.length === 0 && <p className="muted">Henüz bir sözcük yok.</p>}
      <dl>
        {entries.map((e, i) => (
          <div key={i} className="glossary-entry">
            <dt>{e.term}</dt>
            <dd>{e.description}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

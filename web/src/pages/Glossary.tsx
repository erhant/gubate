import type { SiteData } from "../types"

/** The words the painter explains, in the order she put them. */
export function Glossary({ site }: { site: SiteData }) {
  const entries = site.glossary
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

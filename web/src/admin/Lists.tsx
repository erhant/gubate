import { useState } from "react"
import { byYear, order } from "../order"
import type { SiteData } from "../types"

type Update = (change: (draft: SiteData) => void) => void
type Props = {
  site: SiteData
  /** the document as it was last saved: rows that are not in it are marked as not saved yet */
  saved: SiteData
  update: Update
}

let serial = 0
const fresh = () => `row-${++serial}`

/**
 * A name for every row that stays with it while the list is put in order. The rows themselves carry
 * none, and without one a row that moves would leave the box being typed in behind.
 */
function useRowKeys(length: number) {
  const [keys, setKeys] = useState(() => Array.from({ length }, fresh))
  // the list changed size elsewhere (saving drops empty rows): start again
  if (keys.length !== length) {
    const next = Array.from({ length }, fresh)
    setKeys(next)
    return [next, setKeys] as const
  }
  return [keys, setKeys] as const
}

const NOT_SAVED = "Kırmızı çizgili satırlar henüz kaydedilmedi."

/** "Sergiler ve çalışmalar": kept in order of year. A row takes its place when its year box is left. */
export function TimelineEditor({ site, saved, update }: Props) {
  const rows = site.about.timeline
  const [keys, setKeys] = useRowKeys(rows.length)
  const known = new Set(saved.about.timeline.map((t) => `${t.year}\n${t.text}`))
  const isNew = rows.map((t) => !known.has(`${t.year}\n${t.text}`))

  const sort = () => {
    const places = order(rows, byYear)
    if (places.every((from, to) => from === to)) return
    update((d) => (d.about.timeline = places.map((i) => d.about.timeline[i]!)))
    setKeys(places.map((i) => keys[i]!))
  }

  return (
    <div className="panel form">
      <h2>Sergiler ve çalışmalar</h2>
      <p className="muted small">
        Satırlar yıla göre kendiliğinden sıralanır: yılı yazıp kutudan çıkınca satır yerine gider.
        {isNew.some(Boolean) && ` ${NOT_SAVED}`}
      </p>
      <ul className="rows">
        {rows.map((t, i) => (
          <li key={keys[i]} className={isNew[i] ? "row timeline-row unsaved" : "row timeline-row"}>
            <label className="visually-hidden" htmlFor={`tl-year-${keys[i]}`}>
              Yıl
            </label>
            <input
              id={`tl-year-${keys[i]}`}
              className="year-input"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              placeholder="Yıl"
              value={t.year}
              // digits only: anything else that is typed or pasted is dropped
              onChange={(e) => {
                const year = e.target.value.replace(/\D/g, "").slice(0, 4)
                update((d) => (d.about.timeline[i]!.year = year))
              }}
              onBlur={sort}
            />
            <label className="visually-hidden" htmlFor={`tl-text-${keys[i]}`}>
              Açıklama
            </label>
            <input
              id={`tl-text-${keys[i]}`}
              className="row-input"
              placeholder="Sergi ya da çalışma"
              value={t.text}
              onChange={(e) => update((d) => (d.about.timeline[i]!.text = e.target.value))}
            />
            <button
              type="button"
              className="icon"
              aria-label="Satırı sil"
              onClick={() => {
                update((d) => d.about.timeline.splice(i, 1))
                setKeys(keys.filter((_, k) => k !== i))
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="button paper"
        onClick={() => {
          // without a year it waits at the end of the list, next to this button
          update((d) => d.about.timeline.push({ year: "", text: "" }))
          setKeys([...keys, fresh()])
        }}
      >
        + Satır ekle
      </button>
    </div>
  )
}

/** "Sözlük": words and what they mean, in the order she gives them with the arrows. */
export function GlossaryEditor({ site, saved, update }: Props) {
  const rows = site.glossary
  const [keys, setKeys] = useRowKeys(rows.length)
  const known = new Set(saved.glossary.map((e) => `${e.term}\n${e.description}`))
  const isNew = rows.map((e) => !known.has(`${e.term}\n${e.description}`))

  const move = (from: number, to: number) => {
    const places = rows.map((_, i) => i)
    places.splice(to, 0, ...places.splice(from, 1))
    update((d) => (d.glossary = places.map((i) => d.glossary[i]!)))
    setKeys(places.map((i) => keys[i]!))
  }

  return (
    <section className="stack">
      <p className="muted">
        Buraya yazdığınız sözcükler sitede “Sözlük” sayfasında, buradaki sırayla görünür. Sırayı oklarla
        değiştirebilirsiniz. Hiç sözcük yokken sayfa menüde yer almaz.
        {isNew.some(Boolean) && ` ${NOT_SAVED}`}
      </p>
      <ul className="rows">
        {rows.map((e, i) => {
          const name = e.term.trim() || "Sözcüğü"
          return (
            <li key={keys[i]} className={isNew[i] ? "row glossary-row unsaved" : "row glossary-row"}>
              <div className="glossary-row-head">
                <label className="visually-hidden" htmlFor={`gl-term-${keys[i]}`}>
                  Sözcük
                </label>
                <input
                  id={`gl-term-${keys[i]}`}
                  className="row-input"
                  maxLength={80}
                  placeholder="Sözcük"
                  value={e.term}
                  onChange={(ev) => update((d) => (d.glossary[i]!.term = ev.target.value))}
                />
                <button
                  type="button"
                  className="icon"
                  aria-label={`${name} yukarı taşı`}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={`${name} aşağı taşı`}
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={`${name} sil`}
                  onClick={() => {
                    update((d) => d.glossary.splice(i, 1))
                    setKeys(keys.filter((_, k) => k !== i))
                  }}
                >
                  ×
                </button>
              </div>
              <label className="visually-hidden" htmlFor={`gl-text-${keys[i]}`}>
                Açıklama
              </label>
              <textarea
                id={`gl-text-${keys[i]}`}
                rows={3}
                maxLength={2000}
                placeholder="Açıklama"
                value={e.description}
                onChange={(ev) => update((d) => (d.glossary[i]!.description = ev.target.value))}
              />
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        className="button paper"
        onClick={() => {
          update((d) => d.glossary.push({ term: "", description: "" }))
          setKeys([...keys, fresh()])
        }}
      >
        + Sözcük ekle
      </button>
    </section>
  )
}

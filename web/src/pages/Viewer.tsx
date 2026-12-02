import { useEffect } from "react"
import { setInk } from "../ink/InkBackground"
import { go, href } from "../router"
import type { Painting, SiteData } from "../types"
import { details, SeriesLine, SoldBadge, srcSet } from "./shared"
import { sorted } from "./sort"

/** The painting may be 78% of the window tall; this is the width that goes with that height. */
const widthAtFullHeight = (p: Painting) => `${(78 * p.aspect).toFixed(1)}vh`
/** Roughly how wide the painting is drawn, for the browser to choose a file by. */
const sizes = (p: Painting) => `min(100vw, ${widthAtFullHeight(p)})`

/** Fetches a painting in the size this screen needs, so that turning to it shows it at once. */
function preload(p: Painting) {
  const img = new Image()
  img.sizes = sizes(p)
  img.srcset = srcSet(p)
}

/**
 * One painting. Opened from a series (`seriesId`), "Önceki" and "Sonraki" go through that series
 * in its own order and the way back leads to it; otherwise they go through the whole gallery.
 */
export function Viewer({ site, id, seriesId }: { site: SiteData; id: string; seriesId?: string }) {
  const byId = new Map(site.paintings.map((p) => [p.id, p]))
  // a series that does not exist, or does not hold this painting, is ignored
  const series = site.series.find((s) => s.id === seriesId && s.paintingIds.includes(id))
  // in the order the visitor chose in the gallery, so the next painting here is the next one there
  const list = sorted(
    series ? series.paintingIds.map((pid) => byId.get(pid)).filter((p): p is Painting => !!p) : site.paintings
  )
  const index = list.findIndex((p) => p.id === id)
  const painting = list[index]
  const count = list.length
  const prev = list[(index + count - 1) % count]
  const next = list[(index + 1) % count]
  /** the address of a painting within what is being browsed, or of the list itself */
  const to = (p?: Painting): string[] =>
    series ? ["seri", series.id, ...(p ? [p.id] : [])] : ["galeri", ...(p ? [p.id] : [])]
  const back = to().join("/")

  useEffect(() => {
    if (painting) setInk(painting.palette)
  }, [painting])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && prev) go(...to(prev))
      if (e.key === "ArrowRight" && next) go(...to(next))
      if (e.key === "Escape") go(...to())
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // `back` stands for the series (or the gallery) that `to` leads through
  }, [prev, next, back])

  if (!painting) {
    return (
      <div className="stack">
        <p className="muted">Bu resim bulunamadı.</p>
        <a className="button" href={href("galeri")}>
          Galeriye dön
        </a>
      </div>
    )
  }

  return (
    <div className="viewer">
      <div className="viewer-bar">
        <a className="button paper" href={href(...to())}>
          {series ? "Seriye dön" : "Galeriye dön"}
        </a>
        <div className="actions">
          {prev && count > 1 && (
            <a className="button paper" href={href(...to(prev))}>
              Önceki
            </a>
          )}
          {next && count > 1 && (
            <a className="button paper" href={href(...to(next))}>
              Sonraki
            </a>
          )}
        </div>
      </div>
      {/* the key restarts the fade for every painting */}
      <img
        key={painting.id}
        className="viewer-image fade"
        src={painting.images.large}
        srcSet={srcSet(painting)}
        sizes={sizes(painting)}
        alt={painting.title}
        // the small picture is usually in the cache from the gallery, and fills the frame until the sharp one arrives
        style={{
          // set here and not left to the file's own size, so a painting looks the same whichever file is chosen
          width: `min(100%, ${widthAtFullHeight(painting)})`,
          aspectRatio: painting.aspect,
          background: `center / cover url("${painting.images.small}")`,
        }}
        // once it is on screen, the neighbours are fetched for "Önceki" and "Sonraki"
        onLoad={() => {
          if (count > 1 && next) preload(next)
          if (count > 2 && prev) preload(prev)
        }}
      />
      <div className="plate">
        <h1>{painting.title}</h1>
        <p className="muted">{details(painting)}</p>
        <SeriesLine painting={painting} site={site} position />
        <SoldBadge painting={painting} site={site} />
      </div>
    </div>
  )
}

import { href } from "../router"
import type { Painting, SiteData } from "../types"

/** "Suluboya · 34 × 45 cm · 2021", skipping whatever has not been filled in. */
export function details(p: Painting): string {
  const size = p.widthCm && p.heightCm ? `${p.widthCm} × ${p.heightCm} cm` : ""
  return [p.technique, size, p.year ? String(p.year) : ""].filter(Boolean).join(" · ")
}

/** Longer side of the three stored sizes, in pixels. The same numbers as in the admin panel's imageTools. */
const LONG_SIDE = { small: 640, medium: 1400, large: 2600 } as const

/**
 * The three sizes of a painting for the browser to choose from, so a phone does not download
 * the picture meant for a large screen. Each entry needs the picture's width, which is the
 * longer side for a wide painting and less than that for a tall one. `upTo` leaves the largest
 * size out, for places where a painting is never shown big.
 */
export function srcSet(p: Painting, upTo: "medium" | "large" = "large"): string {
  return (upTo === "large" ? (["small", "medium", "large"] as const) : (["small", "medium"] as const))
    .map((size) => `${p.images[size]} ${Math.round(LONG_SIDE[size] * Math.min(1, p.aspect))}w`)
    .join(", ")
}

/**
 * The series a painting belongs to, as a link to that series. With `position` it also says
 * which one of the series it is ("Kuşlar serisi · 2 / 5"). Nothing for a painting in no series.
 */
export function SeriesLine({ painting, site, position }: { painting: Painting; site: SiteData; position?: boolean }) {
  const series = site.series.find((s) => s.paintingIds.includes(painting.id))
  if (!series) return null
  return (
    <a className="series-line" href={href("seri", series.id)}>
      {series.name} serisi
      {position && ` · ${series.paintingIds.indexOf(painting.id) + 1} / ${series.paintingIds.length}`}
    </a>
  )
}

/** The mark on a sold painting. Its wording comes from the admin panel. */
export function SoldBadge({ painting, site }: { painting: Painting; site: SiteData }) {
  return painting.sold ? <span className="badge">{site.soldLabel || "Yeni Evinde"}</span> : null
}

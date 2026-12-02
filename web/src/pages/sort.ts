import type { Painting } from "../types"

/** The orders a visitor can put the paintings in. "own" is the order the painter gave them. */
export type Sort = "own" | "title" | "size" | "year"

/** what the visitor can choose; choosing the same one again goes back to the painter's order */
export const SORTS: { value: Exclude<Sort, "own">; label: string }[] = [
  { value: "title", label: "İsme göre sırala" },
  { value: "size", label: "Boyuta göre sırala" },
  { value: "year", label: "Tarihe göre sırala" },
]

// Kept while the page is open, so the gallery is in the same order after looking at one painting and
// coming back, and "Önceki" and "Sonraki" on a painting follow the order it was opened from.
let chosen: Sort = "own"
export const currentSort = () => chosen
export const chooseSort = (sort: Sort) => {
  chosen = sort
}

/** larger first; a painting without the value goes to the end */
const descending = (a: number | null, b: number | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a)

/** the surface of the painting; unknown when either side is */
const area = (p: Painting) => (p.widthCm === null || p.heightCm === null ? null : p.widthCm * p.heightCm)

/**
 * The paintings in the chosen order: names from A to Z, the largest first, the newest first.
 * Paintings that compare equal keep the painter's order.
 */
export function sorted(paintings: Painting[], sort: Sort = chosen): Painting[] {
  if (sort === "own") return paintings
  const list = [...paintings]
  if (sort === "title") list.sort((a, b) => a.title.localeCompare(b.title, "tr", { numeric: true }))
  if (sort === "size") list.sort((a, b) => descending(area(a), area(b)))
  if (sort === "year") list.sort((a, b) => descending(a.year, b.year))
  return list
}

import type { GlossaryEntry, TimelineEntry } from "./types"

// The orders two lists are kept in. The server puts them in the same order when it saves; the site
// and the panel sort again so that a list is in order the moment it is edited or read.

const yearOf = (t: TimelineEntry) => {
  const digits = t.year.replace(/\D/g, "")
  return digits ? Number(digits) : Infinity
}
/** oldest first; rows without a year come last */
export const byYear = (a: TimelineEntry, b: TimelineEntry) => {
  const x = yearOf(a)
  const y = yearOf(b)
  return x === y ? 0 : x < y ? -1 : 1
}

/** alphabetical by Turkish rules; rows without a word come last */
export const byTerm = (a: GlossaryEntry, b: GlossaryEntry) => {
  const x = a.term.trim()
  const y = b.term.trim()
  if (!x || !y) return x ? -1 : y ? 1 : 0
  return x.localeCompare(y, "tr")
}

/** Where each item goes when the list is put in order: the old positions, in their new order. Equal items stay as they were. */
export function order<T>(list: T[], compare: (a: T, b: T) => number): number[] {
  return list.map((_, i) => i).sort((a, b) => compare(list[a]!, list[b]!) || a - b)
}

/** A copy of the list in order. */
export const inOrder = <T>(list: T[], compare: (a: T, b: T) => number): T[] => order(list, compare).map((i) => list[i]!)

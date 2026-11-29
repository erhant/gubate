import type { Exhibition } from "./types"

/** Today's date in Istanbul as "YYYY-MM-DD", whatever the visitor's own time zone is. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date())

/**
 * Whether the exhibition is announced on the home page: it needs a name and an opening day,
 * and it stays until its last day (or its opening day, for a one-day event) has passed.
 */
export function announced(e: Exhibition | undefined, on = today()): boolean {
  return !!e && e.name.trim() !== "" && e.start !== "" && on <= (e.end || e.start)
}

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("tr-TR", { ...options, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`))

/** "16 Aralık 2026 – 16 Ocak 2027", "3 – 20 Mart 2027" within one month, or a single day. */
export function dates(e: Exhibition): string {
  const full = { day: "numeric", month: "long", year: "numeric" } as const
  if (!e.end || e.end <= e.start) return format(e.start, full)
  const sameYear = e.start.slice(0, 4) === e.end.slice(0, 4)
  const sameMonth = sameYear && e.start.slice(5, 7) === e.end.slice(5, 7)
  const from = sameMonth
    ? format(e.start, { day: "numeric" })
    : format(e.start, sameYear ? { day: "numeric", month: "long" } : full)
  return `${from} – ${format(e.end, full)}`
}

/** "16 Aralık Çarşamba, saat 12:00", for the days up to and including the opening. Empty afterwards. */
export function opening(e: Exhibition, on = today()): string {
  if (on > e.start) return ""
  const day = format(e.start, { day: "numeric", month: "long", weekday: "long" })
  return e.time ? `${day}, saat ${e.time}` : day
}

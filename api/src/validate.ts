import { seed } from "./seed.js"
import type { Exhibition, GlossaryEntry, Painting, Series, SiteData, TimelineEntry } from "./types.js"

const HEX = /^#[0-9a-fA-F]{6}$/
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "")
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null
const url = (v: unknown): string => {
  const s = str(v, 600)
  return s.startsWith("/") || s.startsWith("https://") ? s : ""
}

/**
 * A painting without a name has an empty title. New uploads used to be named "Adsız", which then had
 * to be deleted by hand for every painting, so that old placeholder is read as "no name" as well.
 */
const title = (v: unknown): string => {
  const t = str(v, 120)
  return t.trim() === "Adsız" ? "" : t
}

function painting(v: any): Painting | null {
  if (!v || typeof v !== "object" || !ID.test(v.id)) return null
  const pal = Array.isArray(v.palette) ? v.palette : []
  const images = v.images ?? {}
  const p: Painting = {
    id: v.id,
    title: title(v.title),
    technique: str(v.technique, 120),
    widthCm: num(v.widthCm, 1, 1000),
    heightCm: num(v.heightCm, 1, 1000),
    year: num(v.year, 1900, 2200),
    sold: v.sold === true,
    price: num(v.price, 0, 1_000_000_000),
    hidden: v.hidden === true,
    palette: [0, 1, 2].map((i) => (HEX.test(pal[i]) ? pal[i].toLowerCase() : "#f4f2ec")) as Painting["palette"],
    aspect: num(v.aspect, 0.1, 10) ?? 1,
    images: { small: url(images.small), medium: url(images.medium), large: url(images.large) },
  }
  return p.images.small && p.images.medium && p.images.large ? p : null
}

/**
 * Builds the series list from a document of any vintage.
 *
 * Older documents also had "groups": a single-choice label stored on the painting as groupId.
 * Groups and series are now one thing, so each old group becomes a series holding its paintings
 * in gallery order. A painting ends up in at most one series: the first one that lists it wins.
 */
export function seriesOf(v: any, paintingIds: Set<string>): Series[] {
  const series: Series[] = (Array.isArray(v?.series) ? v.series : [])
    .slice(0, 100)
    .filter((s: any) => s && ID.test(s.id))
    .map((s: any) => ({
      id: s.id as string,
      name: str(s.name, 80),
      paintingIds: (Array.isArray(s.paintingIds) ? s.paintingIds : []).filter((id: unknown) => typeof id === "string"),
    }))
  for (const g of Array.isArray(v?.groups) ? v.groups : []) {
    if (!g || !ID.test(g.id)) continue
    let target = series.find((s) => s.id === g.id)
    if (!target) {
      target = { id: g.id, name: str(g.name, 80), paintingIds: [] }
      series.push(target)
    }
    for (const p of Array.isArray(v?.paintings) ? v.paintings : []) {
      if (p?.groupId === g.id && typeof p.id === "string") target.paintingIds.push(p.id)
    }
  }
  const taken = new Set<string>()
  for (const s of series) {
    s.paintingIds = s.paintingIds.filter((id) => paintingIds.has(id) && !taken.has(id) && !!taken.add(id))
  }
  return series
}

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const matching = (v: unknown, pattern: RegExp): string => (typeof v === "string" && pattern.test(v) ? v : "")

function exhibition(v: any): Exhibition {
  return {
    name: str(v?.name, 80),
    start: matching(v?.start, DATE),
    end: matching(v?.end, DATE),
    time: matching(v?.time, TIME),
    place: str(v?.place, 200),
    note: str(v?.note, 400),
  }
}

/** A sold painting always carries some label, so an empty one falls back to the one in the seed. */
const soldLabel = (v: unknown): string => str(v, 40).trim() || seed.soldLabel
/** A document from before this text could be edited gets the one in the seed. Emptied on purpose, it stays empty. */
const homeText = (v: unknown): string => (typeof v === "string" ? str(v, 600).trim() : seed.homeText)

/** Exhibitions and works in order of year, oldest first. Rows without a year come last, in the order they were in. */
function timelineOf(v: unknown): TimelineEntry[] {
  const year = (t: TimelineEntry) => (t.year ? Number(t.year) : Infinity)
  return (Array.isArray(v) ? v : [])
    .slice(0, 200)
    .map((t: any) => ({ year: str(t?.year, 40).replace(/\D/g, "").slice(0, 4), text: str(t?.text, 400) }))
    .filter((t: TimelineEntry) => t.text.trim())
    .sort((a, b) => year(a) - year(b))
}

/** The words of the glossary, in the order the painter put them. */
function glossaryOf(v: unknown): GlossaryEntry[] {
  return (Array.isArray(v) ? v : [])
    .slice(0, 300)
    .map((e: any) => ({ term: str(e?.term, 80).trim(), description: str(e?.description, 2000).trim() }))
    .filter((e: GlossaryEntry) => e.term)
}

/** Brings a document read from storage to the current shape without otherwise changing it. */
export function upgradeStored(stored: any): SiteData {
  const { groups: _groups, ...rest } = stored
  const paintings = (Array.isArray(stored.paintings) ? stored.paintings : []).map(
    // no stored painting carries its price (see sealed.ts); one from before prices existed has no such field
    ({ groupId: _groupId, ...p }: any) => ({ ...p, title: title(p.title), price: num(p.price, 0, 1_000_000_000) })
  )
  return {
    ...rest,
    paintings,
    series: seriesOf(stored, new Set(paintings.map((p: any) => p.id))),
    // a document saved before exhibitions existed gets the one in the seed; once saved, the stored one counts
    exhibition: stored.exhibition ? exhibition(stored.exhibition) : seed.exhibition,
    homeText: homeText(stored.homeText),
    soldLabel: soldLabel(stored.soldLabel),
    // a document saved before the glossary existed simply has no words yet
    glossary: glossaryOf(stored.glossary),
    rev: Number.isSafeInteger(stored.rev) && stored.rev > 0 ? stored.rev : 0,
  }
}

/** Coerces untrusted input into a valid SiteData, or returns null if it is not even close. */
export function sanitizeSite(input: unknown): SiteData | null {
  const v = input as any
  if (!v || typeof v !== "object" || !Array.isArray(v.paintings)) return null
  const seen = new Set<string>()
  const paintings = (v.paintings as unknown[])
    .slice(0, 500)
    .map(painting)
    .filter((p): p is Painting => !!p && !seen.has(p.id) && !!seen.add(p.id))
  const series = seriesOf(v, seen)
  const about = v.about ?? {}
  const contact = v.contact ?? {}
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    // the server numbers the saves itself; whatever the browser sent is ignored
    rev: 0,
    paintings,
    series,
    featured: (Array.isArray(v.featured) ? v.featured : [])
      .filter((id: unknown) => typeof id === "string" && seen.has(id))
      .slice(0, 12),
    exhibition: exhibition(v.exhibition),
    homeText: homeText(v.homeText),
    soldLabel: soldLabel(v.soldLabel),
    about: {
      lead: str(about.lead, 400),
      paragraphs: (Array.isArray(about.paragraphs) ? about.paragraphs : [])
        .slice(0, 20)
        .map((p: unknown) => str(p, 3000))
        .filter(Boolean),
      timeline: timelineOf(about.timeline),
    },
    glossary: glossaryOf(v.glossary),
    contact: {
      email: str(contact.email, 200),
      phone: str(contact.phone, 40),
      instagram: str(contact.instagram, 100),
      whatsapp: str(contact.whatsapp, 20).replace(/\D/g, ""),
    },
  }
}

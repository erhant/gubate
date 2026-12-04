// Shared data model. web/src/types.ts is a copy of this file: keep the two in sync.

/** "#rrggbb" */
export type Hex = string

export interface Painting {
  id: string
  title: string
  technique: string
  widthCm: number | null
  heightCm: number | null
  year: number | null
  sold: boolean
  /** in Turkish lira, or null when none is noted. For the admin panel only: never sent to visitors. */
  price: number | null
  /** hidden paintings are only visible in the admin panel */
  hidden: boolean
  /** [ground, accent 1, accent 2]: drives the ink-wash background */
  palette: [Hex, Hex, Hex]
  /** width / height of the image */
  aspect: number
  images: { small: string; medium: string; large: string }
}

export interface Series {
  id: string
  name: string
  /** member painting ids, in the series' own order; a painting is in at most one series */
  paintingIds: string[]
}

export interface TimelineEntry {
  /** digits only, or empty; the list is kept in order of year */
  year: string
  text: string
}

/** A word explained on the glossary page ("Sözlük"). */
export interface GlossaryEntry {
  term: string
  /** free text; line breaks are kept */
  description: string
}

/** An exhibition announced on the home page. It is shown from the moment it is filled in until its last day. */
export interface Exhibition {
  /** empty = nothing to announce */
  name: string
  /** opening day, "YYYY-MM-DD" */
  start: string
  /** last day, "YYYY-MM-DD"; empty = a one-day event */
  end: string
  /** opening time, "HH:MM"; empty = not mentioned */
  time: string
  /** empty = the studio address */
  place: string
  /** a sentence of invitation; may be empty */
  note: string
}

export interface SiteData {
  version: 1
  updatedAt: string
  /** counts the saves: every save stores the document under the next number (0 = never saved this way) */
  rev: number
  /** array order is gallery order */
  paintings: Painting[]
  series: Series[]
  /** painting ids shown on the welcome page, in order */
  featured: string[]
  exhibition: Exhibition
  /** the paragraph under the heading of the home page; empty = no paragraph */
  homeText: string
  /** what visitors read on a painting that is marked as sold, e.g. "Yeni Evinde" */
  soldLabel: string
  about: {
    lead: string
    paragraphs: string[]
    timeline: TimelineEntry[]
  }
  /** array order is the order on the page; the page is only offered to visitors when there is at least one word */
  glossary: GlossaryEntry[]
  contact: {
    email: string
    phone: string
    instagram: string
    /** digits only, international format, e.g. 905xxxxxxxxx */
    whatsapp: string
  }
}

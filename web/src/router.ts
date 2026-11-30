import { useEffect, useState } from "react"

// Hash routes (#/galeri/bird-plum) need no server-side fallback, so the site works as plain static files.
const parse = (hash: string) => hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent)
const read = () => parse(window.location.hash)

const inSeries = (r: string[]) => (r[0] === "seri" || r[0] === "grup") && !!r[1]
/** the gallery, or one series: a page of many paintings */
const isList = (r: string[]) => (r[0] === "galeri" && !r[1]) || (inSeries(r) && !r[2])
/** one painting, opened from the gallery or from a series */
const isPainting = (r: string[]) => (r[0] === "galeri" && !!r[1]) || (inSeries(r) && !!r[2])

/** how far down each page was when it was left, by address */
const left = new Map<string, number>()

export function useRoute(): string[] {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    // The page places itself (below), for links and for the browser's back button alike. Left on,
    // the browser's own restoring would move the page before we can note where it was.
    if ("scrollRestoration" in history) history.scrollRestoration = "manual"
    const onChange = (e: HashChangeEvent) => {
      const from = parse(new URL(e.oldURL).hash)
      const to = read()
      left.set(from.join("/"), window.scrollY)
      setRoute(to)
      // Coming back from a painting to the list it was opened from, the list is where it was left.
      // Every other move starts at the top.
      const y = isList(to) && isPainting(from) ? (left.get(to.join("/")) ?? 0) : 0
      window.scrollTo(0, 0)
      // the list has to be on the page again before it can be scrolled: wait for it to be drawn
      if (y > 0) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)))
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return route
}

export const href = (...parts: string[]) => "#/" + parts.map(encodeURIComponent).join("/")
export const go = (...parts: string[]) => {
  window.location.hash = href(...parts)
}

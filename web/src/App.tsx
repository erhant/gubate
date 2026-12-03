import { lazy, Suspense, useEffect, useState } from "react"
import { getSite } from "./api"
import { InkBackground, setInk } from "./ink/InkBackground"
import { About } from "./pages/About"
import { Contact } from "./pages/Contact"
import { Gallery } from "./pages/Gallery"
import { Glossary } from "./pages/Glossary"
import { Home } from "./pages/Home"
import { Viewer } from "./pages/Viewer"
import { href, useRoute } from "./router"
import { Seal } from "./Seal"
import type { SiteData } from "./types"

// The admin panel is a separate chunk: visitors never download it.
const AdminApp = lazy(() => import("./admin/AdminApp"))

const NAV = [
  { key: "", label: "Ana sayfa" },
  { key: "galeri", label: "Galeri" },
  { key: "hakkinda", label: "Hakkında" },
  { key: "sozluk", label: "Sözlük" },
  { key: "iletisim", label: "İletişim" },
]

export function App() {
  const route = useRoute()
  const [site, setSite] = useState<SiteData | null>(null)
  const [failed, setFailed] = useState(false)
  const page = route[0] ?? ""
  const isAdmin = page === "yonetim"
  // a series view is part of the gallery as far as the menu is concerned ("grup" is the old address)
  const section = page === "grup" || page === "seri" ? "galeri" : page
  // #/seri/<series> is the series; #/seri/<series>/<painting> is one painting, viewed as part of it
  const inSeries = (page === "grup" || page === "seri") && !!route[1]
  const viewing = (page === "galeri" && !!route[1]) || (inSeries && !!route[2])

  useEffect(() => {
    if (isAdmin) return
    getSite().then(setSite, () => setFailed(true))
  }, [isAdmin])

  // leaving a painting or the gallery returns the wash to its resting colours
  useEffect(() => {
    if (!viewing) setInk(null)
  }, [viewing, route])

  return (
    <>
      <InkBackground />
      {isAdmin ? (
        <Suspense fallback={<p className="status">Yükleniyor…</p>}>
          <AdminApp />
        </Suspense>
      ) : (
        <div className="shell">
          <nav className="rail" aria-label="Ana menü">
            <a className="brand" href={href()}>
              <img className="logo" src="/gubate-logo.svg" alt="Gubate" width={517} height={213} />
            </a>
            <div className="rail-links">
              {/* the glossary is only offered once it has a word in it */}
              {NAV.filter((n) => n.key !== "sozluk" || (site?.glossary.length ?? 0) > 0).map((n) => (
                <a
                  key={n.key}
                  href={n.key ? href(n.key) : href()}
                  aria-current={section === n.key ? "page" : undefined}
                >
                  {n.label}
                </a>
              ))}
            </div>
          </nav>
          <main className="main">
            {failed && <p className="status">Site yüklenemedi. Lütfen sayfayı yenileyin.</p>}
            {!site && !failed && <p className="status">Yükleniyor…</p>}
            {site && page === "" && <Home site={site} />}
            {site && page === "galeri" && !route[1] && <Gallery site={site} filter={{ kind: "all" }} />}
            {site && inSeries && !route[2] && <Gallery site={site} filter={{ kind: "series", id: route[1]! }} />}
            {site && inSeries && route[2] && <Viewer site={site} id={route[2]} seriesId={route[1]} />}
            {site && page === "galeri" && route[1] && <Viewer site={site} id={route[1]} />}
            {site && page === "hakkinda" && <About site={site} />}
            {site && page === "sozluk" && <Glossary site={site} />}
            {site && page === "iletisim" && <Contact site={site} />}
            <footer className="footer">
              <span>© {new Date().getFullYear()} Gülçin Balta Tezcan · Tüm hakları saklıdır.</span>
              {/* her name seal, tucked into the corner for those who look */}
              <Seal />
            </footer>
          </main>
        </div>
      )}
    </>
  )
}

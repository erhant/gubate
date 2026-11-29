import { announced, dates, opening } from "../exhibition"
import { setInk } from "../ink/InkBackground"
import { href } from "../router"
import { ADDRESS } from "../site"
import type { Painting, SiteData } from "../types"
import { details, SeriesLine, SoldBadge } from "./shared"

export function Home({ site }: { site: SiteData }) {
  const byId = new Map(site.paintings.map((p) => [p.id, p]))
  const featured = site.featured.map((id) => byId.get(id)).filter((p): p is Painting => !!p)
  const [hero, ...rest] = featured
  // an exhibition takes over the heading until its last day; afterwards the page returns to its usual one
  const show = announced(site.exhibition) ? site.exhibition : null
  const opens = show ? opening(show) : ""
  const hover = (p: Painting) => ({
    onMouseEnter: () => setInk(p.palette),
    onMouseLeave: () => setInk(null),
    onFocus: () => setInk(p.palette),
    onBlur: () => setInk(null),
  })

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">{show ? "Sergi" : "Sumi-e · mürekkep resmi"}</p>
          <h1>
            {show ? (
              show.name
            ) : (
              <>
                Bir dal, bir kuş, <em>gerisi boşluk.</em>
              </>
            )}
          </h1>
          {show && (
            <div className="exhibition">
              <p className="exhibition-dates">{dates(show)}</p>
              {opens && <p>Açılış: {opens}</p>}
              <p>
                {show.place.trim() || ADDRESS}
                {/* the map on the contact page shows the studio, so it is only offered for that address */}
                {!show.place.trim() && (
                  <>
                    {" · "}
                    <a href={href("iletisim")}>Haritada gör</a>
                  </>
                )}
              </p>
              {show.note.trim() && <p className="exhibition-note">{show.note}</p>}
            </div>
          )}
          <p className="lede">
            Gubate, ressam Gülçin Balta Tezcan tarafından mürekkep ve suluboya ile yapılan resimlerin evi. Her resim
            birkaç fırça darbesiyle başlar. Kâğıdın boş kalan yeri de resmin parçasıdır.
          </p>
          <div className="actions">
            <a className="button primary" href={href("galeri")}>
              Galeriyi gez
            </a>
            <a className="button" href={href("iletisim")}>
              İletişime geç
            </a>
          </div>
        </div>
        {hero && (
          <div className="hero-work">
            <a className="work" href={href("galeri", hero.id)} {...hover(hero)}>
              <img
                src={hero.images.medium}
                alt={hero.title}
                fetchPriority="high"
                style={{ aspectRatio: hero.aspect }}
              />
            </a>
            <div className="work-text">
              <h2>{hero.title}</h2>
              <p className="muted">{details(hero)}</p>
              <SeriesLine painting={hero} site={site} />
              <SoldBadge painting={hero} site={site} />
            </div>
          </div>
        )}
      </section>

      {rest.map((p, i) => (
        <section key={p.id} className={i % 2 ? "feature" : "feature reverse"}>
          <a className="work" href={href("galeri", p.id)} {...hover(p)}>
            <img
              src={p.images.medium}
              alt={p.title}
              loading="lazy"
              decoding="async"
              style={{ aspectRatio: p.aspect }}
            />
          </a>
          <div className="feature-text">
            <h2>{p.title}</h2>
            <p className="muted">{details(p)}</p>
            <SeriesLine painting={p} site={site} />
            <SoldBadge painting={p} site={site} />
          </div>
        </section>
      ))}

      <div className="center">
        <a className="button primary" href={href("galeri")}>
          Tüm resimleri gör
        </a>
      </div>
    </div>
  )
}

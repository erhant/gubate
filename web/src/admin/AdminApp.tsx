import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { admin, ApiError } from "../api"
import { announced } from "../exhibition"
import { InkPreview, setInk } from "../ink/InkBackground"
import { href } from "../router"
import type { Exhibition, Painting, Series, SiteData } from "../types"
import { GalleryQr } from "./GalleryQr"
import { ImageDecodeError, prepareImage, suggestFromUrl } from "./imageTools"
import { GlossaryEditor, TimelineEditor } from "./Lists"

type Tab = "resimler" | "anasayfa" | "seriler" | "yazilar" | "sozluk"
type Update = (change: (draft: SiteData) => void) => void

const TABS: { key: Tab; label: string }[] = [
  { key: "resimler", label: "Resimler" },
  { key: "anasayfa", label: "Ana sayfa" },
  { key: "seriler", label: "Seriler" },
  { key: "yazilar", label: "Yazılar" },
  { key: "sozluk", label: "Sözlük" },
]

const TR: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" }
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[çğıöşü]/g, (c) => TR[c] ?? c)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}`

/** Deep copy of the site document. Older iPads have no structuredClone; the document is plain JSON, so this is equivalent. */
function clone<T>(value: T): T {
  return typeof structuredClone === "function" ? structuredClone(value) : (JSON.parse(JSON.stringify(value)) as T)
}

function move<T>(list: T[], from: number, to: number) {
  if (to < 0 || to >= list.length) return
  const [item] = list.splice(from, 1)
  list.splice(to, 0, item!)
}

function message(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "wrong_password") return "Şifre yanlış."
    if (e.code === "stale")
      return "Bu sayfa açıkken başka bir cihazdan değişiklik kaydedilmiş. Sayfayı yenileyin; buradaki kaydedilmemiş değişiklikler kaybolur."
    if (e.code === "too_large") return "Resim çok büyük."
    if (e.code === "storage_not_configured") return "Depolama bağlı değil: Vercel projesine bir Blob deposu bağlanmalı."
    if (e.status === 401) return "Oturum süresi dolmuş. Sayfayı yenileyip tekrar giriş yapın."
  }
  return "Bir şeyler ters gitti. Lütfen tekrar deneyin."
}

export default function AdminApp() {
  const [state, setState] = useState<"loading" | "unconfigured" | "login" | "ready">("loading")
  const [site, setSite] = useState<SiteData | null>(null)
  // the document as it is stored, to tell which rows of a list have not been saved yet
  const [saved, setSaved] = useState<SiteData | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [tab, setTab] = useState<Tab>("resimler")
  const [editing, setEditing] = useState<string | null>(null)
  // which paintings the "Resimler" tab lists; kept here so the list is the same after editing one of them
  const [filter, setFilter] = useState<PaintingFilter>("all")
  // which series are unfolded on the "Seriler" tab; kept here so they are still open after editing a painting
  const [openSeries, setOpenSeries] = useState<string[]>([])
  /** how far down the list was when a painting was opened from it */
  const listScroll = useRef(0)
  const edit = (id: string) => {
    // an upload opens its painting while another may already be open: the place in the list is the one to keep
    if (!editing) listScroll.current = window.scrollY
    setEditing(id)
  }
  // The painting's page starts at its top, and going back returns the list to where it was left.
  // Done before the browser paints, so the list never shows from its top first.
  useLayoutEffect(() => {
    window.scrollTo(0, editing ? 0 : listScroll.current)
  }, [editing])
  const latest = useRef<SiteData | null>(null)
  // read at the moment of saving: an upload that started before another save must not send the older value
  const base = useRef("")

  const load = async () => {
    const data = await admin.getSite()
    put(data)
    setSaved(data)
    base.current = data.updatedAt
    setDirty(false)
    setState("ready")
  }

  useEffect(() => {
    admin
      .me()
      .then((me) => (!me.configured ? setState("unconfigured") : me.signedIn ? load() : setState("login")))
      .catch(() => setError(message(null)))
    return () => setInk(null)
  }, [])

  // warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  /** Leaving the panel drops what has not been saved: ask first. */
  const mayLeave = () =>
    !dirty || window.confirm("Kaydedilmemiş değişiklikler var. Kaydetmeden çıkarsanız kaybolur. Yine de çıkılsın mı?")

  // Changes are applied to the latest document straight away (not inside a state updater), so
  // handlers can read e.target.value safely and several changes in one tick build on each other.
  const put = (doc: SiteData) => {
    latest.current = doc
    setSite(doc)
  }
  const update: Update = (change) => {
    if (!latest.current) return
    const draft = clone(latest.current)
    change(draft)
    put(draft)
    setDirty(true)
  }
  /** Applies a change to the document as it is now (not as it was when an upload began) and saves it. */
  const saveWith = (change: (draft: SiteData) => void) => {
    if (!latest.current) return Promise.resolve(false)
    const draft = clone(latest.current)
    change(draft)
    return save(draft)
  }

  /** Resolves to whether the document was saved. */
  const save = async (doc: SiteData | null = latest.current): Promise<boolean> => {
    if (!doc) return false
    setSaving(true)
    setError("")
    // keep the document on screen even if saving fails, so nothing she did is lost
    put(doc)
    try {
      const stored = await admin.saveSite(doc, base.current)
      put(stored)
      setSaved(stored)
      base.current = stored.updatedAt
      setDirty(false)
      return true
    } catch (e) {
      setDirty(true)
      setError(message(e))
      return false
    } finally {
      setSaving(false)
    }
  }

  if (state === "loading") return <p className="status">{error || "Yükleniyor…"}</p>
  if (state === "unconfigured")
    return (
      <div className="admin">
        <h1>Yönetim</h1>
        <p>
          Yönetim paneli henüz ayarlanmamış. ADMIN_PASSWORD ve SESSION_SECRET değişkenlerinin tanımlanması gerekiyor.
        </p>
      </div>
    )
  if (state === "login") return <Login onDone={() => load().catch((e) => setError(message(e)))} />
  if (!site || !saved) return null

  const painting = editing ? site.paintings.find((p) => p.id === editing) : undefined
  return (
    <div className="admin">
      <header className="admin-head">
        <h1>Yönetim</h1>
        <div className="actions">
          <GalleryQr />
          <a className="button paper" href={href()} onClick={(e) => !mayLeave() && e.preventDefault()}>
            Siteyi gör
          </a>
          <button
            type="button"
            className="button paper"
            onClick={() => mayLeave() && admin.logout().then(() => setState("login"))}
          >
            Çıkış
          </button>
        </div>
      </header>

      {painting ? (
        <PaintingEditor
          key={painting.id}
          painting={painting}
          series={site.series}
          update={update}
          onUploaded={saveWith}
          onError={setError}
          onClose={() => setEditing(null)}
        />
      ) : (
        <>
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className="tab"
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === "resimler" && (
            <Paintings
              site={site}
              update={update}
              filter={filter}
              setFilter={setFilter}
              onEdit={edit}
              onUploaded={saveWith}
              onError={setError}
            />
          )}
          {tab === "anasayfa" && <Featured site={site} update={update} />}
          {tab === "seriler" && (
            <SeriesTab
              site={site}
              update={update}
              open={openSeries}
              setOpen={setOpenSeries}
              onEdit={edit}
              onUploaded={saveWith}
              onError={setError}
            />
          )}
          {tab === "yazilar" && <Texts site={site} saved={saved} update={update} />}
          {tab === "sozluk" && <GlossaryEditor site={site} saved={saved} update={update} />}
        </>
      )}

      {(dirty || error) && (
        <div className="savebar" role="status">
          <span>{error || "Kaydedilmemiş değişiklikler var."}</span>
          {dirty && (
            <button type="button" className="button accent" disabled={saving} onClick={() => save()}>
              {saving ? "Kaydediliyor…" : "Kaydet"}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await admin.login(password)
      onDone()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="admin login form" onSubmit={submit}>
      <h1>Yönetim</h1>
      <label htmlFor="admin-password">Şifre</label>
      <input
        id="admin-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        required
      />
      <button type="submit" className="button accent" disabled={busy}>
        {busy ? "Giriş yapılıyor…" : "Giriş yap"}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="muted small">{hint}</p>}
    </div>
  )
}

/** A number input that accepts both "34.5" and "34,5" and can be left empty. */
function NumberField(props: { id: string; label: string; value: number | null; onValue: (v: number | null) => void }) {
  const [text, setText] = useState(props.value === null ? "" : String(props.value))
  return (
    <Field id={props.id} label={props.label}>
      <input
        id={props.id}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          const typed = e.target.value
          setText(typed)
          const parsed = Number(typed.trim().replace(",", "."))
          props.onValue(typed.trim() === "" || Number.isNaN(parsed) ? null : parsed)
        }}
      />
    </Field>
  )
}

const lira = new Intl.NumberFormat("tr-TR")
/** "12.500 ₺" */
const priceOf = (price: number) => `${lira.format(price)} ₺`

/** A price in whole lira. Only digits count; the dots between thousands are written for her as she types. */
function PriceField(props: { id: string; value: number | null; onValue: (v: number | null) => void }) {
  return (
    <Field
      id={props.id}
      label="Fiyat (₺)"
      hint="Yalnızca bu panelde görünür, sitede gösterilmez. Fiyat yazmak istemezseniz boş bırakın."
    >
      <input
        id={props.id}
        className="price-input"
        inputMode="numeric"
        autoComplete="off"
        value={props.value === null ? "" : lira.format(props.value)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 9)
          props.onValue(digits === "" ? null : Number(digits))
        }}
      />
    </Field>
  )
}

/** matches the API: a painting without a title is not shown to visitors */
const isUntitled = (p: Painting) => p.title.trim() === ""
/** what the lists show in place of a title that has not been written yet */
const NO_TITLE = "(Henüz isimsiz)"
const nameOf = (p: Painting) => p.title.trim() || NO_TITLE

/** A painting's title in a list, or the placeholder in a quieter style. */
function Title({ painting, prefix = "" }: { painting: Painting; prefix?: string }) {
  return (
    <strong className={isUntitled(painting) ? "no-title" : undefined}>
      {prefix}
      {nameOf(painting)}
    </strong>
  )
}
/** value of the "new series" entry in the series list; never a real series id */
const NEW_SERIES = "__new__"

/** Takes a painting out of whatever series it is in. */
function leaveSeries(doc: SiteData, paintingId: string) {
  for (const s of doc.series) s.paintingIds = s.paintingIds.filter((id) => id !== paintingId)
}

/**
 * Puts a painting in a series, at the end. A painting is in at most one series, so it leaves
 * its previous one. A painting that has no real title yet is named after the series and its
 * position: "Kuşlar 2", "Kuşlar 3", …
 */
function addToSeries(doc: SiteData, seriesId: string, paintingId: string) {
  const series = doc.series.find((s) => s.id === seriesId)
  const painting = doc.paintings.find((p) => p.id === paintingId)
  if (!series || !painting || series.paintingIds.includes(paintingId)) return
  leaveSeries(doc, paintingId)
  series.paintingIds.push(paintingId)
  if (isUntitled(painting)) {
    painting.title = `${series.name} ${series.paintingIds.length}`
  }
}

interface UploadProps {
  site: SiteData
  onEdit: (id: string) => void
  onUploaded: (change: (draft: SiteData) => void) => Promise<boolean>
  onError: (m: string) => void
}

/** Why a photo could not be prepared or uploaded, in words she can act on. */
function uploadFailure(e: unknown, uploading: boolean): string {
  if (e instanceof ApiError) return message(e)
  if (e instanceof ImageDecodeError)
    return e.format === "HEIC"
      ? "Bu cihaz HEIC biçimindeki fotoğrafı açamadı. Fotoğrafı JPEG olarak paylaşıp tekrar deneyin ya da Ayarlar > Kamera > Biçimler bölümünde “En Uyumlu” seçeneğini açın."
      : `Bu dosya resim olarak açılamadı (${e.format}). JPEG ya da PNG bir fotoğraf deneyin.`
  if (uploading) return "Yükleme yarıda kesildi. İnternet bağlantısını kontrol edip tekrar deneyin."
  return `Resim hazırlanırken beklenmeyen bir hata oluştu: ${e instanceof Error ? e.message : String(e)}`
}

/** Resize, upload and save a new painting, then open it for editing. `place` can file it somewhere first. */
function useUpload({ onEdit, onUploaded, onError }: Omit<UploadProps, "site">) {
  const [progress, setProgress] = useState("")
  const run = async (file: File, place?: (doc: SiteData, painting: Painting) => void) => {
    onError("")
    let uploading = false
    try {
      setProgress("Resim hazırlanıyor…")
      const prepared = await prepareImage(file)
      const id = newId("resim")
      const images = { small: "", medium: "", large: "" }
      let step = 0
      uploading = true
      for (const size of ["small", "medium", "large"] as const) {
        setProgress(`Yükleniyor… (${++step}/3)`)
        images[size] = (await admin.upload(`${id}-${size}.jpg`, prepared[size])).url
      }
      const painting: Painting = {
        id,
        title: "",
        technique: "",
        widthCm: null,
        heightCm: null,
        year: null,
        sold: false,
        price: null,
        hidden: false,
        palette: prepared.palette,
        aspect: prepared.aspect,
        images,
      }
      // saved straight away so an uploaded photo is never lost or left orphaned
      setProgress("Kaydediliyor…")
      const saved = await onUploaded((doc) => {
        doc.paintings.unshift(painting)
        place?.(doc, painting)
      })
      // a failed save has already put its own message on screen
      if (saved) onEdit(id)
    } catch (e) {
      onError(uploadFailure(e, uploading))
    } finally {
      setProgress("")
    }
  }
  return { progress, run }
}

/** A big button that opens the photo picker. */
function UploadButton(props: { id: string; label: string; progress: string; onFile: (file: File) => void }) {
  return (
    <>
      <input
        id={props.id}
        className="visually-hidden"
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0]
          // cleared so that picking the same photo again still fires a change
          e.target.value = ""
          if (file) props.onFile(file)
        }}
      />
      <label htmlFor={props.id} className="button accent big" aria-disabled={!!props.progress}>
        {props.progress || props.label}
      </label>
    </>
  )
}

/** How many paintings there are, and how many in each series. Visitors are not shown these numbers. */
function Summary({ site }: { site: SiteData }) {
  const all = site.paintings
  const count = (test: (p: Painting) => boolean) => all.filter(test).length
  const inSeries = new Set(site.series.flatMap((s) => s.paintingIds))
  const facts: [string, number][] = [
    ["Toplam resim", all.length],
    ["Sitede görünen", count((p) => !p.hidden && !isUntitled(p))],
    ["Gizli", count((p) => p.hidden)],
    ["İsimsiz", count(isUntitled)],
    ["Satılan", count((p) => p.sold)],
  ]
  const perSeries: [string, number][] = [
    ...site.series.map((s): [string, number] => [s.name, s.paintingIds.length]),
    ["Serisiz", count((p) => !inSeries.has(p.id))],
  ]
  // what the paintings with a price add up to, and how much of that has been sold
  const sum = (test: (p: Painting) => boolean) => all.reduce((t, p) => t + (test(p) ? (p.price ?? 0) : 0), 0)
  const priced = count((p) => p.price !== null)
  const prices: [string, number | string][] = [
    ["Fiyatı yazılı", priced],
    ["Toplam", priceOf(sum(() => true))],
    ["Satılan", priceOf(sum((p) => p.sold))],
    ["Satılmayan", priceOf(sum((p) => !p.sold))],
  ]
  const list = (label: string, items: [string, number | string][]) => (
    <dl className="summary" aria-label={label}>
      {items.map(([name, n], i) => (
        <div key={i}>
          <dt>{name}</dt>
          <dd>{n}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <div className="panel summary-panel">
      <h2>Özet</h2>
      {list("Resimler", facts)}
      {site.series.length > 0 && list("Seriler", perSeries)}
      {priced > 0 && list("Fiyatlar", prices)}
    </div>
  )
}

/** The paintings that still need something done, and the other groups worth looking at on their own. */
type PaintingFilter = "all" | "untitled" | "loose" | "incomplete" | "unpriced" | "hidden" | "sold"

const FILTERS: { key: PaintingFilter; label: string; about: string }[] = [
  { key: "all", label: "Tümü", about: "" },
  { key: "untitled", label: "İsimsiz", about: "Adı yazılmamış resimler. Adı olmayan resim sitede görünmez." },
  { key: "loose", label: "Serisiz", about: "Hiçbir seride olmayan resimler." },
  { key: "incomplete", label: "Bilgisi eksik", about: "Boyutu, yılı ya da tekniği yazılmamış resimler." },
  { key: "unpriced", label: "Fiyatsız", about: "Fiyatı yazılmamış resimler." },
  { key: "hidden", label: "Gizli", about: "Gizli olarak işaretlenmiş resimler." },
  { key: "sold", label: "Satılan", about: "Satıldı olarak işaretlenmiş resimler." },
]

function matcher(site: SiteData): Record<PaintingFilter, (p: Painting) => boolean> {
  const inSeries = new Set(site.series.flatMap((s) => s.paintingIds))
  return {
    all: () => true,
    untitled: isUntitled,
    loose: (p) => !inSeries.has(p.id),
    incomplete: (p) => p.widthCm === null || p.heightCm === null || p.year === null || p.technique.trim() === "",
    unpriced: (p) => p.price === null,
    hidden: (p) => p.hidden,
    sold: (p) => p.sold,
  }
}

function Paintings(
  props: UploadProps & { update: Update; filter: PaintingFilter; setFilter: (f: PaintingFilter) => void }
) {
  const { site, update, onEdit, filter, setFilter } = props
  const upload = useUpload(props)
  const matches = matcher(site)
  const filtered = filter !== "all"
  const current = FILTERS.find((f) => f.key === filter)!

  return (
    <section className="stack">
      <Summary site={site} />
      <UploadButton id="add-painting" label="+ Resim ekle" progress={upload.progress} onFile={(f) => upload.run(f)} />
      <div className="filter">
        <div className="chips" role="group" aria-label="Hangi resimler gösterilsin">
          {FILTERS.map((f) => {
            const n = site.paintings.filter(matches[f.key]).length
            return (
              <button
                key={f.key}
                type="button"
                className="chip"
                aria-pressed={filter === f.key}
                // nothing to show: only the one that is chosen stays usable, so it can be left
                disabled={n === 0 && filter !== f.key}
                onClick={() => setFilter(filter === f.key ? "all" : f.key)}
              >
                {f.label} <span className="chip-count">{n}</span>
              </button>
            )
          })}
        </div>
        {filtered && <p className="muted small">{current.about} Sıralama okları yalnızca “Tümü” seçiliyken görünür.</p>}
      </div>
      {filtered && !site.paintings.some(matches[filter]) && <p className="muted">Bu gruba giren resim kalmadı.</p>}
      <ul className="rows">
        {site.paintings.map((p, i) =>
          !matches[filter](p) ? null : (
            <li key={p.id} className="row">
              <img src={p.images.small} alt="" loading="lazy" decoding="async" />
              <div className="row-text">
                <Title painting={p} />
                <span className="row-badges">
                  {isUntitled(p) && <span className="badge quiet">Sitede görünmez</span>}
                  {p.hidden && <span className="badge quiet">Gizli</span>}
                  {p.sold && <span className="badge">Satıldı</span>}
                  {p.price !== null && <span className="badge tag">{priceOf(p.price)}</span>}
                </span>
              </div>
              <div className="row-actions">
                {/* the arrows change the order of the whole gallery, which only the whole list shows */}
                {!filtered && (
                  <>
                    <button
                      type="button"
                      className="icon"
                      aria-label={`${nameOf(p)} yukarı taşı`}
                      disabled={i === 0}
                      onClick={() => update((d) => move(d.paintings, i, i - 1))}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="icon"
                      aria-label={`${nameOf(p)} aşağı taşı`}
                      disabled={i === site.paintings.length - 1}
                      onClick={() => update((d) => move(d.paintings, i, i + 1))}
                    >
                      ↓
                    </button>
                  </>
                )}
                <button type="button" className="button paper" onClick={() => onEdit(p.id)}>
                  Düzenle
                </button>
              </div>
            </li>
          )
        )}
      </ul>
    </section>
  )
}

function PaintingEditor({
  painting,
  series,
  update,
  onUploaded,
  onError,
  onClose,
}: {
  painting: Painting
  series: Series[]
  update: Update
  onClose: () => void
} & Pick<UploadProps, "onUploaded" | "onError">) {
  const [replacing, setReplacing] = useState("")
  // A new photograph of the same painting: the picture and the colours read from it change, everything
  // written about it stays. It is saved straight away, like a new upload, and the server then removes
  // the old files, which is why she is asked first.
  const replaceImage = async (file: File) => {
    if (
      !window.confirm(
        "Bu resmin fotoğrafı seçtiğiniz fotoğrafla değiştirilecek. Eski fotoğraf silinir ve geri getirilemez. Emin misiniz?"
      )
    )
      return
    onError("")
    let uploading = false
    try {
      setReplacing("Resim hazırlanıyor…")
      const prepared = await prepareImage(file)
      const images = { small: "", medium: "", large: "" }
      let step = 0
      uploading = true
      for (const size of ["small", "medium", "large"] as const) {
        setReplacing(`Yükleniyor… (${++step}/3)`)
        images[size] = (await admin.upload(`${painting.id}-${size}.jpg`, prepared[size])).url
      }
      setReplacing("Kaydediliyor…")
      await onUploaded((doc) => {
        const p = doc.paintings.find((x) => x.id === painting.id)
        if (!p) return
        p.images = images
        p.aspect = prepared.aspect
        p.palette = prepared.palette
      })
    } catch (e) {
      onError(uploadFailure(e, uploading))
    } finally {
      setReplacing("")
    }
  }
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState("")
  const [addingSeries, setAddingSeries] = useState(false)
  const [seriesName, setSeriesName] = useState("")
  const current = series.find((x) => x.paintingIds.includes(painting.id))
  const set = (change: (p: Painting) => void) =>
    update((d) => {
      const p = d.paintings.find((x) => x.id === painting.id)
      if (p) change(p)
    })

  // Creates a series from the editor and puts this painting in it. A name that already exists
  // (ignoring case) reuses that series, so the same series is never created twice.
  const createSeries = () => {
    const name = seriesName.trim()
    if (!name) return
    update((d) => {
      let target = d.series.find((x) => x.name.trim().toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))
      if (!target) {
        target = { id: newId(slug(name) || "seri"), name, paintingIds: [] }
        d.series.push(target)
      }
      addToSeries(d, target.id, painting.id)
    })
    setSeriesName("")
    setAddingSeries(false)
  }

  // the page background previews the colours as she changes them
  useEffect(() => {
    setInk(painting.palette)
    return () => setInk(null)
  }, [painting.palette])

  const resuggest = async () => {
    setNote("")
    try {
      const palette = await suggestFromUrl(painting.images.small)
      set((p) => (p.palette = palette))
    } catch {
      setNote("Renkler bu resimden okunamadı. Renkleri elle seçebilirsiniz.")
    }
  }

  const COLOURS = ["Zemin", "Renk 1", "Renk 2"]
  return (
    <section className="editor">
      <button type="button" className="button paper" onClick={onClose}>
        ← Resimlere dön
      </button>
      <input
        id="p-image"
        className="visually-hidden"
        type="file"
        accept="image/*"
        disabled={!!replacing}
        onChange={(e) => {
          const file = e.target.files?.[0]
          // cleared so that picking the same photo again still fires a change
          e.target.value = ""
          if (file) replaceImage(file)
        }}
      />
      {/* the picture itself and the button under it both open the photo picker */}
      <label htmlFor="p-image" className="editor-image-pick" aria-disabled={!!replacing}>
        <img
          className="editor-image"
          src={painting.images.medium}
          alt={painting.title}
          style={{ aspectRatio: painting.aspect }}
        />
        <span className="button paper">{replacing || "Resmi değiştir"}</span>
      </label>
      <p className="muted small editor-image-hint">
        Resme ya da düğmeye dokunup yeni bir fotoğraf seçerseniz eskisinin yerine geçer. Arka plan renkleri yeni
        fotoğraftan alınır. Başlık, seri ve diğer bilgiler değişmez.
      </p>
      <div className="panel form">
        <Field
          id="p-title"
          label="Başlık"
          hint={isUntitled(painting) ? "İsmi olmayan resim sitede görünmez." : undefined}
        >
          <input id="p-title" value={painting.title} onChange={(e) => set((p) => (p.title = e.target.value))} />
        </Field>
        <Field id="p-technique" label="Teknik" hint="Örnek: Kâğıt üzerine mürekkep ve suluboya">
          <input
            id="p-technique"
            value={painting.technique}
            onChange={(e) => set((p) => (p.technique = e.target.value))}
          />
        </Field>
        <div className="field-row">
          <NumberField
            id="p-width"
            label="En (cm)"
            value={painting.widthCm}
            onValue={(v) => set((p) => (p.widthCm = v))}
          />
          <NumberField
            id="p-height"
            label="Boy (cm)"
            value={painting.heightCm}
            onValue={(v) => set((p) => (p.heightCm = v))}
          />
          <NumberField id="p-year" label="Yıl" value={painting.year} onValue={(v) => set((p) => (p.year = v))} />
        </div>
        <Field
          id="p-series"
          label="Seri"
          hint="Başlığı boş bir resim, seçtiğiniz serinin adını ve sırasını alır (örnek: “Kuşlar 2”)."
        >
          <select
            id="p-series"
            value={addingSeries ? NEW_SERIES : (current?.id ?? "")}
            onChange={(e) => {
              const value = e.target.value
              setAddingSeries(value === NEW_SERIES)
              if (value === NEW_SERIES) return
              update((d) => (value ? addToSeries(d, value, painting.id) : leaveSeries(d, painting.id)))
            }}
          >
            <option value="">Seri yok</option>
            {series.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value={NEW_SERIES}>+ Yeni seri…</option>
          </select>
        </Field>
        {addingSeries && (
          <div className="field-row new-group">
            <Field id="p-series-new" label="Yeni serinin adı">
              <input
                id="p-series-new"
                value={seriesName}
                autoFocus
                onChange={(e) => setSeriesName(e.target.value)}
                onKeyDown={(e) => {
                  // Enter adds the series; it must not submit anything else
                  if (e.key === "Enter") {
                    e.preventDefault()
                    createSeries()
                  }
                }}
              />
            </Field>
            <button type="button" className="button accent" disabled={!seriesName.trim()} onClick={createSeries}>
              Ekle
            </button>
            <button type="button" className="button paper" onClick={() => setAddingSeries(false)}>
              Vazgeç
            </button>
          </div>
        )}
        <label className="switch" htmlFor="p-sold">
          <input
            id="p-sold"
            type="checkbox"
            checked={painting.sold}
            onChange={(e) => set((p) => (p.sold = e.target.checked))}
          />
          <span>Satıldı</span>
        </label>
        <PriceField id="p-price" value={painting.price} onValue={(v) => set((p) => (p.price = v))} />
        <label className="switch" htmlFor="p-hidden">
          <input
            id="p-hidden"
            type="checkbox"
            checked={painting.hidden}
            onChange={(e) => set((p) => (p.hidden = e.target.checked))}
          />
          <span>Gizli (sitede görünmez)</span>
        </label>

        <fieldset className="colours">
          <legend>Arka plan renkleri</legend>
          <p className="muted small">
            Bu resim açıldığında sayfanın arka planı bu renkleri alır. Aşağıdaki kutu nasıl görüneceğini gösterir.
          </p>
          <InkPreview palette={painting.palette}>
            <img src={painting.images.small} alt="" style={{ aspectRatio: painting.aspect }} />
          </InkPreview>
          <div className="field-row">
            {COLOURS.map((label, i) => (
              <Field key={label} id={`p-colour-${i}`} label={label}>
                <input
                  id={`p-colour-${i}`}
                  type="color"
                  value={painting.palette[i as 0 | 1 | 2]}
                  onChange={(e) => set((p) => (p.palette[i as 0 | 1 | 2] = e.target.value))}
                />
              </Field>
            ))}
          </div>
          <button type="button" className="button paper" onClick={resuggest}>
            Renkleri yeniden öner
          </button>
          {note && <p role="alert">{note}</p>}
        </fieldset>

        <div className="danger">
          {confirming ? (
            <>
              <p>Bu resim silinsin mi? Kaydettikten sonra geri alınamaz.</p>
              <div className="actions">
                <button
                  type="button"
                  className="button accent"
                  onClick={() => {
                    update((d) => {
                      d.paintings = d.paintings.filter((p) => p.id !== painting.id)
                      d.featured = d.featured.filter((id) => id !== painting.id)
                      leaveSeries(d, painting.id)
                    })
                    onClose()
                  }}
                >
                  Evet, sil
                </button>
                <button type="button" className="button paper" onClick={() => setConfirming(false)}>
                  Vazgeç
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="button paper" onClick={() => setConfirming(true)}>
              Resmi sil
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

const two = (n: number) => String(n).padStart(2, "0")
const HOURS = Array.from({ length: 24 }, (_, h) => two(h))
const MINUTES = Array.from({ length: 12 }, (_, m) => two(m * 5))

/**
 * A time of day as two lists, hour and minute, always on the 24-hour clock. The browser's own
 * time box follows the language of the device and may show AM and PM. "" means no time.
 */
function TimeField(props: { id: string; label: string; value: string; onValue: (v: string) => void }) {
  const [hour = "", minute = "00"] = props.value ? props.value.split(":") : []
  // a minute that is not a multiple of five (typed in an earlier version) stays selectable
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort()
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="time">
        <select
          id={props.id}
          value={hour}
          onChange={(e) => props.onValue(e.target.value ? `${e.target.value}:${minute}` : "")}
        >
          <option value="">Yok</option>
          {HOURS.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
        <span aria-hidden="true">:</span>
        <select
          aria-label={`${props.label}: dakika`}
          value={minute}
          disabled={!hour}
          onChange={(e) => props.onValue(`${hour}:${e.target.value}`)}
        >
          {minutes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      <p className="muted small">Saat belirtmemek için “Yok” seçin.</p>
    </div>
  )
}

/** The exhibition announced on the home page. */
function ExhibitionPanel({ site, update }: { site: SiteData; update: Update }) {
  const e = site.exhibition
  const set = (change: (e: Exhibition) => void) => update((d) => change(d.exhibition))
  const status = announced(e)
    ? "Duyuru şu anda ana sayfada gösteriliyor."
    : e.name.trim() && e.start
      ? "Serginin son günü geçti; duyuru ana sayfada gösterilmiyor."
      : "Serginin adı ve açılış tarihi yazılınca duyuru ana sayfada görünür."
  return (
    <div className="panel form">
      <h2>Sergi duyurusu</h2>
      <p className="muted small">
        Ana sayfanın başında gösterilir ve son günden sonra kendiliğinden kalkar. Duyuruyu kaldırmak için serginin adını
        silin.
      </p>
      <Field id="e-name" label="Serginin adı">
        <input id="e-name" value={e.name} onChange={(ev) => set((x) => (x.name = ev.target.value))} />
      </Field>
      <div className="field-row">
        <Field id="e-start" label="Açılış günü">
          <input id="e-start" type="date" value={e.start} onChange={(ev) => set((x) => (x.start = ev.target.value))} />
        </Field>
        <Field id="e-end" label="Son gün">
          <input
            id="e-end"
            type="date"
            min={e.start || undefined}
            value={e.end}
            onChange={(ev) => set((x) => (x.end = ev.target.value))}
          />
        </Field>
        <TimeField id="e-time" label="Açılış saati" value={e.time} onValue={(v) => set((x) => (x.time = v))} />
      </div>
      <Field id="e-place" label="Yer" hint="Boş bırakırsanız atölye adresi gösterilir.">
        <input id="e-place" value={e.place} onChange={(ev) => set((x) => (x.place = ev.target.value))} />
      </Field>
      <Field id="e-note" label="Davet yazısı" hint="Boş bırakılabilir.">
        <textarea id="e-note" rows={2} value={e.note} onChange={(ev) => set((x) => (x.note = ev.target.value))} />
      </Field>
      <p className="muted small" role="status">
        {status}
      </p>
    </div>
  )
}

function Featured({ site, update }: { site: SiteData; update: Update }) {
  const byId = new Map(site.paintings.map((p) => [p.id, p]))
  // only paintings visitors can see are offered; the rest are counted so the list never just "runs out"
  const eligible = site.paintings.filter((p) => !p.hidden && !isUntitled(p))
  const rest = eligible.filter((p) => !site.featured.includes(p.id))
  const notShown = site.paintings.length - eligible.length
  return (
    <section className="stack">
      <div className="panel form snug">
        <h2>Ana sayfa yazısı</h2>
        <Field
          id="home-text"
          label="Başlığın altındaki yazı"
          hint="Ana sayfada, büyük başlığın hemen altında görünür. Boş bırakırsanız yazı gösterilmez."
        >
          <textarea
            id="home-text"
            rows={4}
            maxLength={600}
            value={site.homeText}
            onChange={(e) => update((d) => (d.homeText = e.target.value))}
          />
        </Field>
      </div>
      <ExhibitionPanel site={site} update={update} />
      <h2>Resimler</h2>
      <p className="muted">Ana sayfada sırayla gösterilecek resimler. Beş resim önerilir.</p>
      {site.featured.length === 0 && <p className="muted">Ana sayfada henüz resim yok.</p>}
      <ul className="rows">
        {site.featured.map((id, i) => {
          const p = byId.get(id)
          if (!p) return null
          return (
            <li key={id} className="row">
              <img src={p.images.small} alt="" loading="lazy" decoding="async" />
              <div className="row-text">
                <Title painting={p} prefix={`${i + 1}. `} />
                {(p.hidden || isUntitled(p)) && <span className="badge quiet">Sitede görünmez</span>}
              </div>
              <div className="row-actions">
                <button
                  type="button"
                  className="icon"
                  aria-label={`${nameOf(p)} yukarı taşı`}
                  disabled={i === 0}
                  onClick={() => update((d) => move(d.featured, i, i - 1))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={`${nameOf(p)} aşağı taşı`}
                  disabled={i === site.featured.length - 1}
                  onClick={() => update((d) => move(d.featured, i, i + 1))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="button paper"
                  onClick={() => update((d) => (d.featured = d.featured.filter((x) => x !== id)))}
                >
                  Çıkar
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      <h2>Eklenebilecek resimler</h2>
      {rest.length === 0 && (
        <p className="muted">
          {eligible.length === 0
            ? "Henüz sitede görünen bir resim yok."
            : "Sitede görünen bütün resimler zaten ana sayfada."}
        </p>
      )}
      {/* one button per painting: several can be added one after another without reopening a list */}
      <ul className="rows">
        {rest.map((p) => (
          <li key={p.id} className="row">
            <img src={p.images.small} alt="" loading="lazy" decoding="async" />
            <div className="row-text">
              <strong>{p.title}</strong>
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="button accent"
                aria-label={`${p.title} ana sayfaya ekle`}
                onClick={() => update((d) => void (d.featured.includes(p.id) || d.featured.push(p.id)))}
              >
                Ekle
              </button>
            </div>
          </li>
        ))}
      </ul>
      {notShown > 0 && (
        <p className="muted small">
          {notShown} resim burada listelenmiyor: gizli ya da isimsiz resimler sitede görünmediği için ana sayfaya
          eklenemez.
        </p>
      )}
    </section>
  )
}

function SeriesTab(props: UploadProps & { update: Update; open: string[]; setOpen: (ids: string[]) => void }) {
  const { site, update, onEdit, open, setOpen } = props
  const upload = useUpload(props)
  const [uploadingTo, setUploadingTo] = useState("")
  const [name, setName] = useState("")
  const byId = new Map(site.paintings.map((p) => [p.id, p]))

  const add = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const id = newId(slug(trimmed) || "seri")
    update((d) => d.series.push({ id, name: trimmed, paintingIds: [] }))
    // a new series is unfolded, ready for its paintings
    setOpen([...open, id])
    setName("")
  }
  const edit = (id: string, change: (s: Series) => void) =>
    update((d) => {
      const s = d.series.find((x) => x.id === id)
      if (s) change(s)
    })

  return (
    <section className="stack">
      <p className="muted">
        Seri, kendi sırası olan bir resim dizisidir ve galeride ayrı bir başlık olarak görünür. Bir resim tek bir seride
        olur. Seriye eklenen isimsiz resim seri adını ve sırasını alır (örnek: “Kuşlar 2”). Bir serinin resimlerini
        görmek için adına dokunun.
      </p>
      {site.series.map((s) => {
        const others = site.paintings.filter((p) => !s.paintingIds.includes(p.id))
        const isOpen = open.includes(s.id)
        return (
          <div key={s.id} className="panel form snug">
            <button
              type="button"
              className="fold"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? open.filter((id) => id !== s.id) : [...open, s.id])}
            >
              <span className="fold-name">{s.name.trim() || "(İsimsiz seri)"}</span>
              <span className="muted small">{s.paintingIds.length} resim</span>
              <svg className="fold-mark" viewBox="0 0 12 8" width="14" height="10" aria-hidden="true">
                <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </button>
            {isOpen && (
              <>
                <Field id={`series-name-${s.id}`} label="Seri adı">
                  <input
                    id={`series-name-${s.id}`}
                    value={s.name}
                    onChange={(e) => {
                      const value = e.target.value
                      edit(s.id, (x) => (x.name = value))
                    }}
                  />
                </Field>
                <ul className="rows">
                  {s.paintingIds.map((id, i) => {
                    const p = byId.get(id)
                    if (!p) return null
                    return (
                      <li key={id} className="row">
                        <img src={p.images.small} alt="" loading="lazy" decoding="async" />
                        <div className="row-text">
                          <Title painting={p} prefix={`${i + 1}. `} />
                        </div>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon"
                            aria-label={`${nameOf(p)} yukarı taşı`}
                            disabled={i === 0}
                            onClick={() => edit(s.id, (x) => move(x.paintingIds, i, i - 1))}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="icon"
                            aria-label={`${nameOf(p)} aşağı taşı`}
                            disabled={i === s.paintingIds.length - 1}
                            onClick={() => edit(s.id, (x) => move(x.paintingIds, i, i + 1))}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="button paper"
                            onClick={() => edit(s.id, (x) => (x.paintingIds = x.paintingIds.filter((y) => y !== id)))}
                          >
                            Çıkar
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
                {others.length > 0 && (
                  <Field id={`series-add-${s.id}`} label="Var olan bir resmi bu seriye taşı">
                    <select
                      id={`series-add-${s.id}`}
                      value=""
                      onChange={(e) => {
                        const id = e.target.value
                        if (id) update((d) => addToSeries(d, s.id, id))
                      }}
                    >
                      <option value="">Resim seçin…</option>
                      {others.map((p) => (
                        <option key={p.id} value={p.id}>
                          {nameOf(p)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <UploadButton
                  id={`series-upload-${s.id}`}
                  label="+ Bu seriye yeni resim yükle"
                  progress={uploadingTo === s.id ? upload.progress : ""}
                  onFile={(file) => {
                    setUploadingTo(s.id)
                    upload.run(file, (doc, painting) => addToSeries(doc, s.id, painting.id))
                  }}
                />
                <button
                  type="button"
                  className="button paper"
                  onClick={() => update((d) => (d.series = d.series.filter((x) => x.id !== s.id)))}
                >
                  Seriyi sil (resimler silinmez)
                </button>
              </>
            )}
          </div>
        )
      })}
      <form className="form inline snug" onSubmit={add}>
        <Field id="series-new" label="Yeni seri">
          <input id="series-new" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <button type="submit" className="button accent">
          Ekle
        </button>
      </form>
    </section>
  )
}

function Texts({ site, saved, update }: { site: SiteData; saved: SiteData; update: Update }) {
  const { about, contact } = site
  // paragraphs are edited as one text box, separated by blank lines
  const [body, setBody] = useState(about.paragraphs.join("\n\n"))
  return (
    <section className="stack">
      <div className="panel form">
        <h2>Hakkında</h2>
        <Field id="t-lead" label="Giriş cümlesi">
          <textarea
            id="t-lead"
            rows={3}
            value={about.lead}
            onChange={(e) => update((d) => (d.about.lead = e.target.value))}
          />
        </Field>
        <Field id="t-body" label="Özgeçmiş" hint="Paragrafları boş bir satırla ayırın.">
          <textarea
            id="t-body"
            rows={10}
            value={body}
            onChange={(e) => {
              setBody(e.target.value)
              update(
                (d) =>
                  (d.about.paragraphs = e.target.value
                    .split(/\n\s*\n/)
                    .map((p) => p.trim())
                    .filter(Boolean))
              )
            }}
          />
        </Field>
      </div>

      <TimelineEditor site={site} saved={saved} update={update} />

      <div className="panel form">
        <h2>Satılan resimler</h2>
        <Field
          id="t-sold"
          label="Satılan resmin üzerindeki yazı"
          hint="Ziyaretçiler satılan resimlerde bu yazıyı görür. Boş bırakırsanız “Yeni Evinde” yazılır."
        >
          <input
            id="t-sold"
            maxLength={40}
            value={site.soldLabel}
            onChange={(e) => update((d) => (d.soldLabel = e.target.value))}
          />
        </Field>
      </div>

      <div className="panel form">
        <h2>İletişim</h2>
        <Field id="c-email" label="E-posta">
          <input
            id="c-email"
            type="email"
            value={contact.email}
            onChange={(e) => update((d) => (d.contact.email = e.target.value))}
          />
        </Field>
        <Field id="c-phone" label="Telefon">
          <input
            id="c-phone"
            type="tel"
            value={contact.phone}
            onChange={(e) => update((d) => (d.contact.phone = e.target.value))}
          />
        </Field>
        <Field id="c-whatsapp" label="WhatsApp numarası" hint="Ülke koduyla, boşluksuz. Örnek: 905321234567">
          <input
            id="c-whatsapp"
            inputMode="numeric"
            value={contact.whatsapp}
            onChange={(e) => update((d) => (d.contact.whatsapp = e.target.value.replace(/\D/g, "")))}
          />
        </Field>
        <Field id="c-instagram" label="Instagram kullanıcı adı">
          <input
            id="c-instagram"
            value={contact.instagram}
            onChange={(e) => update((d) => (d.contact.instagram = e.target.value))}
          />
        </Field>
      </div>
    </section>
  )
}

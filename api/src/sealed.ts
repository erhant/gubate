import type { SiteData } from "./types.js"

// Prices are for the painter's eyes only. The API never sends them to visitors, but that is not
// enough: the stored document lies in a public Blob store, on the same host as the painting images,
// so anyone who works out its address can read it. The prices are therefore taken out of the
// paintings before the document is stored and kept in it encrypted, under a key made from
// SESSION_SECRET. Changing that secret makes the stored prices unreadable.

/** the document as it is stored: no painting carries a price, and `sealed` holds them all */
export type StoredSite = SiteData & { sealed?: string }

async function key(): Promise<CryptoKey | null> {
  const secret = process.env.SESSION_SECRET ?? ""
  if (secret.length < 32) return null
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`prices:${secret}`))
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])
}

const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64")
const decode = (text: string) => new Uint8Array(Buffer.from(text, "base64"))

// Prices that could not be read (the secret was changed) are not thrown away: as long as no new
// price is entered they are stored again as they are, and can be read once the old secret is back.
let unreadable: string | null = null

/** Prepares a document for storage: prices leave the paintings and go into `sealed`. */
export async function seal(doc: SiteData): Promise<StoredSite> {
  const prices: Record<string, number> = {}
  for (const p of doc.paintings) if (p.price !== null) prices[p.id] = p.price
  const bare = { ...doc, paintings: doc.paintings.map((p) => ({ ...p, price: null })) }
  if (Object.keys(prices).length === 0) return unreadable ? { ...bare, sealed: unreadable } : bare
  const k = await key()
  // the admin panel does not work without the secret either, so this is never reached in practice
  if (!k) throw new Error("prices cannot be stored without SESSION_SECRET")
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const text = new TextEncoder().encode(JSON.stringify(prices))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, text))
  unreadable = null
  return { ...bare, sealed: `${encode(iv)}.${encode(data)}` }
}

/** Puts the prices back on the paintings of a document read from storage. */
export async function unseal(stored: StoredSite): Promise<SiteData> {
  const { sealed, ...doc } = stored
  if (!sealed) return doc
  try {
    const k = await key()
    if (!k) throw new Error("no secret")
    const [iv, data] = sealed.split(".")
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv ?? "") }, k, decode(data ?? ""))
    const prices = JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>
    unreadable = null
    return {
      ...doc,
      paintings: doc.paintings.map((p) => {
        const price = prices[p.id]
        return { ...p, price: typeof price === "number" && Number.isFinite(price) ? price : null }
      }),
    }
  } catch {
    // the site itself does not need prices, so it keeps working
    console.error("the stored prices could not be read: has SESSION_SECRET changed?")
    unreadable = sealed
    return doc
  }
}

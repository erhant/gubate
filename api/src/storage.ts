import type { SiteData } from "./types.js"

/**
 * Where the site document and the images live.
 * - On Vercel (a Blob store is connected): Vercel Blob.
 * - Locally: files under api/.data, images served from /uploads/*.
 */
export interface Storage {
  kind: "blob" | "local" | "none"
  /**
   * `fresh` must return the document as of the latest write, with no cache in between. The admin
   * panel needs that: it checks for conflicting edits against what it reads here.
   */
  readSite(fresh?: boolean): Promise<SiteData | null>
  /**
   * Stores the document as save number `data.rev`. Throws StaleWriteError if a save with that
   * number already exists, which means somebody else saved in the meantime.
   */
  writeSite(data: SiteData): Promise<void>
  /** stores an image and returns its public URL */
  putImage(name: string, body: ArrayBuffer, contentType: string): Promise<string>
  /** deletes images previously returned by putImage; other URLs are ignored */
  deleteImages(urls: string[]): Promise<void>
  /** local only: raw bytes for GET /uploads/:name */
  readUpload?(name: string): Promise<{ body: ArrayBuffer; contentType: string } | null>
}

const SITE_PATH = "data/site.json"
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]{0,120}$/

export function safeName(name: string): string | null {
  const n = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+/, "")
  return SAFE_NAME.test(n) ? n : null
}

/** Somebody else saved first: the save number this write wanted is already taken. */
export class StaleWriteError extends Error {}

// Every save is written twice: under its own numbered name, which is never reused, and over the
// pointer (data/site.json) that visitors read. A file that is overwritten in place can be served
// from cache for up to a minute after a write, so the pointer alone cannot tell what the latest
// save is. A numbered file has a unique address and is never stale.
//
// Uploading and listing count against a small monthly allowance ("advanced operations"), while
// looking a file up by name does not. So nothing here lists the store: the latest save is found by
// starting at the number the pointer knows and asking for the next ones by name until one is missing.
const REVISIONS = "data/rev/"
// The walk forward from a lagging pointer needs every save made since that pointer was written, so
// far more are kept than anyone can make in the minute the pointer may lag.
const KEEP_REVISIONS = 60
/** how far past the pointer the latest save is looked for */
const MAX_AHEAD = 60
const revisionPath = (rev: number) => `${REVISIONS}site-${String(rev).padStart(8, "0")}.json`

function blobStorage(): Storage {
  // imported lazily so local development does not need Blob credentials
  const sdk = () => import("@vercel/blob")

  /** The address of a file by its name, or null if there is no such file. */
  const find = async (pathname: string, bust = false): Promise<string | null> => {
    const { head, BlobNotFoundError } = await sdk()
    try {
      const meta = await head(pathname)
      // for a file that is overwritten in place: a new address for every new content
      return bust ? `${meta.url}?v=${encodeURIComponent(meta.etag ?? Date.now())}` : meta.url
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null
      throw e
    }
  }
  const fetchJson = async (url: string): Promise<SiteData | null> => {
    const res = await fetch(url, { cache: "no-store" })
    return res.ok ? ((await res.json()) as SiteData) : null
  }

  return {
    kind: "blob",
    async readSite(fresh = false) {
      const pointerUrl = await find(SITE_PATH, true)
      const pointer = pointerUrl ? await fetchJson(pointerUrl) : null
      if (!fresh) return pointer
      // the pointer may be a minute behind: walk forward through the saves made since
      let rev = Number.isSafeInteger(pointer?.rev) ? (pointer!.rev as number) : 0
      let latestUrl: string | null = null
      for (let i = 0; i < MAX_AHEAD; ++i) {
        const url = await find(revisionPath(rev + 1))
        if (!url) break
        latestUrl = url
        ++rev
      }
      return latestUrl ? ((await fetchJson(latestUrl)) ?? pointer) : pointer
    },
    async writeSite(data) {
      const { put, del } = await sdk()
      const body = JSON.stringify(data)
      const path = revisionPath(data.rev)
      try {
        // without allowOverwrite this fails if the number is taken: two saves can never both win it
        await put(path, body, { access: "public", contentType: "application/json" })
      } catch (e) {
        if (await find(path).catch(() => null)) throw new StaleWriteError()
        throw e
      }
      // the pointer is what visitors read; a minute of staleness is fine for them
      await put(SITE_PATH, body, {
        access: "public",
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 60,
      })
      // older saves are kept for a while as backups; deleting costs nothing and a missing file is not an error
      if (data.rev > KEEP_REVISIONS)
        await del(revisionPath(data.rev - KEEP_REVISIONS)).catch((e) => console.error("could not prune", e))
    },
    async putImage(name, body, contentType) {
      const { put } = await sdk()
      // every upload gets its own name and is never changed, so browsers may keep it for a year
      const blob = await put(`paintings/${name}`, body, {
        access: "public",
        addRandomSuffix: true,
        contentType,
        cacheControlMaxAge: 31_536_000,
      })
      return blob.url
    },
    async deleteImages(urls) {
      const mine = urls.filter((u) => u.startsWith("https://") && u.includes(".blob.vercel-storage.com/"))
      if (!mine.length) return
      const { del } = await sdk()
      await del(mine)
    },
  }
}

function localStorage(): Storage {
  const dir = process.env.DATA_DIR ?? ".data"
  const fs = () => import("node:fs/promises")
  const types: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }
  const read = async (): Promise<SiteData | null> => {
    const { readFile } = await fs()
    try {
      return JSON.parse(await readFile(`${dir}/site.json`, "utf8")) as SiteData
    } catch {
      return null
    }
  }
  return {
    kind: "local",
    readSite: read,
    async writeSite(data) {
      const { mkdir, writeFile } = await fs()
      const current = await read()
      if (current && Number.isSafeInteger(current.rev) && current.rev >= data.rev) throw new StaleWriteError()
      await mkdir(dir, { recursive: true })
      await writeFile(`${dir}/site.json`, JSON.stringify(data, null, 2))
    },
    async putImage(name, body) {
      const { mkdir, writeFile } = await fs()
      await mkdir(`${dir}/uploads`, { recursive: true })
      const dot = name.lastIndexOf(".")
      const unique = `${name.slice(0, dot)}-${crypto.randomUUID().slice(0, 8)}${name.slice(dot)}`
      await writeFile(`${dir}/uploads/${unique}`, new Uint8Array(body))
      return `/uploads/${unique}`
    },
    async deleteImages(urls) {
      const { unlink } = await fs()
      for (const u of urls) {
        const name = u.startsWith("/uploads/") ? safeName(u.slice("/uploads/".length)) : null
        if (name) await unlink(`${dir}/uploads/${name}`).catch(() => {})
      }
    },
    async readUpload(name) {
      const safe = safeName(name)
      if (!safe) return null
      const { readFile } = await fs()
      try {
        const buf = await readFile(`${dir}/uploads/${safe}`)
        const ext = safe.slice(safe.lastIndexOf(".") + 1)
        return {
          body: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
          contentType: types[ext] ?? "application/octet-stream",
        }
      } catch {
        return null
      }
    },
  }
}

/** Thrown when something must be stored but no storage is connected (Vercel without a Blob store). */
export class StorageNotConfiguredError extends Error {
  constructor() {
    super("No storage is configured: connect a Vercel Blob store to the project.")
  }
}

/**
 * Vercel's filesystem is read-only, so local files are not an option there. Without a Blob
 * store the site still renders (from the empty seed), and any save fails with a clear error.
 */
function noStorage(): Storage {
  const fail = async (): Promise<never> => {
    throw new StorageNotConfiguredError()
  }
  return { kind: "none", readSite: async () => null, writeSite: fail, putImage: fail, deleteImages: async () => {} }
}

export function createStorage(): Storage {
  const hasBlob = !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN)
  if (hasBlob) return blobStorage()
  return process.env.VERCEL ? noStorage() : localStorage()
}

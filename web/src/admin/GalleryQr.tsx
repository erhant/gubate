import { useEffect, useMemo, useState } from "react"
import { qrCode } from "../qr"
import { SEAL_OUTLINE, SEAL_SIZE } from "../Seal"
import { SITE_URL } from "../site"

const URL = `${SITE_URL}/#/galeri`
/** light modules around the code, which scanners need */
const QUIET = 4
/** the red frame around the quiet zone, in modules */
const FRAME = 1
const SEAL = "#b3261e"

/**
 * Modules cleared in the middle for the seal, per side. The code is made at the strongest error
 * correction level, which can lose close to a third of itself; this takes well under a tenth.
 * Odd, so that it sits on whole modules of a code whose side is always odd.
 */
const markSide = (size: number) => {
  const side = Math.round(size * 0.27)
  return side % 2 ? side : side - 1
}

/** The code as a PNG, large enough to print, with her seal in the middle and a frame in its red. */
function picture(modules: boolean[][]): string {
  const inset = QUIET + FRAME
  const count = modules.length + inset * 2
  // a whole number of pixels per module keeps the edges sharp
  const px = Math.floor(1200 / count)
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = px * count
  const ctx = canvas.getContext("2d")
  if (!ctx) return ""
  ctx.fillStyle = SEAL
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  // the quiet zone stays white: scanners need it, so the frame goes outside it
  ctx.fillStyle = "#fff"
  ctx.fillRect(FRAME * px, FRAME * px, canvas.width - FRAME * px * 2, canvas.height - FRAME * px * 2)
  ctx.fillStyle = "#16161a"
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + inset) * px, (y + inset) * px, px, px)
    })
  )
  // her seal in the middle, on a white square that covers whole modules
  const side = markSide(modules.length)
  const from = (inset + (modules.length - side) / 2) * px
  ctx.fillStyle = "#fff"
  ctx.fillRect(from, from, side * px, side * px)
  const padding = px * 0.6
  const scale = (side * px - padding * 2) / SEAL_SIZE
  ctx.save()
  ctx.translate(from + padding, from + padding)
  ctx.scale(scale, scale)
  ctx.fillStyle = SEAL
  ctx.fill(new Path2D(SEAL_OUTLINE), "evenodd")
  ctx.restore()
  return canvas.toDataURL("image/png")
}

function Dialog({ onClose }: { onClose: () => void }) {
  // an ordinary picture, so that pressing and holding it on a phone offers to save or share it
  const src = useMemo(() => picture(qrCode(URL)), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // no close button: a tap outside the box or Escape closes it
  return (
    <div className="qr-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="qr" role="dialog" aria-modal="true" aria-label="Galerinin QR kodu">
        <img src={src} alt={`${URL} adresinin QR kodu`} />
      </div>
    </div>
  )
}

/** A button that shows the QR code of the gallery, for cards, labels and exhibitions. */
export function GalleryQr() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="button paper" onClick={() => setOpen(true)}>
        QR kod
      </button>
      {open && <Dialog onClose={() => setOpen(false)} />}
    </>
  )
}

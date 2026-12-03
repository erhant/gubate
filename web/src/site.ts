// Facts about the studio that do not change, so they are not editable in the admin panel.

/** The address QR codes point to, so a code made on a preview or local copy still opens the real site. */
export const SITE_URL = "https://gubate.com"

/** The paragraph of the home page until the stored one arrives; the same text the server starts from. */
export const HOME_TEXT =
  "Gubate Sanat Gelişim, Gülçin Balta Tezcan'ın çalışma atölyesidir. Atölyede halen çeşitli tekniklerle resim ve Cut-Out Canlandırma Film çalışmaları yapmaktadır."

export const ADDRESS = "Şehit Erdoğan İban Sokak No 20, Akal Sitesi C Blok Daire 1, Akatlar, Beşiktaş, İstanbul"

// The map is searched by street and district only: block and flat numbers confuse the geocoder.
const MAP_QUERY = encodeURIComponent("Şehit Erdoğan İban Sokak No 20, Akatlar, Beşiktaş, İstanbul")
export const MAP_EMBED_URL = `https://www.google.com/maps?q=${MAP_QUERY}&z=16&hl=tr&output=embed`
export const MAP_LINK_URL = `https://www.google.com/maps/search/?api=1&query=${MAP_QUERY}`

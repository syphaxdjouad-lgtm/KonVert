// ─── Normalisation des URLs d'images produit ────────────────────────────────
// Amazon sert sa galerie en vignettes : "61NxL-t-EFL._SS64_.jpg" = 64×64 px.
// Le segment "._<modificateurs>_" avant l'extension pilote le redimensionnement
// côté CDN ; sans lui, on obtient l'image d'origine (500 px+ vérifié le
// 04/12/2026 sur m.media-amazon.com). Formats vus : _SS64_, _AC_US40_,
// _SX38_SY50_CR,0,0,38,50_, _AC_SL1500_.

const AMAZON_IMAGE_HOST = /(^|\.)(media-amazon\.com|images-amazon\.com|ssl-images-amazon\.com)$/i
const AMAZON_SIZE_SEGMENT = /\._[A-Za-z0-9,_-]+_\.(jpe?g|png|webp|gif)$/i

export function toFullSizeImageUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  if (AMAZON_IMAGE_HOST.test(parsed.hostname)) {
    parsed.pathname = parsed.pathname.replace(AMAZON_SIZE_SEGMENT, '.$1')
    return parsed.toString()
  }
  return url
}

// Vignettes qu'on ne sait pas agrandir : utiles nulle part dans une page.
const THUMBNAIL_MARKERS = [
  /150x150/i,
  /[_.-](?:[1-9]\d?|1[0-4]\d)x(?:[1-9]\d?|1[0-4]\d)(?:q\d+)?\.(?:jpe?g|png|webp)/i, // _50x50.jpg, _80x80q75.jpg
  /\._(?:SS|SX|SY|US|SR)\d{1,2}_/i,
]

export function isThumbnailUrl(url: string): boolean {
  return THUMBNAIL_MARKERS.some((re) => re.test(url))
}

/** Agrandit les vignettes connues, retire celles qu'on ne peut pas agrandir, dédoublonne. */
export function normalizeProductImages(images: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const img of images) {
    const full = toFullSizeImageUrl(img)
    if (isThumbnailUrl(full)) continue
    if (seen.has(full)) continue
    seen.add(full)
    out.push(full)
  }
  return out
}

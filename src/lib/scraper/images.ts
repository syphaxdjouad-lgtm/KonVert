// ─── Normalisation des URLs d'images produit ────────────────────────────────
// Amazon sert sa galerie en vignettes : "61NxL-t-EFL._SS64_.jpg" = 64×64 px.
// Le segment "._<modificateurs>_" avant l'extension pilote le redimensionnement
// côté CDN ; sans lui, on obtient l'image d'origine (500 px+ vérifié le
// 04/12/2026 sur m.media-amazon.com). Formats vus : _SS64_, _AC_US40_,
// _SX38_SY50_CR,0,0,38,50_, _AC_SL1500_.

const AMAZON_IMAGE_HOST = /(^|\.)(media-amazon\.com|images-amazon\.com|ssl-images-amazon\.com)$/i
const AMAZON_SIZE_SEGMENT = /\._[A-Za-z0-9,_-]+_\.(jpe?g|png|webp|gif)$/i

// Shopify sert ses images depuis cdn.shopify.com ou <boutique>/cdn/shop/ :
// - ancien format : suffixe avant l'extension (_375x400, _small, _grande,
//   _1024x1024@2x, _300x_crop_center) ; sans lui, image d'origine ;
// - format récent : paramètres ?width=375&height=400&crop=center.
// Cas prod 05/12/2026 : une boutique Shopify ne donnait qu'une image 375×400.
const SHOPIFY_SIZE_SUFFIX =
  /_(?:\d{2,4}x\d{0,4}|x\d{2,4}|pico|icon|thumb|small|compact|medium|large|grande|master)(?:_crop_[a-z]+)?(?:@\dx)?(?=\.(?:jpe?g|png|webp|gif|avif)$)/i
const SHOPIFY_MIN_WIDTH = 1200

// AliExpress : "Sxxx.jpg_220x220q75.jpg_.webp" = vignette redimensionnée de
// "Sxxx.jpg" (CDN alicdn / aliexpress-media).
const ALI_IMAGE_HOST = /(^|\.)(alicdn\.com|aliexpress-media\.com)$/i
const ALI_SIZE_SUFFIX = /(\.(?:jpe?g|png|webp))_[^/]*$/i

function isShopifyCdn(u: URL): boolean {
  return u.hostname === 'cdn.shopify.com' || u.pathname.startsWith('/cdn/shop/')
}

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
  if (ALI_IMAGE_HOST.test(parsed.hostname)) {
    parsed.pathname = parsed.pathname.replace(ALI_SIZE_SUFFIX, '$1')
    return parsed.toString()
  }
  if (isShopifyCdn(parsed)) {
    parsed.pathname = parsed.pathname.replace(SHOPIFY_SIZE_SUFFIX, '')
    const width = Number(parsed.searchParams.get('width'))
    if (parsed.searchParams.has('width') && !(width >= 1000)) parsed.searchParams.set('width', String(SHOPIFY_MIN_WIDTH))
    parsed.searchParams.delete('height')
    parsed.searchParams.delete('crop')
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
    const key = dedupKey(full)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(full)
  }
  return out
}

// Même image servie en http/https ou, sur Shopify, avec un autre ?width= /
// ?v= : une seule entrée dans la galerie.
function dedupKey(url: string): string {
  try {
    const u = new URL(url)
    if (isShopifyCdn(u)) return `${u.hostname}${u.pathname}`
    return `${u.hostname}${u.pathname}${u.search}`
  } catch {
    return url
  }
}

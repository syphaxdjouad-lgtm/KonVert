import { normalizeProductImages } from './images'

// ─── Galerie d'images d'une page produit HTML ────────────────────────────────
// Cas prod 05/12/2026 : une seule image récupérée sur AliExpress (1200×1200)
// et sur une boutique Shopify (375×400), parce que le parseur HTML ne lisait
// que le premier og:image. Ici on rassemble, dans cet ordre : images JSON-LD
// (passées par l'appelant), tous les og:image, la liste AliExpress
// `imagePathList`, puis les <img> d'une galerie évidente (classe gallery /
// product-media / zoom…, ou attribut data-zoom-image / data-large_image).

export const MAX_GALLERY_IMAGES = 8

const NON_PRODUCT_PATH = /(?:^|[/_.-])(?:logos?|icons?|sprites?|avatars?|favicons?|badges?|flags?|payments?|placeholders?|spinner|loader|loading|blank|pixel)(?:[/_.-]|\d|$)/i
const NON_PRODUCT_EXT = /\.(?:svg|ico|gif)$/i
const MIN_DECLARED_SIZE = 200

/** Logo, icône, sprite, avatar, pictogramme de paiement… : jamais une photo produit. */
export function isNonProductImageUrl(url: string): boolean {
  try {
    const path = new URL(url).pathname.toLowerCase()
    return NON_PRODUCT_EXT.test(path) || NON_PRODUCT_PATH.test(path)
  } catch {
    return true
  }
}

function toAbsolute(raw: string, baseUrl?: string): string | null {
  const v = raw.trim().replace(/&amp;/g, '&')
  if (!v || v.startsWith('data:')) return null
  try {
    if (v.startsWith('//')) return new URL(`https:${v}`).toString()
    const u = baseUrl ? new URL(v, baseUrl) : new URL(v)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    // og:image est souvent en http (Shopify) : la page générée est en https,
    // une image http y serait bloquée (contenu mixte).
    u.protocol = 'https:'
    return u.toString()
  } catch {
    return null
  }
}

function metaContents(html: string, names: string[]): string[] {
  const out: string[] = []
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase()
    const content = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1]
    if (name && content && names.includes(name)) out.push(content)
  }
  return out
}

function aliExpressImageList(html: string): string[] {
  const list = html.match(/"imagePathList"\s*:\s*\[([^\]]*)\]/)?.[1]
  if (!list) return []
  return [...list.matchAll(/"((?:https?:)?\/\/[^"]+)"/g)].map((m) => m[1]!.replace(/\\u002F/gi, '/'))
}

const GALLERY_CLASS = /\b(?:class|id)\s*=\s*["'][^"']*(?:gallery|carousel|slider|slideshow|swiper-slide|product[-_ ]*(?:media|image|img|photo|gallery|featured|single)|zoom)[^"']*["']/i
const ZOOM_ATTRS = ['data-zoom-image', 'data-large_image', 'data-zoom', 'data-full', 'data-src-zoom', 'data-large']

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, 'i'))
  return m?.[1] ?? null
}

function largestFromSrcset(srcset: string): string | null {
  let best: { url: string; w: number } | null = null
  for (const part of srcset.split(',')) {
    const [url, desc] = part.trim().split(/\s+/)
    if (!url) continue
    const w = desc?.endsWith('w') ? parseInt(desc, 10) : desc?.endsWith('x') ? parseFloat(desc) * 1000 : 0
    if (!best || w > best.w) best = { url, w }
  }
  return best?.url ?? null
}

function galleryImgTags(html: string): string[] {
  const out: string[] = []
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const zoom = ZOOM_ATTRS.map((a) => attr(tag, a)).find((v): v is string => !!v)
    if (!zoom && !GALLERY_CLASS.test(tag)) continue
    const w = Number(attr(tag, 'width'))
    const h = Number(attr(tag, 'height'))
    if ((w > 0 && w < MIN_DECLARED_SIZE) || (h > 0 && h < MIN_DECLARED_SIZE)) continue
    const srcset = attr(tag, 'data-srcset') ?? attr(tag, 'srcset')
    const src = zoom ?? (srcset ? largestFromSrcset(srcset) : null) ?? attr(tag, 'data-src') ?? attr(tag, 'src')
    if (src) out.push(src)
  }
  return out
}

/**
 * Galerie dédoublonnée, pleine taille, sans logos ni icônes, plafonnée à 8.
 * `primary` (images JSON-LD ou LLM) passe en premier : c'est la source la plus
 * structurée, son ordre est celui de la fiche.
 */
export function extractGalleryImages(html: string, opts: { primary?: string[]; baseUrl?: string } = {}): string[] {
  const candidates = [
    ...(opts.primary ?? []),
    ...metaContents(html, ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image']),
    ...aliExpressImageList(html),
    ...galleryImgTags(html),
  ]
  const absolute = candidates
    .map((c) => toAbsolute(c, opts.baseUrl))
    .filter((u): u is string => u !== null && !isNonProductImageUrl(u))
  return normalizeProductImages(absolute).slice(0, MAX_GALLERY_IMAGES)
}

import { extractSocialLinks } from '../social-links'
import type { ScrapedProduct } from '@/types'
import { isJunkText } from '../junk'
import { extractGalleryImages } from '../gallery'
import { CURRENCY_MARK, normalizeCurrency, readCurrency } from '@/lib/price/currency'
import { isPartialPrice, parseMachinePrice, parsePrice } from '@/lib/price/parse-price'

// ─── Détection titres génériques (page bloquée / hallucination LLM) ─────────
// Un titre = nom du domaine signifie qu'on a hit une page splash anti-bot.
// Un titre placeholder ("Product Title", "Women Summer Dress") = LLM Firecrawl
// invente quand il ne voit rien d'utile. On rejette dans les deux cas et on
// tombe sur le fallback HTML/markdown qui parse les vraies données du DOM.

const GENERIC_DOMAIN_TITLES = new Set([
  'aliexpress', 'aliexpress.com', 'ali express',
  'amazon', 'amazon.com', 'amazon.fr', 'amazon.de', 'amazon.co.uk',
  'alibaba', 'alibaba.com',
  'shopify', 'etsy', 'ebay', 'ebay.com',
  'cdiscount', 'fnac', 'temu',
  'home', 'homepage', 'index',
  'product title', 'product name', 'product', 'untitled', 'untitled product',
  'sample product', 'sample product title', 'default product', 'example product',
  'demo product', 'unnamed product', 'no title', 'item name', 'product description',
  'women summer dress', 'men t-shirt', 'women dress', 'men shirt',
])

export function isGenericDomainTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase()
  if (GENERIC_DOMAIN_TITLES.has(normalized)) return true
  if (normalized.length < 6 && !/\d/.test(normalized)) return true
  return false
}

// ─── Premier prix d'un texte libre ──────────────────────────────────────────
// Nombre complet avec ses séparateurs de milliers (« 1 299,00 », « 1.299,00 »,
// « 1,299.00 »), collé à une devise, avant ou après. Le premier trouvé gagne,
// sauf mensualité ou lot (« 3 x 29,90 € »).
const D = '[\\d\\u0660-\\u0669\\u06f0-\\u06f9]'
const NUMBER = new RegExp(
  `${D}{1,2}(?:,${D}{2})+,${D}{3}(?!${D})|${D}{1,3}(?:[ \\u00a0\\u202f.,'’\\u066c]${D}{3})+(?:[.,\\u066b]${D}{1,3})?(?!${D})|${D}+(?:[.,\\u066b]${D}{1,3})?(?!${D})`, 'g')
const MARK_AFTER = new RegExp(`^\\s*(?:${CURRENCY_MARK})`)
// Une devise déjà collée au montant précédent (« 29,90 € 5 ans ») est la sienne.
const MARK_BEFORE = new RegExp(`(?<!${D}\\s*)(?:${CURRENCY_MARK})\\s*$`)

type TextPrice = { price: string | null } & Pick<ScrapedProduct, 'currency' | 'currency_uncertain'>

function findPriceInText(text: string): TextPrice {
  for (const m of text.matchAll(NUMBER)) {
    const before = text.slice(Math.max(0, m.index - 24), m.index)
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 24)
    const mark = MARK_BEFORE.exec(before)?.[0] ?? null
    const next = MARK_AFTER.exec(after)?.[0] ?? null
    if ((mark === null && next === null) || isPartialPrice(before, after)) continue
    const { code, certain } = readCurrency(mark !== null ? `${mark}${m[0]}` : `${m[0]}${next}`)
    return { price: parsePrice(m[0], code), ...(code ? { currency: code } : {}), ...(certain ? {} : { currency_uncertain: true }) }
  }
  return { price: null }
}

// ─── Parser markdown : 1er h1 + recherche de prix ───────────────────────────

export function parseProductFromMarkdown(md: string): Omit<ScrapedProduct, 'source_url'> | null {
  const h1Match = md.match(/^#\s+(.+)$/m) || md.match(/^##\s+(.+)$/m)
  const title = h1Match?.[1]?.trim().replace(/[*_`]/g, '') || ''
  if (!title) return null

  const found = findPriceInText(md)

  const paragraphs = md.split('\n\n').filter(p => {
    const t = p.trim()
    // isJunkText : sans lui, le premier bloc venu (lien d'accessibilité
    // « - [I'm shopping for...](…) » sur AliExpress) devenait la description.
    return t && !t.startsWith('#') && !t.startsWith('![') && !t.startsWith('|') && t.length > 20 && !isJunkText(t)
  })
  const description = paragraphs[0]?.replace(/[*_`]/g, '').trim().slice(0, 500) || ''

  const imageRegex = /!\[[^\]]*\]\(([^)]+)\)/g
  const images: string[] = []
  let m: RegExpExecArray | null
  while ((m = imageRegex.exec(md)) !== null) {
    if (m[1].startsWith('http')) images.push(m[1])
  }

  return {
    title:          title.slice(0, 200),
    description,
    images:         images.slice(0, 8),
    ...found,
    original_price: null,
    variants:       [],
    rating:         null,
    reviews_count:  null,
  }
}

// ─── Parser HTML : JSON-LD prioritaire, sinon og:title + h1 ─────────────────

export function parseProductFromHtml(html: string, baseUrl?: string): Omit<ScrapedProduct, 'source_url'> | null {
  const parsed = parseProductFromHtmlCore(html, baseUrl)
  if (!parsed) return null
  const social = extractSocialLinks(html)
  return social.length > 0 ? { ...parsed, social_links: social } : parsed
}

function parseProductFromHtmlCore(html: string, baseUrl?: string): Omit<ScrapedProduct, 'source_url'> | null {
  const jsonLd = extractJsonLdProduct(html, baseUrl)
  // Galerie complète : JSON-LD d'abord, puis og:image multiples, liste
  // AliExpress et <img> de galerie (cas prod 05/12 : une seule image).
  if (jsonLd && jsonLd.title) return { ...jsonLd, images: extractGalleryImages(html, { primary: jsonLd.images, baseUrl }) }

  // og:title est curated par le site pour le partage social → c'est le titre
  // le plus fiable. Sur AliExpress, h1 est souvent vide en SSR (rendu JS),
  // alors qu'og:title contient le vrai nom du produit.
  const getMeta = (name: string): string => {
    const m = html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`, 'i'))
    return m?.[1] || ''
  }

  const ogTitle = getMeta('og:title')
  const h1Match = html.match(/<h1[^>]*>([^<]+)<\/h1>/i)
  const titleTagMatch = html.match(/<title>([^<]+)<\/title>/i)
  const rawTitle = ogTitle || h1Match?.[1]?.trim() || titleTagMatch?.[1]?.trim() || ''
  if (!rawTitle) return null

  // Nettoyage des suffixes type " - AliExpress 66" / " | Amazon.com" / " - Etsy"
  const title = rawTitle
    .replace(/\s*[-–|]\s*(AliExpress|Amazon[.\w]*|Etsy|eBay|Shopify|Alibaba|Cdiscount|Fnac|Temu)(\s+\d+)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!title) return null

  const description = getMeta('og:description') || getMeta('description')
  const currency = normalizeCurrency(getMeta('product:price:currency') || getMeta('og:price:currency'))
  const price = parseMachinePrice(getMeta('product:price:amount') || getMeta('og:price:amount') || null, currency)

  return {
    title:          title.slice(0, 200),
    description:    description.slice(0, 1000),
    images:         extractGalleryImages(html, { baseUrl }),
    price,
    original_price: null,
    ...(currency ? { currency } : {}),
    variants:       [],
    rating:         null,
    reviews_count:  null,
  }
}

// ─── JSON-LD parser (schema.org Product) ─────────────────────────────────────
// Amazon, AliExpress, Shopify, Etsy, eBay, Cdiscount exposent presque toujours
// les infos produit dans <script type="application/ld+json"> au format Product.

function extractJsonLdProduct(html: string, pageUrl?: string): Omit<ScrapedProduct, 'source_url'> | null {
  const matches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
  if (matches.length === 0) return null

  for (const m of matches) {
    try {
      const raw = m[1].trim()
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const products = flattenJsonLd(parsed)
      const product = products.find(p => isProductLike(p))
      if (!product) continue

      // JSON-LD AliExpress inclut un suffixe " - AliExpress 36" dans le `name`
      // (numéro = page count interne). On nettoie comme pour og:title.
      const rawJsonLdTitle = String(product.name || product.title || '').trim()
      const title = rawJsonLdTitle
        .replace(/\s*[-–|]\s*(AliExpress|Amazon[.\w]*|Etsy|eBay|Shopify|Alibaba|Cdiscount|Fnac|Temu)(\s+\d+)?\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim()
      if (!title) continue

      const description = String(product.description || '').trim()

      const imagesRaw = product.image || product.images || []
      const images: string[] = []
      const collectImage = (v: unknown) => {
        if (typeof v === 'string') images.push(v)
        else if (v && typeof v === 'object' && 'url' in (v as Record<string, unknown>)) {
          images.push(String((v as Record<string, unknown>).url))
        }
      }
      if (Array.isArray(imagesRaw)) imagesRaw.forEach(collectImage)
      else collectImage(imagesRaw)

      // `highPrice` = variante la plus chère, jamais un ancien prix : une gamme
      // de 20 à 80 € s'affichait « 20 €, 80 € barré, -75 % ».
      const offers = product.offers
      const offer = (Array.isArray(offers) ? pickOffer(offers, pageUrl) : offers) as Record<string, unknown> | null | undefined
      const offered = readOffer(offer)

      const aggregateRating = product.aggregateRating as Record<string, unknown> | undefined
      const rating = aggregateRating?.ratingValue ? Number(aggregateRating.ratingValue) : null
      const reviewsCount = aggregateRating?.reviewCount
        ? Number(aggregateRating.reviewCount)
        : aggregateRating?.ratingCount
        ? Number(aggregateRating.ratingCount)
        : null

      return {
        title:          title.slice(0, 200),
        description:    description.slice(0, 1000),
        images:         images.slice(0, 8),
        ...offered,
        original_price: null,
        variants:       [],
        rating:         Number.isFinite(rating) ? rating : null,
        reviews_count:  Number.isFinite(reviewsCount) ? reviewsCount : null,
      }
    } catch {
      continue
    }
  }

  return null
}

function readOffer(offer: Record<string, unknown> | null | undefined): TextPrice {
  if (!offer || typeof offer !== 'object') return { price: null }
  const specs = [offer.priceSpecification].flat()
  const spec = specs.find((s): s is Record<string, unknown> => !!s && typeof s === 'object')
  const raw = offer.price ?? offer.lowPrice ?? spec?.price
  const given = normalizeCurrency(offer.priceCurrency ?? spec?.priceCurrency)
  const read = readCurrency(raw)
  const currency = given ?? read.code
  return {
    price: parseMachinePrice(raw, currency),
    ...(currency ? { currency } : {}),
    ...(!given && read.found && !read.certain ? { currency_uncertain: true } : {}),
  }
}

// Une offre par variante (Shopify, WooCommerce) : offers[0] n'est pas
// forcément la variante affichée (cas prod 05/12/2026 : 22,9 € au lieu de
// 20,90 €). Ordre : variante de l'URL (?variant=<id>), puis première offre
// en stock, puis la première.
function pickOffer(offers: unknown[], pageUrl?: string): unknown {
  const objs = offers.filter((o): o is Record<string, unknown> => !!o && typeof o === 'object')
  let variantId: string | null = null
  try {
    variantId = pageUrl ? new URL(pageUrl).searchParams.get('variant') : null
  } catch {
    variantId = null
  }
  if (variantId) {
    const match = objs.find((o) => {
      try {
        return typeof o.url === 'string' && new URL(o.url, pageUrl).searchParams.get('variant') === variantId
      } catch {
        return false
      }
    })
    if (match) return match
  }
  return objs.find((o) => typeof o.availability === 'string' && /instock/i.test(o.availability)) ?? objs[0]
}

function flattenJsonLd(node: unknown): Record<string, unknown>[] {
  if (!node) return []
  if (Array.isArray(node)) return node.flatMap(flattenJsonLd)
  if (typeof node !== 'object') return []
  const obj = node as Record<string, unknown>
  if (Array.isArray(obj['@graph'])) return flattenJsonLd(obj['@graph'])
  return [obj]
}

function isProductLike(obj: Record<string, unknown>): boolean {
  const type = obj['@type']
  if (!type) return false
  const types = Array.isArray(type) ? type : [type]
  return types.some(t => typeof t === 'string' && /^product/i.test(t))
}

// ─── Type d'erreur provider avec partial data ───────────────────────────────
// Chaque provider peut throw avec une donnée partielle attachée — l'orchestrator
// agrège le meilleur partial vu pour le retourner en mode dégradé si tout échoue.

export class ProviderError extends Error {
  partial?: ScrapedProduct
  constructor(message: string, partial?: ScrapedProduct) {
    super(message)
    this.name = 'ProviderError'
    this.partial = partial
  }
}

// Score d'une extraction partielle — utilisé par l'orchestrator pour garder
// le "best of all attempts" : titre = 1pt, prix = 2pt, jusqu'à 5 images = 5pt.
export function scorePartial(p: ScrapedProduct): number {
  return (p.title ? 1 : 0) + Math.min(p.images.length, 5) + (p.price ? 2 : 0)
}

import type { ScrapedProduct } from '@/types'
import { ProviderError } from './_shared'
import { isPublicHttpUrl } from '@/lib/security/url-allow'
import { safeFetch, readTextCapped } from '@/lib/security/safe-fetch'
import { decodeBasicEntities } from '../junk'
import { parseMachinePrice } from '@/lib/price/parse-price'
import { normalizeCurrency } from '@/lib/price/currency'

// ─── Fournisseur Shopify : endpoint public /products/<handle>.json ──────────
// Toute boutique Shopify (myshopify.com ou domaine perso) sert la fiche produit
// en JSON sans clé. Cas prod 05/12/2026 : une fiche Shopify standard échouait
// (422 après 25 s) dans la cascade Firecrawl/ScrapingBee alors que ce JSON
// donne titre, description, prix, galerie complète et variantes en une requête.
// On ne se fie pas au nom de domaine : la boutique est Shopify si et seulement
// si ce JSON répond avec un objet `product` valide.

const PRODUCT_PATH = /(?:^|\/)products\/([A-Za-z0-9][A-Za-z0-9._%-]*?)(?:\.(?:json|js|html))?\/?$/
const MAX_REDIRECTS = 2
const MAX_IMAGES = 8

/** Handle Shopify si l'URL a la forme d'une fiche produit (/products/<handle>, /collections/x/products/<handle>, /fr/products/<handle>). */
export function shopifyProductHandle(url: string): string | null {
  try {
    const u = new URL(url)
    if (!['http:', 'https:'].includes(u.protocol)) return null
    return u.pathname.match(PRODUCT_PATH)?.[1] ?? null
  } catch {
    return null
  }
}

// ─── body_html → texte ──────────────────────────────────────────────────────

const NAMED_ENTITIES: Record<string, string> = {
  eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô',
  ucirc: 'û', ugrave: 'ù', icirc: 'î', iuml: 'ï', euml: 'ë', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—',
  euro: '€', deg: '°', times: '×', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™',
}

function decodeEntities(text: string): string {
  return decodeBasicEntities(text)
    .replace(/&#(\d+);/g, (m, n: string) => safeCodePoint(Number(n)) ?? m)
    .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => safeCodePoint(parseInt(n, 16)) ?? m)
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
}

function safeCodePoint(n: number): string | null {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|iframe|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && line !== '•')
    .join('\n')
}

// ─── JSON Shopify → ScrapedProduct ──────────────────────────────────────────

type ShopifyVariant = { id?: unknown; price?: unknown; compare_at_price?: unknown; price_currency?: unknown; available?: unknown }
type ShopifyImage = { src?: unknown; position?: unknown }
type ShopifyOption = { name?: unknown; values?: unknown }
type ShopifyProduct = {
  title?: unknown
  body_html?: unknown
  handle?: unknown
  variants?: unknown
  images?: unknown
  image?: unknown
  options?: unknown
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const asObject = <T>(v: unknown): T | null => (v && typeof v === 'object' ? (v as T) : null)

function absoluteImage(src: unknown, origin: string): string | null {
  if (typeof src !== 'string' || !src.trim()) return null
  try {
    return new URL(src.startsWith('//') ? `https:${src}` : src, origin).toString()
  } catch {
    return null
  }
}

/**
 * Transforme la réponse de /products/<handle>.json. Variante dont on lit le
 * prix = celle que Shopify affiche : `?variant=` de l'URL collée, sinon la
 * première variante disponible, sinon la première. La disponibilité vient du
 * champ `available` des variantes ou, à défaut (le .json ne l'expose pas),
 * de `availableIds` lu dans /products/<handle>.js.
 * Cas prod 05/12/2026 (« Respire — Lait Fluide Corps ») : 22,9 € affiché
 * au lieu de 20,90 €, prix d'une autre variante que celle par défaut.
 */
export function parseShopifyProductJson(
  body: unknown,
  sourceUrl: string,
  variantId?: string | null,
  availableIds?: ReadonlySet<string> | null,
  shopCurrency?: string,
): ScrapedProduct | null {
  const product = asObject<ShopifyProduct>(asObject<{ product?: unknown }>(body)?.product)
  if (!product || typeof product.title !== 'string' || !product.title.trim()) return null
  const origin = new URL(sourceUrl).origin

  const variants = asArray(product.variants).map((v) => asObject<ShopifyVariant>(v)).filter((v): v is ShopifyVariant => v !== null)
  const isAvailable = (v: ShopifyVariant) =>
    availableIds ? availableIds.has(String(v.id)) : v.available !== false
  const variant =
    (variantId && variants.find((v) => String(v.id) === variantId)) ||
    variants.find(isAvailable) ||
    variants[0]

  const currency = normalizeCurrency(variant?.price_currency) ?? shopCurrency
  const price = parseMachinePrice(variant?.price, currency)
  const compare = parseMachinePrice(variant?.compare_at_price, currency)
  // compare_at_price vaut souvent "0.00" ou le prix lui-même : ce n'est pas une
  // promo, on n'affiche jamais un prix barré qui n'existe pas.
  const originalPrice = price && compare && Number(compare) > Number(price) ? compare : null

  const imageObjects = asArray(product.images).map((i) => asObject<ShopifyImage>(i)).filter((i): i is ShopifyImage => i !== null)
  const sortedImages = imageObjects
    .map((img, index) => ({ img, index, position: typeof img.position === 'number' ? img.position : Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.position - b.position || a.index - b.index)
    .map(({ img }) => absoluteImage(img.src, origin))
  const featured = absoluteImage(asObject<ShopifyImage>(product.image)?.src, origin)
  const images = [...new Set([...sortedImages, featured].filter((u): u is string => u !== null))].slice(0, MAX_IMAGES)

  const options = asArray(product.options)
    .map((o) => asObject<ShopifyOption>(o))
    .filter((o): o is ShopifyOption => o !== null)
    .map((o) => ({
      name: typeof o.name === 'string' ? o.name.trim() : '',
      values: asArray(o.values).filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim()),
    }))
    // Produit sans variante : Shopify renvoie l'option « Title » = ["Default Title"].
    .filter((o) => o.name && o.values.length > 0 && !(o.values.length === 1 && o.values[0] === 'Default Title'))

  return {
    title: decodeEntities(product.title).replace(/\s+/g, ' ').trim(),
    description: typeof product.body_html === 'string' ? htmlToText(product.body_html) : '',
    images,
    price,
    original_price: originalPrice,
    ...(currency ? { currency } : {}),
    variants: options,
    rating: null,
    reviews_count: null,
    source_url: sourceUrl,
  }
}

// ─── Requête ────────────────────────────────────────────────────────────────

export type ShopifyFetchDeps = {
  fetch: (url: URL, init: RequestInit) => Promise<Response>
  isPublic: (url: URL) => Promise<boolean>
}

const defaultDeps: ShopifyFetchDeps = {
  // safeFetch revalide l'IP à la connexion (anti DNS rebinding)
  fetch: (url, init) => safeFetch(url, init as never),
  isPublic: (url) => isPublicHttpUrl(url),
}

export async function scrapeViaShopifyJson(
  url: string,
  opts: { abortMs?: number; acceptLanguage?: string; deps?: ShopifyFetchDeps } = {},
): Promise<ScrapedProduct> {
  const handle = shopifyProductHandle(url)
  if (!handle) throw new ProviderError('shopify — URL sans /products/<handle>')
  const deps = opts.deps ?? defaultDeps
  const source = new URL(url)
  const signal = AbortSignal.timeout(opts.abortMs ?? 8000)

  const getJson = async (path: string): Promise<unknown> => {
    let current = new URL(path, source.origin)
    let res: Response | null = null
    // Redirections suivies à la main (domaine principal, www) : chaque saut est
    // revalidé — une boutique ne doit jamais nous envoyer vers une IP privée.
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await deps.isPublic(current))) throw new ProviderError('shopify — URL non autorisée')
      res = await deps.fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'application/json',
          'Accept-Language': opts.acceptLanguage ?? 'fr-FR,fr;q=0.9,en;q=0.5',
          'User-Agent': 'Mozilla/5.0 (compatible; KonvertBot/1.0)',
        },
        signal,
      })
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
      if (!location) break
      await res.body?.cancel().catch(() => {})
      current = new URL(location, current)
      res = null
    }
    if (!res) throw new ProviderError('shopify — trop de redirections')
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      throw new ProviderError(`shopify HTTP ${res.status}`)
    }
    if (!/json|javascript/i.test(res.headers.get('content-type') ?? '')) {
      await res.body?.cancel().catch(() => {})
      throw new ProviderError('shopify — réponse non JSON (boutique non Shopify ou page anti-bot)')
    }
    try {
      return JSON.parse(await readTextCapped(res))
    } catch {
      throw new ProviderError('shopify — JSON illisible')
    }
  }

  const body = await getJson(`/products/${handle}.json`)
  const variantId = source.searchParams.get('variant')

  // Le .json n'indique pas quelles variantes sont en stock ; le .js oui. On ne
  // le lit que si ça peut changer le prix (pas de ?variant=, prix différents).
  let availableIds: Set<string> | null = null
  const rawVariants = asArray(asObject<{ product?: ShopifyProduct }>(body)?.product?.variants)
    .map((v) => asObject<ShopifyVariant>(v))
    .filter((v): v is ShopifyVariant => v !== null)
  const pricesDiffer = new Set(rawVariants.map((v) => String(v.price))).size > 1
  if (!variantId && pricesDiffer && rawVariants.every((v) => v.available === undefined)) {
    try {
      const js = asObject<{ variants?: unknown }>(await getJson(`/products/${handle}.js`))
      const ids = asArray(js?.variants)
        .map((v) => asObject<ShopifyVariant>(v))
        .filter((v): v is ShopifyVariant => v !== null && v.available === true)
        .map((v) => String(v.id))
      availableIds = new Set(ids)
    } catch {
      availableIds = null // best-effort : on garde la première variante
    }
  }

  // Le .json donne rarement la devise ; /cart.js (public) la donne toujours.
  let shopCurrency: string | undefined
  if (rawVariants.length > 0 && !rawVariants.some((v) => normalizeCurrency(v.price_currency))) {
    try {
      shopCurrency = normalizeCurrency(asObject<{ currency?: unknown }>(await getJson('/cart.js'))?.currency)
    } catch {
      shopCurrency = undefined // best-effort : le client choisit la devise
    }
  }

  const product = parseShopifyProductJson(body, url, variantId, availableIds, shopCurrency)
  if (!product) throw new ProviderError('shopify — pas d’objet product dans le JSON')
  return product
}

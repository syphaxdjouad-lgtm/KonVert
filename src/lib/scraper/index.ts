import type { ScrapedProduct } from '@/types'
import { decodeHtmlEntities, escapeHtmlText, safeImageUrl } from '@/lib/security/sanitize'
import { ProviderError, isGenericDomainTitle, scorePartial } from './providers/_shared'
import { scrapeViaFirecrawl, scrapeWithFirecrawlRetry } from './providers/firecrawl'
import { scrapeWithScrapingBee } from './providers/scrapingbee'
import { scrapeWithBrightData } from './providers/brightdata'
import { scrapeViaFetch } from './providers/fetch'
import { scrapeViaShopifyJson, shopifyProductHandle } from './providers/shopify'
import { fetchShopifyVariants } from './shopify-variants'
import { sanitizeSocialLinks } from './social-links'
import { parsePrice } from '@/lib/price/parse-price'
import { detectCurrency, normalizeCurrency, readCurrency } from '@/lib/price/currency'
import { normalizeProductImages } from './images'
import { assessScrapedProduct, stripJunk } from './quality'

// ─── Détection de la plateforme ──────────────────────────────────────────────

export type SupportedPlatform = 'aliexpress' | 'amazon' | 'alibaba' | 'unknown'

// Basé sur le hostname uniquement : un `includes` sur l'URL complète matchait
// le path ou la query ("example.com/?ref=aliexpress.com") et ratait
// aliexpress.us / aliexpress.ru.
// TLD : "com", "fr", "co.uk", "com.br"… — un label court, ou co./com. + 2 lettres.
const PLATFORM_HOSTS: [SupportedPlatform, RegExp][] = [
  ['aliexpress', /(^|\.)aliexpress\.(?:[a-z]{2,3}|(?:co|com)\.[a-z]{2})$/],
  ['amazon',     /(^|\.)amazon\.(?:[a-z]{2,3}|(?:co|com)\.[a-z]{2})$/],
  ['alibaba',    /(^|\.)alibaba\.com$/],
]

export function detectPlatform(url: string): SupportedPlatform {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return 'unknown'
  }
  for (const [platform, re] of PLATFORM_HOSTS) {
    if (re.test(host)) return platform
  }
  return 'unknown'
}

// ─── Normalisation URL : retire les query params de tracking ─────────────────
// AliExpress et Amazon ajoutent énormément de params (spm, scm_id, pap_npi,
// gatewayAdapt, url=..., tag, ref, ascsubtag…) qui peuvent transformer une
// URL produit en URL de redirection/tracking et casser le scraping.

export function normalizeProductUrl(input: string): string {
  try {
    const u = new URL(input)
    const host = u.hostname.toLowerCase()

    if (host.endsWith('aliexpress.com') || host.endsWith('aliexpress.us')) {
      const idMatch = u.pathname.match(/\/(?:item|i)\/(\d+)\.html/)
      if (idMatch) {
        return `https://${u.hostname}/item/${idMatch[1]}.html`
      }
      u.search = ''
      return u.toString()
    }

    if (host.includes('amazon.')) {
      const asinMatch = u.pathname.match(/\/(?:dp|gp\/product|product)\/([A-Z0-9]{10})/)
      if (asinMatch) {
        return `https://${u.hostname}/dp/${asinMatch[1]}`
      }
      u.search = ''
      return u.toString()
    }

    return input
  } catch {
    return input
  }
}

// ─── Pays / langue demandés aux fournisseurs ────────────────────────────────
// Vérifié le 04/12/2026 : amazon.fr/dp/B09B8RF4PY renvoie le titre anglais
// avec Accept-Language en-US et le titre français avec fr-FR. Firecrawl
// navigue par défaut depuis les US en en-US (doc `location`, défaut 'US'),
// d'où les titres anglais et la redirection AliExpress vers aliexpress.us.

export type ScrapeLocale = { country: string; language: string }

const AMAZON_TLD_LOCALE: Record<string, ScrapeLocale> = {
  fr: { country: 'FR', language: 'fr-FR' },
  de: { country: 'DE', language: 'de-DE' },
  es: { country: 'ES', language: 'es-ES' },
  it: { country: 'IT', language: 'it-IT' },
  'co.uk': { country: 'GB', language: 'en-GB' },
  com: { country: 'US', language: 'en-US' },
}

export function scrapeLocale(url: string): ScrapeLocale | undefined {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return undefined
  }
  const platform = detectPlatform(url)
  // Clientèle KONVERT = France : on veut la fiche AliExpress en euros et en
  // français quel que soit le sous-domaine collé (www., fr., aliexpress.us).
  if (platform === 'aliexpress') return { country: 'FR', language: 'fr-FR' }
  if (platform === 'amazon') {
    const tld = host.replace(/^.*?amazon\./, '')
    return AMAZON_TLD_LOCALE[tld]
  }
  if (host.endsWith('.fr')) return { country: 'FR', language: 'fr-FR' }
  return undefined
}

// ─── Erreur publique : compat ancienne signature (firecrawl/fetch/jsonld) ───
// L'API /api/scrape utilise detail.firecrawl/detail.fetch dans le message
// d'erreur. On garde la shape mais on ajoute scrapingbee.

export class ScrapeError extends Error {
  constructor(
    message: string,
    public detail: {
      shopify?: string
      firecrawl?: string
      scrapingbee?: string
      brightdata?: string
      fetch?: string
      jsonld?: string
    },
  ) {
    super(message)
    this.name = 'ScrapeError'
  }
}

// ─── Orchestrator cascade avec routing par plateforme ───────────────────────
//
// AliExpress = anti-bot trop sophistiqué pour Firecrawl/ScrapingBee (testés KO
// les deux sur premium + stealth proxies). On route DIRECT vers Bright Data
// Web Unlocker qui gère résidentiel + CAPTCHA + fingerprinting automatiquement.
// Fallback Firecrawl/ScrapingBee uniquement si Bright Data est down.
//
// Autres plateformes (Amazon, Shopify, Etsy, eBay, Cdiscount, Alibaba…) =
// cascade économique standard Firecrawl → ScrapingBee → Bright Data → fetch.
//
// Chaque réponse passe le contrôle qualité (assessScrapedProduct) : un 200
// avec titre vide, widget ou vignettes seules = échec du fournisseur, on passe
// au suivant. Si tous échouent, on ne renvoie un résultat partiel que s'il a
// un vrai titre et une image pleine taille ; sinon ScrapeError → le front
// bascule en saisie manuelle avec un message.

type ProviderName = 'shopify' | 'firecrawl' | 'scrapingbee' | 'brightdata' | 'fetch'

// ─── Budget temps ────────────────────────────────────────────────────────────
// Pire cas sans budget : Bright Data 38 s + Firecrawl 22 s + ScrapingBee 35 s
// + fetch 15 s = 110 s, au-delà du maxDuration 90 s des routes. Chaque
// fournisseur reçoit min(son délai, temps restant) et n'est pas lancé s'il
// reste moins de MIN_ATTEMPT_MS.
// /api/scrape (scrape seul, course à 85 s) : 80 s.
// /api/generate* avec url (scrape + génération dans la même fonction) :
// 40 s, pour laisser ≥ 45 s à la génération sous les 90 s.
export const SCRAPE_BUDGET_MS = 80_000
export const SCRAPE_BUDGET_WITH_GENERATION_MS = 40_000
const MIN_ATTEMPT_MS = 5_000

export async function scrapeProduct(
  url: string,
  opts: { budgetMs?: number } = {},
): Promise<ScrapedProduct> {
  // Variantes Shopify lues en parallèle de la cascade (aucun fournisseur ne
  // les remonte). Plafonné à 6 s, jamais bloquant.
  const variantsPromise = fetchShopifyVariants(url, Math.min(6000, opts.budgetMs ?? SCRAPE_BUDGET_MS))
  const product = await scrapeProductCascade(url, opts)
  const variants = await variantsPromise
  if (variants && variants.length > 0 && (product.variants?.length ?? 0) === 0) {
    return { ...product, variants }
  }
  return product
}

async function scrapeProductCascade(
  url: string,
  opts: { budgetMs?: number } = {},
): Promise<ScrapedProduct> {
  const deadline = Date.now() + (opts.budgetMs ?? SCRAPE_BUDGET_MS)
  /** Délai accordé au prochain fournisseur, ou null si le budget est épuisé. */
  const allot = (defaultMs: number): number | null => {
    const remaining = deadline - Date.now()
    return remaining < MIN_ATTEMPT_MS ? null : Math.min(defaultMs, remaining)
  }
  const BUDGET_EXHAUSTED = 'budget temps épuisé, fournisseur non lancé'

  const cleanUrl = normalizeProductUrl(url)
  const platform = detectPlatform(cleanUrl)
  const locale = scrapeLocale(cleanUrl)
  const firecrawlLocation = locale ? { country: locale.country, languages: [locale.language] } : undefined

  const firecrawlKey = process.env.FIRECRAWL_API_KEY
  const scrapingbeeKey = process.env.SCRAPINGBEE_API_KEY
  const brightdataToken = process.env.BRIGHTDATA_API_TOKEN
  const brightdataZone = process.env.BRIGHTDATA_ZONE

  const errors: Partial<Record<ProviderName, string>> = {}
  const partials: ScrapedProduct[] = []
  const collectPartial = (p: ScrapedProduct | null | undefined) => {
    if (p) partials.push(stripJunk(p))
  }

  const tryFirecrawl = async (): Promise<ScrapedProduct | null> => {
    if (!firecrawlKey) {
      errors.firecrawl = 'FIRECRAWL_API_KEY absent'
      return null
    }
    const abortMs = allot(22000)
    if (abortMs === null) {
      errors.firecrawl = BUDGET_EXHAUSTED
      return null
    }
    try {
      // Si on a un Tier 2/3 dispo (ou peu de temps), on saute le retry
      // mobile→desktop interne de Firecrawl (25 s + 18 s).
      const hasFallback = !!scrapingbeeKey || !!(brightdataToken && brightdataZone)
      const canRetry = (allot(43000) ?? 0) >= 43000
      return hasFallback || !canRetry
        ? await scrapeViaFirecrawl(cleanUrl, firecrawlKey, {
            waitFor: Math.min(10000, Math.max(0, abortMs - 8000)),
            abortMs,
            mobile: true,
            location: firecrawlLocation,
          })
        : await scrapeWithFirecrawlRetry(cleanUrl, firecrawlKey, firecrawlLocation)
    } catch (err) {
      errors.firecrawl = (err as Error).message
      collectPartial((err as ProviderError).partial)
      return null
    }
  }

  const tryScrapingBee = async (): Promise<ScrapedProduct | null> => {
    if (!scrapingbeeKey) {
      errors.scrapingbee = 'SCRAPINGBEE_API_KEY absent'
      return null
    }
    const abortMs = allot(35000)
    if (abortMs === null) {
      errors.scrapingbee = BUDGET_EXHAUSTED
      return null
    }
    try {
      return await scrapeWithScrapingBee(cleanUrl, scrapingbeeKey, { abortMs, countryCode: locale?.country.toLowerCase() })
    } catch (err) {
      errors.scrapingbee = (err as Error).message
      collectPartial((err as ProviderError).partial)
      return null
    }
  }

  const tryBrightData = async (): Promise<ScrapedProduct | null> => {
    if (!brightdataToken || !brightdataZone) {
      errors.brightdata = 'BRIGHTDATA_API_TOKEN ou BRIGHTDATA_ZONE absent'
      return null
    }
    const abortMs = allot(38000)
    if (abortMs === null) {
      errors.brightdata = BUDGET_EXHAUSTED
      return null
    }
    try {
      return await scrapeWithBrightData(cleanUrl, brightdataToken, brightdataZone, { abortMs, countryCode: locale?.country.toLowerCase() })
    } catch (err) {
      errors.brightdata = (err as Error).message
      collectPartial((err as ProviderError).partial)
      return null
    }
  }

  const tryFetch = async (): Promise<ScrapedProduct | null> => {
    const abortMs = allot(15000)
    if (abortMs === null) {
      errors.fetch = BUDGET_EXHAUSTED
      return null
    }
    try {
      return await scrapeViaFetch(cleanUrl, {
        abortMs,
        acceptLanguage: locale ? `${locale.language},${locale.language.slice(0, 2)};q=0.9,en;q=0.5` : undefined,
      })
    } catch (err) {
      errors.fetch = (err as Error).message
      return null
    }
  }

  // Boutique Shopify (quel que soit le domaine) : le JSON public de la fiche
  // donne tout en une requête rapide. Une boutique non Shopify répond 404 ou
  // HTML → échec en < 8 s et on continue avec la cascade habituelle.
  const tryShopify = async (): Promise<ScrapedProduct | null> => {
    const abortMs = allot(8000)
    if (abortMs === null) {
      errors.shopify = BUDGET_EXHAUSTED
      return null
    }
    try {
      return await scrapeViaShopifyJson(cleanUrl, {
        abortMs,
        acceptLanguage: locale ? `${locale.language},${locale.language.slice(0, 2)};q=0.9,en;q=0.5` : undefined,
      })
    } catch (err) {
      errors.shopify = (err as Error).message
      return null
    }
  }

  // Ordre des providers selon la plateforme
  const order: Array<[ProviderName, () => Promise<ScrapedProduct | null>]> = platform === 'aliexpress'
    ? [['brightdata', tryBrightData], ['firecrawl', tryFirecrawl], ['scrapingbee', tryScrapingBee], ['fetch', tryFetch]]
    : [['firecrawl', tryFirecrawl], ['scrapingbee', tryScrapingBee], ['brightdata', tryBrightData], ['fetch', tryFetch]]
  if (platform === 'unknown' && shopifyProductHandle(cleanUrl)) order.unshift(['shopify', tryShopify])

  for (const [name, attempt] of order) {
    const product = await attempt()
    if (!product) continue
    const verdict = assessScrapedProduct(product)
    if (verdict.ok) return product
    errors[name] = `réponse rejetée par le contrôle qualité : ${verdict.reason}`
    collectPartial(product)
  }

  // ── Dégradation : seulement si le partiel a un vrai titre + une image ──
  const usable = partials
    .filter((p) => assessScrapedProduct(p).ok)
    .sort((a, b) => scorePartial(b) - scorePartial(a))[0]
  if (usable) {
    return {
      ...usable,
      partial: true,
      scrape_warning: errors.brightdata || errors.scrapingbee || errors.firecrawl || errors.fetch || errors.shopify || 'extraction incomplète',
    }
  }

  throw new ScrapeError(`Scraping impossible — toutes les méthodes ont échoué`, errors)
}

// ─── Exposition client ───────────────────────────────────────────────────────
// scrape_warning et ScrapeError.detail contiennent des noms de fournisseurs et
// de variables d'env ("BRIGHTDATA_ZONE manquant"…) : utiles en log serveur,
// jamais à renvoyer au navigateur.

export const PUBLIC_PARTIAL_SCRAPE_WARNING =
  'certaines informations du produit n\'ont pas pu être récupérées'

export function publicScrapeWarning(product: ScrapedProduct): string | undefined {
  return product.partial || product.scrape_warning ? PUBLIC_PARTIAL_SCRAPE_WARNING : undefined
}

export function toPublicProduct(product: ScrapedProduct): Omit<ScrapedProduct, 'scrape_warning'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { scrape_warning, ...rest } = product
  return rest
}

// ─── Nettoyage données (post-extraction) ────────────────────────────────────

export function cleanProduct(product: ScrapedProduct): ScrapedProduct {
  // Defense-in-depth : la saisie manuelle du wizard envoie product_name /
  // subtitle au lieu de title / description. On accepte les deux shapes.
  const p = product as ScrapedProduct & { product_name?: string; subtitle?: string; headline?: string }
  const safeTitle = (p.title ?? p.product_name ?? '').toString()
  const safeDescription = (p.description ?? p.subtitle ?? p.headline ?? '').toString()
  const safeImages = Array.isArray(product.images) ? product.images : []

  // Devise donnée par la page ou le client, sinon lue dans le prix (« 49 $ »).
  const given = normalizeCurrency(product.currency)
  const read = readCurrency(product.price)
  const currency = given ?? read.code ?? detectCurrency(product.original_price)
  const price = parsePrice(product.price, currency)

  const cleanImages = normalizeProductImages(safeImages
    .map((img) => safeImageUrl(img))
    .filter((img): img is string => img !== null)
    .filter((img) => {
      const lower = img.toLowerCase()
      if (lower.includes('150x150')) return false
      if (lower.includes('placeholder')) return false
      if (lower.includes('loading')) return false
      if (lower.includes('blank.gif')) return false
      if (lower.includes('pixel.gif')) return false
      if (lower.endsWith('.gif') && (lower.includes('icon') || lower.includes('spinner'))) return false
      return true
    }))
    .slice(0, 8)

  return {
    ...product,
    // Entités décodées puis échappées une seule fois (cf. decodeHtmlEntities)
    title: escapeHtmlText(decodeHtmlEntities(safeTitle).replace(/\s+/g, ' ').trim().slice(0, 200)),
    description: escapeHtmlText(decodeHtmlEntities(safeDescription).replace(/\s+/g, ' ').trim().slice(0, 1000)),
    images: cleanImages,
    price,
    original_price: parsePrice(product.original_price, currency),
    currency,
    currency_uncertain: price != null && (given ? product.currency_uncertain === true : !read.certain),
    variants: Array.isArray(product.variants)
      ? product.variants.map(v => ({
          name: escapeHtmlText(decodeHtmlEntities(v?.name ?? '')),
          values: (Array.isArray(v?.values) ? v.values : []).map(x => escapeHtmlText(decodeHtmlEntities(x))),
        }))
      : [],
    rating: typeof product.rating === 'number' ? product.rating : null,
    reviews_count: typeof product.reviews_count === 'number' ? product.reviews_count : null,
    social_links: sanitizeSocialLinks(product.social_links),
    source_url: product.source_url ?? '',
  }
}

// ─── Détection hallucination (post-cascade) ─────────────────────────────────
// Filet final avant la génération DeepSeek — bloque les titres placeholders
// qui auraient pu survivre aux fallbacks providers.

const HALLUCINATED_TITLES = new Set([
  'sample product', 'sample product title', 'product title', 'product name',
  'untitled', 'untitled product', 'default product', 'example product',
  'women summer dress', 'men t-shirt', 'women dress', 'men shirt',
  'product', 'unnamed product', 'no title', 'demo product',
])

export function looksHallucinated(p: ScrapedProduct): { fake: boolean; reason?: string } {
  const title = p.title.trim().toLowerCase()

  if (!title) return { fake: true, reason: 'titre vide' }
  if (title.length < 5) return { fake: true, reason: 'titre trop court' }
  if (HALLUCINATED_TITLES.has(title)) return { fake: true, reason: `titre générique "${p.title}"` }
  if (isGenericDomainTitle(p.title)) return { fake: true, reason: `titre = nom du domaine "${p.title}" (page anti-bot)` }

  if (p.images.length === 0) return { fake: true, reason: 'aucune image produit valide' }

  return { fake: false }
}

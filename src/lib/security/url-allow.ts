/**
 * Validation d'URLs e-commerce — anti-SSRF.
 * Utilisé par /api/scrape, /api/generate, /api/generate/public.
 */

import { lookup as dnsLookup } from 'node:dns/promises'
import { isPrivateHost } from './private-host'
import { isPublicIp, safeFetch, readTextCapped } from './safe-fetch'

// Whitelist exacte des hosts e-commerce supportés.
// Pas de includes() ni endsWith() — sinon "amazon.attacker.com" passerait.
const ALLOWED_HOSTS = new Set([
  // AliExpress — hosts nus seulement, les sous-domaines régionaux
  // (fr., ar., he., ko., www., etc.) passent par ALLOWED_SUFFIXES ci-dessous.
  'aliexpress.com', 'aliexpress.us',
  // Alibaba
  'alibaba.com', 'www.alibaba.com', 'french.alibaba.com',
  // Amazon (toutes régions courantes)
  'amazon.com', 'www.amazon.com',
  'amazon.fr', 'www.amazon.fr',
  'amazon.co.uk', 'www.amazon.co.uk',
  'amazon.de', 'www.amazon.de',
  'amazon.es', 'www.amazon.es',
  'amazon.it', 'www.amazon.it',
  'amazon.ca', 'www.amazon.ca',
  'amazon.com.be', 'www.amazon.com.be',
  'amazon.nl', 'www.amazon.nl',
  'amazon.pl', 'www.amazon.pl',
  // Etsy
  'etsy.com', 'www.etsy.com',
  // eBay
  'ebay.com', 'www.ebay.com',
  'ebay.fr', 'www.ebay.fr',
  'ebay.co.uk', 'www.ebay.co.uk',
  'ebay.de', 'www.ebay.de',
  'ebay.it', 'www.ebay.it',
  'ebay.es', 'www.ebay.es',
  // Cdiscount + Fnac (FR)
  'cdiscount.com', 'www.cdiscount.com',
  'fnac.com', 'www.fnac.com',
  // Temu (gros pour dropshipping 2026)
  'temu.com', 'www.temu.com',
])

// Hosts dont les sous-domaines sont autorisés (suffixes contrôlés).
// Vérification stricte par endsWith précédé d'un point pour éviter
// "myshopify.com.attacker.com".
const ALLOWED_SUFFIXES = [
  '.aliexpress.com',  // AliExpress : tous les sous-domaines régionaux (fr., ar., he., ko., www., etc.)
  '.aliexpress.us',   // AliExpress US : www.aliexpress.us, etc.
  '.myshopify.com',   // Shopify : mystore.myshopify.com
  '.shopify.com',     // Shopify : assets / pages annexes
  '.bigcartel.com',   // BigCartel
  '.tictail.com',     // Tictail (héritage)
  '.squarespace.com', // Squarespace stores
  '.bigcommerce.com', // BigCommerce
  '.wixsite.com',     // Wix stores
]

// IPs privées, métadonnées cloud (AWS/GCP), loopback, link-local.
const BLOCKED_PATTERNS = [
  /^127\./, /^10\./, /^172\.(1[6-9]|2[0-9]|3[01])\./, /^192\.168\./,
  /^169\.254\./, /^::1$/, /^\[::1\]$/, /^0\.0\.0\.0/,
  /^fc00:/, /^fe80:/, /^\[fc00/i, /^\[fe80/i,
  /localhost/i, /metadata/i, /169\.254\.169\.254/,
]

export type UrlValidationResult =
  | { ok: true; parsed: URL }
  | { ok: false; status: 400 | 403; error: string }

export function validateScrapeUrl(input: unknown): UrlValidationResult {
  if (!input || typeof input !== 'string') {
    return { ok: false, status: 400, error: 'URL manquante' }
  }

  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return { ok: false, status: 400, error: 'URL invalide' }
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, status: 400, error: 'Protocol non autorisé' }
  }

  const host = parsed.hostname
  if (BLOCKED_PATTERNS.some(p => p.test(host))) {
    return { ok: false, status: 403, error: 'URL non autorisée' }
  }

  const hostMatchesSuffix = ALLOWED_SUFFIXES.some(s => host.endsWith(s))
  if (!ALLOWED_HOSTS.has(host) && !hostMatchesSuffix) {
    return {
      ok: false,
      status: 403,
      error: 'Domaine non supporté. Utilise AliExpress, Amazon, Alibaba, Shopify, Etsy, eBay, Cdiscount, Fnac ou Temu.',
    }
  }

  normalizeAliExpressHost(parsed)

  return { ok: true, parsed }
}

// Les sous-domaines régionaux AliExpress (ar., fr., he., ru., ko., ...) renvoient
// la page dans la langue régionale, ce qui pollue la génération de copy.
// On normalise systématiquement vers www.aliexpress.{com,us} en conservant
// le path et la query string — mutation en place sur l'objet URL déjà validé.
function normalizeAliExpressHost(parsed: URL): void {
  const host = parsed.hostname
  const isAliexpressCom = host === 'aliexpress.com' || host.endsWith('.aliexpress.com')
  const isAliexpressUs = host === 'aliexpress.us' || host.endsWith('.aliexpress.us')

  if (isAliexpressCom && host !== 'www.aliexpress.com') {
    parsed.hostname = 'www.aliexpress.com'
  } else if (isAliexpressUs && host !== 'www.aliexpress.us') {
    parsed.hostname = 'www.aliexpress.us'
  }
}

// ─── Boutiques Shopify sur domaine personnalisé ──────────────────────────────
//
// Une boutique Shopify sur son propre domaine (allbirds.com…) n'est pas dans
// la whitelist. Plutôt qu'ouvrir tous les domaines, on n'accepte un domaine
// inconnu que si :
//   1. l'URL a la forme d'une fiche produit Shopify (/products/<handle>),
//      en https, port par défaut, sans identifiants, hostname non-IP ;
//   2. le hostname ne résout QUE vers des IP publiques (anti-SSRF) ;
//   3. le serveur se déclare Shopify (en-tête `powered-by: Shopify` /
//      `x-shopid` / `x-shardid` sur la racine, ou JSON `/products/<h>.json`).
// Les sondes ne suivent aucune redirection (redirect: 'manual') et expirent
// en 5 s. Le scraping lui-même passe ensuite par la cascade habituelle.


const SHOPIFY_PRODUCT_PATH = /\/products\/([A-Za-z0-9][A-Za-z0-9._%-]*)\/?$/
const PROBE_TIMEOUT_MS = 5000
const DNS_TIMEOUT_MS = 3000

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), ms).unref?.()),
  ])
}

// Hostname = IP littérale (v4 normalisée par le parseur URL — 2130706433,
// 0x7f.1 → 127.0.0.1 — ou v6 entre crochets). Jamais légitime pour une fiche
// produit : refusé d'office, ce qui évite aussi les formes IPv6 qui
// embarquent une IPv4 privée ([::ffff:a9fe:a9fe]).
function isIpLiteralHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '')
  return h.includes(':') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || /^[\d.]+$/.test(h) || /^0x/i.test(h)
}

export type ShopifyProbeDeps = {
  resolve: (host: string) => Promise<string[]>
  fetch: typeof fetch
}

const defaultDeps: ShopifyProbeDeps = {
  resolve: async host => (await withTimeout(dnsLookup(host, { all: true }), DNS_TIMEOUT_MS)).map(a => a.address),
  // safeFetch revalide les IP au moment de la connexion (anti DNS rebinding)
  fetch: ((url: string | URL, init?: RequestInit) => safeFetch(url, init as never)) as typeof fetch,
}

function looksShopify(headers: Headers): boolean {
  return /shopify/i.test(headers.get('powered-by') ?? '')
    || headers.has('x-shopid')
    || headers.has('x-shardid')
}

/**
 * Vrai si l'URL est http(s), sans identifiants, et que son hostname ne
 * pointe QUE vers des IP publiques (résolution DNS incluse). À appeler avant
 * chaque requête serveur vers une URL d'origine utilisateur, y compris à
 * chaque saut de redirection.
 */
export async function isPublicHttpUrl(
  url: URL,
  resolve: ShopifyProbeDeps['resolve'] = defaultDeps.resolve,
): Promise<boolean> {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (isIpLiteralHost(url.hostname) || isPrivateHost(host) || BLOCKED_PATTERNS.some(p => p.test(host))) return false
  try {
    const addresses = await resolve(host)
    return addresses.length > 0 && addresses.every(isPublicIp)
  } catch {
    return false
  }
}

export async function isShopifyCustomDomainProduct(
  parsed: URL,
  deps: ShopifyProbeDeps = defaultDeps,
): Promise<boolean> {
  if (parsed.protocol !== 'https:' || parsed.port !== '' || parsed.username || parsed.password) return false
  const host = parsed.hostname.toLowerCase()
  if (!host.includes('.') || isPrivateHost(host) || BLOCKED_PATTERNS.some(p => p.test(host))) return false
  if (isIpLiteralHost(parsed.hostname)) return false
  const handle = parsed.pathname.match(SHOPIFY_PRODUCT_PATH)?.[1]
  if (!handle) return false

  let addresses: string[]
  try {
    addresses = await deps.resolve(host)
  } catch {
    return false
  }
  if (addresses.length === 0 || !addresses.every(isPublicIp)) return false

  const probe = async (path: string, accept: string): Promise<Response | null> => {
    try {
      return await deps.fetch(`https://${host}${path}`, {
        method: 'GET',
        redirect: 'manual',
        headers: { Accept: accept, 'User-Agent': 'Mozilla/5.0 (compatible; KonvertBot/1.0)' },
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      })
    } catch {
      return null
    }
  }

  const root = await probe('/', 'text/html')
  if (root) {
    await root.body?.cancel().catch(() => {})
    if (looksShopify(root.headers)) return true
  }

  const json = await probe(`/products/${handle}.json`, 'application/json')
  if (!json) return false
  if (looksShopify(json.headers)) {
    await json.body?.cancel().catch(() => {})
    return true
  }
  if (json.status !== 200 || !/json/i.test(json.headers.get('content-type') ?? '')) {
    await json.body?.cancel().catch(() => {})
    return false
  }
  try {
    const body = JSON.parse(await readTextCapped(json)) as { product?: { handle?: unknown } }
    return typeof body?.product?.handle === 'string'
  } catch {
    return false
  }
}

/**
 * Comme validateScrapeUrl, mais accepte aussi une fiche produit Shopify
 * hébergée sur un domaine personnalisé (détection serveur, cf. ci-dessus).
 */
export async function validateScrapeUrlWithShopify(
  input: unknown,
  deps: ShopifyProbeDeps = defaultDeps,
): Promise<UrlValidationResult> {
  const sync = validateScrapeUrl(input)
  if (sync.ok || sync.status !== 403 || typeof input !== 'string') return sync
  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return sync
  }
  if (BLOCKED_PATTERNS.some(p => p.test(parsed.hostname))) return sync
  return (await isShopifyCustomDomainProduct(parsed, deps)) ? { ok: true, parsed } : sync
}

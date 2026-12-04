// Enrichissement Shopify : aucun fournisseur de scraping ne remonte les
// variantes (toujours []), d'où des FAQ générées du type « version unique »
// alors que la fiche a plusieurs options. Shopify expose
// `/products/<handle>.json` publiquement : on y lit les options réelles.
// Best-effort : tout échec → null, la génération continue sans variantes.

import { safeFetch, readTextCapped } from '@/lib/security/safe-fetch'

const PRODUCT_PATH = /\/products\/([A-Za-z0-9][A-Za-z0-9._%-]*)\/?$/
// Hosts dont le path /products/ n'est pas une fiche Shopify
const NON_SHOPIFY = /(^|\.)(aliexpress\.(com|us)|amazon\.|alibaba\.com|etsy\.com|ebay\.|cdiscount\.com|fnac\.com|temu\.com)/

export type ShopifyVariants = { name: string; values: string[] }[]

export function shopifyProductJsonUrl(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' || NON_SHOPIFY.test(u.hostname)) return null
    const handle = u.pathname.match(PRODUCT_PATH)?.[1]
    return handle ? `https://${u.hostname}/products/${handle}.json` : null
  } catch {
    return null
  }
}

/** Extrait les options d'un payload `/products/<handle>.json`. */
export function parseShopifyProductJson(json: unknown): ShopifyVariants | null {
  const product = (json as { product?: { options?: unknown } } | null)?.product
  if (!product || !Array.isArray(product.options)) return null
  const out: ShopifyVariants = []
  for (const o of product.options as { name?: unknown; values?: unknown }[]) {
    if (typeof o?.name !== 'string' || !Array.isArray(o.values)) continue
    const values = o.values.filter((v): v is string => typeof v === 'string' && v.trim() !== '').slice(0, 30)
    // "Title: Default Title" = marqueur Shopify d'un produit sans variante
    if (o.name === 'Title' && values.length === 1 && values[0] === 'Default Title') continue
    if (values.length > 0) out.push({ name: o.name.slice(0, 60), values: values.map(v => v.slice(0, 60)) })
  }
  return out
}

export async function fetchShopifyVariants(
  url: string,
  timeoutMs: number,
  fetchImpl: (u: string, init: RequestInit) => Promise<Response> = (u, init) => safeFetch(u, init as never),
): Promise<ShopifyVariants | null> {
  const jsonUrl = shopifyProductJsonUrl(url)
  if (!jsonUrl || timeoutMs <= 0) return null
  try {
    const res = await fetchImpl(jsonUrl, {
      redirect: 'manual',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.status !== 200 || !/json/i.test(res.headers.get('content-type') ?? '')) {
      await res.body?.cancel().catch(() => {})
      return null
    }
    return parseShopifyProductJson(JSON.parse(await readTextCapped(res)))
  } catch {
    return null
  }
}

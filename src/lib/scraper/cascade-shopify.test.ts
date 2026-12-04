import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ProviderError } from './providers/_shared'
import { parseShopifyProductJson } from './providers/shopify'
import { SHOPIFY_LOT_BOXERS } from './__fixtures__/shopify'

const scrapeViaShopifyJson = vi.fn()
vi.mock('./providers/shopify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./providers/shopify')>()),
  scrapeViaShopifyJson: (...args: unknown[]) => scrapeViaShopifyJson(...args),
}))

const { scrapeProduct, cleanProduct } = await import('./index')
const { assessScrapedProduct } = await import('./quality')

const URL_LOT = 'https://www.leslipfrancais.fr/products/lot-de-7-boxers-marius'
const GOOD_HTML = `<html><head><meta property="og:title" content="Lot de 7 boxers Marius" />
<meta property="og:image" content="https://www.leslipfrancais.fr/cdn/shop/files/lot7-packshot.jpg?v=1"/></head><body>${'x'.repeat(600)}</body></html>`

let firecrawlCalls = 0
beforeEach(() => {
  firecrawlCalls = 0
  scrapeViaShopifyJson.mockReset()
  vi.stubEnv('FIRECRAWL_API_KEY', 'test-fc')
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
    if (String(input).startsWith('https://api.firecrawl.dev')) {
      firecrawlCalls++
      return Response.json({ data: { html: GOOD_HTML } })
    }
    return new Response('down', { status: 503 })
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('cascade — fournisseur Shopify en tête', () => {
  it('fiche Shopify (domaine perso) : JSON lu en premier, Firecrawl jamais appelé', async () => {
    scrapeViaShopifyJson.mockResolvedValue(parseShopifyProductJson(SHOPIFY_LOT_BOXERS, URL_LOT))
    const p = await scrapeProduct(URL_LOT)
    expect(scrapeViaShopifyJson).toHaveBeenCalledWith(URL_LOT, expect.objectContaining({ abortMs: 8000 }))
    expect(firecrawlCalls).toBe(0)
    expect(p.images).toHaveLength(3)
    expect(p.partial).toBeUndefined()
  })

  it('JSON Shopify indisponible (403 anti-bot) : repli sur la cascade existante', async () => {
    scrapeViaShopifyJson.mockRejectedValue(new ProviderError('shopify HTTP 403'))
    const p = await scrapeProduct(URL_LOT)
    expect(firecrawlCalls).toBe(1)
    expect(p.title).toBe('Lot de 7 boxers Marius')
  })

  it('ne tente pas le JSON Shopify sur AliExpress / Amazon ni hors /products/', async () => {
    await scrapeProduct('https://www.leslipfrancais.fr/collections/boxers').catch(() => {})
    await scrapeProduct('https://www.amazon.fr/dp/B09B8RF4PY').catch(() => {})
    expect(scrapeViaShopifyJson).not.toHaveBeenCalled()
  })

  it('le résultat Shopify passe le contrôle qualité et cleanProduct (prix parsé, galerie conservée)', () => {
    const raw = parseShopifyProductJson(SHOPIFY_LOT_BOXERS, URL_LOT)!
    expect(assessScrapedProduct(raw)).toEqual({ ok: true })
    const clean = cleanProduct(raw)
    expect(clean.title).toBe('Lot de 7 boxers Marius & Cie')
    expect(clean.description).toMatch(/^Une semaine de boxers fabriqués en France\. Coton peigné doux/)
    expect(clean.price).toBe('199')
    expect(clean.original_price).toBe('245')
    expect(clean.images).toHaveLength(3)
    expect(clean.variants).toEqual([{ name: 'Taille', values: ['S', 'M', 'L'] }])
  })
})

import { describe, it, expect, vi } from 'vitest'
import {
  shopifyProductHandle,
  parseShopifyProductJson,
  scrapeViaShopifyJson,
  htmlToText,
  type ShopifyFetchDeps,
} from './shopify'
import { ProviderError } from './_shared'
import { SHOPIFY_LOT_BOXERS, SHOPIFY_SINGLE_VARIANT } from '../__fixtures__/shopify'

const URL_LOT = 'https://www.leslipfrancais.fr/products/lot-de-7-boxers-marius'

describe('shopifyProductHandle', () => {
  it.each([
    [URL_LOT, 'lot-de-7-boxers-marius'],
    ['https://shop.example.fr/collections/homme/products/boxer-marius?variant=1', 'boxer-marius'],
    ['https://shop.example.fr/fr/products/boxer-marius/', 'boxer-marius'],
    ['https://x.myshopify.com/products/boxer.json', 'boxer'],
  ])('%s → %s', (url, handle) => {
    expect(shopifyProductHandle(url)).toBe(handle)
  })

  it.each([
    'https://shop.example.fr/collections/homme',
    'https://shop.example.fr/',
    'ftp://shop.example.fr/products/x',
    'pas une url',
  ])('%s → null', (url) => {
    expect(shopifyProductHandle(url)).toBeNull()
  })
})

describe('htmlToText', () => {
  it('retire balises, scripts et styles, décode les entités', () => {
    const text = htmlToText(SHOPIFY_LOT_BOXERS.product.body_html)
    expect(text).toContain('Une semaine de boxers fabriqués en France.')
    expect(text).toContain('• Fabriqué à Romans-sur-Isère')
    expect(text).toContain('Lavable à 40 °C')
    expect(text).not.toMatch(/<|dataLayer|color:red/)
  })
})

describe('parseShopifyProductJson', () => {
  it('lit titre, description, prix, prix barré réel, galerie ordonnée et variantes', () => {
    const p = parseShopifyProductJson(SHOPIFY_LOT_BOXERS, URL_LOT)!
    expect(p.title).toBe('Lot de 7 boxers Marius & Cie')
    expect(p.description).toContain('Coton peigné doux')
    expect(p.price).toBe('199')
    expect(p.original_price).toBe('245')
    expect(p.images).toEqual([
      'https://www.leslipfrancais.fr/cdn/shop/files/lot7-packshot.jpg?v=1733300000',
      'https://www.leslipfrancais.fr/cdn/shop/files/lot7-porte.jpg?v=1733300000',
      'https://www.leslipfrancais.fr/cdn/shop/files/lot7-detail-ceinture.jpg?v=1733300000',
    ])
    expect(p.variants).toEqual([{ name: 'Taille', values: ['S', 'M', 'L'] }])
    expect(p.source_url).toBe(URL_LOT)
  })

  it('prend le prix de la variante ?variant= et n’invente pas de prix barré', () => {
    const p = parseShopifyProductJson(SHOPIFY_LOT_BOXERS, URL_LOT, '44000000000003')!
    expect(p.price).toBe('209')
    expect(p.original_price).toBeNull()
  })

  it('compare_at_price = prix → pas de promo ; option Default Title ignorée ; image // absolutisée', () => {
    const p = parseShopifyProductJson(SHOPIFY_SINGLE_VARIANT, 'https://bougies.example.fr/products/bougie-figuier')!
    expect(p.price).toBe('32')
    expect(p.original_price).toBeNull()
    expect(p.variants).toEqual([])
    expect(p.images).toEqual(['https://cdn.shopify.com/s/files/1/0123/4567/products/bougie.jpg?v=1700000000'])
  })

  it('plafonne à 8 images', () => {
    const images = Array.from({ length: 12 }, (_, i) => ({ position: i + 1, src: `https://cdn.shopify.com/s/files/1/p/${i}.jpg` }))
    const p = parseShopifyProductJson({ product: { ...SHOPIFY_SINGLE_VARIANT.product, images } }, URL_LOT)!
    expect(p.images).toHaveLength(8)
  })

  it.each([null, {}, { product: {} }, { product: { title: '  ' } }, { products: [] }])('%j → null', (body) => {
    expect(parseShopifyProductJson(body, URL_LOT)).toBeNull()
  })
})

function deps(routes: Record<string, () => Response>, isPublic: (u: URL) => boolean = () => true): ShopifyFetchDeps & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    isPublic: async (u) => isPublic(u),
    fetch: vi.fn(async (u: URL) => {
      calls.push(u.toString())
      const route = routes[u.toString()]
      return route ? route() : new Response('not found', { status: 404 })
    }),
  }
}

describe('scrapeViaShopifyJson', () => {
  it('lit <origin>/products/<handle>.json sans redirection automatique', async () => {
    const d = deps({ 'https://www.leslipfrancais.fr/products/lot-de-7-boxers-marius.json': () => Response.json(SHOPIFY_LOT_BOXERS) })
    const p = await scrapeViaShopifyJson(`${URL_LOT}?variant=44000000000002&utm_source=x`, { deps: d })
    expect(p.title).toBe('Lot de 7 boxers Marius & Cie')
    expect(p.images).toHaveLength(3)
    expect(d.calls).toEqual(['https://www.leslipfrancais.fr/products/lot-de-7-boxers-marius.json'])
    expect(vi.mocked(d.fetch).mock.calls[0]![1]).toMatchObject({ redirect: 'manual' })
  })

  it('suit une redirection publique (domaine principal) en la revalidant', async () => {
    const d = deps({
      'https://leslipfrancais.fr/products/lot-de-7-boxers-marius.json': () =>
        new Response(null, { status: 301, headers: { location: 'https://www.leslipfrancais.fr/products/lot-de-7-boxers-marius.json' } }),
      'https://www.leslipfrancais.fr/products/lot-de-7-boxers-marius.json': () => Response.json(SHOPIFY_LOT_BOXERS),
    })
    const p = await scrapeViaShopifyJson('https://leslipfrancais.fr/products/lot-de-7-boxers-marius', { deps: d })
    expect(p.price).toBe('199')
  })

  it('refuse une redirection vers une adresse privée', async () => {
    const d = deps(
      {
        'https://shop.example.fr/products/x.json': () =>
          new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } }),
      },
      (u) => !u.hostname.startsWith('169.254'),
    )
    await expect(scrapeViaShopifyJson('https://shop.example.fr/products/x', { deps: d })).rejects.toThrow('URL non autorisée')
    expect(d.calls).toEqual(['https://shop.example.fr/products/x.json'])
  })

  it.each([
    ['404', () => new Response('nope', { status: 404 })],
    ['page anti-bot HTML en 200', () => new Response('<html>Verifying your connection</html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['JSON sans product', () => Response.json({ errors: 'Not Found' })],
    ['JSON invalide', () => new Response('{oops', { status: 200, headers: { 'content-type': 'application/json' } })],
  ])('échoue proprement : %s', async (_label, route) => {
    const d = deps({ 'https://shop.example.fr/products/x.json': route })
    await expect(scrapeViaShopifyJson('https://shop.example.fr/products/x', { deps: d })).rejects.toBeInstanceOf(ProviderError)
  })

  it('URL sans /products/ → ProviderError sans requête', async () => {
    const d = deps({})
    await expect(scrapeViaShopifyJson('https://shop.example.fr/collections/x', { deps: d })).rejects.toBeInstanceOf(ProviderError)
    expect(d.calls).toEqual([])
  })
})

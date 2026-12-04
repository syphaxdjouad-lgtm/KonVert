import { describe, it, expect, vi } from 'vitest'
import { fetchShopifyVariants, parseShopifyProductJson, shopifyProductJsonUrl } from './shopify-variants'

const payload = {
  product: {
    options: [
      { name: 'Material', values: ['Carbon-fiber', 'Wood'] },
      { name: 'Size', values: ['154cm', '158cm'] },
    ],
  },
}

describe('shopifyProductJsonUrl', () => {
  it('construit l\'URL JSON pour une fiche /products/<handle>', () => {
    expect(shopifyProductJsonUrl('https://hydrogen-preview.myshopify.com/products/the-hydrogen?variant=1'))
      .toBe('https://hydrogen-preview.myshopify.com/products/the-hydrogen.json')
    expect(shopifyProductJsonUrl('https://www.allbirds.com/collections/men/products/mens-wool-runners'))
      .toBe('https://www.allbirds.com/products/mens-wool-runners.json')
  })
  it('ignore les marketplaces et les URL non produit', () => {
    expect(shopifyProductJsonUrl('https://www.amazon.fr/products/x')).toBeNull()
    expect(shopifyProductJsonUrl('https://www.allbirds.com/pages/about')).toBeNull()
    expect(shopifyProductJsonUrl('http://shop.example.com/products/x')).toBeNull()
  })
})

describe('parseShopifyProductJson', () => {
  it('lit les options réelles', () => {
    expect(parseShopifyProductJson(payload)).toEqual(payload.product.options)
  })
  it('« Title: Default Title » = produit sans variante', () => {
    expect(parseShopifyProductJson({ product: { options: [{ name: 'Title', values: ['Default Title'] }] } })).toEqual([])
  })
  it('payload invalide → null', () => {
    expect(parseShopifyProductJson({ nope: 1 })).toBeNull()
  })
})

describe('fetchShopifyVariants', () => {
  it('renvoie les variantes, sans suivre de redirection', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(payload), { headers: { 'content-type': 'application/json' } }))
    const v = await fetchShopifyVariants('https://shop.example.com/products/board', 1000, f)
    expect(v?.[0]?.values).toEqual(['Carbon-fiber', 'Wood'])
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe('manual')
  })
  it('page anti-bot / erreur réseau → null (jamais bloquant)', async () => {
    expect(await fetchShopifyVariants('https://shop.example.com/products/board', 1000,
      async () => new Response('<html>Verifying</html>', { status: 403, headers: { 'content-type': 'text/html' } }))).toBeNull()
    expect(await fetchShopifyVariants('https://shop.example.com/products/board', 1000,
      async () => { throw new Error('ECONNRESET') })).toBeNull()
  })
})

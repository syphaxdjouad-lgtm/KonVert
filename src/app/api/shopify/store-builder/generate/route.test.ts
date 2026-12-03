/**
 * /generate renvoie le prix et les images scrapés (`data.scraped`) pour que
 * le dashboard puisse lancer /install sans formulaire manuel.
 *
 * Mockés : session Supabase (user Pro), scrapeProduct (pas de réseau) et
 * generateStoreBuilderContent (pas de DeepSeek). cleanProduct, l'assemblage
 * et buildInstallDefaults tournent pour de vrai.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { ScrapedProduct } from '@/types'

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u-gen', email: 'pro@x.io' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { plan: 'pro' } }) }) }) }),
  }),
}))

const scraped: { product: ScrapedProduct } = {
  product: {
    title: 'Lampe de chevet tactile',
    description: 'Lampe LED à variateur tactile.',
    images: ['https://ae01.alicdn.com/kf/lamp-1.jpg', 'https://ae01.alicdn.com/kf/lamp-2.jpg'],
    price: '24,90 €',
    original_price: '39,90 €',
    variants: [],
    rating: null,
    reviews_count: null,
    source_url: 'https://www.aliexpress.com/item/1.html',
  },
}

vi.mock('@/lib/scraper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/scraper')>()
  return { ...actual, scrapeProduct: async () => scraped.product }
})

vi.mock('@/lib/store-builder/generate', async () => {
  const { DEFAULT_TEMPLATE_CONTENT } = await import('@/lib/store-builder/default-content')
  return {
    generateStoreBuilderContent: async (_p: unknown, vertical: 'dropshipping' | 'beaute' | 'tech') => ({
      output: DEFAULT_TEMPLATE_CONTENT[vertical],
      usedFallback: false,
      usage: undefined,
    }),
  }
})

const { POST } = await import('./route')

function call() {
  return POST(
    new NextRequest('https://konvertpilot.com/api/shopify/store-builder/generate', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://www.aliexpress.com/item/1.html', vertical: 'tech' }),
    }),
  )
}

beforeEach(() => {
  vi.stubEnv('STORE_BUILDER_ENABLED', 'true')
  vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /api/shopify/store-builder/generate — données d’installation', () => {
  it('renvoie prix, prix barré et images https issus du scrape', async () => {
    const res = await call()
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.ok).toBe(true)
    expect(json.data.scraped).toEqual({
      price: '24.90',
      compareAtPrice: '39.90',
      images: [{ src: 'https://ae01.alicdn.com/kf/lamp-1.jpg' }, { src: 'https://ae01.alicdn.com/kf/lamp-2.jpg' }],
    })
  })

  it('scrape sans prix ni image → scraped vide (le dashboard affiche le formulaire manuel)', async () => {
    const original = scraped.product
    scraped.product = { ...original, price: null, original_price: null, images: [] }
    try {
      const json = await (await call()).json()
      expect(json.data.scraped).toEqual({ price: null, compareAtPrice: null, images: [] })
    } finally {
      scraped.product = original
    }
  })

  it('ne renvoie jamais le scrape_warning brut (fournisseurs, env) au navigateur', async () => {
    const original = scraped.product
    const raw = 'Firecrawl 402 — FIRECRAWL_API_KEY quota, fallback jsdom used'
    scraped.product = { ...original, scrape_warning: raw }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const res = await call()
      const body = await res.text()
      expect(body).not.toContain('Firecrawl')
      expect(body).not.toContain('FIRECRAWL_API_KEY')
      expect(JSON.parse(body).data.scrapeWarning).toBe(
        'Certaines infos produit n\'ont pas pu être récupérées, complète-les à la main.',
      )
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
      scraped.product = original
    }
  })

  it('pas de scrape_warning → pas de scrapeWarning', async () => {
    const json = await (await call()).json()
    expect(json.data.scrapeWarning).toBeUndefined()
  })
})

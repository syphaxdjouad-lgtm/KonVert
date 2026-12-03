// Bug 7 : POST /api/scrape ne doit jamais renvoyer de détails internes
// (noms de fournisseurs de scraping, variables d'env, champ debug).

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ scrapeProduct: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  }),
}))
vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: async () => ({ allowed: true, retryAfterMs: 0 }),
}))
vi.mock('@/lib/scraper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/scraper')>()
  return { ...actual, scrapeProduct: mocks.scrapeProduct }
})

import { POST } from './route'
import { ScrapeError } from '@/lib/scraper'

const INTERNAL = /FIRECRAWL|BRIGHTDATA|SCRAPINGBEE|firecrawl|bright ?data|scrapingbee|_API_KEY|_ZONE/i

function req(): NextRequest {
  return new NextRequest('http://localhost/api/scrape', {
    method: 'POST',
    body: JSON.stringify({ url: 'https://fr.aliexpress.com/item/1005001.html' }),
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  mocks.scrapeProduct.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('POST /api/scrape — fuite de détails internes (bug 7)', () => {
  it('échec : pas de debug, pas de noms de fournisseurs dans error', async () => {
    mocks.scrapeProduct.mockRejectedValue(
      new ScrapeError('Scraping impossible — toutes les méthodes ont échoué', {
        firecrawl: 'FIRECRAWL_API_KEY absent',
        fetch: 'HTTP 403',
      }),
    )
    const res = await POST(req())
    const json = await res.json()
    expect(res.status).toBe(422)
    expect(json.needsManualInput).toBe(true)
    expect(json).not.toHaveProperty('debug')
    expect(typeof json.error).toBe('string')
    expect(JSON.stringify(json)).not.toMatch(INTERNAL)
  })

  it('succès partiel : warning générique, scrape_warning brut absent de data', async () => {
    mocks.scrapeProduct.mockResolvedValue({
      title: 'Montre connectée sport',
      description: 'desc',
      images: ['https://ae01.alicdn.com/kf/1.jpg'],
      price: '19.99',
      original_price: null,
      variants: [],
      rating: null,
      reviews_count: null,
      source_url: 'https://fr.aliexpress.com/item/1005001.html',
      partial: true,
      scrape_warning: 'BRIGHTDATA_ZONE manquant',
    })
    const res = await POST(req())
    const json = await res.json()
    expect(res.status).toBe(200)
    expect(json.partial).toBe(true)
    expect(typeof json.warning).toBe('string')
    expect(json.warning.length).toBeGreaterThan(0)
    expect(json.data).not.toHaveProperty('scrape_warning')
    expect(JSON.stringify(json)).not.toMatch(INTERNAL)
  })
})

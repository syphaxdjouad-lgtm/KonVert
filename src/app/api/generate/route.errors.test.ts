// Tests du handler POST /api/generate sur les chemins d'erreur : rollback du
// quota (bug 4) et absence de détails internes dans la réponse (bug 7).
// Supabase, rate-limit, scraper et Sentry sont mockés.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  scrapeProduct: vi.fn(),
  captureException: vi.fn(),
  generateV3Copy: vi.fn(),
  renderPageV3: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: mocks.captureException, captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({ supabaseAdmin: { rpc: mocks.rpc } }))
vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: async () => ({ allowed: true, retryAfterMs: 0 }),
}))
vi.mock('@/lib/scraper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/scraper')>()
  return { ...actual, scrapeProduct: mocks.scrapeProduct }
})

vi.mock('@/lib/ai/deepseek-v3', () => ({ generateV3Copy: mocks.generateV3Copy }))
vi.mock('@/lib/sections-v3/render-page', () => ({ renderPageV3: mocks.renderPageV3 }))

import { POST } from './route'
import { ScrapeError } from '@/lib/scraper'

function req(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/generate', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  mocks.rpc.mockReset()
  mocks.scrapeProduct.mockReset()
  mocks.captureException.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('POST /api/generate — rollback quota (bug 4)', () => {
  it('remonte à Sentry quand decrement_quota renvoie { error } sans throw', async () => {
    mocks.rpc.mockImplementation(async (fn: string) =>
      fn === 'check_and_increment_quota'
        ? { data: true, error: null }
        : { data: null, error: { message: 'permission denied for function decrement_quota' } },
    )
    mocks.scrapeProduct.mockRejectedValue(new Error('HTTP 403')) // échec après le débit
    const res = await POST(req({ url: 'https://fr.aliexpress.com/item/1005001.html' }))
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(mocks.rpc).toHaveBeenCalledWith('decrement_quota', { p_user_id: 'user-1' })
    expect(mocks.captureException).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tags: expect.objectContaining({ phase: 'rollback_quota' }) }),
    )
  })
})

describe('POST /api/generate — pas de fuite de détails internes (bug 7)', () => {
  it('ne renvoie ni debug ni noms de fournisseurs / variables d’env quand le scraping échoue', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null })
    mocks.scrapeProduct.mockRejectedValue(
      new ScrapeError('Scraping impossible — toutes les méthodes ont échoué', {
        firecrawl: 'FIRECRAWL_API_KEY absent',
        brightdata: 'BRIGHTDATA_ZONE manquant',
        fetch: 'HTTP 403',
      }),
    )
    const res = await POST(req({ url: 'https://fr.aliexpress.com/item/1005001.html' }))
    const json = await res.json()
    expect(res.status).toBe(422)
    expect(json).not.toHaveProperty('debug')
    expect(JSON.stringify(json)).not.toMatch(/FIRECRAWL|BRIGHTDATA|firecrawl|brightdata|scrapingbee/i)
    expect(json.needsManualInput).toBe(true)
  })
})

describe('POST /api/generate — the credit is given back when nothing is delivered', () => {
  const v3 = { engine: 'v3', styleId: 'soft', product: { title: 'Lampe de chevet', description: 'x', price: '20', images: [] } }
  const refunds = () => mocks.rpc.mock.calls.filter(([fn]) => fn === 'decrement_quota').length

  beforeEach(() => {
    mocks.rpc.mockResolvedValue({ data: true, error: null })
    mocks.generateV3Copy.mockReset().mockResolvedValue({ hero: { tagline: 'a', subtagline: 'b' } })
    mocks.renderPageV3.mockReset().mockReturnValue('<html></html>')
  })

  it('gives it back once when rendering fails', async () => {
    mocks.renderPageV3.mockImplementation(() => { throw new Error('render') })
    expect((await POST(req(v3))).status).toBe(500)
    expect(refunds()).toBe(1)
  })

  it('gives it back once when the generation fails', async () => {
    mocks.generateV3Copy.mockRejectedValue(new Error('timeout'))
    expect((await POST(req(v3))).status).toBe(500)
    expect(refunds()).toBe(1)
  })

  it('keeps it when the page is delivered', async () => {
    expect((await POST(req(v3))).status).toBe(200)
    expect(refunds()).toBe(0)
  })

  it('refuses an unknown style before taking a credit', async () => {
    expect((await POST(req({ ...v3, styleId: 'nope' }))).status).toBe(400)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})

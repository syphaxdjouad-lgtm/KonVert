// Une page générée est enregistrée par le serveur avant d'être rendue au
// client : jamais de crédit débité pour une page perdue.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn(), generate: vi.fn(), generateV3Copy: vi.fn() }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: () => ({ insert: (row: { id: string }) => ({ select: () => ({ abortSignal: () => ({ single: () => mocks.insert(row) }) }) }) }),
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({ supabaseAdmin: { rpc: mocks.rpc } }))
vi.mock('@/lib/security/ratelimit', () => ({ rateLimitAsync: async () => ({ allowed: true, retryAfterMs: 0 }) }))
vi.mock('@/lib/generation/generate', async (original) => ({ ...(await original<object>()), generateLandingPage: mocks.generate }))
vi.mock('@/lib/ai/deepseek-v3', () => ({ generateV3Copy: mocks.generateV3Copy }))

import { POST } from './route'

const post = (body: object) => POST(new NextRequest('http://localhost/api/generate', { method: 'POST', body: JSON.stringify(body) }))
const product = { title: 'Lampe de chevet', description: 'x', price: '20', currency: 'EUR', images: [] }
const page = { style: 'etec-solo', accent: '#ff0055', buy_url: 'https://shop.example.com/p', product_url: 'https://shop.example.com/x', images: ['https://cdn.shopify.com/mine.jpg'] }
const refunds = () => mocks.rpc.mock.calls.filter(([fn]) => fn === 'decrement_quota').length

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: true, error: null })
  mocks.insert.mockReset().mockImplementation(async (row: { id: string }) => ({ data: { id: row.id }, error: null }))
  mocks.generate.mockReset().mockResolvedValue({ ...mockLandingDataFull, buy_url: undefined, product_name: 'L&#39;Heure\u0000' })
  mocks.generateV3Copy.mockReset().mockResolvedValue({ hero: { tagline: 'a', subtagline: 'b' } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('POST /api/generate — enregistrement de la page', () => {
  it('gabarit : page complète enregistrée, identifiant rendu', async () => {
    const res = await post({ product, page })
    const { page_id } = await res.json()
    const row = mocks.insert.mock.calls[0]![0]
    expect(res.status).toBe(200)
    expect(page_id).toBe(row.id)
    expect(row).toMatchObject({ user_id: 'user-1', title: "L'Heure", status: 'draft', product_url: page.product_url })
    expect(row.json_content).toMatchObject({ _template_slug: 'etec-solo', _solo_accent: '#ff0055', buy_url: page.buy_url })
    expect(row.json_content.images[0]).toBe('https://cdn.shopify.com/mine.jpg')
    expect(row.html_content).toContain(mockLandingDataFull.headline)
    // Un caractère nul ferait refuser la ligne par la base.
    expect(JSON.stringify(row)).not.toContain('\\u0000')
    expect(refunds()).toBe(0)
  })

  it('style V3 : même garantie', async () => {
    const res = await post({ engine: 'v3', styleId: 'soft', product, page: { ...page, style: 'soft', accent: null } })
    const json = await res.json()
    const row = mocks.insert.mock.calls[0]![0]
    expect(json.page_id).toBe(row.id)
    expect(row.html_content).toBe(json.html)
    expect(row.json_content).toMatchObject({ _template_slug: 'soft', _engine: 'v3', buy_url: page.buy_url })
  })

  it('premier essai raté : deuxième essai, même page', async () => {
    mocks.insert.mockRejectedValueOnce(new Error('timeout'))
    const res = await post({ product, page })
    expect(res.status).toBe(200)
    expect(new Set(mocks.insert.mock.calls.map(c => c[0].id)).size).toBe(1)
    expect(refunds()).toBe(0)
  })

  it('page vraiment perdue : crédit rendu une fois, message clair', async () => {
    mocks.insert.mockResolvedValue({ data: null, error: { message: 'down' } })
    const res = await post({ product, page })
    const json = await res.json()
    expect(res.status).toBe(503)
    expect(json.error).toMatch(/crédit t’a été rendu/)
    expect(json.data).toBeUndefined()
    expect(refunds()).toBe(1)
  })

  it('gabarit inconnu : refusé avant de prendre un crédit', async () => {
    expect((await post({ product, page: { ...page, style: 'nope' } })).status).toBe(400)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('appel sans « page » (onglet ouvert avant la mise à jour) : comme avant', async () => {
    const res = await post({ product })
    expect(res.status).toBe(200)
    expect(mocks.insert).not.toHaveBeenCalled()
  })
})

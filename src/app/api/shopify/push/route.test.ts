import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ storeUrl: '', buyUrl: undefined as string | undefined, safeFetch: vi.fn(), nativeFetch: vi.fn() }))

vi.mock('@/lib/security/safe-fetch', () => ({ safeFetch: m.safeFetch, readTextCapped: (res: Response) => res.text() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/pages/export-page', () => ({ renderPageForExport: () => ({ ok: true, html: '<p>x</p>' }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain, eq: () => chain, update: () => chain,
        single: async () => ({
          data: table === 'stores'
            ? { id: 's1', store_url: m.storeUrl, access_token: encryptToken('shpat_test') }
            : { id: 'p1', title: 'T', html_content: '<p>x</p>', json_content: { buy_url: m.buyUrl } },
          error: null,
        }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res),
      }
      return chain
    },
  }),
}))

import { encryptToken } from '@/lib/shopify'
import { POST } from './route'

const push = () => POST(new NextRequest('http://localhost/api/shopify/push', {
  method: 'POST', body: JSON.stringify({ store_id: 's1', page_id: 'p1' }),
}))

beforeEach(() => {
  vi.stubEnv('ENCRYPTION_KEY', '0'.repeat(64))
  m.storeUrl = 'https://shop.myshopify.com'
  m.buyUrl = undefined
  const ok = async () => new Response(JSON.stringify({ page: { id: 1, handle: 'h' } }), { status: 201 })
  m.safeFetch.mockReset().mockImplementation(ok)
  m.nativeFetch.mockReset().mockImplementation(ok)
  vi.stubGlobal('fetch', m.nativeFetch)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('POST /api/shopify/push — destination', () => {
  it('publishes to a Shopify domain through safeFetch, without following redirects', async () => {
    expect((await push()).status).toBe(200)
    expect(m.safeFetch).toHaveBeenCalledTimes(1)
    expect(m.safeFetch.mock.calls[0]![0]).toMatch(/^https:\/\/shop\.myshopify\.com\/admin\//)
    expect(m.safeFetch.mock.calls[0]![1]).toMatchObject({ redirect: 'manual' })
    expect(m.nativeFetch).not.toHaveBeenCalled()
  })

  it.each(['https://internal.example', 'https://shop.myshopify.com.evil.example', 'https://evil.example/#.myshopify.com', 'https://a@evil.example'])(
    'refuses %s without any request', async (url) => {
      m.storeUrl = url
      expect((await push()).status).toBe(400)
      expect(m.safeFetch).not.toHaveBeenCalled()
      expect(m.nativeFetch).not.toHaveBeenCalled()
    })

  it('published with a buy link to a deleted product: says so', async () => {
    m.buyUrl = 'https://shop.example.com/products/gone'
    const publish = m.safeFetch.getMockImplementation()!
    m.safeFetch.mockImplementation(async (url: string) => (url === m.buyUrl ? new Response('', { status: 404 }) : publish(url)))
    const res = await push()
    expect(res.status).toBe(200)
    expect((await res.json()).warning).toMatch(/lien d’achat/)
  })

  it.each([500, 302])('status %i: fixed message, never the remote body', async (status) => {
    const reply = async () => new Response('REMOTE-SECRET', { status })
    m.safeFetch.mockImplementation(reply)
    m.nativeFetch.mockImplementation(reply)
    const res = await push()
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('REMOTE-SECRET')
  })

  it('keeps the useful message for an expired token', async () => {
    m.safeFetch.mockResolvedValue(new Response('', { status: 401 }))
    m.nativeFetch.mockResolvedValue(new Response('', { status: 401 }))
    expect((await (await push()).json()).error).toMatch(/Token Shopify expiré/)
  })
})

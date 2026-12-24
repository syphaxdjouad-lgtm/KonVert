import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  publishedId: null as string | null,
  updates: [] as Record<string, unknown>[],
  update: vi.fn(),
  create: vi.fn(),
}))

vi.mock('@/lib/shopify', async (orig) => ({
  ...(await orig<object>()), decryptToken: (s: string) => s, ShopifyClient: class { updatePage = m.update; createPage = m.create },
}))
vi.mock('@/lib/youcan', async (orig) => ({
  ...(await orig<object>()), decryptYouCanToken: (s: string) => s, YouCanClient: class { updatePage = m.update; createPage = m.create },
}))
vi.mock('@/lib/woocommerce', async (orig) => ({
  ...(await orig<object>()), WooCommerceClient: class { updatePage = m.update; createPage = m.create },
}))
vi.mock('@/lib/pages/export-page', () => ({ renderPageForExport: () => ({ ok: true, html: '<p>x</p>' }) }))
vi.mock('@/lib/analytics/tracker', () => ({ injectTracker: (h: string) => h }))
vi.mock('@/lib/env', () => ({ getAppUrl: () => 'https://app.test' }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        single: async () => ({
          data: table === 'stores'
            ? { id: 's1', store_url: 'https://shop.myshopify.com', access_token: 'admin::pass' }
            : { id: 'p1', title: 'L&#39;huile &amp; l&#39;eau', html_content: '<p/>', store_id: 's1', published_id: m.publishedId, published_url: 'https://old.test/p' },
          error: null,
        }),
        update: (row: Record<string, unknown>) => { m.updates.push(row); return chain },
        then: (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res),
      }
      return chain
    },
  }),
}))

import { POST as shopify } from '@/app/api/shopify/push/route'
import { POST as woo } from '@/app/api/woocommerce/push/route'
import { POST as youcan } from '@/app/api/youcan/push/route'
import { WooPageGoneError, WooCommerceError } from '@/lib/woocommerce'
import { YouCanNotFoundError } from '@/lib/youcan'

const call = (post: (req: NextRequest) => Promise<Response>) =>
  post(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify({ store_id: 's1', page_id: 'p1' }) }))

beforeEach(() => {
  m.publishedId = '12'
  m.updates = []
  m.update.mockReset().mockResolvedValue(undefined)
  m.create.mockReset().mockResolvedValue({ id: 99, url: 'https://new.test/p' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe.each([
  ['shopify', shopify, new Error('Shopify API 404: {"errors":"Not Found"}'), new Error('Shopify API 500: 404')],
  ['shopify (fixed message)', shopify, new Error('Shopify a refusé la demande (code 404).'), new Error('Shopify a refusé la demande (code 500).')],
  ['woocommerce', woo, new WooPageGoneError('trash'), new WooCommerceError('x')],
  ['youcan', youcan, new YouCanNotFoundError('x'), new Error('Timeout')],
])('republishing on %s', (_name, post, gone, other) => {
  it('sends a decoded title on creation', async () => {
    m.publishedId = null
    expect((await call(post)).status).toBe(200)
    expect(m.create).toHaveBeenCalledWith("L'huile & l'eau", '<p>x</p>')
  })

  it('sends a decoded title on update and keeps the page', async () => {
    expect((await call(post)).status).toBe(200)
    expect(m.update.mock.calls[0]![1]).toBe("L'huile & l'eau")
    expect(m.create).not.toHaveBeenCalled()
    expect(m.updates[0]).toMatchObject({ published_id: '12', published_url: 'https://old.test/p' })
  })

  it('creates the page again when it was deleted in the store', async () => {
    m.update.mockRejectedValue(gone)
    expect((await call(post)).status).toBe(200)
    expect(m.create).toHaveBeenCalledTimes(1)
    expect(String(m.updates[0]!.published_id)).toBe('99')
    expect(m.updates[0]!.published_url).toBe('https://new.test/p')
  })

  it('does not create a second page on any other error', async () => {
    m.update.mockRejectedValue(other)
    expect((await call(post)).status).toBeGreaterThanOrEqual(500)
    expect(m.create).not.toHaveBeenCalled()
  })
})

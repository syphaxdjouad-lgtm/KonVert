import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  page: null as Record<string, unknown> | null,
  updates: [] as unknown[],
  wpUpdate: vi.fn(async () => {}),
  wpCreate: vi.fn(async () => ({ id: 900, url: 'https://shop-b.test/landing' })),
}))

vi.mock('@/lib/woocommerce', () => ({
  WooCommerceClient: class {
    updatePage = m.wpUpdate
    createPage = m.wpCreate
  },
  WooCommerceError: class extends Error { publicMessage = 'x' },
  decryptCredentials: () => ({ consumerKey: 'k', consumerSecret: 's' }),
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
        single: async () => table === 'stores'
          ? { data: { id: 'store-b', store_url: 'https://shop-b.test', access_token: 'enc' }, error: null }
          : { data: m.page, error: null },
        update: (p: unknown) => { m.updates.push(p); return chain },
        then: (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res),
      }
      return chain
    },
  }),
}))

import { POST } from './route'

function req(storeId: string) {
  return new NextRequest('http://localhost/api/woocommerce/push', {
    method: 'POST',
    body: JSON.stringify({ store_id: storeId, page_id: 'p1' }),
  })
}

beforeEach(() => {
  m.updates = []
  m.wpUpdate.mockClear()
  m.wpCreate.mockClear()
})

describe('POST /api/woocommerce/push', () => {
  it('creates a new page on a second store instead of overwriting the WP id of the first one', async () => {
    m.page = { id: 'p1', title: 'T', html_content: '<p/>', store_id: 'store-a', published_id: 12, published_url: 'https://shop-a.test/x' }
    const res = await POST(req('store-b'))
    expect(res.status).toBe(200)
    expect(m.wpUpdate).not.toHaveBeenCalled()
    expect(m.wpCreate).toHaveBeenCalledOnce()
    expect(m.updates[0]).toMatchObject({ published_id: 900, store_id: 'store-b' })
  })

  it('updates the existing page when republishing to the same store', async () => {
    m.page = { id: 'p1', title: 'T', html_content: '<p/>', store_id: 'store-b', published_id: 12, published_url: 'https://shop-b.test/x' }
    const res = await POST(req('store-b'))
    expect(res.status).toBe(200)
    expect(m.wpUpdate).toHaveBeenCalledWith(12, 'T', '<p>x</p>')
    expect(m.wpCreate).not.toHaveBeenCalled()
  })
})

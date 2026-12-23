import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ rows: [] as { platform: string }[], upsert: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => {
      const chain: Record<string, unknown> = {
        select: () => chain, eq: () => chain, neq: () => chain, limit: () => chain,
        upsert: (row: unknown) => { m.upsert(row); return chain },
        single: async () => ({ data: { id: 'store-1' }, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: m.rows, error: null }).then(res),
      }
      return chain
    },
  }),
}))
vi.mock('@/lib/youcan', () => ({
  YouCanClient: class { ping = async () => ({ id: '9', name: 'Boutique', url: 'https://shop.example.com' }) },
  encryptYouCanToken: (s: string) => `enc:${s}`,
}))

import { POST } from './route'

const connect = () => POST(new NextRequest('http://localhost/api/youcan/connect', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ api_token: 'token-token-token', store_name: '' }),
}))

beforeEach(() => { m.rows = []; m.upsert.mockReset() })

describe('POST /api/youcan/connect', () => {
  it('connects the store', async () => {
    expect((await connect()).status).toBe(200)
    expect(m.upsert).toHaveBeenCalledOnce()
  })

  it('address already connected on another platform: the other store is not replaced', async () => {
    m.rows = [{ platform: 'woocommerce' }]
    const res = await connect()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/déjà connectée.*WooCommerce/)
    expect(m.upsert).not.toHaveBeenCalled()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  safeFetch: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: m.getUser },
    from: () => ({
      upsert: () => ({
        select: () => ({ single: async () => ({ data: { id: 'store-1' }, error: null }) }),
      }),
    }),
  }),
}))

vi.mock('@/lib/security/safe-fetch', async (orig) => ({
  ...(await orig<typeof import('@/lib/security/safe-fetch')>()),
  safeFetch: m.safeFetch,
}))

// Pas de DNS en test : on considère privé tout hôte loopback / RFC1918 / link-local.
vi.mock('@/lib/security/url-allow', () => ({
  isPublicHttpUrl: vi.fn(async (u: URL) => !/^(127\.|10\.|169\.254\.|192\.168\.|localhost$)/.test(u.hostname)),
}))

vi.mock('@/lib/shopify', () => ({
  encryptToken: (s: string) => `enc:${s}`,
  decryptToken: (s: string) => s.replace(/^enc:/, ''),
}))

import { POST } from './route'
import { storeFetch, WooCommerceError } from '@/lib/woocommerce'

function req(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/woocommerce/connect', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const VALID = { store_url: 'https://shop.example.com/some/path', consumer_key: 'ck_x', consumer_secret: 'cs_x' }

beforeEach(() => {
  m.getUser.mockReset()
  m.safeFetch.mockReset()
  m.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } })
})

describe('POST /api/woocommerce/connect', () => {
  it('401 without session and no outbound request', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } })
    const res = await POST(req(VALID))
    expect(res.status).toBe(401)
    expect(m.safeFetch).not.toHaveBeenCalled()
  })

  it.each(['http://127.0.0.1', 'http://169.254.169.254/latest', 'http://10.0.0.5'])(
    'refuses private target %s',
    async (store_url) => {
      const res = await POST(req({ ...VALID, store_url }))
      expect(res.status).toBe(400)
      expect(m.safeFetch).not.toHaveBeenCalled()
    },
  )

  it('refuses a redirect to an internal address without following it', async () => {
    m.safeFetch.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } }),
    )
    const res = await POST(req(VALID))
    expect(res.status).toBe(422)
    expect(m.safeFetch).toHaveBeenCalledTimes(1)
    const json = await res.json()
    expect(JSON.stringify(json)).not.toContain('169.254')
  })

  it('only contacts the origin of the submitted URL', async () => {
    m.safeFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ settings: { title: 'Shop' }, environment: { version: '9' } }), { status: 200 }),
    )
    const res = await POST(req(VALID))
    expect(res.status).toBe(200)
    const called = m.safeFetch.mock.calls[0]![0] as URL
    expect(called.toString()).toBe('https://shop.example.com/wp-json/wc/v3/system_status')
  })

  it('does not echo the remote body to the client', async () => {
    m.safeFetch.mockResolvedValueOnce(new Response('INTERNAL-SECRET-BODY', { status: 500 }))
    const res = await POST(req(VALID))
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).not.toContain('INTERNAL-SECRET-BODY')
  })
})

describe('storeFetch', () => {
  it('follows a same-site redirect after revalidating it', async () => {
    m.safeFetch
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: 'https://www.shop.example.com/x' } }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const res = await storeFetch('http://shop.example.com/x', {})
    expect(res.status).toBe(200)
    expect(m.safeFetch).toHaveBeenCalledTimes(2)
    expect(m.safeFetch.mock.calls[0]![1]).toMatchObject({ redirect: 'manual' })
  })

  it('rejects a redirect to another domain', async () => {
    m.safeFetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.example.net/' } }))
    await expect(storeFetch('https://shop.example.com/', {})).rejects.toBeInstanceOf(WooCommerceError)
  })
})

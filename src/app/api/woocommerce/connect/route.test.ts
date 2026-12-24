import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  safeFetch: vi.fn(),
  rows: [] as { id: string; platform?: string; access_token?: string }[],
  insertError: null as null | (() => { code: string }),
  writes: [] as { op: string; row: Record<string, unknown> }[],
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: m.getUser },
    from: () => {
      let failed: { code: string } | null = null
      const chain: Record<string, unknown> = {
        select: () => chain, eq: () => chain, limit: () => chain,
        insert: (row: Record<string, unknown>) => { m.writes.push({ op: 'insert', row }); failed = m.insertError?.() ?? null; return chain },
        update: (row: Record<string, unknown>) => { m.writes.push({ op: 'update', row }); return chain },
        // The unique index on (user_id, store_url) may not be in the database yet.
        upsert: () => { throw new Error('42P10 no unique constraint matching ON CONFLICT') },
        single: async () => failed ? { data: null, error: failed } : ({ data: { id: m.rows[0]?.id ?? 'store-1', name: 'shop.example.com' }, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: m.rows, error: null }).then(res),
      }
      return chain
    },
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

import { GET, POST } from './route'
import { storeFetch, WooCommerceClient, WooCommerceError, WooPageGoneError } from '@/lib/woocommerce'

function req(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/woocommerce/connect', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const me = (capabilities: Record<string, boolean>) => new Response(JSON.stringify({ id: 1, capabilities }), { status: 200 })

const VALID = { store_url: 'https://shop.example.com/some/path', username: 'admin', application_password: 'abcd efgh ijkl' }

beforeEach(() => {
  m.getUser.mockReset()
  m.safeFetch.mockReset()
  m.rows = []
  m.insertError = null
  m.writes = []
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

  it('only contacts the API of the submitted site', async () => {
    m.safeFetch.mockResolvedValueOnce(me({ publish_pages: true }))
    const res = await POST(req(VALID))
    expect(res.status).toBe(200)
    const called = m.safeFetch.mock.calls[0]![0] as URL
    expect(called.toString()).toBe('https://shop.example.com/some/path/wp-json/wp/v2/users/me?context=edit')
    const auth = (m.safeFetch.mock.calls[0]![1] as { headers: Record<string, string> }).headers.Authorization!
    expect(atob(auth.replace('Basic ', ''))).toBe('admin:abcd efgh ijkl')
  })

  const called = () => m.safeFetch.mock.calls.map((c) => (c[0] as URL).toString().replace('/wp-json/wp/v2/users/me?context=edit', ''))
  const notFound = () => new Response('<html>404</html>', { status: 404 })

  it.each(['https://shop.example.com/blog', 'https://shop.example.com/blog/', 'https://shop.example.com/blog/wp-admin/index.php', 'https://shop.example.com/blog/wp-login.php'])(
    'WordPress in a subfolder: found there, and stored with its folder (%s)',
    async (store_url) => {
      m.safeFetch.mockResolvedValueOnce(me({ publish_pages: true }))
      const res = await POST(req({ ...VALID, store_url }))
      expect(res.status).toBe(200)
      expect(called()).toEqual(['https://shop.example.com/blog'])
      expect((await res.json()).data.store_url).toBe('https://shop.example.com/blog')
    },
  )

  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } })

  it('https redirect from :8443 to the standard port: followed', async () => {
    m.safeFetch.mockResolvedValueOnce(redirect('https://shop.example.com/wp-json/wp/v2/users/me?context=edit')).mockResolvedValueOnce(me({ publish_pages: true }))
    expect((await POST(req({ ...VALID, store_url: 'https://shop.example.com:8443' }))).status).toBe(200)
  })

  it.each([
    ['https://shop.example.com:9000/x', /autre port/],
    ['http://shop.example.com/x', /non sécurisée/],
  ])('redirect to %s: refused, with the real reason, login never sent there', async (location, reason) => {
    m.safeFetch.mockResolvedValueOnce(redirect(location))
    const res = await POST(req(VALID))
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(reason)
    expect(m.safeFetch).toHaveBeenCalledTimes(1)
  })

  it('address of a page of a WordPress at the root: falls back to the root', async () => {
    m.safeFetch.mockResolvedValueOnce(notFound()).mockResolvedValueOnce(new Response('<html>', { status: 200 })).mockResolvedValueOnce(me({ publish_pages: true }))
    const res = await POST(req({ ...VALID, store_url: 'https://shop.example.com/boutique/lampe?x=1' }))
    expect(res.status).toBe(200)
    expect(called()).toEqual(['https://shop.example.com/boutique/lampe', 'https://shop.example.com/boutique', 'https://shop.example.com'])
    expect((await res.json()).data.store_url).toBe('https://shop.example.com')
  })

  it('wrong password in a subfolder: said at once, never tried elsewhere', async () => {
    m.safeFetch.mockResolvedValueOnce(new Response('{}', { status: 401 }))
    const res = await POST(req({ ...VALID, store_url: 'https://shop.example.com/blog' }))
    expect(res.status).toBe(422)
    expect(called()).toHaveLength(1)
  })

  it('does not echo the remote body to the client', async () => {
    m.safeFetch.mockResolvedValueOnce(new Response('INTERNAL-SECRET-BODY', { status: 500 }))
    const res = await POST(req(VALID))
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).not.toContain('INTERNAL-SECRET-BODY')
  })

  it('refuses an account that cannot publish pages, and stores nothing', async () => {
    m.safeFetch.mockResolvedValueOnce(me({ publish_posts: true }))
    const res = await POST(req(VALID))
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(/pas le droit de publier des pages/)
    expect(m.writes).toEqual([])
  })

  it.each([
    ['incorrect_password', /incorrect/],
    ['rest_not_logged_in', /hébergeur ou un plugin/],
  ])('explains a 401 (%s)', async (code, message) => {
    m.safeFetch.mockResolvedValueOnce(new Response(JSON.stringify({ code }), { status: 401 }))
    const res = await POST(req(VALID))
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(message)
  })

  it.each([
    [{ ...VALID, username: 'ck_x', application_password: 'cs_x' }, /clés WooCommerce/],
    [{ ...VALID, store_url: 'http://shop.example.com' }, /https/],
    [{ store_url: VALID.store_url, consumer_key: 'ck_x', consumer_secret: 'cs_x' }, /mot de passe d'application/],
  ])('refuses %o before any request', async (body, message) => {
    const res = await POST(req(body))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(message)
    expect(m.safeFetch).not.toHaveBeenCalled()
  })

  it('reconnecting updates the known store instead of adding a second one', async () => {
    m.rows = [{ id: 'store-7', platform: 'woocommerce' }]
    m.safeFetch.mockResolvedValueOnce(me({ publish_pages: true }))
    const res = await POST(req(VALID))
    expect((await res.json()).data.store_id).toBe('store-7')
    expect(m.writes).toEqual([{ op: 'update', row: { access_token: 'enc:admin::abcd efgh ijkl' } }])
  })
})

describe('POST /api/woocommerce/connect: one store per address', () => {
  beforeEach(() => { m.safeFetch.mockImplementation(async () => me({ publish_pages: true })) })

  it('address already connected on another platform: clear message, nothing overwritten', async () => {
    m.rows = [{ id: 'store-7', platform: 'youcan' }]
    const res = await POST(req(VALID))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/déjà connectée.*YouCan/)
    expect(m.writes).toEqual([])
  })

  it('second connection sent at the same time: ends on the same store', async () => {
    m.insertError = () => { m.rows = [{ id: 'store-7', platform: 'woocommerce' }]; return { code: '23505' } }
    const res = await POST(req(VALID))
    expect(res.status).toBe(200)
    expect((await res.json()).data.store_id).toBe('store-7')
    expect(m.writes.map((w) => w.op)).toEqual(['insert', 'update'])
  })

  it('address taken meanwhile by another platform: clear message', async () => {
    m.insertError = () => { m.rows = [{ id: 'store-7', platform: 'shopify' }]; return { code: '23505' } }
    const res = await POST(req(VALID))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/Shopify/)
  })
})

describe('GET /api/woocommerce/connect', () => {
  it('lists only the stores linked with old keys or unreadable credentials', async () => {
    m.rows = [
      { id: 'old', access_token: 'enc:ck_1::cs_1' },
      { id: 'new', access_token: 'enc:admin::abcd' },
      { id: 'broken', access_token: 'enc:x' },
    ]
    expect(await (await GET()).json()).toEqual({ reconnect: ['old', 'broken'] })
  })
})

describe('storeFetch', () => {
  it('follows a same-site redirect after revalidating it', async () => {
    m.safeFetch
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: 'https://www.shop.example.com/x' } }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
    const res = await storeFetch('https://shop.example.com/x', {})
    expect(res.status).toBe(200)
    expect(m.safeFetch).toHaveBeenCalledTimes(2)
    expect(m.safeFetch.mock.calls[0]![1]).toMatchObject({ redirect: 'manual' })
  })

  it.each([
    ['plain http', 'http://shop.example.com/x'],
    ['http on www', 'http://www.shop.example.com/x'],
    ['another port', 'https://shop.example.com:8443/x'],
    ['another domain', 'https://evil.example.net/'],
    ['a look-alike', 'https://shop.example.com.evil.net/'],
  ])('credentials never follow a redirect to %s', async (_n, location) => {
    m.safeFetch.mockImplementation(async () => new Response(null, { status: 307, headers: { location } }))
    await expect(storeFetch('https://shop.example.com/', { headers: { Authorization: 'Basic x' } })).rejects.toBeInstanceOf(WooCommerceError)
    expect(m.safeFetch).toHaveBeenCalledTimes(1)
  })

  it('a store saved in http is refused before anything is sent', async () => {
    await expect(storeFetch('http://shop.example.com/', { headers: { Authorization: 'Basic x' } })).rejects.toThrow(/https/)
    expect(m.safeFetch).not.toHaveBeenCalled()
  })

  it('rejects a redirect to another domain', async () => {
    m.safeFetch.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.example.net/' } }))
    await expect(storeFetch('https://shop.example.com/', {})).rejects.toBeInstanceOf(WooCommerceError)
  })
})

describe('WooCommerceClient.updatePage', () => {
  const update = () => new WooCommerceClient('https://shop.example.com', 'admin', 'x').updatePage(12, 'T', '<p/>')

  it.each([
    ['deleted', () => new Response('{}', { status: 404 })],
    ['in the bin', () => new Response(JSON.stringify({ id: 12, status: 'trash' }), { status: 200 })],
  ])('reports a page %s as gone', async (_n, response) => {
    m.safeFetch.mockResolvedValueOnce(response())
    await expect(update()).rejects.toBeInstanceOf(WooPageGoneError)
  })

  it('accepts a published page', async () => {
    m.safeFetch.mockResolvedValueOnce(new Response(JSON.stringify({ id: 12, status: 'publish' }), { status: 200 }))
    await expect(update()).resolves.toBeUndefined()
  })

  it('puts a page back online when it had been set to draft', async () => {
    m.safeFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 12, status: 'draft' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 12, status: 'publish' }), { status: 200 }))
    await expect(update()).resolves.toBeUndefined()
    expect(m.safeFetch).toHaveBeenCalledTimes(2)
    expect(JSON.parse(m.safeFetch.mock.calls[1][1].body)).toEqual({ status: 'publish' })
  })

  it('never announces a page WordPress keeps hidden', async () => {
    m.safeFetch.mockImplementation(async () => new Response(JSON.stringify({ id: 12, status: 'pending' }), { status: 200 }))
    await expect(update()).rejects.toThrow(/pas visible/)
  })
})

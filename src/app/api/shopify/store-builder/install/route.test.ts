/**
 * /install : le zip du thème donné à Shopify vient d'une URL signée du
 * bucket privé store-builder-themes quand KONVERT_THEME_ZIP_URL n'est pas
 * définie. On s'arrête à l'étape upload_theme (fetch Shopify stubbé) : le
 * but est de vérifier quelle URL part chez Shopify.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const CONNECTION_ID = '11111111-1111-4111-8111-111111111111'

function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'update']) c[m] = () => c
  c.single = async () => result
  c.maybeSingle = async () => result
  return c
}

// Hermétique : en CI, UPSTASH_* est défini et le rate limiter appellerait le
// fetch global mocké ci-dessous (faux appel compté). On le neutralise.
vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: vi.fn(async () => ({ allowed: true, remaining: 4, retryAfterMs: 0 })),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u-inst', email: 'pro@x.io' } } }) },
    from: (table: string) =>
      table === 'users'
        ? chain({ data: { plan: 'pro' } })
        : chain({
            data: {
              id: CONNECTION_ID,
              shop_domain: 'shop-a.myshopify.com',
              access_token: 'encrypted',
              scopes: 'write_themes,write_products,read_products',
            },
            error: null,
          }),
  }),
}))

vi.mock('@/lib/shopify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/shopify')>()
  return { ...actual, decryptToken: () => 'shpat_test' }
})

const storage: { result: { data: { signedUrl: string } | null; error: { message: string } | null }; calls: unknown[][] } = {
  result: { data: null, error: null },
  calls: [],
}

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (...args: unknown[]) => {
          storage.calls.push([bucket, ...args])
          return storage.result
        },
      }),
    },
  },
}))

const { POST } = await import('./route')

function install() {
  return POST(
    new NextRequest('https://konvertpilot.com/api/shopify/store-builder/install', {
      method: 'POST',
      body: JSON.stringify({
        connection_id: CONNECTION_ID,
        product: { title: 'Lampe', variants: [{ title: 'Défaut', price: '24.90' }] },
      }),
    }),
  )
}

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubEnv('STORE_BUILDER_ENABLED', 'true')
  vi.stubEnv('KONVERT_THEME_ZIP_URL', '')
  storage.calls = []
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ errors: 'boom' }), { status: 500 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function themeSrcSentToShopify(): string {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  expect(url).toContain('/themes.json')
  return JSON.parse(String(init.body)).theme.src
}

describe('POST /api/shopify/store-builder/install — source du zip thème', () => {
  it('sans KONVERT_THEME_ZIP_URL : URL signée 10 min du bucket privé', async () => {
    storage.result = { data: { signedUrl: 'https://proj.supabase.co/storage/v1/object/sign/store-builder-themes/konvert-cro/latest.zip?token=t' }, error: null }
    const res = await install()
    expect(storage.calls).toEqual([['store-builder-themes', 'konvert-cro/latest.zip', 600]])
    expect(themeSrcSentToShopify()).toBe(storage.result.data!.signedUrl)
    expect(res.status).toBe(502) // fetch Shopify stubbé en 500
  })

  it('KONVERT_THEME_ZIP_URL définie : utilisée, bucket non sollicité', async () => {
    vi.stubEnv('KONVERT_THEME_ZIP_URL', 'https://cdn.example.com/konvert-cro.zip')
    await install()
    expect(storage.calls).toEqual([])
    expect(themeSrcSentToShopify()).toBe('https://cdn.example.com/konvert-cro.zip')
  })

  it('zip absent du bucket : 503 THEME_UNAVAILABLE sans appeler Shopify', async () => {
    storage.result = { data: null, error: { message: 'Object not found' } }
    const res = await install()
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ success: false, step: 'upload_theme', error: { code: 'THEME_UNAVAILABLE' } })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

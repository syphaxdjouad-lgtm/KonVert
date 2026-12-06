import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ calls: [] as unknown[][], error: null as null | { message: string } }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      delete: (opts: unknown) => {
        m.calls.push(['from', table], ['delete', opts])
        const chain = {
          lt: (...a: unknown[]) => { m.calls.push(['lt', ...a]); return chain },
          not: async (...a: unknown[]) => { m.calls.push(['not', ...a]); return { count: 3, error: m.error } },
        }
        return chain
      },
    }),
  },
}))

import { GET } from './route'

function req(auth?: string) {
  return new NextRequest('http://localhost/api/cron/purge-previews', {
    headers: auth ? { authorization: auth } : {},
  })
}

beforeEach(() => {
  m.calls = []
  m.error = null
  vi.stubEnv('CRON_SECRET', 'cron-secret-test')
})

describe('GET /api/cron/purge-previews', () => {
  it('401 without the cron secret', async () => {
    expect((await GET(req())).status).toBe(401)
    expect((await GET(req('Bearer nope'))).status).toBe(401)
    expect(m.calls).toHaveLength(0)
  })

  it('deletes previews expired for more than 30 days, keeping unsubscribed ones', async () => {
    const before = Date.now()
    const res = await GET(req('Bearer cron-secret-test'))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ deleted: 3 })
    const lt = m.calls.find(c => c[0] === 'lt')!
    expect(lt[1]).toBe('expires_at')
    const cutoff = new Date(lt[2] as string).getTime()
    expect(before - cutoff).toBeGreaterThanOrEqual(30 * 24 * 3600 * 1000 - 1000)
    expect(m.calls).toContainEqual(['not', 'emails_sent', 'cs', '{-1}'])
  })

  it('500 when the delete fails', async () => {
    m.error = { message: 'db down' }
    expect((await GET(req('Bearer cron-secret-test'))).status).toBe(500)
  })
})

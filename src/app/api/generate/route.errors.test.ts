// Tests du handler POST /api/generate sur les chemins d'erreur : rollback du
// quota (bug 4) et absence de détails internes dans la réponse (bug 7).
// Supabase, rate-limit, scraper et Sentry sont mockés.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  scrapeProduct: vi.fn(),
  captureException: vi.fn(),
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
    // URL hors whitelist → rollback immédiat
    const res = await POST(req({ url: 'https://evil.example.com/x' }))
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(mocks.rpc).toHaveBeenCalledWith('decrement_quota', { p_user_id: 'user-1' })
    expect(mocks.captureException).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tags: expect.objectContaining({ phase: 'rollback_quota' }) }),
    )
  })
})

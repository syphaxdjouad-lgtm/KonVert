import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({ existing: null as { id: string } | null }))

// Chaîne Supabase minimale : la 1re requête (désabonnement) renvoie null,
// la 2e (preview active) renvoie state.existing.
vi.mock('@/lib/supabase/admin', () => {
  let call = 0
  const chain = () => {
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'contains', 'limit', 'gte']) c[m] = () => c
    c.maybeSingle = async () => {
      call += 1
      return { data: call % 2 === 1 ? null : state.existing, error: null }
    }
    return c
  }
  return { supabaseAdmin: { from: () => chain() } }
})
vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: vi.fn(async () => ({ allowed: true, remaining: 4, retryAfterMs: 0 })),
}))
vi.mock('@/lib/security/turnstile', () => ({
  verifyTurnstile: vi.fn(async () => ({ ok: true })),
}))
vi.mock('@/lib/generation/generate', () => ({ generateLandingPage: vi.fn() }))
vi.mock('@/lib/scraper', () => ({
  scrapeProduct: vi.fn(),
  cleanProduct: vi.fn(),
  looksHallucinated: vi.fn(),
  SCRAPE_BUDGET_WITH_GENERATION_MS: 1000,
}))

import { POST } from './route'

function req(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/generate/public', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '9.9.9.9' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  state.existing = null
})

describe('POST /api/generate/public', () => {
  it('409 for an email with an active preview does not leak the preview id', async () => {
    state.existing = { id: 'secret-preview-id' }
    const res = await POST(req({ email: 'a@b.co', product: { title: 'x' } }))
    expect(res.status).toBe(409)
    const json = await res.json()
    expect(json).not.toHaveProperty('preview_id')
    expect(JSON.stringify(json)).not.toContain('secret-preview-id')
  })

  it.each(['<b>x</b>', 'a'.repeat(51), 'Bob123', 'x"y'])('rejects invalid name %s', async (name) => {
    const res = await POST(req({ email: 'a@b.co', name, product: { title: 'x' } }))
    expect(res.status).toBe(400)
  })

  it('accepts accented / composed names', async () => {
    state.existing = { id: 'p' }
    const res = await POST(req({ email: 'a@b.co', name: "Zoé-Anne d'Arc", product: { title: 'x' } }))
    expect(res.status).toBe(409) // passe la validation, s'arrête sur le doublon
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  plan: 'agency' as string | null,
  userId: 'u1',
  upsert: vi.fn(),
  invite: vi.fn(),
}))
const admin = vi.hoisted(() => () => ({
  from: () => ({ upsert: (...a: unknown[]) => { m.upsert(...a); return { select: () => ({ single: async () => ({ data: { id: 'm1' }, error: null }) }) } } }),
  auth: { admin: { inviteUserByEmail: m.invite } },
}))

vi.mock('@supabase/supabase-js', () => ({ createClient: admin }))
vi.mock('@/lib/supabase/admin', () => ({ supabaseAdmin: admin() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: m.userId } } }) },
    from: (table: string) => {
      const one = async () => ({
        data: table === 'users' ? { plan: m.plan } : { id: 'w1', name: 'Client', owner_id: m.userId }, error: null,
      })
      const chain = { select: () => chain, eq: () => chain, single: one, maybeSingle: one, order: async () => ({ data: [], error: null }) }
      return chain
    },
  }),
}))

// In-memory limiter: the test must not depend on a remote Redis.
vi.mock('@/lib/security/ratelimit', () => {
  const hits = new Map<string, number>()
  return {
    rateLimitAsync: async (key: string, max: number) => {
      const n = (hits.get(key) ?? 0) + 1
      hits.set(key, n)
      return { allowed: n <= max, remaining: Math.max(0, max - n), retryAfterMs: 1000 }
    },
  }
})

import { POST as invite } from './invite/route'
import { GET as report } from './report/route'

const params = { params: Promise.resolve({ id: 'w1' }) }
const postInvite = (email = 'ami@example.com') => invite(new NextRequest('http://localhost/api/workspaces/w1/invite', {
  method: 'POST', body: JSON.stringify({ email }),
}), params)
const getReport = () => report(new NextRequest('http://localhost/api/workspaces/w1/report'), params)

beforeEach(() => {
  m.plan = 'agency'
  m.userId = `u-${Math.random()}`
  m.upsert.mockReset()
  m.invite.mockReset().mockResolvedValue({ error: null })
})

describe('workspace routes require the Agency plan', () => {
  it.each(['free', 'starter', 'pro', null])('plan %s → 403, no email sent', async (plan) => {
    m.plan = plan
    expect((await postInvite()).status).toBe(403)
    expect(m.upsert).not.toHaveBeenCalled()
    expect(m.invite).not.toHaveBeenCalled()
    expect((await getReport()).status).toBe(403)
  })

  it('Agency plan → allowed', async () => {
    expect((await postInvite()).status).toBe(201)
    expect((await getReport()).status).toBe(200)
  })

  it('limits invitations per account and per day', async () => {
    for (let i = 0; i < 50; i++) expect((await postInvite(`a${i}@example.com`)).status).toBe(201)
    expect((await postInvite()).status).toBe(429)
    expect(m.invite).toHaveBeenCalledTimes(50)
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  sendWelcomeOnce: vi.fn(async (..._args: unknown[]) => 'sent' as const),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: m.getUser } }),
}))
vi.mock('@/lib/email/welcome', () => ({ sendWelcomeOnce: m.sendWelcomeOnce }))
vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: vi.fn(async () => ({ allowed: true, remaining: 2, retryAfterMs: 0 })),
}))

import { POST } from './route'

beforeEach(() => {
  m.getUser.mockReset()
  m.sendWelcomeOnce.mockClear()
})

describe('POST /api/email/welcome', () => {
  it('returns 401 without a session and sends nothing', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } })
    const res = await POST()
    expect(res.status).toBe(401)
    expect(m.sendWelcomeOnce).not.toHaveBeenCalled()
  })

  it('sends once to the session account only', async () => {
    m.getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'owner@example.com' } } })
    const res = await POST()
    expect(res.status).toBe(200)
    expect(m.sendWelcomeOnce).toHaveBeenCalledWith('u1', 'owner@example.com')
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'

const { getUser, sendEmail, profile } = vi.hoisted(() => ({
  getUser: vi.fn(),
  sendEmail: vi.fn(async (...args: unknown[]) => args),
  profile: { name: 'Alice' as string | null },
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { name: profile.name }, error: null }) }),
      }),
    }),
  }),
}))
vi.mock('@/lib/email', () => ({ sendEmail }))
vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: vi.fn(async () => ({ allowed: true, remaining: 2, retryAfterMs: 0 })),
}))

import { POST } from './route'

beforeEach(() => {
  getUser.mockReset()
  sendEmail.mockClear()
  profile.name = 'Alice'
})

describe('POST /api/email/welcome', () => {
  it('returns 401 without a session and sends nothing', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const res = await POST()
    expect(res.status).toBe(401)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('sends only to the session email with the profile name', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'owner@example.com' } } })
    profile.name = '<b>Alice</b>'
    const res = await POST()
    expect(res.status).toBe(200)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const arg = (sendEmail.mock.calls[0] as unknown as [{ to: string; html: string }])[0]
    expect(arg.to).toBe('owner@example.com')
    expect(arg.html).not.toContain('<b>Alice</b>')
    expect(arg.html).toContain('&lt;b&gt;Alice&lt;/b&gt;')
  })
})

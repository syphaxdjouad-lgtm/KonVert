import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  exchange: vi.fn(),
  getUser: vi.fn(),
  sendWelcomeOnce: vi.fn(async (..._args: unknown[]) => 'sent' as const),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: m.exchange, getUser: m.getUser } }),
}))
vi.mock('@/lib/email/welcome', () => ({ sendWelcomeOnce: m.sendWelcomeOnce }))

import { GET } from './route'

const get = (qs: string) => GET(new NextRequest(`https://konvertpilot.com/auth/callback?${qs}`))

beforeEach(() => {
  m.exchange.mockReset().mockResolvedValue({ error: null })
  m.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u1', email: 'owner@example.com' } } })
  m.sendWelcomeOnce.mockClear()
})

describe('GET /auth/callback', () => {
  it('exchanges the code, sends the welcome email once and redirects to next', async () => {
    const res = await get('code=abc&next=%2Fpricing%3Fautocheckout%3Dpro%26interval%3Dmonthly')
    expect(m.exchange).toHaveBeenCalledWith('abc')
    expect(m.sendWelcomeOnce).toHaveBeenCalledWith('u1', 'owner@example.com')
    expect(res.headers.get('location')).toBe('https://konvertpilot.com/pricing?autocheckout=pro&interval=monthly')
  })

  it('does not send anything when the exchange fails', async () => {
    m.exchange.mockResolvedValue({ error: { message: 'bad code' } })
    const res = await get('code=bad')
    expect(m.sendWelcomeOnce).not.toHaveBeenCalled()
    expect(res.headers.get('location')).toContain('/login')
  })

  it.each(['https://evil.example', '//evil.example', '/pricing/../\\evil'])('falls back to /dashboard for next=%s', async (next) => {
    const res = await get(`code=abc&next=${encodeURIComponent(next)}`)
    expect(res.headers.get('location')).toBe('https://konvertpilot.com/dashboard')
  })

  it('still redirects when the welcome email fails', async () => {
    m.sendWelcomeOnce.mockRejectedValueOnce(new Error('boom'))
    const res = await get('code=abc')
    expect(res.headers.get('location')).toBe('https://konvertpilot.com/dashboard')
  })
})

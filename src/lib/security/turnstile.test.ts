import { describe, it, expect, vi, afterEach } from 'vitest'
import { verifyTurnstile } from './turnstile'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('verifyTurnstile without secret', () => {
  it('refuses when VERCEL_ENV is production', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', '')
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('VERCEL_ENV', 'production')
    const r = await verifyTurnstile('token-xxxxxxxx')
    expect(r.ok).toBe(false)
  })

  it('refuses when NODE_ENV is production', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', '')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', '')
    const r = await verifyTurnstile('token-xxxxxxxx')
    expect(r.ok).toBe(false)
  })

  it('bypasses in local dev only', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', '')
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('VERCEL_ENV', '')
    const r = await verifyTurnstile(undefined)
    expect(r.ok).toBe(true)
  })
})

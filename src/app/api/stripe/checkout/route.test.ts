import { describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ getUser: vi.fn(async () => ({ data: { user: null } })) }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: m.getUser } }),
}))
vi.mock('@/lib/stripe', () => ({
  stripe: {},
  getStripePrice: () => 'price_x',
}))

import { POST } from './route'

function req(body: string) {
  return new NextRequest('http://localhost/api/stripe/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  })
}

describe('POST /api/stripe/checkout — entrées invalides', () => {
  it('corps non-JSON → 400, pas 500', async () => {
    const res = await POST(req('pas du json'))
    expect(res.status).toBe(400)
  })

  it('corps vide → 400', async () => {
    const res = await POST(req(''))
    expect(res.status).toBe(400)
  })

  it('JSON null → 400', async () => {
    const res = await POST(req('null'))
    expect(res.status).toBe(400)
  })

  it('plan invalide → 400', async () => {
    const res = await POST(req('{"plan":"gratuit"}'))
    expect(res.status).toBe(400)
  })

  it('plan valide sans session → 401', async () => {
    const res = await POST(req('{"plan":"pro"}'))
    expect(res.status).toBe(401)
  })
})

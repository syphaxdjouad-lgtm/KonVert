import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Sub = Record<string, unknown> & { id: string; status: string }
type Session = { id: string; status: string; url: string | null; metadata: Record<string, string>; customer: string }

const m = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  row: null as null | { stripe_customer_id: string | null },
  rowError: null as null | { message: string },
  customers: [] as Array<{ id: string; metadata: Record<string, string> }>,
  subs: {} as Record<string, unknown[]>,
  sessions: [] as unknown[],
  idempotent: new Map<string, unknown>(),
  stored: [] as unknown[],
  subsError: null as unknown,
  missingCustomers: new Set<string>(),
  createCustomer: vi.fn(),
  createSession: vi.fn(),
  expire: vi.fn(),
  portal: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.user } }) },
    from: (table: string) => {
      const result = table === 'subscriptions' ? { data: m.row, error: m.rowError } : { data: { name: 'Léa' }, error: null }
      const chain = { select: () => chain, eq: () => chain, single: async () => result, maybeSingle: async () => result }
      return chain
    },
  }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: { from: () => ({ upsert: async (row: unknown, opts: unknown) => { m.stored.push([row, opts]); return { error: null } } }) },
}))
vi.mock('@/lib/stripe', () => ({
  stripe: {
    customers: {
      list: async () => ({ data: m.customers }),
      create: m.createCustomer,
    },
    subscriptions: {
      list: async ({ customer }: { customer: string }) => {
        if (m.subsError) throw m.subsError
        if (m.missingCustomers.has(customer)) throw Object.assign(new Error('No such customer'), { code: 'resource_missing' })
        return { data: m.subs[customer] ?? [] }
      },
    },
    checkout: {
      sessions: {
        list: async ({ customer }: { customer: string }) => {
          if (m.missingCustomers.has(customer)) throw Object.assign(new Error('No such customer'), { code: 'resource_missing' })
          return { data: (m.sessions as Session[]).filter(s => s.customer === customer) }
        },
        create: m.createSession,
        expire: m.expire,
      },
    },
    promotionCodes: { list: async () => ({ data: [{ id: 'promo_1' }] }) },
    billingPortal: { sessions: { create: m.portal } },
  },
  getStripePrice: (plan: string, interval: string) => `price_${plan}_${interval}`,
}))

import { POST } from './route'

function req(body: string) {
  return new NextRequest('http://localhost/api/stripe/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  })
}
const checkout = (body: Record<string, unknown>) => POST(req(JSON.stringify(body)))

function sub(over: Partial<Sub> = {}): Sub {
  return {
    id: 'sub_1', status: 'active', customer: 'cus_1', cancel_at: null, cancel_at_period_end: false,
    items: { data: [{ id: 'si_1', price: { id: 'price_starter_monthly' } }] },
    ...over,
  }
}

beforeEach(() => {
  m.user = null
  m.row = null
  m.rowError = null
  m.customers = []
  m.subs = {}
  m.sessions = []
  m.idempotent.clear()
  m.stored = []
  m.subsError = null
  m.missingCustomers.clear()
  // Same idempotency semantics as Stripe: same key, same object.
  m.createCustomer.mockReset().mockImplementation(async (params: { metadata: Record<string, string> }, opts?: { idempotencyKey?: string }) => {
    const key = opts?.idempotencyKey
    if (key && m.idempotent.has(key)) return m.idempotent.get(key)
    const customer = { id: `cus_new${m.customers.length + 1}`, metadata: params.metadata }
    m.customers.push(customer)
    if (key) m.idempotent.set(key, customer)
    return customer
  })
  m.createSession.mockReset().mockImplementation(async (params: { customer: string; metadata: Record<string, string> }, opts?: { idempotencyKey?: string }) => {
    const key = opts?.idempotencyKey
    if (key && m.idempotent.has(key)) return m.idempotent.get(key)
    const id = `cs_${m.sessions.length + 1}`
    const session: Session = { id, status: 'open', url: `https://checkout.stripe.test/${id}`, metadata: params.metadata, customer: params.customer }
    m.sessions.unshift(session)
    if (key) m.idempotent.set(key, session)
    return session
  })
  m.expire.mockReset().mockImplementation(async (id: string) => {
    const s = (m.sessions as Session[]).find(x => x.id === id)
    if (s) s.status = 'expired'
    return s
  })
  m.portal.mockReset().mockImplementation(async (p: { flow_data?: unknown }) => ({ url: p.flow_data ? 'https://portal.test/confirm' : 'https://portal.test/home' }))
})

describe('POST /api/stripe/checkout — entrées invalides', () => {
  it('corps non-JSON → 400, pas 500', async () => {
    expect((await POST(req('pas du json'))).status).toBe(400)
  })
  it('corps vide → 400', async () => {
    expect((await POST(req(''))).status).toBe(400)
  })
  it('JSON null → 400', async () => {
    expect((await POST(req('null'))).status).toBe(400)
  })
  it('plan invalide → 400', async () => {
    expect((await POST(req('{"plan":"gratuit"}'))).status).toBe(400)
  })
  it('plan valide sans session → 401', async () => {
    expect((await POST(req('{"plan":"pro"}'))).status).toBe(401)
  })
})

describe('POST /api/stripe/checkout — customer with a subscription', () => {
  beforeEach(() => {
    m.user = { id: 'u1', email: 'lea@example.com' }
    m.row = { stripe_customer_id: 'cus_1' }
  })

  it.each(['active', 'trialing', 'past_due', 'unpaid'])('%s → portal url, never a second checkout session', async (status) => {
    m.subs.cus_1 = [sub({ status })]
    const res = await checkout({ plan: 'pro' })
    expect(res.status).toBe(200)
    expect((await res.json()).url).toMatch(/^https:\/\/portal\.test\//)
    expect(m.createSession).not.toHaveBeenCalled()
  })

  it('prefills the plan change for the requested price', async () => {
    m.subs.cus_1 = [sub()]
    const res = await checkout({ plan: 'pro', interval: 'annual' })
    expect((await res.json()).url).toBe('https://portal.test/confirm')
    expect(m.portal.mock.calls[0]![0]).toMatchObject({
      customer: 'cus_1',
      flow_data: {
        type: 'subscription_update_confirm',
        subscription_update_confirm: { subscription: 'sub_1', items: [{ id: 'si_1', price: 'price_pro_annual', quantity: 1 }] },
      },
    })
  })

  it('falls back to the plain portal when Stripe refuses the prefilled flow', async () => {
    m.subs.cus_1 = [sub()]
    m.portal.mockRejectedValueOnce(new Error('subscription update is disabled'))
    const res = await checkout({ plan: 'pro' })
    expect(res.status).toBe(200)
    expect((await res.json()).url).toBe('https://portal.test/home')
    expect(m.createSession).not.toHaveBeenCalled()
  })

  it.each([
    ['same price', { plan: 'starter' }, {}],
    ['scheduled cancellation', { plan: 'pro' }, { cancel_at_period_end: true }],
    ['payment overdue', { plan: 'pro' }, { status: 'past_due' }],
  ])('opens the plain portal: %s', async (_label, body, over) => {
    m.subs.cus_1 = [sub(over)]
    expect((await (await checkout(body)).json()).url).toBe('https://portal.test/home')
  })

  it('finds a live subscription held by another customer of the same account', async () => {
    m.customers = [{ id: 'cus_old', metadata: { supabase_user_id: 'u1' } }, { id: 'cus_other', metadata: { supabase_user_id: 'u2' } }]
    m.subs.cus_old = [sub({ customer: 'cus_old' })]
    m.subs.cus_other = [sub({ customer: 'cus_other' })]
    await checkout({ plan: 'pro' })
    expect(m.createSession).not.toHaveBeenCalled()
    expect(m.portal.mock.calls[0]![0]).toMatchObject({ customer: 'cus_old' })
  })

  it('closes a checkout left open in another tab', async () => {
    m.subs.cus_1 = [sub()]
    m.sessions = [{ id: 'cs_old', status: 'open', url: 'https://x', metadata: { plan: 'pro', interval: 'monthly' }, customer: 'cus_1' }]
    await checkout({ plan: 'pro' })
    expect(m.expire).toHaveBeenCalledWith('cs_old')
  })

  it('a canceled subscription does not block a new checkout', async () => {
    m.subs.cus_1 = [sub({ status: 'canceled' })]
    expect((await (await checkout({ plan: 'pro' })).json()).url).toContain('checkout.stripe.test')
  })

  it('fails instead of risking a duplicate when Stripe cannot be checked', async () => {
    m.subsError = new Error('timeout')
    const res = await checkout({ plan: 'pro' })
    expect(res.status).toBe(503)
    expect((await res.json()).error).toMatch(/Réessaie/)
    expect(m.createSession).not.toHaveBeenCalled()
  })

  it('fails when the stored customer cannot be read', async () => {
    m.row = null
    m.rowError = { message: 'db down' }
    expect((await checkout({ plan: 'pro' })).status).toBe(503)
    expect(m.createCustomer).not.toHaveBeenCalled()
  })
})

describe('POST /api/stripe/checkout — double click and duplicate customers', () => {
  beforeEach(() => { m.user = { id: 'u1', email: 'lea@example.com' } })

  it('two simultaneous clicks open the same session for the same customer', async () => {
    const [a, b] = await Promise.all([checkout({ plan: 'pro' }), checkout({ plan: 'pro' })])
    expect((await a.json()).url).toBe((await b.json()).url)
    expect(m.sessions).toHaveLength(1)
    expect(m.customers).toHaveLength(1)
  })

  it.each(['عيد', 'NOEL🎄', 'ÉTÉ', 'noel'])('coupon %s: the idempotency key is a valid header, and differs per coupon', async (coupon) => {
    await checkout({ plan: 'pro', coupon })
    const key = m.createSession.mock.calls[0]![1].idempotencyKey as string
    expect(key).toMatch(/^[\x21-\x7e]{1,255}$/)
    m.sessions = []
    await checkout({ plan: 'pro', coupon: 'OTHER' })
    expect(m.createSession.mock.calls[1]![1].idempotencyKey).not.toBe(key)
  })

  it('reuses the open session for the same choice', async () => {
    const first = await (await checkout({ plan: 'pro' })).json()
    const second = await (await checkout({ plan: 'pro' })).json()
    expect(second.url).toBe(first.url)
    expect(m.expire).not.toHaveBeenCalled()
  })

  it('another choice closes the previous session, and coming back never returns a closed one', async () => {
    await checkout({ plan: 'pro' })
    await checkout({ plan: 'starter' })
    const back = await (await checkout({ plan: 'pro' })).json()
    const open = (m.sessions as Session[]).filter(s => s.status === 'open')
    expect(open).toHaveLength(1)
    expect(open[0]!.url).toBe(back.url)
  })

  it('stores the customer id at creation, without overwriting an existing row', async () => {
    await checkout({ plan: 'pro' })
    expect(m.stored).toEqual([[
      expect.objectContaining({ user_id: 'u1', stripe_customer_id: 'cus_new1', status: 'canceled' }),
      { onConflict: 'user_id', ignoreDuplicates: true },
    ]])
  })

  it('three abandoned attempts keep a single customer', async () => {
    for (let i = 0; i < 3; i++) await checkout({ plan: 'pro' })
    expect(m.customers).toHaveLength(1)
  })

  it('replaces a stored customer that no longer exists in Stripe', async () => {
    m.row = { stripe_customer_id: 'cus_gone' }
    m.missingCustomers.add('cus_gone')
    expect((await checkout({ plan: 'pro' })).status).toBe(200)
    expect(m.createSession.mock.calls[0]![0]).toMatchObject({ customer: 'cus_new1' })
  })
})

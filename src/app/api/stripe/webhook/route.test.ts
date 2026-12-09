import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Op = { table: string; op: string; payload?: unknown; filter?: [string, unknown] }

const m = vi.hoisted(() => ({
  event: null as unknown,
  ops: [] as Op[],
  failOn: null as null | { table: string; op: string },
}))

vi.mock('@/lib/stripe', () => ({
  stripe: {
    webhooks: { constructEvent: () => m.event },
    // Shape of API 2026-03-25.dahlia: current_period_end lives on subscription items.
    subscriptions: { retrieve: async () => ({ id: 'sub_1', items: { data: [{ price: { id: 'price_pro' }, current_period_end: 1_900_000_000 }] } }) },
  },
  getPlanFromStripePrice: (id?: string) => (id === 'price_pro' ? { plan: 'pro', interval: 'monthly' } : null),
}))
vi.mock('@/lib/capi', () => ({ sendConversion: vi.fn(async () => {}) }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

vi.mock('@/lib/supabase/admin', () => {
  const from = (table: string) => {
    const record = (op: string, payload?: unknown) => {
      const entry: Op = { table, op, payload }
      m.ops.push(entry)
      const error = m.failOn && m.failOn.table === table && m.failOn.op === op
        ? { message: 'boom', code: 'XX000' }
        : null
      const result = { data: null, error }
      const chain: Record<string, unknown> = {
        eq: (col: string, val: unknown) => { entry.filter = [col, val]; return chain },
        select: () => chain,
        single: async () => result,
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej),
      }
      return chain
    }
    return {
      insert: (p: unknown) => record('insert', p),
      update: (p: unknown) => record('update', p),
      upsert: (p: unknown) => record('upsert', p),
      delete: () => record('delete'),
      select: () => record('select'),
    }
  }
  return { supabaseAdmin: { from } }
})

import { POST } from './route'

function req() {
  return new NextRequest('http://localhost/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': 't=1,v1=x' },
    body: '{}',
  })
}

function subUpdated(status: string) {
  return {
    id: 'evt_sub', type: 'customer.subscription.updated',
    data: { object: { id: 'sub_1', status, metadata: { supabase_user_id: 'u1' }, items: { data: [{ price: { id: 'price_pro' } }] } } },
  }
}

beforeEach(() => {
  m.ops = []
  m.failOn = null
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '')
})

describe('POST /api/stripe/webhook', () => {
  it('returns 500 and removes the idempotency row when a write fails', async () => {
    m.event = {
      id: 'evt_1', type: 'checkout.session.completed',
      data: { object: { mode: 'subscription', metadata: { supabase_user_id: 'u1', plan: 'pro' }, customer: 'cus_1', subscription: 'sub_1' } },
    }
    m.failOn = { table: 'users', op: 'update' }
    const res = await POST(req())
    expect(res.status).toBe(500)
    const del = m.ops.find(o => o.table === 'processed_stripe_events' && o.op === 'delete')
    expect(del?.filter).toEqual(['event_id', 'evt_1'])
  })

  it('returns 200 and keeps the idempotency row on success', async () => {
    m.event = subUpdated('active')
    const res = await POST(req())
    expect(res.status).toBe(200)
    expect(m.ops.some(o => o.op === 'delete')).toBe(false)
    expect(m.ops.find(o => o.table === 'users')?.payload).toEqual({ plan: 'pro' })
  })

  it('keeps the paid plan while past_due (Stripe retries in progress)', async () => {
    m.event = subUpdated('past_due')
    const res = await POST(req())
    expect(res.status).toBe(200)
    expect(m.ops.some(o => o.table === 'users')).toBe(false)
    expect(m.ops.find(o => o.table === 'subscriptions')?.payload).toMatchObject({ status: 'past_due' })
  })

  it('stores the item-level period end on checkout (not 1970)', async () => {
    m.event = {
      id: 'evt_2', type: 'checkout.session.completed',
      data: { object: { mode: 'subscription', metadata: { supabase_user_id: 'u1', plan: 'pro' }, customer: 'cus_1', subscription: 'sub_1' } },
    }
    const res = await POST(req())
    expect(res.status).toBe(200)
    const up = m.ops.find(o => o.table === 'subscriptions' && o.op === 'upsert')
    expect(up?.payload).toMatchObject({ current_period_end: new Date(1_900_000_000 * 1000).toISOString() })
  })

  it('stores the item-level period end on subscription update', async () => {
    m.event = subUpdated('active')
    const obj = (m.event as { data: { object: { items: { data: Array<Record<string, unknown>> } } } }).data.object
    obj.items.data[0]!.current_period_end = 1_900_000_000
    await POST(req())
    expect(m.ops.find(o => o.table === 'subscriptions')?.payload)
      .toMatchObject({ current_period_end: new Date(1_900_000_000 * 1000).toISOString() })
  })

  it('downgrades to free when unpaid', async () => {
    m.event = subUpdated('unpaid')
    const res = await POST(req())
    expect(res.status).toBe(200)
    expect(m.ops.find(o => o.table === 'users')?.payload).toEqual({ plan: 'free' })
    expect(m.ops.find(o => o.table === 'subscriptions')?.payload).toMatchObject({ status: 'past_due' })
  })
})

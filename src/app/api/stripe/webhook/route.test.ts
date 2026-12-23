import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown>
type Outage = { table: string; op: string; times: number; code?: string }

// Small in-memory database + Stripe: the tests check the final state, whatever
// the order or the number of deliveries.
const m = vi.hoisted(() => ({
  event: null as unknown,
  db: {} as Record<string, Row[]>,
  outages: [] as Outage[],
  freePlanAllowed: true,
  subs: [] as Row[],
  onList: null as null | (() => void),
  stripeDown: false,
  sendConversion: vi.fn(async (..._a: unknown[]) => {}),
  capture: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}))

const PRICES: Record<string, string> = { price_starter: 'starter', price_pro: 'pro', price_agency: 'agency' }

vi.mock('@/lib/stripe', () => ({
  stripe: {
    webhooks: { constructEvent: () => m.event },
    subscriptions: {
      retrieve: async (id: string) => structuredClone(m.subs.find(s => s.id === id)),
      list: async ({ customer }: { customer: string }) => {
        if (m.stripeDown) throw new Error('stripe down')
        const data = structuredClone(m.subs.filter(s => s.customer === customer))
        m.onList?.()
        return { data }
      },
    },
  },
  getPlanFromStripePrice: (id?: string) => (id && PRICES[id] ? { plan: PRICES[id], interval: 'monthly' } : null),
}))
vi.mock('@/lib/capi', () => ({ sendConversion: m.sendConversion }))
vi.mock('@sentry/nextjs', () => ({ captureException: m.captureException, captureMessage: m.captureMessage }))
vi.mock('posthog-node', () => ({
  PostHog: class { capture = m.capture; identify = vi.fn(); shutdown = async () => {} },
}))

vi.mock('@/lib/supabase/admin', () => {
  const run = (table: string, op: string, filters: Array<(r: Row) => boolean>, payload?: Row) => {
    const outage = m.outages.find(o => o.table === table && o.op === op && o.times > 0)
    if (outage) { outage.times--; return { data: null, error: { message: 'boom', code: outage.code ?? 'XX000' } } }
    const rows = (m.db[table] ??= [])
    if (payload?.plan === 'free' && !m.freePlanAllowed) return { data: null, error: { message: 'check violation', code: '23514' } }
    const hit = rows.filter(r => filters.every(f => f(r)))
    if (op === 'select') return { data: structuredClone(hit), error: null }
    if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return { data: null, error: null } }
    if (op === 'delete') { m.db[table] = rows.filter(r => !hit.includes(r)); return { data: null, error: null } }
    if (op === 'insert') {
      if (rows.some(r => r.event_id === payload!.event_id)) return { data: null, error: { message: 'duplicate', code: '23505' } }
      rows.push({ ...payload }); return { data: null, error: null }
    }
    if (table === 'subscriptions' && !m.db.users!.some(u => u.id === payload!.user_id)) return { data: null, error: { message: 'fk', code: '23503' } }
    const existing = rows.find(r => r.user_id === payload!.user_id)
    if (existing) Object.assign(existing, payload); else rows.push({ ...payload })
    return { data: null, error: null }
  }
  const from = (table: string) => {
    const build = (op: string, payload?: Row) => {
      const filters: Array<(r: Row) => boolean> = []
      const exec = () => run(table, op, filters, payload)
      const one = async () => { const r = exec(); return { ...r, data: (r.data as Row[] | null)?.[0] ?? null } }
      const chain: Record<string, unknown> = {
        eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return chain },
        select: () => chain,
        single: one, maybeSingle: one,
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve().then(exec).then(res, rej),
      }
      return chain
    }
    return {
      insert: (p: Row) => build('insert', p), update: (p: Row) => build('update', p),
      upsert: (p: Row) => build('upsert', p), delete: () => build('delete'), select: () => build('select'),
    }
  }
  return { supabaseAdmin: { from } }
})

import { POST } from './route'

const END = 1_900_000_000
let seq = 0

function stripeSub(id: string, plan: string, over: Row = {}): Row {
  return {
    id, status: 'active', customer: 'cus_1', created: ++seq,
    metadata: { supabase_user_id: 'u1', plan },
    items: { data: [{ price: { id: `price_${plan}` }, current_period_end: END }] },
    ...over,
  }
}
async function deliver(event: Row) {
  m.event = event
  return POST(new NextRequest('http://localhost/api/stripe/webhook', {
    method: 'POST', headers: { 'stripe-signature': 't=1,v1=x' }, body: '{}',
  }))
}
const ev = (type: string, object: Row, id = `evt_${++seq}`) => ({ id, type, data: { object } })
const completed = (sub: Row, id?: string) => ev('checkout.session.completed', {
  id: 'cs_1', mode: 'subscription', metadata: { supabase_user_id: 'u1', plan: (sub.metadata as Row).plan },
  customer: sub.customer, subscription: sub.id, amount_total: 7900, currency: 'eur', customer_details: { email: 'a@b.co' },
}, id)
const updated = (sub: Row, id?: string) => ev('customer.subscription.updated', structuredClone(sub), id)
const deleted = (sub: Row, id?: string) => ev('customer.subscription.deleted', { ...structuredClone(sub), status: 'canceled' }, id)
const invoice = (type: string, subId: string) => ev(type, { customer: 'cus_1', parent: { subscription_details: { subscription: subId } }, amount_paid: 1, amount_due: 1 })

const user = () => m.db.users![0]!
const row = () => m.db.subscriptions![0]!
const alerts = (text: RegExp) => m.captureMessage.mock.calls.filter(c => text.test(c[0] as string))
const captured = (name: string) => m.capture.mock.calls.filter(c => c[0].event === name)

beforeEach(() => {
  m.db = { users: [{ id: 'u1', plan: 'free', pages_used_this_month: 1 }], subscriptions: [], processed_stripe_events: [] }
  m.outages = []
  m.subs = []
  m.onList = null
  m.stripeDown = false
  m.freePlanAllowed = true
  vi.clearAllMocks()
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test')
})

describe('webhook — current state', () => {
  it('activates the plan and stores the item-level period end (not 1970)', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    expect((await deliver(completed(s))).status).toBe(200)
    expect(user().plan).toBe('pro')
    expect(row()).toMatchObject({
      user_id: 'u1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1',
      plan: 'pro', status: 'active', current_period_end: new Date(END * 1000).toISOString(),
    })
  })

  it('keeps the paid plan while past_due, then downgrades when unpaid', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    s.status = 'past_due'
    await deliver(updated(s))
    expect(user().plan).toBe('pro')
    expect(row().status).toBe('past_due')
    s.status = 'unpaid'
    await deliver(updated(s))
    expect(user().plan).toBe('free')
    expect(row().status).toBe('past_due')
  })

  it('returns to free and resets the counter when the subscription ends', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    user().pages_used_this_month = 40
    s.status = 'canceled'
    await deliver(deleted(s))
    expect(user()).toMatchObject({ plan: 'free', pages_used_this_month: 0 })
    expect(row()).toMatchObject({ plan: 'free', status: 'canceled' })
  })

  it('late checkout.session.completed does not bring back an ended subscription', async () => {
    const s = stripeSub('sub_1', 'pro', { status: 'canceled' }); m.subs = [s]
    await deliver(completed(s))
    expect(user().plan).toBe('free')
    expect(row().status).toBe('canceled')
  })

  it('late payment_failed does not mark an active subscription as past due', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    await deliver(invoice('invoice.payment_failed', 'sub_1'))
    expect(row().status).toBe('active')
  })

  it('late subscription.updated applies the current plan, not the one in the event', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    await deliver(updated(stripeSub('sub_1', 'starter')))
    expect(user().plan).toBe('pro')
  })

  it('a change made while the event is processed is not lost', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    m.onList = () => { s.status = 'canceled'; m.onList = null }
    await deliver(completed(s))
    expect(user().plan).toBe('free')
  })

  // Checkout always writes `plan` in the metadata, and a plan change made in the
  // portal does not update it: it must never decide the plan.
  it('unknown price after a plan change: alerts every time, keeps the plan in the database', async () => {
    const s = stripeSub('sub_1', 'starter'); m.subs = [s]
    await deliver(completed(s))
    s.items = { data: [{ price: { id: 'price_agency' }, current_period_end: END }] }
    await deliver(updated(s))
    expect(user().plan).toBe('agency')
    expect(alerts(/priceId/)).toHaveLength(0)

    s.items = { data: [{ price: { id: 'price_other' }, current_period_end: END + 100 }] }
    await deliver(updated(s))
    await deliver(updated(s))
    expect(user().plan).toBe('agency')
    expect(row()).toMatchObject({ plan: 'agency', status: 'active', current_period_end: new Date((END + 100) * 1000).toISOString() })
    expect(alerts(/priceId/)).toHaveLength(2)
  })

  it('unknown price: a late payment is recorded, the end of the subscription still downgrades', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    s.items = { data: [{ price: { id: 'price_other' } }] }
    s.status = 'past_due'
    await deliver(updated(s))
    expect(user().plan).toBe('pro')
    expect(row()).toMatchObject({ plan: 'pro', status: 'past_due' })
    s.status = 'canceled'
    await deliver(deleted(s))
    expect(user().plan).toBe('free')
    expect(row()).toMatchObject({ plan: 'free', status: 'canceled' })
  })

  it('unknown price next to a known one: the plan in the database is not lowered', async () => {
    const agency = stripeSub('sub_A', 'agency'), starter = stripeSub('sub_S', 'starter')
    m.subs = [agency]
    await deliver(completed(agency))
    agency.items = { data: [{ price: { id: 'price_other' } }] }
    m.subs = [agency, starter]
    await deliver(updated(starter))
    expect(user().plan).toBe('agency')
    expect(alerts(/priceId/)).toHaveLength(1)
  })

  it('checkout completed but no subscription found: 500, nothing changed, then applied on retry', async () => {
    const s = stripeSub('sub_1', 'pro')
    const event = completed(s, 'evt_pay')
    expect((await deliver(event)).status).toBe(500)
    expect(m.db.processed_stripe_events).toEqual([])
    expect(m.sendConversion).not.toHaveBeenCalled()
    m.subs = [s]
    expect((await deliver(event)).status).toBe(200)
    expect(user().plan).toBe('pro')
  })

  it('checkout completed for a deleted account without subscription: 200, no endless retry', async () => {
    m.db.users = []
    expect((await deliver(completed(stripeSub('sub_1', 'pro')))).status).toBe(200)
  })

  it('event for a deleted account: 200, nothing recreated', async () => {
    m.db.users = []
    const s = stripeSub('sub_1', 'pro', { status: 'canceled' }); m.subs = [s]
    expect((await deliver(deleted(s))).status).toBe(200)
    expect(m.db.subscriptions).toEqual([])
  })
})

describe('webhook — several subscriptions', () => {
  it('events of the old subscription never touch the new one', async () => {
    const starter = stripeSub('sub_S', 'starter'), pro = stripeSub('sub_P', 'pro')
    m.subs = [starter]
    await deliver(completed(starter))
    m.subs = [starter, pro]
    await deliver(completed(pro))
    expect(user().plan).toBe('pro')
    await deliver(updated(starter))
    expect(user().plan).toBe('pro')
    starter.status = 'canceled'
    await deliver(deleted(starter))
    expect(user()).toMatchObject({ plan: 'pro' })
    expect(row()).toMatchObject({ stripe_subscription_id: 'sub_P', status: 'active', plan: 'pro' })
    expect(captured('subscription_cancelled')).toHaveLength(0)
  })

  it('alerts when two subscriptions are billed at once, not when only one is live', async () => {
    const starter = stripeSub('sub_S', 'starter'), pro = stripeSub('sub_P', 'pro')
    m.subs = [starter, pro]
    await deliver(completed(pro))
    expect(alerts(/several live/)).toHaveLength(1)
    expect(alerts(/several live/)[0]![1]).toMatchObject({ level: 'error', extra: { userId: 'u1', subscriptionIds: ['sub_S', 'sub_P'] } })
    starter.status = 'canceled'
    await deliver(updated(pro))
    expect(alerts(/several live/)).toHaveLength(1)
  })

  it('same when the two subscriptions belong to two customers', async () => {
    const starter = stripeSub('sub_S', 'starter', { customer: 'cus_old' }), pro = stripeSub('sub_P', 'pro')
    m.subs = [pro]
    await deliver(completed(pro))
    m.subs = [{ ...starter, status: 'canceled' }, pro]
    await deliver(deleted(starter))
    expect(user().plan).toBe('pro')
    expect(row().stripe_subscription_id).toBe('sub_P')
  })

  it('a new activation replaces a dead subscription', async () => {
    const old = stripeSub('sub_old', 'agency', { status: 'canceled' }), next = stripeSub('sub_new', 'starter')
    m.db.subscriptions = [{ user_id: 'u1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_old', status: 'canceled', plan: 'free' }]
    m.subs = [old, next]
    await deliver(completed(next))
    expect(user().plan).toBe('starter')
    expect(row()).toMatchObject({ stripe_subscription_id: 'sub_new', status: 'active' })
  })

  it('falls back to the remaining live subscription when the recorded one ends', async () => {
    const starter = stripeSub('sub_S', 'starter', { status: 'past_due' }), pro = stripeSub('sub_P', 'pro')
    m.subs = [starter, pro]
    await deliver(completed(pro))
    pro.status = 'canceled'
    await deliver(deleted(pro))
    expect(user().plan).toBe('starter')
    expect(row().stripe_subscription_id).toBe('sub_S')
  })
})

describe('webhook — outages and replays', () => {
  it('an event is never marked as processed when the activation failed', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    m.outages = [{ table: 'users', op: 'update', times: 1 }, { table: 'processed_stripe_events', op: 'delete', times: 9 }]
    const event = completed(s, 'evt_pay')
    expect((await deliver(event)).status).toBe(500)
    expect(m.db.processed_stripe_events).toEqual([])
    expect(m.sendConversion).not.toHaveBeenCalled()
    expect((await deliver(event)).status).toBe(200)
    expect(user().plan).toBe('pro')
    expect(m.sendConversion).toHaveBeenCalledTimes(1)
  })

  it('a replayed event does not double the measures', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    const event = completed(s, 'evt_pay')
    await deliver(event)
    const res = await deliver(event)
    expect(await res.json()).toMatchObject({ deduped: true })
    expect(m.sendConversion).toHaveBeenCalledTimes(1)
    expect(captured('subscription_started')).toHaveLength(1)
  })

  it('two simultaneous deliveries of one event count once', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    const event = completed(s, 'evt_pay')
    await Promise.all([deliver(event), deliver(event)])
    expect(m.sendConversion).toHaveBeenCalledTimes(1)
  })

  it('mark not written: 500, no measure, then counted once on retry', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    m.outages = [{ table: 'processed_stripe_events', op: 'insert', times: 1 }]
    const event = completed(s, 'evt_pay')
    expect((await deliver(event)).status).toBe(500)
    expect((await deliver(event)).status).toBe(200)
    expect(m.sendConversion).toHaveBeenCalledTimes(1)
  })

  it('a failed lookup on a renewal is retried, not lost', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    user().pages_used_this_month = 40
    m.outages = [{ table: 'subscriptions', op: 'select', times: 1 }]
    const event = invoice('invoice.payment_succeeded', 'sub_1')
    expect((await deliver(event)).status).toBe(500)
    expect((await deliver(event)).status).toBe(200)
    expect(user().pages_used_this_month).toBe(0)
  })

  it('Stripe unreachable: 500 so that the event is sent again', async () => {
    m.stripeDown = true
    expect((await deliver(completed(stripeSub('sub_1', 'pro')))).status).toBe(500)
  })

  it('still works when the events table does not exist', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    m.outages = ['select', 'insert'].map(op => ({ table: 'processed_stripe_events', op, times: 1, code: 'PGRST205' }))
    expect((await deliver(completed(s))).status).toBe(200)
    expect(user().plan).toBe('pro')
  })

  it('free plan not allowed in the database yet: 500 and retried until it is', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    s.status = 'canceled'
    m.freePlanAllowed = false
    const event = deleted(s)
    expect((await deliver(event)).status).toBe(500)
    m.freePlanAllowed = true
    expect((await deliver(event)).status).toBe(200)
    expect(user().plan).toBe('free')
  })
})

describe('webhook — refunds and disputes', () => {
  const riskAlerts = () => alerts(/refund|dispute/i)

  it('full refund: alert only, the subscription is untouched', async () => {
    const s = stripeSub('sub_1', 'pro'); m.subs = [s]
    await deliver(completed(s))
    const before = structuredClone([user(), row()])
    const event = ev('charge.refunded', { id: 'ch_1', refunded: true, amount_refunded: 7900, currency: 'eur', customer: 'cus_1' }, 'evt_ref')
    expect((await deliver(event)).status).toBe(200)
    await deliver(event)
    expect(riskAlerts()).toHaveLength(1)
    expect(riskAlerts()[0]![1]).toMatchObject({ level: 'error', extra: { chargeId: 'ch_1', customerId: 'cus_1' } })
    expect([user(), row()]).toEqual(before)
  })

  it('partial refund: no alert', async () => {
    await deliver(ev('charge.refunded', { id: 'ch_1', refunded: false, amount_refunded: 100, customer: 'cus_1' }))
    expect(riskAlerts()).toHaveLength(0)
  })

  it('dispute: alert', async () => {
    await deliver(ev('charge.dispute.created', { id: 'dp_1', charge: 'ch_1', amount: 7900, currency: 'eur', reason: 'fraudulent' }))
    expect(riskAlerts()[0]![1]).toMatchObject({ extra: { chargeId: 'ch_1', disputeId: 'dp_1' } })
  })
})

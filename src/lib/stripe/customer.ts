import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'

// Statuses that still bill, or can start billing again: a second subscription
// must never be created next to one of these.
const LIVE_STATUSES: readonly Stripe.Subscription.Status[] = ['active', 'trialing', 'past_due', 'unpaid']

export function isLiveSubscription(sub: Pick<Stripe.Subscription, 'status'>): boolean {
  return LIVE_STATUSES.includes(sub.status)
}

export function isStripeMissing(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'resource_missing'
}

export function stripeId(ref: string | { id: string } | null | undefined): string | null {
  return typeof ref === 'string' ? ref : ref?.id ?? null
}

/**
 * Every Stripe customer of a KONVERT account: the stored one first, then those
 * created earlier for the same user (one per abandoned checkout, before the id
 * was stored at creation). Throws when Stripe cannot be reached.
 */
export async function findCustomerIds(
  userId: string,
  email: string | undefined,
  storedId: string | null | undefined,
): Promise<string[]> {
  const ids = new Set<string>()
  if (storedId) ids.add(storedId)
  if (email) {
    const { data } = await stripe.customers.list({ email, limit: 100 })
    for (const c of data) if (c.metadata?.supabase_user_id === userId) ids.add(c.id)
  }
  return [...ids]
}

/** All subscriptions of a customer, whatever their status. null: no such customer. */
export async function listSubscriptions(customerId: string): Promise<Stripe.Subscription[] | null> {
  try {
    return (await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 })).data
  } catch (err) {
    if (isStripeMissing(err)) return null
    throw err
  }
}

/** Latest checkout sessions of a customer, newest first. null: no such customer. */
export async function listCheckoutSessions(customerId: string): Promise<Stripe.Checkout.Session[] | null> {
  try {
    return (await stripe.checkout.sessions.list({ customer: customerId, limit: 100 })).data
  } catch (err) {
    if (isStripeMissing(err)) return null
    throw err
  }
}

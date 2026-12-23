import * as Sentry from '@sentry/nextjs'
import type Stripe from 'stripe'
import { getPlanFromStripePrice } from '@/lib/stripe'
import type { PaidPlan } from '@/lib/stripe/confirmed-plan'
import { isLiveSubscription, listSubscriptions, stripeId } from '@/lib/stripe/customer'
import { supabaseAdmin } from '@/lib/supabase/admin'

export type SyncResult = {
  /** Subscription the account now depends on, null when nothing was applied. */
  subscriptionId: string | null
  /** Subscription recorded before this sync. */
  previousSubscriptionId: string | null
}

// Every write must succeed: otherwise we throw, and Stripe sends the event again.
export function must<T extends { error: { message: string } | null }>(result: T, label: string): T {
  if (result.error) throw new Error(`[stripe/sync] ${label}: ${result.error.message}`)
  return result
}

const PLAN_LEVEL: Record<PaidPlan, number> = { starter: 1, pro: 2, agency: 3 }

export function subscriptionPlan(sub: Stripe.Subscription): PaidPlan | null {
  // Only the price counts: metadata keep the plan of the first purchase, even
  // after a plan change made in the portal. null: price not configured here.
  return getPlanFromStripePrice(sub.items?.data?.[0]?.price?.id)?.plan ?? null
}

// Since API 2025-03-31.basil, current_period_end lives on each subscription
// item, not on the subscription. Reading only the old field gave 0 (1970).
function periodEnd(sub: Stripe.Subscription): string | null {
  const end = sub.items?.data?.[0]?.current_period_end
    || (sub as unknown as { current_period_end?: number }).current_period_end
  return end ? new Date(end * 1000).toISOString() : null
}

// Stripe status → stored status (subscriptions.status only accepts
// active | canceled | past_due | trialing).
function storedStatus(status: Stripe.Subscription.Status): 'active' | 'canceled' | 'past_due' | 'trialing' {
  if (status === 'active' || status === 'trialing') return status
  if (status === 'canceled' || status === 'incomplete_expired') return 'canceled'
  return 'past_due' // past_due, unpaid, incomplete, paused
}

function rank(sub: Stripe.Subscription): [number, number, number] {
  const access = sub.status === 'active' || sub.status === 'trialing' ? 3
    : sub.status === 'past_due' ? 2
    : storedStatus(sub.status) === 'canceled' ? 0 : 1
  const plan = subscriptionPlan(sub)
  // Two paid subscriptions at once: the customer gets the higher plan. Unknown
  // price first: it may be the higher one, so the current plan is kept. Between
  // dead ones only the date matters.
  return [access, access < 2 ? 0 : plan ? PLAN_LEVEL[plan] : 4, sub.created ?? 0]
}

function pickSubscription(subs: Stripe.Subscription[]): Stripe.Subscription | undefined {
  return [...subs].sort((a, b) => {
    const ra = rank(a), rb = rank(b)
    return rb[0] - ra[0] || rb[1] - ra[1] || rb[2] - ra[2]
  })[0]
}

function alertOnAnomalies(live: Stripe.Subscription[], userId: string) {
  for (const sub of live.filter(s => !subscriptionPlan(s))) {
    Sentry.captureMessage('[stripe/webhook] Unknown priceId', {
      level: 'error',
      extra: { priceId: sub.items?.data?.[0]?.price?.id, subscriptionId: sub.id, userId },
    })
  }
  if (live.length > 1) {
    Sentry.captureMessage('[stripe] several live subscriptions for one account', {
      level: 'error', extra: { userId, subscriptionIds: live.map(s => s.id) },
    })
  }
}

/**
 * Applies to the account the state its subscriptions have in Stripe right now.
 * The event is only a signal: its content can be old, or be about another
 * subscription than the one that counts.
 */
export async function syncUserSubscription(
  userId: string,
  customerId: string | null,
  { resetUsageOnDowngrade = false, expectSubscription = false } = {},
): Promise<SyncResult> {
  let applied: string | null = null
  let result: SyncResult | null = null

  // Read, write, then read again: with two events processed at the same time,
  // the last one to write always checks that it wrote the latest state.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: account } = must(await supabaseAdmin
      .from('users').select('id').eq('id', userId).maybeSingle(), 'users read')
    const { data: stored } = must(await supabaseAdmin
      .from('subscriptions').select('stripe_customer_id, stripe_subscription_id').eq('user_id', userId).maybeSingle(), 'subscriptions read')
    const storedSubId: string | null = stored?.stripe_subscription_id ?? null

    const customers = new Set([customerId, stored?.stripe_customer_id].filter((id): id is string => !!id))
    const subs = (await Promise.all([...customers].map(listSubscriptions))).flatMap(list => list ?? [])
      // The customer may also hold subscriptions that are not KONVERT plans.
      .filter(s => subscriptionPlan(s) || s.metadata?.supabase_user_id || s.id === storedSubId)
    const current = pickSubscription(subs)
    const plan = current ? subscriptionPlan(current) : null

    const state = JSON.stringify(current ? [current.id, current.status, plan, periodEnd(current)] : null)
    if (result && state === applied) return result
    result ??= { subscriptionId: null, previousSubscriptionId: storedSubId }

    if (!account) {
      // Deleted account: nothing to update, but nobody should keep paying for it.
      if (current && isLiveSubscription(current)) {
        Sentry.captureMessage('[stripe] live subscription without account', {
          level: 'error', extra: { subscriptionId: current.id, userId },
        })
      }
      return result
    }
    // Just paid, but Stripe does not list it: retry rather than file the event.
    if (!current && expectSubscription) throw new Error('[stripe/sync] no subscription found after checkout')
    if (attempt === 0) alertOnAnomalies(subs.filter(isLiveSubscription), userId)

    // Access:
    // - active / trialing: paid plan;
    // - past_due: plan kept while Stripe retries the payment;
    // - unknown price in one of these states: plan left as it is;
    // - anything else: back to the free plan.
    // users first: on a partial failure the retry still sees the old recorded
    // subscription and goes through the same branch.
    const setPlan = (values: Record<string, unknown>) =>
      supabaseAdmin.from('users').update(values).eq('id', userId)
    if (current?.status === 'active' || current?.status === 'trialing') {
      if (plan) must(await setPlan({ plan }), 'users plan')
    } else if (current?.status === 'past_due') {
      if (plan && storedSubId !== current.id) must(await setPlan({ plan }), 'users plan')
    } else {
      must(await setPlan({ plan: 'free', ...(resetUsageOnDowngrade && { pages_used_this_month: 0 }) }), 'users downgrade')
    }

    if (current) {
      const status = storedStatus(current.status)
      must(await supabaseAdmin.from('subscriptions').upsert({
        user_id: userId,
        stripe_customer_id: stripeId(current.customer),
        stripe_subscription_id: current.id,
        ...(status === 'canceled' ? { plan: 'free' } : plan && { plan }),
        status,
        current_period_end: periodEnd(current),
      }, { onConflict: 'user_id' }), 'subscriptions upsert')
    } else {
      must(await supabaseAdmin.from('subscriptions')
        .update({ status: 'canceled', plan: 'free' }).eq('user_id', userId), 'subscriptions cancel')
    }

    result.subscriptionId = current?.id ?? null
    applied = state
  }
  return result!
}

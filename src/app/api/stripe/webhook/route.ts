import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { stripe } from '@/lib/stripe'
import { stripeId } from '@/lib/stripe/customer'
import { must, subscriptionPlan, syncUserSubscription } from '@/lib/stripe/sync-subscription'
import { sendConversion } from '@/lib/capi'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { PostHog } from 'posthog-node'
import type Stripe from 'stripe'

function getPostHog() {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  if (!key) return null
  return new PostHog(key, {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com',
  })
}

// Stripe a déplacé `invoice.subscription` dans `invoice.parent.subscription_details.subscription`
// au fil des versions de l'API. On lit les deux pour rester compatible sans `any`.
function extractSubscriptionId(invoice: Stripe.Invoice): string | null {
  const fromParent = invoice.parent?.subscription_details?.subscription
  if (typeof fromParent === 'string') return fromParent
  if (fromParent && typeof fromParent === 'object' && 'id' in fromParent) return fromParent.id

  const legacy = (invoice as unknown as { subscription?: string | { id: string } }).subscription
  if (typeof legacy === 'string') return legacy
  if (legacy && typeof legacy === 'object' && 'id' in legacy) return legacy.id

  return null
}

// Table missing (migration 20260503 not applied): processing goes on without
// deduplication, as before.
function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

// Account that depends on this subscription, if it is the recorded one.
async function recordedUserId(subscriptionId: string): Promise<string | null> {
  const { data } = must(await supabaseAdmin
    .from('subscriptions')
    .select('user_id')
    .eq('stripe_subscription_id', subscriptionId)
    .maybeSingle(), 'subscriptions lookup')
  return data?.user_id ?? null
}

// Webhook Stripe — utilise le service role pour bypasser RLS

export async function POST(req: NextRequest) {
  const body      = await req.text()
  const signature = req.headers.get('stripe-signature')

  if (!signature) {
    return NextResponse.json({ error: 'Signature manquante' }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch (err) {
    console.error('[webhook] Signature invalide:', err)
    return NextResponse.json({ error: 'Signature invalide' }, { status: 400 })
  }

  const ph = getPostHog()

  try {
    // Order matters:
    // 1. already marked → nothing to do;
    // 2. database state: can be replayed, any failure → 500, Stripe retries;
    // 3. mark (unique event_id): written only once the state is applied;
    // 4. measures and alerts: only for the delivery that wrote the mark.
    const { data: seen, error: seenErr } = await supabaseAdmin
      .from('processed_stripe_events')
      .select('event_id')
      .eq('event_id', event.id)
      .maybeSingle()
    if (seenErr && !isMissingTable(seenErr)) throw new Error(`[webhook] events read: ${seenErr.message}`)
    if (seen) return NextResponse.json({ received: true, deduped: true })

    const report = await applyEvent(event, ph)

    const { error: markErr } = await supabaseAdmin
      .from('processed_stripe_events')
      .insert({ event_id: event.id, event_type: event.type })
    if (markErr?.code === '23505') return NextResponse.json({ received: true, deduped: true })
    if (markErr && !isMissingTable(markErr)) throw new Error(`[webhook] events insert: ${markErr.message}`)
    if (markErr) console.warn('[webhook] processed_stripe_events:', markErr.message)

    // The state is saved: a failing measure must not make Stripe retry.
    try {
      await report?.()
    } catch (err) {
      Sentry.captureException(err, { tags: { route: 'api/stripe/webhook', phase: 'report' }, extra: { eventId: event.id } })
    }
    if (ph) await ph.shutdown().catch(() => {})
    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('[webhook] Erreur traitement:', err)
    Sentry.captureException(err, { tags: { route: 'api/stripe/webhook' }, extra: { eventId: event.id } })
    if (ph) await ph.shutdown().catch(() => {})
    return NextResponse.json({ received: false }, { status: 500 })
  }
}

// Applies the event to the database and returns what to report once it is
// marked as processed.
async function applyEvent(event: Stripe.Event, ph: PostHog | null): Promise<(() => void | Promise<void>) | null> {
  switch (event.type) {

    case 'checkout.session.completed': {
      const session = event.data.object
      const userId = session.metadata?.supabase_user_id
      const plan   = session.metadata?.plan
      if (session.mode !== 'subscription' || !userId || !plan) return null

      await syncUserSubscription(userId, stripeId(session.customer), { expectSubscription: true })

      return async () => {
        const value = (session.amount_total ?? 0) / 100
        const currency = (session.currency ?? 'eur').toUpperCase()

        // Identify avant capture pour que le profil PostHog fusionne les events
        // anonymes (tunnel /essai) avec l'utilisateur authentifié.
        if (session.customer_details?.email) {
          ph?.identify({
            distinctId: userId,
            properties: {
              email: session.customer_details.email,
              plan,
              stripe_customer_id: stripeId(session.customer),
            },
          })
        }
        ph?.capture({
          distinctId: userId,
          event: 'subscription_started',
          properties: { plan, amount: value, currency },
        })

        // CAPI server-side : event Purchase envoyé directement à Meta + TikTok
        // depuis le webhook. Plus fiable que le pixel client (pas bloqué par
        // adblockers, pas dépendant du retour user sur /success). event_id =
        // session.id pour deduplication avec le pixel client si l'user revient
        // sur /success avant que le webhook ne soit traité.
        // Attendu : sinon l'envoi peut être coupé à la fin de la fonction. Les
        // erreurs sont gérées par Sentry dans sendConversion.
        await sendConversion({
          eventName: 'Purchase',
          eventId: session.id,
          eventSourceUrl: session.success_url ?? undefined,
          userData: {
            email: session.customer_details?.email ?? undefined,
            externalId: userId,
          },
          customData: {
            value,
            currency,
            contentName: plan,
            contentIds: [plan],
            contentType: 'product',
          },
        })
      }
    }

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object
      const userId = sub.metadata?.supabase_user_id
      if (!userId) return null

      const ended = event.type === 'customer.subscription.deleted'
      // Downgrade vers 'free' (1 page/mois) — pas 'starter' qui est PAYANT.
      // Reset quota pour éviter de garder un quota Pro/Agency consommé.
      const { subscriptionId, previousSubscriptionId } = await syncUserSubscription(
        userId, stripeId(sub.customer), { resetUsageOnDowngrade: ended },
      )
      // Another subscription than the one the account depends on: not a measure.
      if (sub.id !== subscriptionId && sub.id !== previousSubscriptionId) return null

      return () => {
        ph?.capture(ended
          ? { distinctId: userId, event: 'subscription_cancelled', properties: { previous_plan: subscriptionPlan(sub) } }
          : { distinctId: userId, event: 'subscription_updated', properties: { plan: subscriptionPlan(sub), status: sub.status } })
      }
    }

    case 'invoice.payment_failed':
    case 'invoice.payment_succeeded': {
      const invoice = event.data.object
      const subId = extractSubscriptionId(invoice)
      const userId = subId && await recordedUserId(subId)
      if (!userId) return null

      await syncUserSubscription(userId, stripeId(invoice.customer))
      const paid = event.type === 'invoice.payment_succeeded'
      if (paid) {
        must(await supabaseAdmin
          .from('users')
          .update({ pages_used_this_month: 0, quota_reset_at: new Date().toISOString() })
          .eq('id', userId), 'users quota reset')
      }

      // distinctId = UUID Supabase (cohérent avec les autres events) plutôt
      // que le stripe_customer_id, sinon PostHog crée un profil orphelin.
      return () => {
        ph?.capture({
          distinctId: userId,
          event: paid ? 'subscription_renewed' : 'payment_failed',
          properties: { amount: ((paid ? invoice.amount_paid : invoice.amount_due) ?? 0) / 100 },
        })
      }
    }

    // Refund or dispute: a human decides whether to cancel the subscription,
    // nothing is canceled automatically.
    case 'charge.refunded': {
      const charge = event.data.object
      if (!charge.refunded) return null // partial refund
      return () => {
        Sentry.captureMessage('[stripe] full refund: check whether the subscription must be canceled', {
          level: 'error',
          extra: { chargeId: charge.id, customerId: stripeId(charge.customer), amount: charge.amount_refunded, currency: charge.currency },
        })
      }
    }

    case 'charge.dispute.created': {
      const dispute = event.data.object
      return () => {
        Sentry.captureMessage('[stripe] dispute opened: answer it and check the subscription', {
          level: 'error',
          extra: { disputeId: dispute.id, chargeId: stripeId(dispute.charge), reason: dispute.reason, amount: dispute.amount, currency: dispute.currency },
        })
      }
    }

    default:
      return null
  }
}

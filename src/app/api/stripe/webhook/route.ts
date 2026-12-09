import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { stripe, getPlanFromStripePrice } from '@/lib/stripe'
import { sendConversion } from '@/lib/capi'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { PostHog } from 'posthog-node'
import type Stripe from 'stripe'
import type { PlanType } from '@/types'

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

// Since API 2025-03-31.basil, current_period_end lives on each subscription
// item, not on the subscription. Reading only the old field gave 0 (1970).
function extractPeriodEnd(sub: Stripe.Subscription): number {
  const fromItem = sub.items?.data?.[0]?.current_period_end
  if (typeof fromItem === 'number' && fromItem > 0) return fromItem
  return (sub as unknown as { current_period_end?: number }).current_period_end ?? 0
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

  // Idempotence : Stripe peut rejouer un event après un timeout. Sans dédup,
  // on doublonne les events PostHog et on incrémente subscriptions à tort.
  // La table processed_stripe_events stocke event.id avec contrainte unique :
  // un INSERT en doublon retourne une erreur 23505 → on skip.
  const { error: dupErr } = await supabaseAdmin
    .from('processed_stripe_events')
    .insert({ event_id: event.id, event_type: event.type })

  if (dupErr?.code === '23505') {
    // Déjà traité — on retourne 200 pour que Stripe arrête de retry.
    return NextResponse.json({ received: true, deduped: true })
  }
  if (dupErr) {
    // Erreur autre que duplicate (table absente, RLS, etc.). On log mais on
    // continue le traitement pour ne pas bloquer le webhook.
    console.warn('[webhook] processed_stripe_events insert:', dupErr.message)
  }
  const idempotencyRowInserted = !dupErr

  const ph = getPostHog()

  try {
    switch (event.type) {

      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session
        if (session.mode !== 'subscription') break

        const userId = session.metadata?.supabase_user_id
        const plan   = session.metadata?.plan as PlanType
        if (!userId || !plan) break

        await activateSubscription(userId, plan, session.customer as string, session.subscription as string)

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
              stripe_customer_id: session.customer as string,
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
        // Fire & forget : on n'attend pas, mais Sentry capture les erreurs.
        sendConversion({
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
        }).catch(() => { /* géré par Sentry dans sendConversion */ })

        break
      }

      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription
        const userId = sub.metadata?.supabase_user_id
        if (!userId) break

        const priceId = sub.items.data?.[0]?.price?.id
        const plan = getPlanFromPrice(priceId)
        if (!plan) {
          Sentry.captureMessage('[stripe/webhook] Unknown priceId', {
            level: 'warning',
            extra: { priceId, subscriptionId: sub.id, userId },
          })
          break
        }
        await updateSubscription(userId, plan, sub.status, extractPeriodEnd(sub))

        ph?.capture({
          distinctId: userId,
          event: 'subscription_updated',
          properties: { plan, status: sub.status },
        })
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription
        const userId = sub.metadata?.supabase_user_id
        if (!userId) break

        // Downgrade vers 'free' (1 page/mois) — pas 'starter' qui est PAYANT.
        // Reset quota pour éviter de garder un quota Pro/Agency consommé.
        must(await supabaseAdmin
          .from('subscriptions')
          .update({ status: 'canceled', plan: 'free' })
          .eq('user_id', userId), 'subscriptions cancel')

        must(await supabaseAdmin
          .from('users')
          .update({ plan: 'free', pages_used_this_month: 0 })
          .eq('id', userId), 'users downgrade')

        ph?.capture({
          distinctId: userId,
          event: 'subscription_cancelled',
          properties: { previous_plan: sub.metadata?.plan },
        })
        break
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice
        const subId = extractSubscriptionId(invoice)
        if (!subId) break

        must(await supabaseAdmin
          .from('subscriptions')
          .update({ status: 'past_due' })
          .eq('stripe_subscription_id', subId), 'subscriptions past_due')

        // distinctId = UUID Supabase (cohérent avec les autres events) plutôt
        // que le stripe_customer_id, sinon PostHog crée un profil orphelin.
        const { data: sub } = await supabaseAdmin
          .from('subscriptions')
          .select('user_id')
          .eq('stripe_subscription_id', subId)
          .single()

        if (sub?.user_id) {
          ph?.capture({
            distinctId: sub.user_id,
            event: 'payment_failed',
            properties: { amount: (invoice.amount_due ?? 0) / 100 },
          })
        }
        break
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice
        const subId = extractSubscriptionId(invoice)
        if (!subId) break

        const { data: sub } = await supabaseAdmin
          .from('subscriptions')
          .select('user_id')
          .eq('stripe_subscription_id', subId)
          .single()

        if (sub?.user_id) {
          must(await supabaseAdmin
            .from('users')
            .update({ pages_used_this_month: 0, quota_reset_at: new Date().toISOString() })
            .eq('id', sub.user_id), 'users quota reset')

          ph?.capture({
            distinctId: sub.user_id,
            event: 'subscription_renewed',
            properties: { amount: (invoice.amount_paid ?? 0) / 100 },
          })
        }
        break
      }
    }

    if (ph) await ph.shutdown().catch(() => {})
    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('[webhook] Erreur traitement:', err)
    Sentry.captureException(err, { tags: { route: 'api/stripe/webhook' }, extra: { eventId: event.id } })
    // Échec : on retire la marque d'idempotence et on répond 500 pour que
    // Stripe relance l'event (retries avec backoff jusqu'à 3 jours).
    if (idempotencyRowInserted) {
      const { error: delErr } = await supabaseAdmin
        .from('processed_stripe_events')
        .delete()
        .eq('event_id', event.id)
      if (delErr) console.error('[webhook] processed_stripe_events delete:', delErr.message)
    }
    if (ph) await ph.shutdown().catch(() => {})
    return NextResponse.json({ received: false }, { status: 500 })
  }
}

// Toute écriture Supabase du webhook doit réussir : sinon on lève pour que
// l'event soit rejoué par Stripe au lieu d'être perdu silencieusement.
function must<T extends { error: { message: string } | null }>(result: T, label: string): T {
  if (result.error) throw new Error(`[webhook] ${label}: ${result.error.message}`)
  return result
}

// Statut Stripe → statut stocké (contrainte subscriptions.status :
// active | canceled | past_due | trialing).
function toStoredStatus(status: Stripe.Subscription.Status): 'active' | 'canceled' | 'past_due' | 'trialing' {
  switch (status) {
    case 'active':
    case 'trialing':
      return status
    case 'canceled':
    case 'incomplete_expired':
      return 'canceled'
    default:
      // past_due, unpaid, incomplete, paused
      return 'past_due'
  }
}

async function activateSubscription(
  userId: string,
  plan: PlanType,
  customerId: string,
  subscriptionId: string
) {
  // Récupérer la sub Stripe pour avoir la date de fin
  const stripeSub = await stripe.subscriptions.retrieve(subscriptionId)

  must(await supabaseAdmin.from('subscriptions').upsert({
    user_id:                userId,
    stripe_customer_id:     customerId,
    stripe_subscription_id: subscriptionId,
    plan,
    status:                 'active',
    current_period_end:     new Date(extractPeriodEnd(stripeSub) * 1000).toISOString(),
  }, { onConflict: 'user_id' }), 'subscriptions upsert')

  must(await supabaseAdmin
    .from('users')
    .update({ plan })
    .eq('id', userId), 'users plan')
}

// Accès au plan payant selon le statut Stripe :
// - active / trialing : plan payé appliqué ;
// - past_due : on garde le plan pendant les relances automatiques de Stripe
//   (carte expirée, fonds insuffisants ponctuels) — l'abonnement bascule
//   ensuite en unpaid ou canceled, traités ci-dessous ;
// - unpaid, incomplete, incomplete_expired, paused, canceled : plus de
//   paiement en cours → retour au plan gratuit, sans attendre la suppression.
async function updateSubscription(
  userId: string,
  plan: PlanType,
  status: Stripe.Subscription.Status,
  periodEnd: number
) {
  must(await supabaseAdmin
    .from('subscriptions')
    .update({
      plan,
      status: toStoredStatus(status),
      current_period_end: new Date(periodEnd * 1000).toISOString(),
    })
    .eq('user_id', userId), 'subscriptions update')

  if (status === 'active' || status === 'trialing') {
    must(await supabaseAdmin
      .from('users')
      .update({ plan })
      .eq('id', userId), 'users plan')
  } else if (status !== 'past_due') {
    must(await supabaseAdmin
      .from('users')
      .update({ plan: 'free' })
      .eq('id', userId), 'users downgrade')
  }
}

function getPlanFromPrice(priceId?: string): PlanType | null {
  // Délègue à getPlanFromStripePrice qui couvre les 6 price IDs (3 plans × 2 intervalles).
  // L'ancienne map ne reconnaissait que les prices mensuels — un user qui paie en
  // annuel via le webhook recevait le warning "Unknown priceId" et son plan n'était
  // jamais activé en base.
  const result = getPlanFromStripePrice(priceId)
  return result?.plan ?? null
}

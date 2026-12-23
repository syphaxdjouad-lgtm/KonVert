import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { stripe, getStripePrice, type BillingInterval } from '@/lib/stripe'
import { findCustomerIds, isLiveSubscription, listCheckoutSessions, listSubscriptions, stripeId } from '@/lib/stripe/customer'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { getAppUrl } from '@/lib/env'

type PaidPlan = 'starter' | 'pro' | 'agency'

// Window during which the same choice from the same customer yields the same
// checkout session, even when two requests run at the same time.
const DOUBLE_CLICK_WINDOW_MS = 10 * 60_000

async function createCustomer(user: { id: string; email?: string }, name: string | undefined): Promise<string> {
  // Stripe refuses a reused key with other params: the params are in the key.
  const fingerprint = createHash('sha256').update(JSON.stringify([user.email, name])).digest('hex').slice(0, 16)
  const customer = await stripe.customers.create(
    { email: user.email, name, metadata: { supabase_user_id: user.id } },
    { idempotencyKey: `customer:${user.id}:${fingerprint}` },
  )
  // Stored right away, so an abandoned checkout does not create another
  // customer next time. `plan` is left to its default. Never overwrites the
  // row of an activated subscription. Not blocking: the customer can also be
  // found again in Stripe by email.
  const { error } = await supabaseAdmin
    .from('subscriptions')
    .upsert(
      { user_id: user.id, stripe_customer_id: customer.id, status: 'canceled' },
      { onConflict: 'user_id', ignoreDuplicates: true },
    )
  if (error) console.warn('[stripe/checkout] customer id not stored:', error.message)
  return customer.id
}

// Existing subscription: plan changes happen in the Stripe portal, on the same
// subscription. The prefilled change depends on the portal settings and on the
// subscription state; when Stripe refuses it, the plain portal still works.
async function portalUrl(live: Stripe.Subscription[], priceId: string, appUrl: string): Promise<string> {
  const sub = live[0]!
  const customer = stripeId(sub.customer)!
  const return_url = `${appUrl}/dashboard/settings`
  const item = sub.items.data[0]
  const canPrefill = live.length === 1
    && (sub.status === 'active' || sub.status === 'trialing')
    && !sub.cancel_at_period_end && !sub.cancel_at
    && sub.items.data.length === 1 && item !== undefined && item.price.id !== priceId

  if (canPrefill) {
    try {
      const session = await stripe.billingPortal.sessions.create({
        customer,
        return_url,
        flow_data: {
          type: 'subscription_update_confirm',
          subscription_update_confirm: { subscription: sub.id, items: [{ id: item.id, price: priceId, quantity: 1 }] },
          after_completion: { type: 'redirect', redirect: { return_url } },
        },
      })
      return session.url
    } catch (err) {
      console.warn('[stripe/checkout] prefilled plan change refused:', err instanceof Error ? err.message : err)
      const Sentry = await import('@sentry/nextjs').catch(() => null)
      Sentry?.captureMessage('[stripe/checkout] prefilled plan change refused by the portal', {
        level: 'warning',
        extra: { reason: err instanceof Error ? err.message : String(err), subscriptionId: sub.id },
      })
    }
  }
  return (await stripe.billingPortal.sessions.create({ customer, return_url })).url
}

// POST /api/stripe/checkout
// Body: { plan: 'starter' | 'pro' | 'agency', interval?: 'monthly' | 'annual' }
// `interval` par défaut 'monthly' — sans ce param, l'UI envoie depuis le toggle.
export async function POST(req: NextRequest) {
  try {
    // Corps non-JSON ou vide : 400 propre (et non 500 via le catch global,
    // qui fausserait le monitoring).
    const raw: unknown = await req.json().catch(() => null)
    if (!raw || typeof raw !== 'object') {
      return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })
    }
    const body = raw as { plan: PaidPlan; interval?: BillingInterval; coupon?: string }
    const { plan } = body
    const interval: BillingInterval = body.interval === 'annual' ? 'annual' : 'monthly'
    // Code promo optionnel — Stripe gere la validite cote serveur, on
    // pre-applique seulement le code via discounts pour eviter au user de
    // retaper. Si invalide, Stripe affiche une erreur user-friendly.
    const couponCode = typeof body.coupon === 'string' && body.coupon.length < 50
      ? body.coupon.trim().toUpperCase() || undefined
      : undefined

    if (!['starter', 'pro', 'agency'].includes(plan)) {
      return NextResponse.json({ error: 'Plan invalide' }, { status: 400 })
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    const { data: profile } = await supabase
      .from('users')
      .select('name')
      .eq('id', user.id)
      .single()

    const { data: sub, error: subError } = await supabase
      .from('subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .maybeSingle()

    const appUrl = getAppUrl()

    let priceId: string
    try {
      priceId = getStripePrice(plan, interval)
    } catch (err) {
      // Env var STRIPE_PRICE_*_ANNUAL absente — on refuse plutôt que de silently
      // basculer sur le price mensuel (ancien bug). User informé qu'il faut
      // contacter le support pour activer la facturation annuelle.
      const Sentry = await import('@sentry/nextjs').catch(() => null)
      Sentry?.captureException(err, { tags: { route: 'stripe/checkout', phase: 'price_lookup' }, extra: { plan, interval } })
      return NextResponse.json(
        { error: 'Cette combinaison plan/intervalle n\'est pas encore disponible. Choisis Mensuel ou contacte le support.' },
        { status: 503 }
      )
    }

    // Checked in Stripe, not in our database, which can lag behind. If the
    // check fails we stop: better a retry than a second subscription.
    let customerId: string | undefined
    let latestSessionId = 'first'
    let reusableUrl: string | null = null
    try {
      if (subError) throw new Error(`subscriptions read: ${subError.message}`)
      const live: Stripe.Subscription[] = []
      const open: Stripe.Checkout.Session[] = []
      for (const id of await findCustomerIds(user.id, user.email, sub?.stripe_customer_id)) {
        const sessions = await listCheckoutSessions(id)
        const subs = sessions && await listSubscriptions(id)
        if (!sessions || !subs) continue
        if (!customerId) {
          customerId = id
          latestSessionId = sessions[0]?.id ?? 'first'
        }
        open.push(...sessions.filter(s => s.status === 'open' && s.mode !== 'payment'))
        live.push(...subs.filter(isLiveSubscription))
      }

      // One open checkout at most: two tabs paid one after the other would
      // create two subscriptions.
      for (const s of open) {
        const sameChoice = s.metadata?.plan === plan && s.metadata?.interval === interval
          && (s.metadata?.coupon ?? undefined) === couponCode
        if (live.length === 0 && !reusableUrl && sameChoice && s.url) reusableUrl = s.url
        else await stripe.checkout.sessions.expire(s.id)
      }

      if (live.length > 0) return NextResponse.json({ url: await portalUrl(live, priceId, appUrl) })
    } catch (err) {
      console.error('[stripe/checkout] subscription check:', err)
      const Sentry = await import('@sentry/nextjs').catch(() => null)
      Sentry?.captureException(err, { tags: { route: 'stripe/checkout', phase: 'subscription_check' } })
      return NextResponse.json(
        { error: 'Impossible de vérifier ton abonnement pour le moment. Aucun paiement n\'a été lancé. Réessaie dans un instant.' },
        { status: 503 }
      )
    }
    if (reusableUrl) return NextResponse.json({ url: reusableUrl })

    customerId ??= await createCustomer(user, profile?.name || undefined)

    // Si un coupon explicite est fourni, on essaie de l'appliquer via `discounts`.
    // Sinon on garde `allow_promotion_codes: true` pour permettre la saisie
    // manuelle dans le checkout Stripe. Les deux ne peuvent PAS coexister
    // (limitation Stripe API).
    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      customer:   customerId,
      mode:       'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/success?session_id={CHECKOUT_SESSION_ID}&plan=${plan}`,
      cancel_url:  `${appUrl}/pricing?canceled=true`,
      metadata: {
        supabase_user_id: user.id,
        plan,
        interval,
        ...(couponCode && { coupon: couponCode }),
      },
      subscription_data: {
        metadata: { supabase_user_id: user.id, plan, interval },
      },
    }
    if (couponCode) {
      // Stripe attend un Promotion Code (commence par `promo_`) pas un nom de
      // coupon. On lookup le promotion code via le code humain saisi.
      try {
        const promoCodes = await stripe.promotionCodes.list({ code: couponCode, active: true, limit: 1 })
        if (promoCodes.data[0]) {
          sessionParams.discounts = [{ promotion_code: promoCodes.data[0].id }]
        } else {
          // Coupon invalide ou expiré → on fallback sur la saisie manuelle
          // (le user verra un champ "Promo code" dans le checkout Stripe).
          sessionParams.allow_promotion_codes = true
        }
      } catch {
        sessionParams.allow_promotion_codes = true
      }
    } else {
      sessionParams.allow_promotion_codes = true
    }

    // latestSessionId: a session closed meanwhile is never served again.
    // Hashed: the key is sent as an HTTP header, a coupon can hold any character.
    const choice = [
      customerId, priceId, couponCode ?? null, latestSessionId,
      Math.floor(Date.now() / DOUBLE_CLICK_WINDOW_MS),
    ]
    const session = await stripe.checkout.sessions.create(sessionParams, {
      idempotencyKey: `checkout:${createHash('sha256').update(JSON.stringify(choice)).digest('hex')}`,
    })

    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error('[stripe/checkout]', err)
    const Sentry = await import('@sentry/nextjs').catch(() => null)
    Sentry?.captureException(err, { tags: { route: 'stripe/checkout' } })
    return NextResponse.json(
      { error: 'Erreur Stripe. Réessaie ou contacte le support.' },
      { status: 500 }
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { isAdmin } from '@/lib/security/admin-auth'

// Preflight Stripe — vérifie en prod :
//   - mode de la clé (live vs test)
//   - existence + activeness des 6 prices configurés (Starter/Pro/Agency × mtly/annual)
//   - webhook (secret + endpoint), customer portal
//
// GET : retourne l'état (read-only). Protégé par `x-admin-secret` (timing-safe).

export const runtime = 'nodejs'
export const maxDuration = 15
export const dynamic = 'force-dynamic'

function detectMode(secret: string | undefined): 'live' | 'test' | 'missing' | 'invalid' {
  if (!secret) return 'missing'
  if (secret.startsWith('sk_live_')) return 'live'
  if (secret.startsWith('sk_test_')) return 'test'
  return 'invalid'
}

const PRICE_ENVS = [
  'STRIPE_PRICE_STARTER',
  'STRIPE_PRICE_STARTER_ANNUAL',
  'STRIPE_PRICE_PRO',
  'STRIPE_PRICE_PRO_ANNUAL',
  'STRIPE_PRICE_AGENCY',
  'STRIPE_PRICE_AGENCY_ANNUAL',
] as const

async function checkPrice(stripe: Stripe, envName: string) {
  const id = process.env[envName]?.trim()
  if (!id) return { env: envName, ok: false, detail: 'env manquant' }
  try {
    const p = await stripe.prices.retrieve(id)
    return {
      env: envName,
      ok: p.active === true,
      id: p.id,
      active: p.active,
      livemode: p.livemode,
      unit_amount: p.unit_amount,
      currency: p.currency,
      interval: p.recurring?.interval ?? null,
    }
  } catch (err) {
    return {
      env: envName,
      ok: false,
      id,
      detail: err instanceof Error ? err.message.slice(0, 200) : String(err),
    }
  }
}

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  const secret = process.env.STRIPE_SECRET_KEY?.trim()
  const mode = detectMode(secret)

  if (mode !== 'live' && mode !== 'test') {
    return NextResponse.json({
      status: 'error',
      mode,
      detail: 'STRIPE_SECRET_KEY absent ou mal formaté en prod',
    })
  }

  const stripe = new Stripe(secret!, { apiVersion: '2026-03-25.dahlia' })

  // 1. Account info
  let account: { id: string; country: string | null; charges_enabled: boolean | null; details_submitted: boolean | null } | { error: string }
  try {
    const acc = await stripe.accounts.retrieve()
    account = {
      id: acc.id,
      country: acc.country ?? null,
      charges_enabled: acc.charges_enabled ?? null,
      details_submitted: acc.details_submitted ?? null,
    }
  } catch (err) {
    account = { error: err instanceof Error ? err.message.slice(0, 200) : String(err) }
  }

  // 3. Prices
  const prices = await Promise.all(PRICE_ENVS.map((env) => checkPrice(stripe, env)))

  // 4. Webhook secret presence
  const webhook_secret = {
    secret_present: !!process.env.STRIPE_WEBHOOK_SECRET,
    prefix_ok: process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') ?? false,
  }

  // 4b. Webhook endpoints configurés dans Stripe Dashboard
  let webhook_endpoints: Array<{
    id: string
    url: string
    status: string
    livemode: boolean
    enabled_events: string[]
    api_version: string | null
    targets_konvert: boolean
    has_required_events: boolean
  }>
  const REQUIRED_EVENTS = [
    'checkout.session.completed',
    'customer.subscription.updated',
    'customer.subscription.deleted',
    'invoice.payment_failed',
    'invoice.payment_succeeded',
  ]
  let webhook_endpoints_error: string | null = null
  try {
    const eps = await stripe.webhookEndpoints.list({ limit: 20 })
    webhook_endpoints = eps.data.map((ep) => {
      const events = ep.enabled_events ?? []
      const hasAll = events.includes('*') || REQUIRED_EVENTS.every((e) => events.includes(e))
      return {
        id: ep.id,
        url: ep.url,
        status: ep.status ?? 'unknown',
        livemode: ep.livemode,
        enabled_events: events,
        api_version: ep.api_version ?? null,
        targets_konvert: ep.url.includes('konvertpilot.com') || ep.url.includes('konvert.app'),
        has_required_events: hasAll,
      }
    })
  } catch (err) {
    webhook_endpoints = []
    // Le commentaire d'origine promettait ce détail sans jamais le capturer
    // (variable inexistante) — l'erreur était silencieusement perdue.
    webhook_endpoints_error = err instanceof Error ? err.message.slice(0, 200) : String(err)
  }

  const konvert_endpoint = webhook_endpoints.find((e) => e.targets_konvert && e.livemode === (mode === 'live') && e.status === 'enabled')

  // 4c. Payment method types activés sur l'account
  let payment_method_types: string[] = []
  try {
    const conf = await stripe.paymentMethodConfigurations.list({ limit: 5 })
    // Heuristique : on prend la première active, sinon vide
    const active = conf.data.find((c) => c.active) ?? conf.data[0]
    if (active) {
      const flags = active as unknown as Record<string, { display_preference?: { value?: string } } | undefined>
      payment_method_types = Object.entries(flags)
        .filter(([k, v]) => typeof v === 'object' && v && 'display_preference' in v && v.display_preference?.value !== 'none' && !['id', 'object', 'name', 'active', 'is_default', 'livemode', 'parent', 'application'].includes(k))
        .map(([k]) => k)
    }
  } catch {
    // Si l'API payment_method_configurations n'est pas dispo, on skip.
  }

  // 4d. Customer Portal config — vérifie qu'il y a au moins une config active.
  let portal_configured = false
  try {
    const portals = await stripe.billingPortal.configurations.list({ active: true, limit: 1 })
    portal_configured = portals.data.length > 0
  } catch {
    portal_configured = false
  }

  // Verdict global
  const livemodeChecks = prices
    .map((p) => ('livemode' in p ? p.livemode === (mode === 'live') : null))
    .filter((v) => v !== null) as boolean[]
  const livemodeConsistent = livemodeChecks.every((v) => v)

  const allPricesOk = prices.every((p) => p.ok)
  const accountOk = 'id' in account
  const webhookEndpointOk = !!konvert_endpoint && konvert_endpoint.has_required_events
  const ready =
    mode === 'live' &&
    allPricesOk &&
    accountOk &&
    webhook_secret.prefix_ok &&
    webhookEndpointOk &&
    livemodeConsistent

  return NextResponse.json(
    {
      status: ready ? 'ready' : 'not-ready',
      mode,
      livemode_consistent: livemodeConsistent,
      account,
      prices,
      webhook_secret,
      webhook_endpoints,
      webhook_endpoints_error,
      konvert_endpoint_ok: webhookEndpointOk,
      konvert_endpoint: konvert_endpoint ?? null,
      payment_method_types,
      customer_portal_configured: portal_configured,
      ready,
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
      time: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  )
}

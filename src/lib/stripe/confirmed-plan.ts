import type { PlanType } from '@/types'

export type PaidPlan = Exclude<PlanType, 'free'>

const PAID_PLANS: readonly PaidPlan[] = ['starter', 'pro', 'agency']

export function asPaidPlan(value: unknown): PaidPlan | null {
  return typeof value === 'string' && (PAID_PLANS as readonly string[]).includes(value)
    ? (value as PaidPlan)
    : null
}

// Format des IDs Checkout Session Stripe (cs_test_… / cs_live_…). Filtre les
// valeurs arbitraires avant tout appel réseau.
export function isCheckoutSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(value)
}

/**
 * Plan confirmé par une Checkout Session Stripe, ou null.
 * Une session n'est une preuve de paiement que si elle est `complete`
 * (abonnement créé) ; le plan vient des metadata posées par notre API checkout,
 * jamais de la query string.
 */
export function planFromCheckoutSession(session: {
  status?: string | null
  metadata?: Record<string, string> | null
}): PaidPlan | null {
  if (session.status !== 'complete') return null
  return asPaidPlan(session.metadata?.plan)
}

import { describe, it, expect } from 'vitest'
import { asPaidPlan, isCheckoutSessionId, planFromCheckoutSession } from './confirmed-plan'

describe('confirmed-plan', () => {
  it('accepts only real Checkout Session ids', () => {
    expect(isCheckoutSessionId('cs_test_a1B2c3D4e5F6g7')).toBe(true)
    expect(isCheckoutSessionId('cs_live_a1B2c3D4e5F6g7')).toBe(true)
    expect(isCheckoutSessionId('{CHECKOUT_SESSION_ID}')).toBe(false)
    expect(isCheckoutSessionId('cs_test_../../x')).toBe(false)
    expect(isCheckoutSessionId(null)).toBe(false)
  })

  it('confirms a plan only for a complete session', () => {
    expect(planFromCheckoutSession({ status: 'complete', metadata: { plan: 'pro' } })).toBe('pro')
    expect(planFromCheckoutSession({ status: 'open', metadata: { plan: 'pro' } })).toBeNull()
    expect(planFromCheckoutSession({ status: 'expired', metadata: { plan: 'agency' } })).toBeNull()
  })

  it('rejects unknown or free plans', () => {
    expect(planFromCheckoutSession({ status: 'complete', metadata: { plan: 'free' } })).toBeNull()
    expect(planFromCheckoutSession({ status: 'complete', metadata: {} })).toBeNull()
    expect(asPaidPlan('enterprise')).toBeNull()
  })
})

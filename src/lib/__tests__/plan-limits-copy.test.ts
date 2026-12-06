import { describe, it, expect } from 'vitest'
import { PLAN_LIMITS } from '@/types'
import { formatCount, pagesPerMonth, connectedStores, PLAN_MONTHLY_PRICE_EUR, costPerPage } from '../plan-limits-copy'
import { PLAN_NAMES } from '@/lib/stripe'

describe('plan-limits-copy', () => {
  it('formats thousands with a non-breaking space', () => {
    expect(formatCount(75)).toBe('75')
    expect(formatCount(9999)).toBe('9 999')
  })

  it('derives labels from PLAN_LIMITS, never "illimité"', () => {
    expect(pagesPerMonth('pro')).toBe(`${PLAN_LIMITS.pro.pages} pages / mois`)
    expect(connectedStores('agency')).toBe(`${PLAN_LIMITS.agency.stores} stores connectés`)
    for (const plan of ['starter', 'pro', 'agency'] as const) {
      expect(pagesPerMonth(plan)).not.toMatch(/illimit/i)
      expect(connectedStores(plan)).not.toMatch(/illimit/i)
    }
  })

  it('monthly prices match the Stripe plan labels', () => {
    for (const plan of ['starter', 'pro', 'agency'] as const) {
      expect(PLAN_NAMES[plan]).toContain(`${PLAN_MONTHLY_PRICE_EUR[plan]}€/mois`)
    }
  })

  it('computes the cost per page at full quota (price / monthly pages)', () => {
    expect(costPerPage('starter')).toBe('0,52 €')
    expect(costPerPage('pro')).toBe('0,26 €')
    expect(costPerPage('agency')).toBe('0,02 €')
  })
})

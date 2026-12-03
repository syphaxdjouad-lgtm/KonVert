import { describe, it, expect } from 'vitest'
import { PLAN_LIMITS } from '@/types'
import { formatCount, pagesPerMonth, connectedStores } from '../plan-limits-copy'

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
})

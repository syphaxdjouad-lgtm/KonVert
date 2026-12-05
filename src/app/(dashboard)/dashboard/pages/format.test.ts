import { describe, it, expect } from 'vitest'
import { formatPageDate, formatCount } from './format'

describe('formatPageDate', () => {
  it('formats in Europe/Paris, not in the runtime time zone', () => {
    // 23:30 UTC on Dec 5 is already Dec 6 in Paris (UTC+1) — the server in
    // UTC used to print 05/12 while the browser printed 06/12 (#418).
    expect(formatPageDate('2026-12-05T23:30:00Z')).toBe('06/12/2026')
    expect(formatPageDate('2026-07-01T21:59:00Z')).toBe('01/07/2026') // UTC+2 summer
    expect(formatPageDate('2026-07-01T22:00:00Z')).toBe('02/07/2026')
  })

  it('returns an empty string for an invalid date', () => {
    expect(formatPageDate('not a date')).toBe('')
  })
})

describe('formatCount', () => {
  it('groups thousands with a narrow no-break space, independent of locale', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(999)).toBe('999')
    expect(formatCount(1234)).toBe('1 234')
    expect(formatCount(1234567)).toBe('1 234 567')
    expect(formatCount(-4500)).toBe('-4 500')
  })

  it('falls back to 0 for non-finite values', () => {
    expect(formatCount(Number.NaN)).toBe('0')
  })
})

import { describe, it, expect } from 'vitest'
import { formatPagesCount } from './pages-count'

describe('formatPagesCount', () => {
  it('shows a plain count when nothing is filtered (no quota-like "23 / 23")', () => {
    expect(formatPagesCount(23, 23)).toBe('23 pages')
    expect(formatPagesCount(1, 1)).toBe('1 page')
    expect(formatPagesCount(0, 0)).toBe('0 page')
  })

  it('says how many are shown when a filter is active', () => {
    expect(formatPagesCount(5, 23)).toBe('5 pages affichées sur 23')
    expect(formatPagesCount(1, 23)).toBe('1 page affichée sur 23')
  })
})

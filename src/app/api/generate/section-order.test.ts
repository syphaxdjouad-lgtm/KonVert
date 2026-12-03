import { describe, it, expect } from 'vitest'
import { buildV3SectionOrder } from './section-order'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'

function isInDefaultOrder(keys: readonly string[]): boolean {
  const idx = keys.map(k => DEFAULT_SECTION_ORDER_V3.indexOf(k as (typeof DEFAULT_SECTION_ORDER_V3)[number]))
  return idx.every((v, i) => i === 0 || v > idx[i - 1]!)
}

describe('buildV3SectionOrder (bug 6)', () => {
  it('garde les sections recommandées mais les rend dans l’ordre par défaut', () => {
    const out = buildV3SectionOrder(['hero', 'faq', 'reviews', 'gallery'], [], 6)
    expect(out).toHaveLength(6)
    for (const k of ['hero', 'faq', 'reviews', 'gallery'] as const) expect(out).toContain(k)
    expect(isInDefaultOrder(out)).toBe(true)
    // la FAQ reste après les avis, pas au milieu de la page
    expect(out.indexOf('faq')).toBeGreaterThan(out.indexOf('reviews'))
  })

  it('complète avec les non-recommandées dans l’ordre par défaut', () => {
    const out = buildV3SectionOrder(['faq'], [], 3)
    expect(out).toEqual(['hero', 'gallery', 'faq'])
  })

  it('retire les discouraged et renvoie tout si sous le max', () => {
    const out = buildV3SectionOrder([], ['press_quote', 'brand_manifesto'], 99)
    expect(out).not.toContain('press_quote')
    expect(out).not.toContain('brand_manifesto')
    expect(isInDefaultOrder(out)).toBe(true)
  })
})

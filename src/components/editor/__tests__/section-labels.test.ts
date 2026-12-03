import { describe, it, expect } from 'vitest'
import { DEFAULT_ORDER } from '@/lib/templates/sections'
import { SECTION_LABELS, getSectionLabel } from '../section-labels'

describe('SECTION_LABELS', () => {
  it('has a human label for every section key (no raw key fallback)', () => {
    for (const key of DEFAULT_ORDER) {
      const label = SECTION_LABELS[key]
      expect(label, key).toBeTruthy()
      expect(label).not.toBe(key)
      expect(label).not.toMatch(/_/)
    }
  })

  it('uses accented French labels', () => {
    expect(getSectionLabel('features')).toBe('Caractéristiques')
    expect(getSectionLabel('unique_mechanism')).toBe('Mécanisme unique')
    expect(getSectionLabel('how_it_works')).toBe('Comment ça marche')
    expect(getSectionLabel('before_after')).toBe('Avant / Après')
    expect(getSectionLabel('testimonials')).toBe('Témoignages')
    expect(getSectionLabel('trust_badges_payment')).toBe('Badges de paiement')
  })

  it('falls back to the key for unknown sections', () => {
    expect(getSectionLabel('custom_x')).toBe('custom_x')
  })
})

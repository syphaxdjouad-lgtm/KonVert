import { describe, it, expect } from 'vitest'
import { formatPriceEur, computeSavings } from './price'

// Intl fr-FR utilise des espaces insécables (U+202F / U+00A0) — on normalise
// pour des assertions lisibles.
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('formatPriceEur', () => {
  it('formate en fr-FR avec 2 décimales, virgule et €', () => {
    expect(plain(formatPriceEur('610'))).toBe('610,00 €')
    expect(plain(formatPriceEur('659.95'))).toBe('659,95 €')
    expect(plain(formatPriceEur(1499.5))).toBe('1 499,50 €')
  })
  it('renvoie une chaîne vide sur une valeur invalide', () => {
    expect(formatPriceEur(undefined)).toBe('')
    expect(formatPriceEur('abc')).toBe('')
  })
})

describe('computeSavings', () => {
  it('arrondit l\'économie au centime (bug 49.950000000000045)', () => {
    const s = computeSavings('610', '659.95')
    expect(s?.amount).toBe(49.95)
    expect(plain(formatPriceEur(s?.amount))).toBe('49,95 €')
    expect(s?.percent).toBe(8)
  })
  it('null si pas de prix barré ou prix barré inférieur', () => {
    expect(computeSavings('610', null)).toBeNull()
    expect(computeSavings('610', '600')).toBeNull()
  })
})

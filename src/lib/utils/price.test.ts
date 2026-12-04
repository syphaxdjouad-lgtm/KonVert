import { describe, it, expect } from 'vitest'
import {
  formatPriceEur, computeSavings, resolveDisplayPrices, priceHtml, PRICE_MISSING_LABEL,
} from './price'

describe('resolveDisplayPrices — langue et prix manquant', () => {
  it("écrit l'euro à la manière de la langue, jamais de $", () => {
    expect(plain(resolveDisplayPrices('20.9', undefined, undefined, 'en').price)).toBe('€20.90')
    expect(plain(resolveDisplayPrices('20.9', undefined, undefined, 'ar').price)).toBe('20,90 €')
  })
  it('priceHtml : repère « Prix à compléter » si prix inconnu', () => {
    expect(priceHtml(resolveDisplayPrices(undefined, undefined))).toContain(PRICE_MISSING_LABEL)
    expect(priceHtml(resolveDisplayPrices('5', undefined))).not.toContain(PRICE_MISSING_LABEL)
  })
})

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

describe('resolveDisplayPrices', () => {
  it('prix inconnu : vide, jamais de valeur par défaut, pas de remise', () => {
    const r = resolveDisplayPrices(undefined, undefined, '149')
    expect(r.price).toBe('')
    expect(r.percent).toBe(0)
    expect(plain(r.originalPrice)).toBe('149,00 €')
    expect(r.originalIsDefault).toBe(true)
  })
  it('prix barré par défaut inférieur ou égal au prix réel : masqué', () => {
    expect(resolveDisplayPrices('199', undefined, '149').originalPrice).toBe('')
    expect(resolveDisplayPrices('149', undefined, '149').originalPrice).toBe('')
  })
  it('remise calculée sur les deux prix affichés', () => {
    const r = resolveDisplayPrices('20.9', undefined, '149')
    expect(plain(r.price)).toBe('20,90 €')
    expect(r.percent).toBe(86)
  })
  it('le prix barré réel prime sur le défaut', () => {
    const r = resolveDisplayPrices('20.9', '29.9', '149')
    expect(plain(r.originalPrice)).toBe('29,90 €')
    expect(r.originalIsDefault).toBe(false)
    expect(r.percent).toBe(30)
  })
})

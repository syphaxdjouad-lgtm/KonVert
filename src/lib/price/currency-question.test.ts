import { describe, it, expect } from 'vitest'
import { resolveCurrency, withoutUncertainPrice } from './currency-question'

describe('resolveCurrency — jamais de devise devinée', () => {
  it.each([
    ['12 000 DA', '', { ask: false, currency: 'DZD' }],
    ['49 $', '', { ask: true, suggestion: 'USD' }],
    ['49 $', 'CAD', { ask: false, currency: 'CAD' }],
    ['12 000 DA', 'EUR', { ask: true, suggestion: 'DZD' }],
    ['49', '', { ask: true }],
    ['49', 'EUR', { ask: false, currency: 'EUR' }],
    ['', '', { ask: false, currency: undefined }],
  ])('saisie « %s », devise « %s »', (price, chosen, expected) => {
    expect(resolveCurrency({ price, chosen })).toEqual(expected)
  })

  it('prix lu sur une page', () => {
    expect(resolveCurrency({ price: '49', scraped: { currency: 'USD', currency_uncertain: true } })).toEqual({ ask: true, suggestion: 'USD' })
    expect(resolveCurrency({ price: '49', scraped: { currency: 'USD', currency_uncertain: false } })).toEqual({ ask: false, currency: 'USD' })
    expect(resolveCurrency({ price: '49', scraped: {} })).toEqual({ ask: true })
    expect(resolveCurrency({ price: '49', chosen: 'GBP', scraped: { currency: 'USD', currency_uncertain: true } })).toEqual({ ask: false, currency: 'GBP' })
    // Page sûre de sa devise, client d'un autre avis : ni l'un ni l'autre en silence.
    expect(resolveCurrency({ price: '49', chosen: 'CAD', scraped: { currency: 'EUR', currency_uncertain: false } })).toEqual({ ask: true, suggestion: 'EUR' })
    expect(resolveCurrency({ price: '49', chosen: 'EUR', scraped: { currency: 'EUR', currency_uncertain: false } })).toEqual({ ask: false, currency: 'EUR' })
  })
})

describe('aperçu public : personne à qui demander', () => {
  const product = { title: 'x', description: '', images: [], price: '49', original_price: '79', currency: 'USD', variants: [], rating: null, reviews_count: null, source_url: '' }
  it('retire un prix à la devise incertaine, garde les autres', () => {
    expect(withoutUncertainPrice({ ...product, currency_uncertain: true })).toMatchObject({ price: null, original_price: null, currency: undefined })
    expect(withoutUncertainPrice(product)).toBe(product)
  })
})

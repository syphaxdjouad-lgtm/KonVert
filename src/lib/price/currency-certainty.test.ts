import { describe, it, expect } from 'vitest'
import { readCurrency } from './currency'
import { parsePrice } from './parse-price'
import { parseProductFromHtml, parseProductFromMarkdown } from '@/lib/scraper/providers/_shared'
import { cleanProduct } from '@/lib/scraper'

// Une devise inconnue ou ambiguë n'est jamais changée en euros ou en dollars
// US en silence : elle est signalée, et le client choisit.

const base = { title: 'Lampe', description: '', images: [], original_price: null, variants: [], rating: null, reviews_count: null, source_url: '' }

const CERTAIN: [string, string, string][] = [
  ['12 000 DA', 'DZD', '12000'], ['49 DT', 'TND', '49'], ['299 DH', 'MAD', '299'], ['HK$ 120', 'HKD', '120'], ['S$ 30', 'SGD', '30'],
  ['A$25.50', 'AUD', '25.5'], ['AU$ 25', 'AUD', '25'], ['C$ 20', 'CAD', '20'], ['CA$20', 'CAD', '20'], ['20 $CA', 'CAD', '20'],
  ['NZ$ 18', 'NZD', '18'], ['NT$ 990', 'TWD', '990'], ['US$ 12.00', 'USD', '12'], ['US $12.00', 'USD', '12'], ['R$ 99,90', 'BRL', '99.9'],
  ['1 500 PKR', 'PKR', '1500'], ['HKD 120', 'HKD', '120'], ['₪ 89', 'ILS', '89'], ['₦5,000', 'NGN', '5000'], ['฿ 350', 'THB', '350'],
  ['199 Kč', 'CZK', '199'], ['4 990 Ft', 'HUF', '4990'], ['129 lei', 'RON', '129'], ['350 TL', 'TRY', '350'], ['1 990 руб.', 'RUB', '1990'],
  ['29,90 €', 'EUR', '29.9'], ['£ 20', 'GBP', '20'], ['1 200 د.ج', 'DZD', '1200'], ['99 ر.س', 'SAR', '99'],
]
const ASK: [string, string][] = [
  ['49 $', '49'], ['$29.90', '29.9'], ['Rs. 1,299.00', '1299'], ['Rs 1,29,900', '129900'], ['199 kr', '199'], ['¥4980', '4980'],
  ['15 000 FCFA', '15000'], ['150 Dhs', '150'], ['150 درهم', '150'], ['Z$ 15', '15'], ['⃀ 40', '40'],
]

describe('devise reconnue', () => {
  it.each(CERTAIN)('%s → %s', (text, code, price) => {
    expect(readCurrency(text)).toEqual({ found: true, certain: true, code })
    expect(cleanProduct({ ...base, price: text })).toMatchObject({ currency: code, price, currency_uncertain: false })
    expect(parseProductFromMarkdown(`# Lampe de chevet\n\nPrix : ${text} seulement`)).toMatchObject({ price, currency: code })
  })
})

describe('devise ambiguë ou inconnue : à demander', () => {
  it.each(ASK)('%s', (text, price) => {
    expect(readCurrency(text)).toMatchObject({ found: true, certain: false })
    expect(cleanProduct({ ...base, price: text })).toMatchObject({ price, currency_uncertain: true })
    expect(cleanProduct({ ...parseProductFromMarkdown(`# Lampe de chevet\n\nPrix : ${text} seulement`)!, source_url: '' }))
      .toMatchObject({ price, currency_uncertain: true })
  })

  it('prix sans aucune devise', () => {
    expect(readCurrency('49')).toEqual({ found: false, certain: false })
    expect(cleanProduct({ ...base, price: '49' })).toMatchObject({ currency: undefined, currency_uncertain: true })
    expect(parseProductFromHtml('<title>Lampe de chevet</title><meta property="product:price:amount" content="49">')).toMatchObject({ price: '49' })
  })

  it('devise donnée par la page ou le client : rien à demander', () => {
    expect(cleanProduct({ ...base, price: '49 $', currency: 'CAD' })).toMatchObject({ currency: 'CAD', currency_uncertain: false })
    expect(cleanProduct({ ...base, price: null })).toMatchObject({ currency_uncertain: false })
  })

  it('mots courants : pas des devises', () => {
    for (const text of ['49 TOP qualité', 'Dès 49', '49 TTC', 'à partir de 49 par lot']) expect(readCurrency(text).found).toBe(false)
  })
})

describe('un prix, un seul', () => {
  it.each([
    ['3 x 29,90 €'], ['3x 29,90 €'], ['4 × 12.50'], ['2 pour 29,90 €'], ['29,90 € x 3'], ['29,90 €/mois'], ['9,99 € par mois'], ['29.90 / 49.90'], ['-5'], ['−5 €'],
  ])('« %s » n’est pas un prix unique', (text) => expect(parsePrice(text)).toBeNull())

  it.each([
    ['29,90 € au lieu de 49,90 €', '29.9'], ['$29.90 (was $49)', '29.9'], ['1299 MAD, livraison 3 jours', '1299'], ['12,99 € – 24,99 €', '12.99'],
    ['-20 % 29,90 €', '29.9'], ['Prix - 29,90 €', '29.9'], ["1'299.00 CHF", '1299'], ['1 299 000', '1299000'], ['À partir de 29,90 €', '29.9'],
  ])('« %s » → %s', (text, price) => expect(parsePrice(text)).toBe(price))

  it('texte de page : une mensualité n’est pas le prix du produit', () => {
    expect(parseProductFromMarkdown('# Lampe de chevet\n\nPayez en 3 x 29,90 € ou 89,70 € comptant')).toMatchObject({ price: '89.7', currency: 'EUR' })
    expect(parseProductFromMarkdown('# Lampe de chevet\n\n3 x 29,90 €')).toMatchObject({ price: null })
  })
})

import { describe, it, expect } from 'vitest'
import { currencyDecimals, detectCurrency, normalizeCurrency } from './currency'
import { parseMachinePrice, parsePrice } from './parse-price'
import { formatPrice, computeSavings, resolveDisplayPrices } from '@/lib/utils/price'
import { parseProductFromHtml, parseProductFromMarkdown } from '@/lib/scraper/providers/_shared'
import { cleanProduct } from '@/lib/scraper'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { renderPageForExport } from '@/lib/pages/export-page'
import { sanitizeLandingPageData } from '@/lib/generation/generate'

const flat = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
const jsonLd = (offers: unknown) =>
  `<html><script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Lampe de chevet', offers })}</script></html>`

describe('devise', () => {
  it.each([
    ['49 $', 'USD'], ['US $12.00', 'USD'], ['299 MAD', 'MAD'], ['¥4980', 'JPY'], ['12.500 KWD', 'KWD'],
    ['CA$20', 'CAD'], ['1 299,00 €', 'EUR'], ['150 د.إ', 'AED'], ['29,90', undefined], ['100% TOP qualité', undefined],
  ])('%s → %s', (text, code) => expect(detectCurrency(text)).toBe(code))

  it('valide les codes ISO', () => {
    expect(normalizeCurrency(' usd ')).toBe('USD')
    for (const bad of ['', 'EURO', 'ZZZ', '<b>', null, 5]) expect(normalizeCurrency(bad)).toBeUndefined()
  })

  it('décimales : 0, 2, 3', () => {
    expect(['JPY', 'EUR', 'KWD', undefined].map((c) => currencyDecimals(c))).toEqual([0, 2, 3, 2])
  })
})

describe('lecture des prix', () => {
  it('chiffres arabes et persans', () => {
    expect(parsePrice('٢٩٩')).toBe('299')
    expect(parsePrice('١٬٢٩٩٫٥٠ د.إ')).toBe('1299.5')
    expect(parsePrice('۴۹')).toBe('49')
  })

  it('3 décimales : KWD, pas EUR', () => {
    expect(parsePrice('12.500', 'KWD')).toBe('12.5')
    expect(parsePrice('1,299.000', 'KWD')).toBe('1299')
    expect(parsePrice('12.500', 'EUR')).toBe('12500')
    expect(parseMachinePrice('12.500', 'KWD')).toBe('12.5')
    expect(parseMachinePrice('29.990000')).toBe('29.99')
    expect(parseMachinePrice('12.990', 'CLP')).toBe('12990')
    expect(parseMachinePrice('1 299,00 €')).toBe('1299')
  })

  it.each([
    ['1 299,00 €', '1299', 'EUR'], ['1.299,00 €', '1299', 'EUR'], ['1,299.00 USD', '1299', 'USD'],
    ['€49.90', '49.9', 'EUR'], ['299 MAD', '299', 'MAD'], ['¥4,980', '4980', 'JPY'], ['٢٩٩ د.إ', '299', 'AED'],
    ['12.500 KWD', '12.5', 'KWD'],
  ])('repli texte : %s', (text, price, currency) => {
    expect(parseProductFromMarkdown(`# Lampe de chevet\n\nPrix ${text} TTC`)).toMatchObject({ price, currency })
  })

  it('JSON-LD : devise gardée, point décimal, highPrice jamais barré', () => {
    expect(parseProductFromHtml(jsonLd({ price: '49.00', priceCurrency: 'USD' }))).toMatchObject({ price: '49', currency: 'USD' })
    expect(parseProductFromHtml(jsonLd({ price: '12.500', priceCurrency: 'KWD' }))).toMatchObject({ price: '12.5', currency: 'KWD' })
    expect(parseProductFromHtml(jsonLd({ '@type': 'AggregateOffer', lowPrice: 20, highPrice: 80, priceCurrency: 'EUR' })))
      .toMatchObject({ price: '20', original_price: null })
  })

  it('cleanProduct garde la devise, la choisie l’emporte sur la lue', () => {
    const base = { title: 'Lampe', description: '', images: [], original_price: null, variants: [], rating: null, reviews_count: null, source_url: '' }
    expect(cleanProduct({ ...base, price: '49 $' })).toMatchObject({ price: '49', currency: 'USD' })
    expect(cleanProduct({ ...base, price: '49 $', currency: 'EUR' })).toMatchObject({ currency: 'EUR' })
    expect(cleanProduct({ ...base, price: '49' }).currency).toBeUndefined()
  })

  it('la génération conserve la devise', () => {
    const out = sanitizeLandingPageData({ ...mockLandingDataFull, price: '1.299', currency: 'KWD' })
    expect(out).toMatchObject({ price: '1.299', currency: 'KWD' })
  })
})

describe('affichage', () => {
  it('sans devise ou en euros : rendu historique', () => {
    for (const c of [undefined, 'EUR']) {
      expect(flat(formatPrice('1299.9', 'fr', c))).toBe('1 299,90 €')
      expect(formatPrice('20.9', 'en', c)).toBe('€20.90')
    }
  })

  it('autres devises', () => {
    expect(formatPrice('49', 'en', 'USD')).toBe('$49.00')
    expect(flat(formatPrice('49', 'fr', 'USD'))).toBe('49,00 $')
    expect(flat(formatPrice('4980', 'fr', 'JPY'))).toMatch(/^4 980 [¥￥]$/)
    expect(flat(formatPrice('1.299', 'fr', 'KWD'))).toBe('1,299 KWD')
    expect(flat(formatPrice('1299', 'fr', 'MAD'))).toBe('1 299,00 MAD')
  })

  it('économie au millième pour une devise à 3 décimales', () => {
    expect(computeSavings('1.250', '2.375', 'KWD')?.amount).toBe(1.125)
    expect(flat(resolveDisplayPrices('12.5', '20', undefined, 'fr', 'KWD').originalPrice)).toBe('20,000 KWD')
  })
})

// Textes libres de la fixture qui citent un montant en euros (rédigés, pas calculés).
const NO_FREE_TEXT = {
  value_stack: undefined, bonuses: undefined, competitor_comparison: undefined, risk_reversal: undefined, objections: undefined,
}

describe('43 gabarits', () => {
  const page = (slug: string, extra: object) => {
    const res = renderPageForExport({
      html_content: null,
      json_content: { ...mockLandingDataFull, price: '149', original_price: '199', _template_slug: slug, ...extra },
    })
    return res.ok ? res.html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/Ref\. \d+/g, 'Ref.') : ''
  }

  it.each(TEMPLATES.map((t) => t.id))('%s : prix en dollars, aucun euro résiduel', (slug) => {
    const html = page(slug, { currency: 'USD', ...NO_FREE_TEXT })
    expect(flat(html)).toContain('149,00 $')
    expect(flat(html)).not.toMatch(/\d\s*€|€\s*\d/)
  })

  it.each(TEMPLATES.map((t) => t.id))('%s : « EUR » choisi = page sans devise', (slug) => {
    expect(page(slug, { currency: 'EUR' })).toBe(page(slug, {}))
  })
})

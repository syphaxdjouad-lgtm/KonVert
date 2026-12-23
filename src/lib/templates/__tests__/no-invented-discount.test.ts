// @vitest-environment jsdom
//
// Aucun prix barré ni pourcentage de remise que le client n'a pas donné, à
// l'export comme à la publication (même rendu) : 43 gabarits et 10 styles V3.

import { describe, it, expect } from 'vitest'
import { TEMPLATES } from '..'
import { STYLE_IDS } from '@/lib/styles'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import { renderPageForExport } from '@/lib/pages/export-page'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'

const base = {
  headline: 'Titre', subtitle: 'Sous-titre', benefits: ['A', 'B', 'C'], faq: [], cta: 'Commander', urgency: '', product_name: 'Lampe',
  price: '29.90', images: ['https://cdn.shopify.com/a.jpg'], buy_url: 'https://shop.example.com/p',
}
const full = { ...mockLandingDataFull, ...base, original_price: undefined, value_stack: undefined, bonuses: undefined, competitor_comparison: undefined }

const DISCOUNT = /[-−–]\s*\d+\s*%|\d+\s*%[^.]{0,20}(?:\boff\b|r[ée]duction|cash ?back|descuento|dto|rabatt|sconto|desconto|korting|خصم|استرداد|reembolso)|(?:save|jusqu.[àa]|up to|hasta|bis zu|fino a|até|obtenez|soldes|promo|sale|خصم|استرداد)[^.]{0,20}\d+\s*%|\d折|返现/i

function discounts(json: object): string[] {
  const res = renderPageForExport({ html_content: null, json_content: json })
  if (!res.ok) throw new Error(res.code)
  const doc = new DOMParser().parseFromString(res.html, 'text/html')
  const css = [...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n')
  const struck = [...css.matchAll(/\.([\w-]+)\s*\{[^}]*line-through/g)].map((m) => `.${m[1]}`)
  doc.querySelectorAll('style,script').forEach((el) => el.remove())
  const crossed = [...doc.querySelectorAll(['s', 'del', '[style*="line-through"]', ...struck].join(','))].map((el) => el.textContent?.trim() ?? '')
  const texts: string[] = []
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) texts.push((walker.currentNode.textContent ?? '').replace(/\s+/g, ' '))
  return [...crossed, ...texts.filter((t) => DISCOUNT.test(t))].filter(Boolean)
}

describe('remise jamais inventée', () => {
  it.each(TEMPLATES.map((t) => t.id))('%s', (slug) => {
    for (const language of ['fr', 'en', 'es', 'ar']) expect(discounts({ ...base, language, _template_slug: slug })).toEqual([])
    expect(discounts({ ...full, language: 'fr', _template_slug: slug })).toEqual([])
  })

  it.each(STYLE_IDS)('style V3 %s', (slug) => {
    expect(discounts({
      styleId: slug, tone: 'friendly', language: 'fr', buy_url: base.buy_url, _template_slug: slug, images: base.images,
      product: { title: 'Lampe', description: 'd', price: '29.90' }, copy: { hero: { tagline: 't', subtagline: '' } },
      _editor_state: { sectionOrder: DEFAULT_SECTION_ORDER_V3.map((key) => ({ id: key, key, visible: true })) },
    })).toEqual([])
  })

  it('prix barré donné par le client : affiché, avec la vraie remise', () => {
    const shown = discounts({ ...base, original_price: '59.80', language: 'fr', _template_slug: 'etec-pulse' }).join(' ')
    expect(shown).toMatch(/59,80/)
    expect(shown).toContain('-50%')
    expect(shown).not.toContain('149')
  })

  it('texte d’offre écrit par le client : gardé', () => {
    expect(discounts({ ...base, urgency: 'Jusqu’à -10 % ce week-end', language: 'fr', _template_slug: 'etec-ella' })).toEqual(['Jusqu’à -10 % ce week-end'])
  })
})

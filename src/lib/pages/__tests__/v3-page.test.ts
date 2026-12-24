import { describe, it, expect } from 'vitest'
import { renderPageForExport } from '../export-page'
import { renderStoredPage, storedPageMode } from '../render-stored-page'
import { v3Sections } from '../v3-page'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import { STYLE_IDS } from '@/lib/styles'
import type { V3PageData } from '@/types/v3'

const XSS = '<img src=x onerror=alert(1)>"\'</script>'

const data = (extra: Partial<V3PageData> = {}): V3PageData => ({
  styleId: 'soft', tone: 'friendly', language: 'fr',
  product: { title: 'L&#39;Heure &amp; Co', description: 'd', price: '29.99' },
  images: ['https://cdn.shopify.com/a.jpg'],
  copy: { hero: { tagline: 'C&#39;est l&#39;heure', subtagline: '' } },
  ...extra,
})

const stored = (d: V3PageData, html: string, extra: object = {}) => ({ html_content: html, json_content: { ...d, _template_slug: 'soft', ...extra } })
const visibleText = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '')

describe('V3 texts are escaped exactly once', () => {
  it.each(STYLE_IDS)('%s: no broken apostrophe, price with its currency', (style) => {
    const html = visibleText(renderPageV3(style, data()))
    expect(html).not.toMatch(/&amp;(?:#39|amp|quot)/)
    expect(html).toContain("<title>L'Heure &amp; Co</title>")
    expect(html).toMatch(/29,99\s€/)
    expect(visibleText(renderPageV3(style, data({ currency: 'USD', language: 'en' })))).toContain('$29.99')
  })

  it.each([XSS, '&lt;img src=x onerror=alert(1)&gt;'])('no stored text can add a tag or leave an attribute (%s)', (evil) => {
    const review = { author: evil, initials: evil, rating: 5 as const, title: evil, text: evil, date: evil, variant: evil, verified: true, photo_url: `https://images.unsplash.com/${evil}` }
    const html = renderPageV3('soft', data({
      product: { title: evil, description: evil, price: evil, original_price: evil, variants: [{ name: evil, image: evil }, { name: evil }], rating: { value: evil as unknown as number, count: 3 } },
      images: [evil, evil],
      copy: {
        brand: evil, cta: evil, hero: { tagline: evil, subtagline: evil, social_proof_fallback: evil }, why_we_love: evil,
        features: [{ name: evil, description: evil }], best_for: [evil], care: evil, faq: [{ q: evil, a: evil }],
        materials: [1, 2].map(() => ({ name: evil, benefit: evil, confidence: 1 })),
        manifesto: { headline: evil, pillars: [evil] }, press_quote: { quote: evil, source: evil }, reviews_summary: evil,
        how_it_works: [1, 2].map(() => ({ step: evil as unknown as number, title: evil, description: evil })),
        reviews: [1, 2, 3, 4, 5].map(() => review), stock_signal: { label: evil, tone: 'low' },
      },
    }))
    expect(html).not.toContain('<img src=x')
    // Every script closes where the page closes it.
    expect(html.match(/<script/g)!.length).toBe(html.match(/<\/script>/g)!.length)
    expect(html).not.toMatch(/="[^"<>]*"'[^"]*onerror/)
  })
})

describe('stored V3 pages', () => {
  const html = renderPageV3('soft', data(), ['hero', 'brand_manifesto', 'why_we_love'])

  it('keeps the sections and the order of the stored page', () => {
    const page = stored(data(), html)
    expect(storedPageMode(page)).toBe('rerender')
    expect([...renderStoredPage(page).matchAll(/data-section-id="(\w+)"/g)].map(m => m[1])).toEqual(['hero', 'brand_manifesto', 'why_we_love'])
  })

  it('ignores a section order saved for the other templates', () => {
    const page = stored(data(), html, { _editor_state: { sectionOrder: [{ id: 'x', key: 'story', visible: false }, { id: 'y', key: 'gallery', visible: true }] } })
    expect(v3Sections(page.json_content, html)!.filter(s => s.visible).map(s => s.key)).toEqual(['hero', 'brand_manifesto', 'why_we_love'])
  })

  it('serves the HTML of a page too old to be rendered again', () => {
    const old = '<!DOCTYPE html><html><head></head><body><section>Texte d’origine</section></body></html>'
    const page = stored(data(), old)
    expect(storedPageMode(page)).toBe('upgrade')
    expect(renderStoredPage(page)).toContain('<section>Texte d’origine</section>')
  })

  it('blocks a page without a price or without a buy link', () => {
    const noPrice = data({ buy_url: 'https://shop.example.com/p' })
    noPrice.product.price = undefined
    expect(renderPageForExport(stored(noPrice, html))).toMatchObject({ ok: false, code: 'PRICE_MISSING' })
    expect(renderPageForExport(stored(data(), html))).toMatchObject({ ok: false, code: 'BUY_URL_MISSING' })
    expect(renderPageForExport(stored(data({ buy_url: 'https://shop.example.com/p' }), html))).toMatchObject({ ok: true })
  })
})

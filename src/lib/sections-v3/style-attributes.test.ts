// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { STYLE_IDS } from '@/lib/styles'
import { renderPageForExport } from '@/lib/pages/export-page'
import { DEFAULT_SECTION_ORDER_V3 } from '.'

const BUY_URL = 'https://shop.example.com/p'

describe.each(STYLE_IDS)('style %s', (styleId) => {
  const res = renderPageForExport({
    html_content: null,
    json_content: {
      styleId, tone: 'friendly', language: 'fr', buy_url: BUY_URL, _template_slug: styleId, images: ['https://cdn.shopify.com/a.jpg'],
      product: { title: 'Lampe', description: 'd', price: '29.90' },
      _editor_state: { sectionOrder: DEFAULT_SECTION_ORDER_V3.map((key) => ({ id: key, key, visible: true })) },
      copy: {
        hero: { tagline: 't', subtagline: 's' },
        manifesto: { headline: 'Notre histoire', pillars: ['A', 'B', 'C'] },
      },
    },
  })
  const doc = new DOMParser().parseFromString(res.ok ? res.html : '', 'text/html')

  it('les polices ne coupent pas les attributs style', () => {
    expect(doc.body.textContent).toContain('Notre histoire')
    // Un guillemet mal fermé laisse des morceaux de style devenir des attributs.
    const broken = [...doc.body.querySelectorAll('*')].filter((el) => [...el.attributes].some((a) => /[;,:"]|^(serif|sans-serif)$/.test(a.name)))
    expect(broken.map((el) => el.outerHTML.slice(0, 120))).toEqual([])
  })

  it('aucun bouton sans effet', () => {
    expect([...doc.querySelectorAll('button:not([onclick]):not([aria-expanded])')].map((b) => b.outerHTML.slice(-60))).toEqual([])
  })
})

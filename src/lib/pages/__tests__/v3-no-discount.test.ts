// Page V3 complète (toutes ses sections) sans prix barré donné : aucune remise.
import { describe, it, expect } from 'vitest'
import { STYLE_IDS } from '@/lib/styles'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import { renderPageForExport } from '../export-page'

const page = (slug: string, original_price?: string) => {
  const res = renderPageForExport({
    html_content: null,
    json_content: {
      styleId: slug, tone: 'friendly', language: 'fr', buy_url: 'https://shop.example.com/p', _template_slug: slug, images: ['https://cdn.shopify.com/a.jpg'],
      product: { title: 'Lampe', description: 'd', price: '29.90', original_price }, copy: { hero: { tagline: 't', subtagline: '' } },
      _editor_state: { sectionOrder: DEFAULT_SECTION_ORDER_V3.map((key) => ({ id: key, key, visible: true })) },
    },
  })
  if (!res.ok) throw new Error(res.code)
  return res.html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<[^>]+>/g, ' ')
}

describe.each(STYLE_IDS)('style %s', (slug) => {
  it('aucune remise inventée, celle du client affichée', () => {
    expect(page(slug)).toContain('29,90')
    expect(page(slug)).not.toMatch(/[-−–]\s*\d+\s*%/)
    expect(page(slug, '59.80')).toContain('59,80')
  })
})

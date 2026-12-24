import { describe, it, expect, vi } from 'vitest'
import { V3_REGISTRY } from '../../editors/registry-v3'
import { productPaths } from '../../editors/product'
import { currentFieldValue, effectiveSchema, probeValue, withFieldValue } from '../../editors/effective-fields'
import { buildJsonForDb, hydrateFromPage, PRODUCT_PANEL_ID } from '../../store'
import { renderPageForExport } from '@/lib/pages/export-page'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import { STYLE_IDS } from '@/lib/styles'
import type { V3PageData } from '@/types/v3'
import type { FieldDef } from '../../editors/schemas'

type EditorData = Parameters<typeof buildJsonForDb>[0]

const review = (i: number) => ({ author: `Léa ${i}`, initials: 'L', rating: 5 as const, title: 'Top', text: 'Bien', date: 'hier', verified: true })

const page = (extra: Partial<V3PageData> = {}): V3PageData => ({
  styleId: 'soft', tone: 'friendly', language: 'fr',
  buy_url: 'https://shop.example.com/p',
  product: {
    title: 'L&#39;Heure Douce', description: 'Un diffuseur', price: '49',
    variants: [{ name: 'Noir' }, { name: 'Blanc' }],
  },
  images: ['https://cdn.shopify.com/a.jpg', 'https://cdn.shopify.com/b.jpg'],
  copy: {
    hero: { tagline: 'Respirez', subtagline: 'Le calme' },
    why_we_love: 'Parce que',
    features: [{ name: 'Doux', description: 'Très doux' }],
    best_for: ['Dormir'],
    materials: [{ name: 'Bois', benefit: 'Dure', confidence: 0.9 }, { name: 'Verre', benefit: 'Net', confidence: 0.9 }],
    how_it_works: [{ step: 1, title: 'Remplir', description: 'Eau' }, { step: 2, title: 'Allumer', description: 'Bouton' }],
    care: 'Essuyer', faq: [{ q: 'Q1', a: 'R1' }],
    press_quote: { quote: 'Bravo', source: 'Mag' },
    reviews_summary: 'Aimé', reviews: [1, 2, 3, 4, 5].map(review),
  },
  ...extra,
})

const open = (slug: string, data = page()): EditorData => {
  const json = { ...data, styleId: slug, _template_slug: slug } as unknown as Parameters<typeof hydrateFromPage>[0]
  return { ...hydrateFromPage(json, renderPageV3(slug as V3PageData['styleId'], data)), sectionData: {} }
}

const exported = (data: EditorData): string => {
  const res = renderPageForExport({ html_content: null, json_content: buildJsonForDb(data) })
  if (!res.ok) throw new Error(res.code)
  return res.html
}

const edit = (data: EditorData, path: string, value: unknown) =>
  withFieldValue(data, PRODUCT_PANEL_ID, { key: path, type: 'text', label: '' }, value)

describe('V3 pages: every field shown changes the export', () => {
  it.each(STYLE_IDS)('%s', (slug) => {
    const errors = vi.spyOn(console, 'error')
    const data = open(slug)
    const before = exported(data)
    const shown: string[] = []
    const inert: string[] = []
    for (const schema of V3_REGISTRY) {
      const id = data.sectionOrder.find(s => (s.key as string) === schema.sectionKey)!.id
      for (const field of effectiveSchema(data, { id }, schema).groups.flatMap(g => g.fields) as FieldDef[]) {
        shown.push(field.key)
        const json = buildJsonForDb(data) as Record<string, unknown>
        const html = exported(withFieldValue(data, id, field, probeValue(field, currentFieldValue(data, json, id, field))))
        if (html === before) inert.push(field.key)
        expect(html.replace(/<script[\s\S]*?<\/script>/g, ''), field.key).not.toMatch(/undefined|\[object Object\]/)
      }
    }
    expect(inert).toEqual([])
    expect(shown).toEqual(expect.arrayContaining([
      'copy.brand', 'copy.why_we_love', 'copy.features.0.name', 'copy.features.1.name', 'copy.best_for.1', 'copy.faq.0.a',
      'copy.reviews.0.author', 'copy.reviews.0.rating', 'copy.manifesto.headline', 'copy.manifesto.pillars.0', 'product.variants.0.name',
    ]))
    expect(errors).not.toHaveBeenCalled()
  }, 20_000)

  it('Product panel fields reach the export', () => {
    const data = open('soft')
    const paths = productPaths('soft')
    const cases: [keyof typeof paths, string, RegExp][] = [
      ['product_name', 'Brume du soir', /Brume du soir/],
      ['headline', 'Dormez mieux', /<h1[^>]*>Dormez mieux<\/h1>/],
      ['subtitle', 'Chaque nuit', /Chaque nuit/],
      ['price', '1299.5', /1\s299,50\s€/],
      ['original_price', '79', /<s [^>]*>79,00\s€<\/s>/],
      ['currency', 'USD', /49,00\s\$/],
      ['cta', 'Je commande', /Je commande<\/(?:a|button)>/],
      ['buy_url', 'https://shop.example.com/other', /https:\/\/shop\.example\.com\/other/],
    ]
    for (const [id, value, expected] of cases) expect(exported(edit(data, paths[id], value)), id).toMatch(expected)
  })

  it('hiding and moving a section reaches the export, reloading keeps it', () => {
    const data = open('soft')
    const order = [...data.sectionOrder].reverse().map(s => ((s.key as string) === 'faq' ? { ...s, visible: false } : s))
    const json = buildJsonForDb({ ...data, sectionOrder: order }) as Parameters<typeof hydrateFromPage>[0]
    const html = exported({ ...data, sectionOrder: order })
    expect(html).not.toContain('data-section-id="faq"')
    expect(html.indexOf('data-section-id="brand_manifesto"')).toBeLessThan(html.indexOf('data-section-id="hero"'))
    expect(hydrateFromPage(json, html).sectionOrder).toEqual(order)
  })
})

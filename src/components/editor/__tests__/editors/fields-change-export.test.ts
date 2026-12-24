import { describe, it, expect, beforeAll } from 'vitest'
import { SECTION_REGISTRY } from '../../editors/registry'
import { PRODUCT_PATHS } from '../../editors/product'
import { currentFieldValue, effectiveSchema, probeValue, textFieldActs, withFieldValue } from '../../editors/effective-fields'
import type { FieldDef } from '../../editors/schemas'
import { buildJsonForDb, hydrateFromPage } from '../../store'
import { renderPageForExport } from '@/lib/pages/export-page'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import type { LandingPageData } from '@/types'

type EditorData = Parameters<typeof buildJsonForDb>[0]

const open = (slug: string, extra: Partial<LandingPageData> = {}): EditorData => ({
  ...hydrateFromPage({
    ...mockLandingDataFull,
    price: '49', original_price: '79',
    images: Array.from({ length: 9 }, (_, i) => `https://cdn.shopify.com/p-${i}.jpg`),
    social_links: ['https://www.instagram.com/x'],
    ...extra,
    _template_slug: slug,
  }),
  sectionData: {},
})

/** Toutes les sections affichées, comme après un clic sur l'œil de la liste. */
const allVisible = (data: EditorData): EditorData => ({ ...data, sectionOrder: data.sectionOrder.map(s => ({ ...s, visible: true })) })

const exported = (data: EditorData): string => {
  const res = renderPageForExport({ html_content: null, json_content: buildJsonForDb(data) })
  if (!res.ok) throw new Error(res.code)
  return res.html
}

const sectionId = (data: EditorData, key: string) => data.sectionOrder.find(s => s.key === key)!.id

const change = (data: EditorData, id: string, field: FieldDef) =>
  withFieldValue(data, id, field, probeValue(field, currentFieldValue(data, buildJsonForDb(data) as Record<string, unknown>, id, field)))

beforeAll(() => { delete process.env.KONVERT_GALLERY })

describe('chaque champ affiché modifie l’export', () => {
  it.each(TEMPLATES.map(t => t.id))('%s', (slug) => {
    const data = allVisible(open(slug))
    const before = exported(data)
    let shown = 0
    const inert: string[] = []
    for (const schema of SECTION_REGISTRY) {
      const id = sectionId(data, schema.sectionKey)
      for (const field of effectiveSchema(data, { id }, schema).groups.flatMap(g => g.fields)) {
        shown++
        const html = exported(change(data, id, field))
        if (html === before) inert.push(field.key)
        expect(html.replace(/<script[\s\S]*?<\/script>/g, ''), field.key).not.toMatch(/undefined|\[object Object\]/)
      }
    }
    expect(inert).toEqual([])
    expect(shown).toBeGreaterThan(40)
  }, 20_000)

  it('registre complet : chaque champ agit au moins sur un gabarit', () => {
    const missing: string[] = []
    const all = TEMPLATES.map(t => open(t.id))
    for (const schema of SECTION_REGISTRY) {
      const left = new Set(schema.groups.flatMap(g => g.fields.map(f => f.key)))
      for (const data of all) {
        if (left.size === 0) break
        for (const g of effectiveSchema(data, { id: sectionId(data, schema.sectionKey) }, schema).groups) g.fields.forEach(f => left.delete(f.key))
      }
      // Lignes au-delà de la liste de la fixture : ouvertes une fois la précédente remplie.
      missing.push(...[...left].filter(k => !/\.[2-7]\b/.test(k)))
    }
    expect(missing).toEqual([])
  }, 60_000)
})

// Gabarits dont le haut de page n'a pas d'accroche : le champ « Titre » y est masqué.
const NO_HEADLINE = ['etec-beauty', 'etec-shopz', 'etec-luxe', 'etec-nordic']

describe('panneau Produit', () => {
  it.each(TEMPLATES.map(t => t.id))('%s : nom, titre, sous-titre, prix, devise, bouton, lien', (slug) => {
    const data = open(slug)
    const before = exported(data)
    const inert = Object.entries({
      product_name: 'Kvtprobe', headline: 'Kvtprobe', subtitle: 'Kvtprobe', price: '33', original_price: '99',
      currency: 'USD', cta: 'Kvtprobe', buy_url: 'https://shop.example.com/autre',
    }).filter(([key, value]) => exported({ ...data, sectionData: { _product: { [PRODUCT_PATHS[key as keyof typeof PRODUCT_PATHS]]: value } } }) === before)
      .map(([key]) => key)
    expect(inert).toEqual(NO_HEADLINE.includes(slug) ? ['headline'] : [])
    expect(textFieldActs(data, PRODUCT_PATHS.headline)).toBe(!NO_HEADLINE.includes(slug))
  })
})

// Outils et contrôle commun des tests « chaque champ modifie l'export ».
import { describe, it, expect, beforeAll } from 'vitest'
import { SECTION_REGISTRY } from '../../editors/registry'
import { currentFieldValue, effectiveSchema, probeValue, withFieldValue } from '../../editors/effective-fields'
import type { FieldDef, SectionSchema } from '../../editors/schemas'
import { buildJsonForDb, hydrateFromPage } from '../../store'
import { renderPageForExport } from '@/lib/pages/export-page'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import type { LandingPageData } from '@/types'

export type EditorData = Parameters<typeof buildJsonForDb>[0]

export const open = (slug: string, extra: Partial<LandingPageData> = {}): EditorData => ({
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
export const allVisible = (data: EditorData): EditorData => ({ ...data, sectionOrder: data.sectionOrder.map(s => ({ ...s, visible: true })) })

export const exported = (data: EditorData): string => {
  const res = renderPageForExport({ html_content: null, json_content: buildJsonForDb(data) })
  if (!res.ok) throw new Error(res.code)
  return res.html
}

export const sectionId = (data: EditorData, key: string) => data.sectionOrder.find(s => s.key === key)!.id

export const change = (data: EditorData, id: string, field: FieldDef) =>
  withFieldValue(data, id, field, probeValue(field, currentFieldValue(data, buildJsonForDb(data) as Record<string, unknown>, id, field)))

/** Le rendu ne doit pas dépendre d'un réglage de la machine. */
export const withoutGalleryFlag = () => beforeAll(() => { delete process.env.KONVERT_GALLERY })

const shownFields = (data: EditorData, schema: SectionSchema) =>
  effectiveSchema(data, { id: sectionId(data, schema.sectionKey) }, schema).groups.flatMap(g => g.fields)

/** Les gabarits, partagés entre `total` fichiers : chacun est dans un seul. */
export const share = (part: number, total: number) => TEMPLATES.map(t => t.id).filter((_, i) => i % total === part)

// Machine chargée : le délai par défaut ne suffit pas toujours.
const LONG = 20_000

/** Un test par gabarit et par section, pour qu'aucun ne soit long. */
export function eachFieldChangesTheExport(slugs: string[]) {
  describe.each(slugs)('chaque champ affiché modifie l’export : %s', (slug) => {
    const data = allVisible(open(slug))
    let before = ''
    beforeAll(() => { before = exported(data) }, LONG)

    it('plus de 40 champs sont proposés', () => {
      expect(SECTION_REGISTRY.flatMap(schema => shownFields(data, schema)).length).toBeGreaterThan(40)
    }, LONG)

    it.each(SECTION_REGISTRY.map(schema => [schema.sectionKey, schema] as const))('%s', (key, schema) => {
      const inert: string[] = []
      for (const field of shownFields(data, schema)) {
        const html = exported(change(data, sectionId(data, key), field))
        if (html === before) inert.push(field.key)
        expect(html.replace(/<script[\s\S]*?<\/script>/g, ''), field.key).not.toMatch(/undefined|\[object Object\]/)
      }
      expect(inert).toEqual([])
    }, LONG)
  })
}

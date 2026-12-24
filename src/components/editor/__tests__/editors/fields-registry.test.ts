import { describe, it, expect } from 'vitest'
import { SECTION_REGISTRY } from '../../editors/registry'
import { effectiveSchema } from '../../editors/effective-fields'
import { TEMPLATES } from '@/lib/templates'
import { open, sectionId, share, withoutGalleryFlag } from './export-kit'

withoutGalleryFlag()

describe('registre complet : chaque champ agit au moins sur un gabarit', () => {
  const all = TEMPLATES.map(t => open(t.id))

  it.each(SECTION_REGISTRY.map(schema => [schema.sectionKey, schema] as const))('%s', (key, schema) => {
    const left = new Set(schema.groups.flatMap(g => g.fields.map(f => f.key)))
    for (const data of all) {
      if (left.size === 0) break
      for (const g of effectiveSchema(data, { id: sectionId(data, key) }, schema).groups) g.fields.forEach(f => left.delete(f.key))
    }
    // Lignes au-delà de la liste de la fixture : ouvertes une fois la précédente remplie.
    expect([...left].filter(k => !/\.[2-7]\b/.test(k))).toEqual([])
  }, 20_000)
})

it('chaque gabarit est dans un des trois fichiers de contrôle de l’export', () => {
  expect([0, 1, 2].flatMap(part => share(part, 3)).sort()).toEqual(TEMPLATES.map(t => t.id).sort())
})

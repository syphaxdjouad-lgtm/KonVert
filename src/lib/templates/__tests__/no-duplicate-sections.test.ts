import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'

// Prod 05/12 (page Rockies, etec-pulse) : 2 blocs Caractéristiques, 2
// Comparatifs, 2 blocs d'avis — le template rendait sa version native ET
// renderRichSections rendait la version IA. Un contenu IA donné ne doit
// apparaître que dans une seule section.

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
}

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}

const MARKERS: Array<[string, string]> = [
  ['features', mockLandingDataFull.features![1]!.description],
  ['testimonials', mockLandingDataFull.testimonials![1]!.text],
  ['comparison', mockLandingDataFull.comparison!.without[0]!],
  ['competitor_comparison', mockLandingDataFull.competitor_comparison!.criteria[2]!],
]

// QA prod 05/12 (page AliExpress) : deux galeries et deux FAQ (« Questions »
// native + « Vos questions » riche) sur etec-natural ; même FAQ en double sur
// etec-pulse.
describe('templates à galerie / FAQ natives — pas de 2e bloc riche', () => {
  it('etec-natural : une seule galerie', () => {
    const html = renderTemplate('etec-natural', mockLandingDataFull)
    expect(html).toContain('nat-gallery-grid')
    expect(html).not.toContain('class="kvt-gallery"')
  })

  // Étendu le 05/12 aux 41 templates qui rendent la FAQ fournie : la règle
  // vaut pour tout template où la 1re question de la FAQ est visible hors du
  // bloc objections (etec-style et etec-blusho n'ont pas de FAQ native).
  const FIRST_Q = mockLandingDataFull.faq[0]!.question
  for (const { id } of TEMPLATES) {
    it(`${id} : FAQ native visible → pas de bloc « Vos questions » en plus`, () => {
      const html = renderTemplate(id, mockLandingDataFull)
      const outsideObjections = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<section class="obj-wrap"[\s\S]*?<\/section>/, '')
      if (!outsideObjections.includes(FIRST_Q)) return
      expect(html).not.toContain('class="obj-wrap"')
    })
    it(`${id} : sans FAQ → les objections restent affichées`, () => {
      expect(renderTemplate(id, { ...mockLandingDataFull, faq: [] })).toContain('class="obj-wrap"')
    })
  }

  for (const id of ['etec-natural', 'etec-pulse']) {
    it(`${id} : FAQ native → pas de bloc « Vos questions »`, () => {
      expect(renderTemplate(id, mockLandingDataFull)).not.toContain('class="obj-wrap"')
    })
    it(`${id} : sans FAQ native → les objections restent affichées`, () => {
      expect(renderTemplate(id, { ...mockLandingDataFull, faq: [] })).toContain('class="obj-wrap"')
    })
  }
})

describe('templates — une seule occurrence par type de section', () => {
  for (const tpl of TEMPLATES) {
    it(tpl.id, () => {
      const text = visibleText(renderTemplate(tpl.id, mockLandingDataFull))
      for (const [section, marker] of MARKERS) {
        expect(count(text, marker), `${tpl.id}: section ${section} rendue en double`).toBeLessThanOrEqual(1)
      }
    })
  }
})

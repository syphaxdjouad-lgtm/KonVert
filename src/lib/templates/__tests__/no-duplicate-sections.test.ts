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

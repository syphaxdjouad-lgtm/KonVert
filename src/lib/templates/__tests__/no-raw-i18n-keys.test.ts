import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { TEMPLATES, renderTemplate } from '../index'
import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'
import { mockLandingDataPartial } from '../__fixtures__/mock-landing-data-partial'
import type { LandingPageData } from '@/types'

// Prod 05/12 : etec-pulse affichait littéralement « trans(lang, 'trust.freeReturn') »
// (appel écrit hors de ${} dans un gabarit HTML) et t() renvoie la clé brute
// quand elle n'existe pas. On vérifie donc les deux symptômes sur le HTML rendu.

const NAMESPACES = Array.from(new Set(Object.keys(UI_LABELS).map((k) => k.split('.')[0])))
const RAW_KEY = new RegExp(`\\b(?:${NAMESPACES.join('|')})\\.[a-zA-Z_]+(?:\\.[a-zA-Z_]+)*\\b`)

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
}

const FIXTURES: Array<[string, LandingPageData]> = [
  ['full', mockLandingDataFull],
  ['partial', mockLandingDataPartial],
  ['vide', { ...mockLandingDataPartial, benefits: [], features: [], price: '' }],
]

describe('templates — aucune clé de traduction brute dans le HTML', () => {
  for (const tpl of TEMPLATES) {
    for (const [name, data] of FIXTURES) {
      for (const language of ['fr', 'en'] as const) {
        it(`${tpl.id} / ${name} / ${language}`, () => {
          const html = renderTemplate(tpl.id, { ...data, language })
          expect(html).not.toContain('trans(lang')
          expect(html).not.toContain('t(lang')
          const match = visibleText(html).match(RAW_KEY)
          expect(match?.[0], `${tpl.id}: clé brute affichée`).toBeUndefined()
        })
      }
    }
  }
})

describe('templates — toutes les clés trans() utilisées existent', () => {
  const dir = join(__dirname, '..')
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'))
  it.each(files)('%s', (file) => {
    // Ignore les commentaires (« Utiliser trans(lang, 'key') » dans etec-style).
    const src = readFileSync(join(dir, file), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    const keys = Array.from(src.matchAll(/\btrans\(\s*lang\s*,\s*'([^']+)'/g), (m) => m[1])
    const missing = keys.filter((k) => !(k in UI_LABELS))
    expect(missing).toEqual([])
  })
})

import { describe, it, expect } from 'vitest'
import { renderTemplate } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'
import { CRUMB_ROW, CRUMB_CURRENT, CRUMB_BLOCK } from '../breadcrumb'

// QA 05/12 : le fil d'Ariane affichait le titre produit complet sur 2-3 lignes
// à 390 px (texte 12-13 px). Mesuré dans Chromium (390 px, titre de 70
// caractères) : 2 à 7 lignes avant, 1 ligne après sur les 28 templates.
const LONG = 'Écouteurs intra-auriculaires HiFi NICEHCK Rockies 1DD + 2 Knowles BA'

const FLEX = [
  'agency', 'artisan', 'blue', 'boost', 'electro', 'ella', 'glow', 'glowup', 'homestyle',
  'hue', 'interior', 'jewel', 'noir', 'outfit', 'platina', 'poterie', 'prestige', 'quarter',
  'starter', 'streetz', 'supreme', 'techcase', 'trendy',
]
const BLOCK = ['energy', 'gold', 'rose', 'sage']

function crumb(html: string, marker: string): string {
  const start = html.indexOf(marker)
  expect(start, 'fil d’Ariane sans règle une-ligne').toBeGreaterThan(-1)
  return html.slice(start, html.indexOf('</div>', start))
}

describe("fil d'Ariane sur une ligne, titre tronqué", () => {
  for (const id of FLEX) {
    it(`etec-${id} : conteneur nowrap + titre en ellipsis`, () => {
      const html = renderTemplate(`etec-${id}`, { ...mockLandingDataFull, product_name: LONG, language: 'fr' })
      const c = crumb(html, CRUMB_ROW)
      expect(c).toContain(`style="${CRUMB_CURRENT}`)
      expect(c).toMatch(new RegExp(`style="${CRUMB_CURRENT}[^"]*">${LONG.replace(/[+]/g, '\\+')}</span>`))
    })
  }

  for (const id of BLOCK) {
    it(`etec-${id} : bloc nowrap + ellipsis contenant le titre`, () => {
      const html = renderTemplate(`etec-${id}`, { ...mockLandingDataFull, product_name: LONG, language: 'fr' })
      expect(crumb(html, CRUMB_BLOCK)).toContain(LONG)
    })
  }

  it('etec-shopz : règles CSS de la classe .breadcrumb', () => {
    const html = renderTemplate('etec-shopz', { ...mockLandingDataFull, product_name: LONG, language: 'fr' })
    expect(html).toMatch(new RegExp(`\\.breadcrumb \\{[^}]*${CRUMB_ROW}`))
    expect(html).toMatch(new RegExp(`\\.breadcrumb-current \\{[^}]*${CRUMB_CURRENT}`))
    expect(html).toContain(`<span class="breadcrumb-current">${LONG}</span>`)
  })
})

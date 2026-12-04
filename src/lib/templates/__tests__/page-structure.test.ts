import { describe, it, expect } from 'vitest'
import { renderTemplate, TEMPLATES } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'
import type { LandingPageData } from '@/types'

// QA prod 05/12 (8b9a326) : footer au milieu de la page avec 7 sections
// riches après lui, prix « à partir de 35 / unité » sans devise, images
// Unsplash sans rapport avec le produit. Garde-fous génériques sur TOUS les
// templates.

const IMAGES = [
  'https://cdn.shopify.com/s/files/produit-1.jpg',
  'https://cdn.shopify.com/s/files/produit-2.jpg',
  'https://cdn.shopify.com/s/files/produit-3.jpg',
]

const data: LandingPageData = {
  ...mockLandingDataFull,
  price: '35',
  original_price: '70',
  images: IMAGES,
  language: 'fr',
}

// Classes racine des sections riches (sections.ts).
const RICH_SECTION_RE = /<section class="(?:stv2|tmv2|cpv2|bnv2|grv2|tau|fts|umch|hiw|bafr|cmpv|prss|fnd|vls|rrv|obj|comu|fp)-wrap"|<section class="kvt-gallery"/g

function lastRichSectionIndex(html: string): number {
  let last = -1
  for (const m of html.matchAll(RICH_SECTION_RE)) last = m.index ?? last
  return last
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/[  ]/g, ' ')
    .replace(/\s+/g, ' ')
}

describe.each(TEMPLATES.map((t) => t.id))('%s — structure de page', (id) => {
  const html = renderTemplate(id, data)

  it('le footer est le dernier bloc : aucune section riche après </footer>', () => {
    const footerEnd = html.lastIndexOf('</footer>')
    if (footerEnd === -1) return
    const lastRich = lastRichSectionIndex(html)
    expect(lastRich, `${id}: aucune section riche rendue`).toBeGreaterThan(-1)
    expect(lastRich, `${id}: section riche après le footer`).toBeLessThan(footerEnd)
  })

  it('prix réel et prix barré réel affichés en euros, jamais de prix sans devise', () => {
    const text = visibleText(html)
    expect(text, `${id}: prix réel absent`).toMatch(/35,00 €/)
    expect(text, `${id}: prix barré source absent`).toMatch(/70,00 €/)
    expect(text, `${id}: « à partir de »`).not.toMatch(/à partir de 35/i)
    expect(text, `${id}: « / unité »`).not.toMatch(/\/\s?unité/i)
    // Un « 35 » isolé (ni 35,00 € ni partie d'un autre nombre) = prix sans devise.
    expect(text, `${id}: prix sans devise`).not.toMatch(/(?<![\d,.])35(?![\d,.%])(?!\s?€)/)
  })

  it("n'utilise que les images du produit (aucune image de banque d'images)", () => {
    expect(html, `${id}: image stock`).not.toMatch(/images\.unsplash\.com|pexels\.com|placeholder\.com|placehold\.co|via\.placeholder|picsum\.photos/i)
  })
})

// QA 05/12 (T-shirt Miami, etec-style) : photo portrait → hero ~4000 px de
// haut sur desktop. Mesuré au navigateur après correctif : image 810 px à 900 px de viewport.
describe('etec-style — hero borné', () => {
  it("l'image du hero est bornée en hauteur", () => {
    const css = renderTemplate('etec-style', data).match(/\.hero-left-img \{[^}]*\}/)?.[0] ?? ''
    expect(css).toContain('max-height: calc(90vh - 72px)')
    expect(css).toContain('object-fit: cover')
  })
})

// QA 05/12 (page AliExpress, etec-pulse) : « Dernière chance » IA + CTA final
// natif du template = deux blocs de fin.
describe.each(['etec-pulse', 'etec-prime', 'etec-natural'])('%s — un seul bloc de fin', (id) => {
  it('pas de « Dernière chance » riche en plus du CTA final natif', () => {
    expect(renderTemplate(id, data)).not.toContain('class="fp-wrap"')
  })
})

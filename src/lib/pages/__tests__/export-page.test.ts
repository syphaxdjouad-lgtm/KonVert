import { describe, it, expect } from 'vitest'
import {
  renderPageForExport, stripEditorMarkup, hasMissingPrice, PRICE_MISSING_EXPORT_ERROR,
} from '../export-page'
import { renderStoredPage } from '../render-stored-page'
import { withExampleBadges, EXAMPLE_BADGE_LABEL } from '@/lib/templates/example-marker'
import { renderTemplate, TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { PRICE_MISSING_LABEL } from '@/lib/utils/price'

// QA prod 06/12 (pages 5cdbcbae, 73aae0f9, c051df6d) : l'export HTML et la
// publication contenaient data-kvt-example / data-kvt-price-missing, et une
// page sans prix partait avec « Prix à compléter » en titre du hero.

const ALLOWED_KVT_ATTRS = new Set(['data-kvt-compat'])

function kvtAttrs(html: string): string[] {
  // Attributs dans les balises seulement (les scripts éditeur ne partent pas).
  const found = new Set<string>()
  for (const tag of html.match(/<[a-z][^>]*>/gi) ?? []) {
    for (const m of tag.matchAll(/\s(data-kvt-[a-z-]+)/g)) found.add(m[1]!)
  }
  return [...found].filter((a) => !ALLOWED_KVT_ATTRS.has(a))
}

const withPrice = { ...mockLandingDataFull, language: 'fr', price: '149', original_price: '199' }
const noPrice = { ...mockLandingDataFull, language: 'fr', price: '', original_price: '149' }

describe('renderPageForExport — balisage éditeur', () => {
  it.each(TEMPLATES.map((t) => t.id))('%s : aucun attribut data-kvt-* éditeur dans la sortie', (slug) => {
    const page = { html_content: null, json_content: { ...withPrice, _template_slug: slug } }
    const res = renderPageForExport(page)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(kvtAttrs(res.html)).toEqual([])
    expect(res.html).not.toContain(PRICE_MISSING_LABEL)
    expect(res.html).not.toContain(EXAMPLE_BADGE_LABEL)
  })

  it('le rendu interne (éditeur) porte bien des marqueurs, retirés à l’export', () => {
    const page = { html_content: null, json_content: { ...withPrice, _template_slug: 'etec-pulse' } }
    expect(renderStoredPage(page)).toContain('data-kvt-example')
    const res = renderPageForExport(page)
    expect(res.ok && res.html).not.toContain('data-kvt-example')
  })

  it('garde la feuille de compatibilité mobile (data-kvt-compat)', () => {
    const page = { html_content: null, json_content: { ...withPrice, _template_slug: 'etec-pulse' } }
    const res = renderPageForExport(page)
    expect(res.ok && res.html).toContain('<style data-kvt-compat>')
  })
})

describe('stripEditorMarkup', () => {
  it('retire attributs éditeur, feuille et script des badges, sans toucher au reste', () => {
    const html = withExampleBadges(
      '<html><head><style data-kvt-compat>a{}</style></head><body>' +
      '<section data-kvt-section-id="s1" class="x"><div data-kvt-example="true">4,8/5</div>' +
      '<div data-kvt-visual-settings="s1" style="padding:0">t</div></section></body></html>',
    )
    const out = stripEditorMarkup(html)
    expect(out).toBe(
      '<html><head><style data-kvt-compat>a{}</style></head><body>' +
      '<section class="x"><div>4,8/5</div><div style="padding:0">t</div></section></body></html>',
    )
  })

  it('est idempotente', () => {
    const once = stripEditorMarkup('<p data-kvt-example="true" data-kvt-price-missing>x</p>')
    expect(once).toBe('<p>x</p>')
    expect(stripEditorMarkup(once)).toBe(once)
  })
})

describe('renderPageForExport — prix manquant', () => {
  it('bloque l’export d’une page sans prix avec un message clair', () => {
    const page = { html_content: null, json_content: { ...noPrice, _template_slug: 'etec-pulse' } }
    expect(hasMissingPrice(renderStoredPage(page))).toBe(true)
    expect(renderPageForExport(page)).toEqual({
      ok: false, code: 'PRICE_MISSING', message: PRICE_MISSING_EXPORT_ERROR,
    })
  })

  it('bloque aussi un HTML stocké (page non re-rendable) qui affiche le repère', () => {
    const html = `<html><body><h1><span data-kvt-price-missing="true">${PRICE_MISSING_LABEL}</span></h1></body></html>`
    const res = renderPageForExport({ html_content: html, json_content: null })
    expect(res.ok).toBe(false)
  })

  it('aucun gabarit ne laisse partir « Prix à compléter » quand le prix est renseigné', () => {
    for (const tpl of TEMPLATES) {
      expect(renderTemplate(tpl.id, { ...withPrice })).not.toContain(PRICE_MISSING_LABEL)
    }
  })
})

import { describe, it, expect } from 'vitest'
import { renderStoredPage, storedPageMode, isGrapesHtml } from '../render-stored-page'
import { upgradeLegacyHtml } from '../upgrade-legacy-html'
import { renderTemplate, TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import type { SectionInstance } from '@/types/editor'

// Page enregistrée avant les correctifs : HTML figé de l'époque (clé brute,
// image stock) + json_content intact (données, gabarit, état de l'éditeur).
const OLD_HTML = `<!DOCTYPE html><html lang="fr"><head></head><body>
<div>trans(lang, 'trust.freeShippingOffered')</div><img src="https://images.unsplash.com/x">
<footer>f</footer><section>IA</section></body></html>`

const EDITED_HEADLINE = 'Titre réécrit par la cliente'

describe('renderStoredPage — page re-rendable (gabarit etec-* + json)', () => {
  const order: SectionInstance[] = [
    { id: 'a', key: 'guarantee', visible: true },
    { id: 'b', key: 'story', visible: true },
    { id: 'c', key: 'testimonials', visible: false },
  ]
  const json = {
    ...mockLandingDataFull,
    headline: EDITED_HEADLINE,
    language: 'fr',
    _template_slug: 'etec-pulse',
    _editor_state: { sectionOrder: order, visualSettings: {}, globalStyles: {} },
  }
  const page = { html_content: OLD_HTML, json_content: json }
  const out = renderStoredPage(page)

  it('re-rend avec le moteur actuel au lieu du HTML figé', () => {
    expect(storedPageMode(page)).toBe('rerender')
    expect(out).not.toContain('trans(lang')
    expect(out).not.toContain('unsplash')
    expect(out).toBe(upgradeLegacyHtml(renderTemplate('etec-pulse', json, { sectionOrder: order, visualSettings: {}, globalStyles: {} }), {
      lang: 'fr', images: json.images, price: json.price, originalPrice: json.original_price,
    }))
  })

  it('garde les textes modifiés et l’ordre choisi dans l’éditeur', () => {
    expect(out).toContain(EDITED_HEADLINE)
    expect(out.indexOf(mockLandingDataFull.guarantee!.title)).toBeLessThan(out.indexOf(mockLandingDataFull.story!.problem))
  })

  it('footer de page en dernier', () => {
    const lastFooter = out.lastIndexOf('<footer')
    expect(out.slice(lastFooter)).not.toMatch(/<section\b/)
  })

  it('est idempotente', () => {
    expect(upgradeLegacyHtml(out, { lang: 'fr', images: json.images, price: json.price })).toBe(out)
  })

  it('page jamais éditée (sans _editor_state) : même rendu que la génération', () => {
    const fresh = { ...mockLandingDataFull, _template_slug: 'etec-blue' }
    const generated = renderTemplate('etec-blue', fresh)
    const served = renderStoredPage({ html_content: generated, json_content: fresh })
    // Page récente : seul le CSS anti-débordement s'ajoute.
    expect(served.replace(/<style data-kvt-compat>[^<]*<\/style>/, '')).toBe(generated)
  })

  it('reprend l’accent adaptatif d’etec-solo', () => {
    const solo = { ...mockLandingDataFull, _template_slug: 'etec-solo', _solo_accent: '#ff0055' }
    expect(renderStoredPage({ html_content: '', json_content: solo }).toLowerCase()).toContain('#ff0055')
  })
})

describe('renderStoredPage — HTML conservé (mise à niveau seule)', () => {
  it('page retouchée dans GrapesJS : les retouches sont gardées', () => {
    const grapes = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>.a{}</style></head><body><h1>Retouche GrapesJS</h1><p>trans(lang, 'hero.securePayment')</p></body></html>`
    const page = { html_content: grapes, json_content: { ...mockLandingDataFull, _template_slug: 'etec-blue' } }
    expect(isGrapesHtml(grapes)).toBe(true)
    expect(storedPageMode(page)).toBe('upgrade')
    const out = renderStoredPage(page)
    expect(out).toContain('<h1>Retouche GrapesJS</h1>')
    expect(out).not.toContain('trans(lang')
  })

  it('moteur V3, gabarit inconnu ou json absent : HTML stocké mis à niveau', () => {
    for (const json_content of [
      { ...mockLandingDataFull, _template_slug: 'apple-clean', _engine: 'v3' },
      { ...mockLandingDataFull, _template_slug: 'gaming-zone' },
      null,
    ]) {
      const page = { html_content: OLD_HTML, json_content }
      expect(storedPageMode(page)).toBe('upgrade')
      const out = renderStoredPage(page)
      expect(out).not.toContain('trans(lang')
      expect(out.indexOf('<section>IA</section>')).toBeLessThan(out.indexOf('<footer>'))
    }
  })

  it('aucun gabarit ne produit la signature GrapesJS', () => {
    expect(isGrapesHtml(renderTemplate('etec-blue', mockLandingDataFull))).toBe(false)
  })
})

describe('renderStoredPage — sauvegarde de l’éditeur (sans HTML stocké)', () => {
  it('rend aussi un ancien alias de gabarit au lieu de renvoyer une page vide', () => {
    const json = { ...mockLandingDataFull, _template_slug: 'gaming-zone' }
    expect(renderStoredPage({ html_content: null, json_content: json })).toContain(mockLandingDataFull.headline)
  })
})

describe('pages récentes — la mise à niveau est neutre sur tous les gabarits', () => {
  it.each(TEMPLATES.map((tpl) => tpl.id))('%s', (id) => {
    const json = { ...mockLandingDataFull, language: 'fr' }
    const html = renderTemplate(id, json)
    const out = upgradeLegacyHtml(html, { lang: 'fr', images: json.images, price: json.price, originalPrice: json.original_price })
    expect(isGrapesHtml(html)).toBe(false)
    expect(out.replace(/<style data-kvt-compat>[^<]*<\/style>/, '')).toBe(html)
  })
})

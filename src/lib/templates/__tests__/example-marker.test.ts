import { describe, it, expect } from 'vitest'
import { renderTemplate } from '../index'
import type { LandingPageData } from '@/types'
import {
  EXAMPLE_ATTR, EXAMPLE_BADGE_LABEL, exampleAttr, withExampleBadges,
} from '../example-marker'

// Avis, compteurs, comptes à rebours et prix barrés par défaut restent sur la
// page (décision founder) : l'éditeur les signale « Exemple — à remplacer »,
// la page publiée/exportée n'affiche aucun badge.

const MARKED_TEMPLATES = [
  'etec-pulse', 'etec-gadget', 'etec-casa', 'etec-pet',
  'etec-prime', 'etec-beauty', 'etec-blusho', 'etec-velvety',
]

const data: LandingPageData = {
  headline: 'Un lait corps fluide',
  subtitle: 'Pénètre vite',
  benefits: ['Doux'],
  faq: [],
  cta: 'Acheter',
  urgency: '',
  product_name: 'Respire Lait Fluide Corps',
  price: '20.90',
  images: [],
  language: 'fr',
}

describe('exampleAttr / withExampleBadges', () => {
  it('attribut seulement pour un bloc par défaut', () => {
    expect(exampleAttr(true)).toBe(` ${EXAMPLE_ATTR}`)
    expect(exampleAttr(false)).toBe('')
  })
  it('injecte la feuille de style des badges une seule fois, dans <head>', () => {
    const once = withExampleBadges('<html><head></head><body></body></html>')
    expect(once).toContain(EXAMPLE_BADGE_LABEL)
    expect(once.indexOf('kvt-example-badges')).toBeLessThan(once.indexOf('</head>'))
    expect(withExampleBadges(once)).toBe(once)
  })
  it('badge hors du flux (QA 05/12 : grille du compte à rebours décalée, prix chevauchés)', () => {
    const css = withExampleBadges('<html><head></head><body></body></html>')
    const before = css.match(/::before\{[^}]*\}/)?.[0] ?? ''
    expect(before).toContain('position:absolute')
    expect(before).not.toContain('inline-block')
    // Les blocs statiques deviennent le repère du badge, sans toucher aux autres.
    expect(css).toMatch(/position==='static'\)el\.style\.position='relative'/)
  })
})

describe('templates — blocs d’exemple marqués, aucun badge à l’export', () => {
  for (const id of MARKED_TEMPLATES) {
    it(`${id} : blocs marqués, export sans badge visible`, () => {
      const exported = renderTemplate(id, data)
      expect(exported, `${id}: aucun bloc d'exemple marqué`).toContain(EXAMPLE_ATTR)
      expect(exported).not.toContain(EXAMPLE_BADGE_LABEL)
      expect(exported).not.toContain('kvt-example-badges')
      // Même en mode édition, le rendu du template n'embarque pas le badge :
      // seul l'aperçu de l'éditeur l'injecte.
      expect(renderTemplate(id, data, { editMode: true })).not.toContain(EXAMPLE_BADGE_LABEL)
      expect(withExampleBadges(exported)).toContain(EXAMPLE_BADGE_LABEL)
    })
  }

  it('prix barré réel : pas marqué comme exemple', () => {
    const real = renderTemplate('etec-pulse', { ...data, original_price: '29.90' })
    expect(real).not.toMatch(/fpls-price-orig" data-kvt-example/)
    const byDefault = renderTemplate('etec-pulse', data)
    expect(byDefault).toMatch(/fpls-price-orig" data-kvt-example="true"/)
  })

  it('urgence fournie : pas marquée comme exemple', () => {
    const html = renderTemplate('etec-gadget', { ...data, urgency: 'Livraison 48 h' })
    expect(html).toMatch(/class="hero-urgency">Livraison 48 h/)
  })
})

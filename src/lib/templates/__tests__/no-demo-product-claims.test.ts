import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import type { LandingPageData } from '@/types'

// Prod 05/12 : avec benefits: [] l'IA, etec-pulse affichait « Puce IA
// embarquée », « 72h d'autonomie », un comparatif charge/puce IA… pour un lait
// corps. Les caractéristiques de démo d'un autre produit ne doivent jamais
// apparaître quand les données produit sont vides : la section est masquée.
// (Les avis/compteurs/prix barrés de démo restent — décision founder : d'où
// l'absence de « Autonomie », présent dans un avis de démo de etec-pulse.)

const TECH_DEMO = [
  'Puce IA', 'autonomie', 'iOS', 'Android', 'Batterie', 'Battery',
  'USB-C', 'Qi 15W', 'Verre haute', 'IP67', 'IP68', 'Charging', 'Wi-Fi',
]

// etec-techcase : template « coque de téléphone » dont les onglets Description /
// Compatibilité sont rédigés en dur — hors périmètre de ce test, à traiter à part.
const KNOWN_THEMED = new Set(['etec-techcase'])

const lotion: LandingPageData = {
  headline: 'Un lait corps fluide',
  subtitle: 'Pénètre vite',
  benefits: [],
  features: [],
  faq: [],
  cta: '',
  urgency: '',
  product_name: 'Respire Lait Fluide Corps',
  price: '20.9',
  images: [],
  language: 'fr',
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
}

describe('templates — pas de caractéristiques de démo électronique quand les données sont vides', () => {
  for (const tpl of TEMPLATES.filter((t) => !KNOWN_THEMED.has(t.id))) {
    it(tpl.id, () => {
      const text = visibleText(renderTemplate(tpl.id, lotion))
      const hits = TECH_DEMO.filter((w) => text.includes(w))
      expect(hits, `${tpl.id}: démo électronique affichée`).toEqual([])
    })
  }
})

describe('etec-pulse — sections pilotées par les données', () => {
  it('affiche les vrais bénéfices et une seule section caractéristiques (IA)', () => {
    const html = renderTemplate('etec-pulse', {
      ...lotion,
      benefits: ['Hydrate sans coller'],
      features: [{ icon: '💧', title: 'Texture fluide', description: 'Absorbée rapidement' }],
    })
    const text = visibleText(html)
    expect(text).toContain('Hydrate sans coller')
    expect(text.split('Absorbée rapidement').length - 1).toBe(1)
  })

  it('remplace les avis de démo par les vrais avis quand il y en a', () => {
    const html = renderTemplate('etec-pulse', {
      ...lotion,
      testimonials: [{ name: 'Inès', rating: 5, text: 'Très agréable sur la peau.' }],
    })
    expect(html).toContain('Très agréable sur la peau.')
    expect(html).not.toContain('Mehdi B.')
  })

  it('garde les avis de démo du template sans avis fournis (décision founder)', () => {
    expect(renderTemplate('etec-pulse', lotion)).toContain('Mehdi B.')
  })
})

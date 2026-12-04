import { describe, it, expect } from 'vitest'
import { renderCompetitorComparison } from '../sections'
import type { LandingPageData } from '@/types'

const base: LandingPageData = { headline: 'h', subtitle: '', benefits: [], faq: [], cta: '', urgency: '', product_name: 'p', language: 'fr' }
const table = (usValues: string[], themValues: string[]): LandingPageData => ({
  ...base,
  competitor_comparison: {
    criteria: ['Confort', 'Poids', 'Matière', 'Entretien'],
    us: { name: 'Nous', values: usValues },
    them: [{ name: 'Modèle classique', values: themValues }],
  },
})

describe('renderCompetitorComparison — lignes incomplètes (QA 2026-12-05)', () => {
  it('masque les lignes avec une cellule vide', () => {
    const html = renderCompetitorComparison(table(['Oui', 'Léger', 'Laine', 'Machine'], ['Non', '', 'Synthétique', 'Main']))
    expect(html).not.toContain('>Poids<')
    expect(html).toContain('Matière')
    expect((html.match(/<tr/g) ?? []).length).toBe(1 + 3)
  })
  it('masque le tableau s\'il reste moins de 3 lignes complètes', () => {
    expect(renderCompetitorComparison(table(['Oui', '', 'Laine', ''], ['Non', 'Lourd', '', 'Main']))).toBe('')
  })
})

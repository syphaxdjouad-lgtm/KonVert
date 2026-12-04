import { describe, it, expect } from 'vitest'
import { templateEtecBlue } from '../etec-blue'
import type { LandingPageData } from '@/types'

// Template de la page d'essai gratuite (/api/generate/public → /preview).
const base: LandingPageData = {
  headline: 'Dominez chaque descente',
  subtitle: 'La planche polyvalente pour tous les niveaux.',
  benefits: ['Flex medium pour tous les niveaux'],
  faq: [],
  cta: '',
  urgency: '',
  product_name: 'The Hydrogen Snowboard',
  price: '610',
  original_price: '659.95',
  images: ['https://cdn.shopify.com/s/files/board.jpg'],
  language: 'fr',
}

const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('templateEtecBlue — affichage sans invention', () => {
  const html = plain(templateEtecBlue(base))

  it('formate les prix en fr-FR et arrondit l\'économie', () => {
    expect(html).toContain('610,00 €')
    expect(html).toContain('659,95 €')
    expect(html).toContain('Vous économisez 49,95 €')
    expect(html).not.toMatch(/49\.95000/)
    expect(html).not.toContain('659.95€')
  })

  it('n\'affiche ni bandeau d\'urgence par défaut ni promesse livraison/garantie codée en dur', () => {
    for (const s of ['Offre limitée', 'Stock en cours', 'Livraison offerte', 'Retour 30', 'toute l\'Europe', '12 mois', '24–48h']) {
      expect(html).not.toContain(s)
    }
  })

  it('ne rend aucune carte vide « — » ni texte de remplissage', () => {
    expect(html).not.toMatch(/>—</)
    expect(html).not.toContain('Ésthétique')
    expect(html).not.toContain('en chiffres')
  })

  it('masque la section specs quand il n\'y a aucun bénéfice', () => {
    const empty = templateEtecBlue({ ...base, benefits: [] })
    expect(empty).not.toContain('SPECS SECTION')
  })
})

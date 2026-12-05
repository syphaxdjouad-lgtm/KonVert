import { describe, it, expect } from 'vitest'
import { enforceSourceFacts, hasUnsupportedClaim, buildSourceFacts } from './fact-guard'
import { buildSystemPrompt } from './generate'
import type { LandingPageData, ScrapedProduct } from '@/types'

// Cas QA prod 2026-12-04 : snowboard de démo Shopify, aucune note, aucune
// garantie, aucune info livraison dans la source.
const snowboard: ScrapedProduct = {
  title: 'The Hydrogen Snowboard',
  description: 'A versatile all-mountain board with a medium flex for riders of every level.',
  images: ['https://cdn.shopify.com/s/files/board.jpg'],
  price: '610',
  original_price: '659.95',
  variants: [{ name: 'Size', values: ['154cm', '158cm'] }],
  rating: null,
  reviews_count: null,
  source_url: 'https://hydrogen-preview.myshopify.com/products/the-hydrogen',
}

const inventedOutput: LandingPageData = {
  headline: 'Dominez chaque descente',
  subtitle: 'La planche polyvalente pour tous les niveaux. Testée par 97 % des riders.',
  benefits: ['Flex medium pour tous les niveaux', 'Livraison rapide en 48 h', 'Technologie HydroFlex™ exclusive'],
  faq: [
    { question: 'Quels sont les délais de livraison ?', answer: 'Livraison dans toute l\'Europe sous 48 h.' },
    { question: 'Pour quel niveau ?', answer: 'Elle convient à tous les niveaux grâce à son flex medium.' },
  ],
  cta: 'Je veux ma planche',
  urgency: 'Offre de lancement : -49,95€ aujourd\'hui seulement',
  product_name: 'The Hydrogen Snowboard',
  price: '610',
  original_price: '659.95',
  hero_badges: ['Garantie 3 ans', 'Livraison offerte', 'All-mountain'],
  social_proof: { customers: '2 347 riders satisfaits', rating: '4,8/5 (plus de 500 avis vérifiés)', sold: '1 230 planches vendues ce mois-ci' },
  testimonials: [{ name: 'Lucas M.', rating: 5, text: 'Incroyable sur la poudreuse.' }],
  guarantee: { title: 'Garantie fabricant', description: 'Garantie fabricant 12 mois.', duration: '3 ans' },
  unique_mechanism: { name: 'HydroFlex™', description: 'Une technologie exclusive.', proof: 'Testée par 97 % des riders' },
  founder_note: { name: 'Julien Morel', role: 'Fondateur', message: 'J\'ai créé cette planche…' },
  bonuses: [{ title: 'Guide offert', description: 'PDF', value: '29€' }],
  value_stack: { items: [], total: '700€', you_pay: '610€', savings: '90€' },
  stock_signal: { type: 'limited_stock', message: 'Plus que 3 en stock', cta_intensifier: 'Vite' },
  risk_reversal: [
    { icon: '🚚', title: 'Livraison rapide', description: 'Expédiée sous 24h' },
    { icon: '💬', title: 'Support humain', description: 'Une vraie équipe vous répond' },
  ],
}

describe('enforceSourceFacts — source sans avis ni garantie ni livraison', () => {
  const out = enforceSourceFacts(inventedOutput, snowboard)

  it('retire la preuve sociale inventée (clients, note, ventes)', () => {
    expect(out.social_proof).toBeUndefined()
  })

  it('retire les témoignages, la note du fondateur, les bonus et le value stack', () => {
    expect(out.testimonials).toBeUndefined()
    expect(out.founder_note).toBeUndefined()
    expect(out.bonuses).toBeUndefined()
    expect(out.value_stack).toBeUndefined()
  })

  it('retire la garantie quand la source n\'en parle pas', () => {
    expect(out.guarantee).toBeUndefined()
    expect(out.hero_badges).toEqual(['All-mountain'])
  })

  it('retire la technologie nommée / marque déposée inventée', () => {
    expect(out.unique_mechanism).toBeUndefined()
    expect(out.benefits).toEqual(['Flex medium pour tous les niveaux'])
  })

  it('retire livraison/délai inventés partout (bénéfices, FAQ, réassurance)', () => {
    expect(out.faq.map(f => f.question)).toEqual(['Pour quel niveau ?'])
    expect(out.risk_reversal?.map(r => r.title)).toEqual(['Support humain'])
  })

  it('supprime la fausse urgence et le signal de stock', () => {
    expect(out.urgency).toBe('')
    expect(out.stock_signal).toBeNull()
  })

  it('retire seulement la phrase chiffrée inventée, garde le reste', () => {
    expect(out.subtitle).toBe('La planche polyvalente pour tous les niveaux.')
    expect(out.headline).toBe('Dominez chaque descente')
  })

  it('aucune chaîne de sortie ne contient les inventions du constat QA', () => {
    const dump = JSON.stringify(out)
    for (const s of ['2 347', '4,8', '500 avis', '1 230', '97 %', 'HydroFlex', '3 ans', '12 mois', 'Europe', '48 h', 'aujourd']) {
      expect(dump).not.toContain(s)
    }
  })
})

describe('enforceSourceFacts — données réellement présentes dans la source', () => {
  const sourced: ScrapedProduct = {
    ...snowboard,
    description: 'Board with HydroFlex™ core. 2-year warranty. Free shipping in France.',
    rating: 4.6,
    reviews_count: 132,
  }

  it('garde une note réelle, reformatée depuis la source (pas le texte LLM)', () => {
    const out = enforceSourceFacts(inventedOutput, sourced)
    expect(out.social_proof?.rating).toBe('4,6/5 (132)')
    expect(out.social_proof?.customers).toBe('')
    expect(out.social_proof?.sold).toBe('')
  })

  it('garde une garantie mentionnée par la source si les chiffres concordent', () => {
    const out = enforceSourceFacts(
      { ...inventedOutput, guarantee: { title: 'Garantie', description: 'Garantie 2 ans.', duration: '2 ans' } },
      sourced,
    )
    expect(out.guarantee?.duration).toBe('2 ans')
  })

  it('refuse une durée de garantie différente de la source', () => {
    const out = enforceSourceFacts(inventedOutput, sourced)
    expect(out.guarantee).toBeUndefined()
  })

  it('garde une technologie nommée présente dans la source', () => {
    const out = enforceSourceFacts(
      { ...inventedOutput, unique_mechanism: { name: 'HydroFlex™', description: 'Noyau souple.', proof: '' } },
      sourced,
    )
    expect(out.unique_mechanism?.name).toBe('HydroFlex™')
  })
})

describe('hasUnsupportedClaim', () => {
  const src = buildSourceFacts(snowboard)
  it('accepte les prix de la source, quel que soit le format', () => {
    expect(hasUnsupportedClaim('Seulement 610,00 € au lieu de 659,95 €', src)).toBe(false)
  })
  it('accepte le nombre de variantes (2 tailles)', () => {
    expect(hasUnsupportedClaim('Disponible en 2 tailles', src)).toBe(false)
  })
  it('rejette un chiffre absent de la source', () => {
    expect(hasUnsupportedClaim('Plus de 10 000 clients', src)).toBe(true)
  })
})

describe('enforceSourceFacts — affirmations d\'absence de variantes (QA 2026-12-05)', () => {
  const withVariants: ScrapedProduct = {
    ...snowboard,
    variants: [{ name: 'Material', values: ['Carbon-fiber', 'Wood'] }],
  }
  const out = enforceSourceFacts({
    ...inventedOutput,
    faq: [
      { question: 'Existe-t-il plusieurs versions ?', answer: 'Aucune variante n\'est proposée, c\'est une version unique.' },
      { question: 'Pour quel niveau ?', answer: 'Tous niveaux grâce au flex medium.' },
    ],
    benefits: ['Taille unique adaptée à tous', 'Flex medium pour tous les niveaux', 'Toujours en stock'],
  }, withVariants)

  it('retire « aucune variante / version unique / taille unique / en stock » non sourcés', () => {
    expect(out.faq.map(f => f.question)).toEqual(['Pour quel niveau ?'])
    expect(out.benefits).toEqual(['Flex medium pour tous les niveaux'])
  })

  it('garde « taille unique » quand la source le dit', () => {
    const oneSize = { ...snowboard, description: 'Bonnet en laine, taille unique.' }
    const r = enforceSourceFacts({ ...inventedOutput, benefits: ['Taille unique adaptée à tous'] }, oneSize)
    expect(r.benefits).toEqual(['Taille unique adaptée à tous'])
  })
})

describe('promesses non chiffrées et matières (06/12)', () => {
  const ring: ScrapedProduct = {
    title: 'Bague fine ajustable',
    description: 'Bague fine ajustable, finition polie. Livraison suivie.',
    images: [],
    price: '29',
    original_price: null,
    variants: [],
    rating: null,
    reviews_count: null,
    source_url: 'https://example.com/bague',
  }
  const src = buildSourceFacts(ring)

  it.each([
    'Livraison offerte',
    'Satisfait ou remboursé',
    'Retours gratuits',
    'Sans condition',
    'Testé & approuvé',
    'Qualité premium garantie',
    'Or 18 carats',
    'Bague plaquée or',
    'Argent 925',
    'Cuir véritable',
  ])('rejette « %s » absent de la source', (text) => {
    expect(hasUnsupportedClaim(text, src)).toBe(true)
  })

  it.each(['Une finition polie, élégante au quotidien', 'Ajustable, or tout simplement facile à porter'])(
    'garde « %s »',
    (text) => expect(hasUnsupportedClaim(text, src)).toBe(false),
  )

  it('autorise la matière et la promesse présentes dans la source', () => {
    const gold = buildSourceFacts({ ...ring, description: 'Bague en or 18 carats. Livraison offerte.' })
    expect(hasUnsupportedClaim('Or 18 carats', gold)).toBe(false)
    expect(hasUnsupportedClaim('Livraison offerte', gold)).toBe(false)
    expect(hasUnsupportedClaim('Argent 925', gold)).toBe(true)
    expect(hasUnsupportedClaim('Satisfait ou remboursé', gold)).toBe(true)
  })

  it('le prompt système interdit ces promesses sans source', () => {
    expect(buildSystemPrompt('fr')).toMatch(/satisfait ou remboursé, livraison ou retours gratuits/)
  })
})

describe('affirmations produit — certification, label, récompense, environnement, santé (06/12)', () => {
  const lotion: ScrapedProduct = {
    title: 'Respire Lait Fluide Corps',
    description: 'Lait corps fluide à l\'aloe vera, pénètre rapidement, parfum frais.',
    images: [],
    price: '20.9',
    original_price: null,
    variants: [],
    rating: null,
    reviews_count: null,
    source_url: 'https://example.com/lait',
  }
  const src = buildSourceFacts(lotion)

  it.each([
    'Meilleur Produit Pharma de l\'année',
    'Certifié bio et contrôlé en laboratoire.',
    'Neutre en carbone',
    'Dermatologiquement testé',
    'Hypoallergénique et vegan',
    'Cliniquement prouvé',
    'Emballage recyclable',
  ])('rejette « %s » absent de la source', (text) => {
    expect(hasUnsupportedClaim(text, src)).toBe(true)
  })

  it.each([
    'Pénètre rapidement sans coller',
    'Un parfum frais pour un meilleur moment à soi',
    'Une texture fluide et légère',
    'Design élégant et durable',
  ])('garde le texte ordinaire « %s »', (text) => {
    expect(hasUnsupportedClaim(text, src)).toBe(false)
  })

  it('autorise une affirmation présente dans la source, pas une autre', () => {
    const bio = buildSourceFacts({ ...lotion, description: 'Lait corps certifié bio par Ecocert, testé dermatologiquement.' })
    expect(hasUnsupportedClaim('Certifié bio', bio)).toBe(false)
    expect(hasUnsupportedClaim('Testé dermatologiquement', bio)).toBe(false)
    expect(hasUnsupportedClaim('Vegan et cruelty-free', bio)).toBe(true)
    expect(hasUnsupportedClaim('Neutre en carbone', bio)).toBe(true)
  })

  it('le prompt système interdit ces affirmations sans source', () => {
    const prompt = buildSystemPrompt('fr')
    expect(prompt).toMatch(/n'affirme une certification ou un label/)
    expect(prompt).toMatch(/neutre en carbone/)
    expect(prompt).toMatch(/QUE si elle figure telle quelle dans les DONNÉES PRODUIT/)
  })

  it('enforceSourceFacts retire badges, bénéfices et phrases porteuses', () => {
    const out = enforceSourceFacts({
      headline: 'Le lait corps élu Meilleur Produit Pharma 2027',
      subtitle: 'Pénètre rapidement. Neutre en carbone.',
      benefits: ['Pénètre rapidement', 'Certifié bio', '98 % des utilisatrices conquises'],
      hero_badges: ['Hypoallergénique', 'Aloe vera'],
      faq: [],
      cta: 'Je l\'essaie',
      urgency: '',
      product_name: 'Respire Lait Fluide Corps',
      price: '20.9',
      images: [],
    }, lotion)
    expect(out.headline).toBe('Respire Lait Fluide Corps')
    expect(out.subtitle).toBe('Pénètre rapidement.')
    expect(out.benefits).toEqual(['Pénètre rapidement'])
    expect(out.hero_badges).toEqual(['Aloe vera'])
  })
})

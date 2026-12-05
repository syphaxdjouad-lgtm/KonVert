import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import type { LandingPageData } from '@/types'
import type { V3PageData } from '@/types/v3'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { findProductClaims } from '@/lib/claims/detect-claims'

// Prod 06/12 : « Neutre en carbone » (écouteurs), « Meilleur Produit Pharma
// 2027 » (lait corps), « certifié bio et contrôlé en laboratoire » (etec-sage).
// Un template ne doit affirmer aucune certification, récompense, allégation
// environnementale ou santé qu'il ne connaît pas. Les avis, notes, compteurs,
// stock limité, comptes à rebours et prix barrés d'exemple restent (founder).

const empty: LandingPageData = {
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
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/?(?:strong|b|em|i|span|a|br)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
}

const claims = (text: string) => findProductClaims(text).map((h) => `${h.kind}: « ${h.match} »`)

describe('détecteur — affirmations produit', () => {
  it.each([
    'Neutre en carbone', 'Meilleur Produit Pharma 2027', 'Certifié bio et contrôlé en laboratoire',
    'Certifié ECOCERT', 'Dermatologiquement testé', 'Hypoallergénique', '100% vegan', 'Cruelty-free',
    'Élu produit de l\'année', 'Cliniquement prouvé', '98 % des utilisatrices satisfaites', 'Emballage 100 % recyclable',
    'Éco-responsable', 'Approuvé FDA', 'Carbon neutral shipping', 'Award-winning formula',
    // Promesses non chiffrées et matières (06/12)
    'Satisfait ou remboursé, sans condition', 'Money-back guarantee', 'Free shipping on all orders',
    'Livraison offerte', 'Livraison gratuite', 'Retours gratuits', 'Free returns', 'Retours acceptés',
    'No questions asked', 'Testé & Approuvé', 'Qualité premium garantie', 'Satisfaction garantie',
    'Écrin cadeau offert', 'Vet Approved', 'Or 18 carats', 'Bague en or', 'Plaqué or', '18K gold plated',
    'Argent 925', 'Sterling silver', 'Cuir véritable', 'Genuine leather', '100 % cachemire', 'Pierres précieuses',
    'LIVRAISON ET RETOURS GRATUITS', 'Pas convaincu ? On vous rembourse.', '100% Naturel', 'All-natural formula',
  ])('détecte « %s »', (text) => expect(claims(text).length).toBeGreaterThan(0))

  it.each([
    'Un meilleur sommeil chaque soir', 'Texture fluide, pénètre vite', 'Biographie de la marque',
    'Livraison suivie', 'Garantie fabricant', 'Le prix le plus juste', 'Design élégant et durable',
    '4,8/5 — 2 400 avis', 'Plus de 10 000 clients', 'Doux pour la peau', 'Nature et simplicité',
    // « or » conjonction, libellés neutres de remplacement
    'Or bien choisissez le format', 'Choose silver or rose gold', 'Pay in full or 3 payments', 'Couleur : doré',
    'Conditions de livraison et de retour au paiement', 'Garantie légale de conformité', 'Paiement sécurisé',
    'Frais de livraison au paiement', 'Return terms at checkout', 'Idée cadeau', 'Similicuir doux',
    'Quel est le délai de livraison ?', 'Comment obtenir un remboursement ?', 'Inspiré de la nature',
  ])('ignore « %s »', (text) => expect(claims(text)).toEqual([]))
})

describe('libellés i18n — aucune affirmation produit', () => {
  for (const [key, dict] of Object.entries(UI_LABELS)) {
    for (const [lang, label] of Object.entries(dict)) {
      if (typeof label !== 'string') continue
      const hits = claims(label)
      if (hits.length) it(`${key} (${lang})`, () => expect(hits, `${key}/${lang}: ${label}`).toEqual([]))
    }
  }
  it('libellés « bio » et « neutre en carbone » retirés', () => {
    expect(UI_LABELS['trust.organicShort']).toBeUndefined()
    expect(UI_LABELS['natural.rr_carbon']).toBeUndefined()
    expect(UI_LABELS['trust.certifiedShort']?.fr).toBe('Sélection soignée')
  })
})

describe('sections-v3 — contenu vide', () => {
  const v3: V3PageData = {
    styleId: 'soft', tone: 'auto',
    product: { title: 'Lait corps', description: '' },
    images: ['a.jpg'],
    copy: {},
  }
  for (const lang of ['fr', 'en'] as const) {
    it(`aucune affirmation produit inventée (${lang})`, () => {
      const html = renderPageV3('soft', { ...v3, language: lang }, [...DEFAULT_SECTION_ORDER_V3])
      expect(claims(visibleText(html))).toEqual([])
    })
  }
})

// Avis d'exemple (marqués « Exemple — à remplacer » dans l'éditeur) : ils
// restent sur la page, décision founder 06/12. Toute autre ligne doit passer.
const DEMO_REVIEW_FRAGMENTS = [
  'all recycled kraft',                 // etec-casa
  'Le coton bio se sent vraiment',      // etec-outfit
  'clinically meaningful',              // etec-prime
  'Enfin un produit bio',               // etec-sage
  'pour du 100% bio',                   // etec-sage
  'All organic, all effective',         // etec-velvety
  'love that it\'s all natural',        // etec-pet
]

function withoutDemoReviews(text: string): string {
  return text
    .split('\n')
    .filter((line) => !DEMO_REVIEW_FRAGMENTS.some((f) => line.includes(f)))
    .join('\n')
}

describe('templates — aucune affirmation produit inventée', () => {
  for (const lang of ['fr', 'en'] as const) {
    for (const tpl of TEMPLATES) {
      it(`${tpl.id} (${lang})`, () => {
        const text = withoutDemoReviews(visibleText(renderTemplate(tpl.id, { ...empty, language: lang })))
        expect(claims(text), `${tpl.id}/${lang}`).toEqual([])
      })
    }
  }
})

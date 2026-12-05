import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import type { LandingPageData } from '@/types'
import type { V3PageData } from '@/types/v3'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { findPolicyPromises } from '@/lib/claims/detect-claims'

// Prod 06/12 : etec-luxe affichait « Complimentary shipping on orders above
// 150€ » et etec-velvety une FAQ d'exemple « certifié ECOCERT » quand l'IA ne
// fournissait pas de FAQ. Un template ne doit jamais inventer une condition de
// vente chiffrée (seuil de livraison offerte, délai de retour/remboursement,
// délai de livraison) ni des questions/réponses sur un produit qu'il ne
// connaît pas. Les avis, compteurs et prix d'exemple restent (décision founder).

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
    // Balises de mise en forme dans une phrase : « remboursé <strong>sous 30 jours</strong> »
    .replace(/<\/?(?:strong|b|em|i|span|a|br)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
}

const findPolicies = findPolicyPromises

describe('détecteur — exemples connus', () => {
  it.each([
    'Livraison 2–4 jours ouvrés', 'Expédition sous 24h', 'Express 48h', 'Ships in 24h',
    'Dispatched within 24-48h.', 'Garantie 2 ans', '5-year warranty', 'Lifetime warranty',
    '2 ans\nGarantie', '12 mois de garantie', 'Garantie à vie', 'Garantie\n12 mois constructeur',
    '24h\nLivraison express', 'Gratuit dès 40€', 'Commandez avant 14h, expédié aujourd\'hui', 'Réponse sous 24 h', 'We reply within 24 hours', 'Garantie\n2 ans\n6 mois\n1 an',
  ])('détecte « %s »', (text) => {
    expect(findPolicies(text).length).toBeGreaterThan(0)
  })
  it.each(['Livraison suivie', 'Garantie fabricant', 'Il y a 2 jours', 'Livraison rapide', '4,8/5 — 2 400 avis', 'Support client disponible', 'Quel est le délai de livraison ?'])(
    'ignore « %s »',
    (text) => expect(findPolicies(text)).toEqual([]),
  )
})

describe('libellés i18n — aucune condition chiffrée inventée', () => {
  // Les gabarits passent un nombre en dur via {n} (« Retour {n}j », « Dès {n}€ »).
  for (const [key, dict] of Object.entries(UI_LABELS)) {
    for (const [lang, label] of Object.entries(dict)) {
      if (!/[a-z]/i.test(lang) || typeof label !== 'string') continue
      const text = label.replace(/\{n\}/g, '30')
      const hits = findPolicies(text)
      if (hits.length) it(`${key} (${lang})`, () => expect(hits, `${key}/${lang}: ${label}`).toEqual([]))
    }
  }
  it('trust.fromAmount / trust.returnDays* sans chiffre une fois rendus', () => {
    for (const key of ['trust.fromAmount', 'trust.returnDays', 'trust.returnDaysBare', 'trust.returnDaysShort', 'trust.expressHours']) {
      for (const label of Object.values(UI_LABELS[key] ?? {})) {
        expect(String(label), key).not.toMatch(/\{n\}|\d/)
      }
    }
  })
})

describe('sections-v3 — contenu vide', () => {
  const v3: V3PageData = {
    styleId: 'soft', tone: 'auto',
    product: { title: 'Lait corps', description: '' },
    images: ['a.jpg'],
    copy: {},
  }
  const ALL = [...DEFAULT_SECTION_ORDER_V3]
  for (const lang of ['fr', 'en'] as const) {
    it(`aucune condition chiffrée inventée (${lang})`, () => {
      const html = renderPageV3('soft', { ...v3, language: lang }, ALL)
      expect(findPolicies(visibleText(html))).toEqual([])
    })
    it(`pas de FAQ d'exemple sans FAQ (${lang})`, () => {
      const html = renderPageV3('soft', { ...v3, language: lang }, ALL)
      expect(html).not.toMatch(/kvt-faq-details/)
    })
  }
  it('FAQ réelle affichée', () => {
    const html = renderPageV3('soft', { ...v3, copy: { faq: [{ q: 'Vraie question ?', a: 'Vraie réponse.' }] } }, ['faq'])
    expect(html).toContain('Vraie question ?')
  })
})

describe('templates — aucune condition de livraison/retour chiffrée inventée', () => {
  for (const lang of ['fr', 'en'] as const) {
    for (const tpl of TEMPLATES) {
      it(`${tpl.id} (${lang})`, () => {
        const text = visibleText(renderTemplate(tpl.id, { ...empty, language: lang }))
        expect(findPolicies(text), `${tpl.id}/${lang}`).toEqual([])
      })
    }
  }

  it('etec-luxe : plus de « Complimentary shipping on orders above 150€ »', () => {
    expect(renderTemplate('etec-luxe', empty)).not.toMatch(/150\s*€/)
  })
})

function questionLines(html: string): Set<string> {
  return new Set(
    visibleText(html)
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 12 && /\?$/.test(s)),
  )
}

describe('templates — pas de FAQ d\'exemple quand la FAQ est vide', () => {
  const realFaq = [{ question: 'Question réelle du produit ?', answer: 'Réponse réelle.' }]

  for (const lang of ['fr', 'en'] as const) {
    for (const tpl of TEMPLATES) {
      it(`${tpl.id} (${lang})`, () => {
        // Une question visible avec faq: [] mais absente quand une vraie FAQ
        // est fournie = question d'exemple du template.
        const withEmpty = questionLines(renderTemplate(tpl.id, { ...empty, language: lang }))
        const withReal = questionLines(renderTemplate(tpl.id, { ...empty, faq: realFaq, language: lang }))
        const example = [...withEmpty].filter((q) => !withReal.has(q))
        expect(example, `${tpl.id}/${lang}: FAQ d'exemple`).toEqual([])
      })
    }
  }

  // Templates qui avaient une FAQ d'exemple : la vraie FAQ s'affiche bien,
  // et la section disparaît entièrement sans FAQ.
  for (const id of ['etec-velvety', 'etec-prime', 'etec-casa', 'etec-pet', 'etec-nordic']) {
    it(`${id} : vraie FAQ affichée, section absente sans FAQ`, () => {
      const html = renderTemplate(id, { ...empty, faq: realFaq })
      expect(html).toContain('Question réelle du produit ?')
      expect(html).toContain('Réponse réelle.')
      const withoutFaq = renderTemplate(id, empty)
      expect(withoutFaq).not.toContain('Réponse réelle.')
      expect(withoutFaq).not.toMatch(/class="faq-section"|faqV3|Frequently asked|Common questions/)
    })
  }

  it('etec-velvety : plus de FAQ « ECOCERT » sans FAQ fournie', () => {
    expect(renderTemplate('etec-velvety', empty)).not.toContain('ECOCERT')
  })
})

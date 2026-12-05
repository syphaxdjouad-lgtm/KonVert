import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import type { LandingPageData } from '@/types'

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

const SHIP = '(?:shipping|livraison|delivery|envío|envio|versand|spedizione|verzending|frete)'
const RET = '(?:returns?|retours?|devoluci[oó]n|devoluç[aã]o|rückgabe|reso|retour|rembours\\w*|refund\\w*|money-back|satisfait|guarantee|garantie|garant[ií]a)'
const DAYS = '(?:days?|jours?|d[ií]as|tage[n]?|giorni|dagen)'

const INVENTED_POLICY: { label: string; re: RegExp }[] = [
  // « livraison offerte dès 50€ », « free shipping over $49 », « 150€ … shipping »
  { label: 'seuil de livraison', re: new RegExp(`${SHIP}[^.\\n]{0,40}(?:over|above|from|dès|des|à partir|a partir|desde|ab|da|vanaf)\\s*(?:de\\s*)?[€$£]?\\s*\\d`, 'i') },
  { label: 'seuil de livraison', re: new RegExp(`\\d+\\s*[€$£][^.\\n]{0,30}${SHIP}`, 'i') },
  // badge « Free Shipping » + sous-titre « Orders 60€+ » (deux blocs voisins)
  { label: 'seuil de livraison', re: new RegExp(`${SHIP}.{0,30}\\n?.{0,20}\\d+\\s*[€$£]\\s*\\+`, 'i') },
  // « 30-day returns », « Retour 30 jours », « remboursé sous 30 jours »
  { label: 'délai de retour', re: new RegExp(`\\d+[\\s-]?${DAYS}[^.\\n]{0,25}${RET}`, 'i') },
  { label: 'délai de retour', re: new RegExp(`${RET}[^.\\n]{0,30}\\b\\d+[\\s-]?${DAYS}`, 'i') },
  // carte de stats « 30j » + libellé « Garantie remboursement » (deux blocs voisins)
  { label: 'délai de retour', re: new RegExp(`(?:^|\\n)\\s*\\d+\\s?(?:j|d|${DAYS})\\s*\\n\\s*${RET}`, 'i') },
]

function findPolicies(text: string): string[] {
  const hits: string[] = []
  // Lignes non vides, testées seules et par paires voisines (badge + sous-titre).
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const chunks = [...lines, ...lines.slice(1).map((l, i) => `${lines[i]}\n${l}`)]
  for (const line of chunks) {
    for (const { label, re } of INVENTED_POLICY) {
      const m = line.match(re)
      if (m) hits.push(`${label}: « ${m[0].trim()} »`)
    }
  }
  return hits
}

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

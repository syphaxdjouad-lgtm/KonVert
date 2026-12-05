import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import type { LandingPageData } from '@/types'
import type { V3PageData } from '@/types/v3'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import { UI_LABELS } from '@/lib/i18n/ui-labels'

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
// Délais d'expédition/livraison : « Expédition sous 24h », « Express 48h »,
// « livré en 2–4 jours ouvrés », « Ships in 24h ».
const DISPATCH = `(?:${SHIP.slice(3, -1)}|exp[ée]di\\w*|ship(?:s|ped|ping)?|dispatch\\w*|envoi|express|exprés|expresso|livr[ée]e?s?|delivered|versandt?|consegna|entrega|levering)`
const DELAY = `\\d+\\s*(?:[-–à]|to|a|bis|tot)?\\s*\\d*\\s*(?:h\\b|hrs?\\b|heures?|hours?|std|horas?|ore|uur|u\\b|${DAYS}|business days|jours ouvrés)`
const WARRANTY = '(?:garantie|warranty|guarantee|garant[ií]a|garanzia|gegarandeerd|guaranteed)'
const DURATION = '(?:\\d+[\\s-]?(?:ans?|years?|yrs?|mois|months?|a[ñn]os?|anni|jahre?n?|jaar|meses)\\b|lifetime|[àa] vie|de por vida|a vida|lebenslang|a vita|levenslang)'

const INVENTED_POLICY: { label: string; re: RegExp }[] = [
  // « livraison offerte dès 50€ », « free shipping over $49 », « 150€ … shipping »
  { label: 'seuil de livraison', re: new RegExp(`${SHIP}[^.\\n]{0,40}(?:over|above|from|dès|des|à partir|a partir|desde|ab|da|vanaf)\\s*(?:de\\s*)?[€$£]?\\s*\\d`, 'i') },
  { label: 'seuil de livraison', re: new RegExp(`\\d+\\s*[€$£][^.\\n]{0,30}${SHIP}`, 'i') },
  // « Gratuit dès 40€ » (le mot livraison est dans le titre de l'onglet)
  { label: 'seuil de livraison', re: /(?:gratuit\w*|free|offert\w*|gratis)\s*(?:dès|des|from|over|above|à partir de|desde|ab|vanaf)\s*[€$£]?\s*\d/i },
  // badge « Free Shipping » + sous-titre « Orders 60€+ » (deux blocs voisins)
  { label: 'seuil de livraison', re: new RegExp(`${SHIP}.{0,30}\\n?.{0,20}\\d+\\s*[€$£]\\s*\\+`, 'i') },
  // « 30-day returns », « Retour 30 jours », « remboursé sous 30 jours »
  { label: 'délai de retour', re: new RegExp(`\\d+[\\s-]?${DAYS}[^.\\n]{0,25}${RET}`, 'i') },
  { label: 'délai de retour', re: new RegExp(`${RET}[^.\\n]{0,30}\\b\\d+[\\s-]?${DAYS}`, 'i') },
  // carte de stats « 30j » + libellé « Garantie remboursement » (deux blocs voisins)
  { label: 'délai de retour', re: new RegExp(`(?:^|\\n)\\s*\\d+\\s?(?:j|d|${DAYS})\\s*\\n\\s*${RET}`, 'i') },
  // « Expédition sous 24h », « Express 48h », « 24h shipping »
  { label: 'délai de livraison', re: new RegExp(`${DISPATCH}[^.\\n]{0,30}?${DELAY}`, 'i') },
  { label: 'délai de livraison', re: new RegExp(`${DELAY}[^.\\n]{0,20}${DISPATCH}`, 'i') },
  // « Garantie 2 ans », « 5-year warranty », « Lifetime warranty », « garanti à vie »
  { label: 'durée de garantie', re: new RegExp(`${WARRANTY}[^.\\n]{0,25}${DURATION}`, 'i') },
  { label: 'durée de garantie', re: new RegExp(`${DURATION}[^.\\n]{0,25}${WARRANTY}`, 'i') },
  // carte « 2 ans » + libellé « Garantie » (deux blocs voisins)
  { label: 'durée de garantie', re: new RegExp(`(?:^|\\n)\\s*${DURATION}\\s*\\n\\s*${WARRANTY}`, 'i') },
  // libellé « Garantie » + valeur « 12 mois constructeur », carte « 24h » + « Livraison express »
  { label: 'durée de garantie', re: new RegExp(`${WARRANTY}\\s*\\n\\s*${DURATION}`, 'i') },
  { label: 'délai de livraison', re: new RegExp(`(?:^|\\n)\\s*${DELAY}\\s*\\n\\s*${DISPATCH}`, 'i') },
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

describe('détecteur — exemples connus', () => {
  it.each([
    'Livraison 2–4 jours ouvrés', 'Expédition sous 24h', 'Express 48h', 'Ships in 24h',
    'Dispatched within 24-48h.', 'Garantie 2 ans', '5-year warranty', 'Lifetime warranty',
    '2 ans\nGarantie', '12 mois de garantie', 'Garantie à vie', 'Garantie\n12 mois constructeur',
    '24h\nLivraison express', 'Gratuit dès 40€', 'Commandez avant 14h, expédié aujourd\'hui',
  ])('détecte « %s »', (text) => {
    expect(findPolicies(text).length).toBeGreaterThan(0)
  })
  it.each(['Livraison suivie', 'Garantie fabricant', 'Il y a 2 jours', 'Livraison rapide', '4,8/5 — 2 400 avis'])(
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

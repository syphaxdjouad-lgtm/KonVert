import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import type { LandingPageData } from '@/types'
import { PRICE_MISSING_LABEL } from '@/lib/utils/price'

// Prod 05/12 : 89 € en haut de page, 199 € plus bas, « $ » sur une page FR,
// grilles « Pro / Light » à prix ×1.3… pour un produit à 20,90 €. Ces 8
// templates avaient un prix par défaut en dur : le prix affiché doit être le
// prix réel partout. Seul le prix barré par défaut du template est toléré
// (décision founder), et seulement s'il dépasse le prix réel.

const PRICED_TEMPLATES = [
  'etec-pulse', 'etec-gadget', 'etec-casa', 'etec-pet',
  'etec-prime', 'etec-beauty', 'etec-blusho', 'etec-velvety',
]

const base: LandingPageData = {
  headline: 'Un lait corps fluide',
  subtitle: 'Pénètre vite',
  benefits: ['Doux', 'Rapide', 'Frais', 'Léger'],
  faq: [],
  cta: 'Acheter',
  urgency: '',
  product_name: 'Respire Lait Fluide Corps',
  images: [],
  language: 'fr',
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/[  ]/g, ' ')
}

/** Tous les montants accompagnés d'une devise (€ ou $), en nombre. */
function amounts(text: string): number[] {
  const out: number[] = []
  const re = /(?:[€$]\s?(\d+(?:[.,]\d{1,2})?))|(?:(\d{1,3}(?:[ .]\d{3})*(?:[.,]\d{1,2})?)\s?€)/g
  for (const m of text.matchAll(re)) {
    const raw = (m[1] ?? m[2] ?? '').replace(/ /g, '')
    const n = Number(raw.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'))
    if (!Number.isNaN(n)) out.push(n)
  }
  return out
}

describe('templates à prix par défaut — prix réel partout', () => {
  for (const id of PRICED_TEMPLATES) {
    it(`${id} : seul 20,90 € (et un prix barré supérieur) apparaît, pas de $`, () => {
      const html = renderTemplate(id, { ...base, price: '20.90' })
      const text = visibleText(html)
      expect(text, `${id}: $ sur une page FR`).not.toMatch(/\$\s?\d/)
      expect(html, `${id}: $ injecté par script`).not.toMatch(/'\$'\s*\+/)
      const found = amounts(text)
      expect(found, `${id}: prix réel absent`).toContain(20.9)
      const others = found.filter((n) => n !== 20.9)
      // Tout autre montant ne peut être qu'un prix barré supérieur au prix réel.
      for (const n of others) expect(n, `${id}: prix inventé ${n}`).toBeGreaterThan(20.9)
      expect(new Set(others).size, `${id}: plusieurs prix barrés ${others}`).toBeLessThanOrEqual(1)
      expect(text).not.toContain(PRICE_MISSING_LABEL)
    })

    it(`${id} : sans prix → « ${PRICE_MISSING_LABEL} », aucun prix principal inventé`, () => {
      const html = renderTemplate(id, { ...base })
      const text = visibleText(html)
      expect(text).toContain(PRICE_MISSING_LABEL)
      // Au plus un montant : le prix barré par défaut.
      expect(new Set(amounts(text)).size, `${id}: ${amounts(text)}`).toBeLessThanOrEqual(1)
    })

    it(`${id} : prix barré ≤ prix réel → masqué, pas de remise`, () => {
      // urgency fournie : le bandeau d'urgence par défaut (« Save 30% · 247
      // units ») est un compteur d'exemple conservé (décision founder).
      const html = renderTemplate(id, { ...base, price: '500', urgency: 'Livraison rapide' })
      const found = amounts(visibleText(html))
      expect(found.filter((n) => n !== 500), `${id}: ${found}`).toEqual([])
      expect(visibleText(html)).not.toMatch(/-\s?\d+\s?%|Save \d+%|−\d+%/)
    })
  }
})

// QA prod 05/12 (etec-natural) : « 677.88€ » dans le hero et le bloc final,
// « 677,88 € » ailleurs. En FR, tout prix passe par resolveDisplayPrices.
describe('format de prix FR homogène sur les 43 templates', () => {
  for (const tpl of TEMPLATES) {
    it(`${tpl.id} : aucun prix au format « 123.45€ »`, () => {
      const html = renderTemplate(tpl.id, { ...base, price: '677.88', original_price: '684.88' })
      const text = visibleText(html)
      expect(text, `${tpl.id}: ${text.match(/\d+\.\d{1,2}\s?€/g)}`).not.toMatch(/\d+\.\d{1,2}\s?€/)
    })
  }
})

// QA 05/12 (etec-luxe) : grille « Edition Noir / Edition Or » à prix réel
// + 80 € et + 150 € sur une page à produit unique.
describe('etec-luxe — pas de variantes à prix inventés', () => {
  const images = ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg', 'https://cdn.example.com/c.jpg']

  it('seuls le prix réel et le prix barré fourni apparaissent', () => {
    const html = renderTemplate('etec-luxe', { ...base, images, price: '20.90', original_price: '29.90' })
    const found = amounts(visibleText(html))
    expect(found).toContain(20.9)
    // 150 = seuil « livraison offerte dès 150€ » du bandeau défilant (texte du
    // template, hors périmètre de ce test), pas un prix produit.
    expect(found.filter((n) => n !== 20.9 && n !== 29.9 && n !== 150), `${found}`).toEqual([])
    expect(html).not.toMatch(/Edition (Noir|Or)/)
  })

  it('galerie des vraies images, sans doublon ; absente avec une seule image', () => {
    const html = renderTemplate('etec-luxe', { ...base, images: [...images, images[0]!], price: '20.90' })
    for (const src of images) expect(html).toContain(`src="${src}" alt="Respire Lait Fluide Corps — `)
    expect(html).not.toContain('Respire Lait Fluide Corps — 4')
    const one = renderTemplate('etec-luxe', { ...base, images: [images[0]!], price: '20.90' })
    expect(one).not.toContain('Respire Lait Fluide Corps — 1')
  })
})

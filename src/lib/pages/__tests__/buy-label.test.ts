// Textes de boutons en français, anglais, espagnol et arabe. « reference » a
// servi à écrire les règles ; « control » a été écrit avant elles et sert à
// mesurer sur des textes qu'elles n'ont pas vus. « review » vient d'une relecture ;
// « unseen » est le témoin des règles suivantes : ne pas les écrire d'après lui.
import { describe, it, expect } from 'vitest'
import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { renderStoredPage } from '../render-stored-page'
import fixture from '../__fixtures__/button-labels.json'
import { renderPageForExport } from '../export-page'
import { listButtons, ownBuyLabels, unsureButtons } from '../buy-link'

/** Ce que l'éditeur fait d'un bouton dessiné comme un bouton d'action. */
function outcome(label: string, attrs = ' style="background:#111"'): 'linked' | 'asked' | 'left' {
  const html = `<button${attrs}>${label}</button>`
  if (listButtons(html)[0]?.buy) return 'linked'
  return unsureButtons(html).length > 0 ? 'asked' : 'left'
}

describe.each(['reference', 'control'] as const)('textes de boutons (%s)', (group) => {
  it('aucune autre intention n’est reliée au lien d’achat', () => {
    expect(fixture[group].other.filter((l) => outcome(l) === 'linked')).toEqual([])
  })

  it('aucun achat n’est oublié en silence', () => {
    expect(fixture[group].buy.filter((l) => outcome(l) === 'left')).toEqual([])
  })

  it('les achats courants sont reliés sans question, les autres textes laissés tranquilles', () => {
    const share = (labels: string[], want: string) => labels.filter((l) => outcome(l) === want).length / labels.length
    expect(share(fixture[group].buy, 'linked')).toBeGreaterThan(0.8)
    expect(share(fixture[group].other, 'left')).toBeGreaterThan(0.8)
  })
})

describe.each(['fr', 'en', 'es', 'de', 'it', 'pt', 'ar', 'zh'])('pages de gabarit non retouchées dans leur texte (%s)', (language) => {
  it('chaque bouton d’achat est relié, aucune question sur un texte que nous avons écrit', () => {
    const cta = String(UI_LABELS['cta.orderNow']![language as 'fr'])
    for (const { id } of TEMPLATES) {
      const json = { ...mockLandingDataFull, language, cta, price: '149', _template_slug: id }
      const fresh = renderStoredPage({ html_content: null, json_content: json } as never)
      const buys = listButtons(fresh).filter((b) => b.locked).map((b) => b.label)
      const old = fresh.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/ data-cta(?:="[a-z]*")?| onclick="[^"]*"/g, '')
      const linked = listButtons(old, ownBuyLabels(json)).filter((b) => b.buy).map((b) => b.label)
      expect([id, buys.filter((l) => !linked.includes(l))]).toEqual([id, []])
      expect([id, unsureButtons(old, ownBuyLabels(json))]).toEqual([id, []])
      // Seul cas : un lien de pied de page qui dit « Comprar » (acheter).
      const extra = id === 'etec-natural' && ['es', 'pt'].includes(language) ? linked.filter((l) => /^Comprar/.test(l)) : []
      expect([id, linked.filter((l) => !buys.includes(l) && !extra.includes(l))]).toEqual([id, []])
      // Même réponse à l'export, qui ne connaît que la page enregistrée.
      const res = renderPageForExport({ html_content: `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style></style></head><body>${old}</body></html>`, json_content: { ...json, buy_url: 'https://ma-boutique.fr/p' } })
      expect([id, res.ok && res.unsure]).toEqual([id, []])
    }
  }, 60_000)
})

describe('même texte sur un simple lien, sans fond de bouton', () => {
  const link = (label: string) => {
    const html = `<a href="#">${label}</a>`
    return listButtons(html)[0]?.buy ? 'linked' : unsureButtons(html).length ? 'asked' : 'left'
  }

  it.each(['reference', 'control', 'review'] as const)('%s : aucun achat passé sous silence', (group) => {
    expect(fixture[group].buy.filter((l) => link(l) === 'left')).toEqual([])
    expect(fixture[group].buy.filter((l) => outcome(l) === 'left')).toEqual([])
  })

  it.each(['reference', 'control', 'review', 'unseen'] as const)('%s : aucun lien d’achat à tort', (group) => {
    const { other, ambiguous = [] }: { other: string[]; ambiguous?: string[] } = fixture[group]
    expect([...other, ...ambiguous].filter((l) => link(l) === 'linked' || outcome(l) === 'linked')).toEqual([])
  })
})

describe('payer à la livraison', () => {
  it.each([
    ['Payer à la livraison', 'linked'], ['Pagar al recibir', 'linked'], ['Pay on delivery', 'linked'], ['ادفع عند الاستلام', 'linked'],
    ['Commander, paiement à la livraison', 'linked'], ['Order now – cash on delivery', 'linked'], ['Comprar ahora, pago contra entrega', 'linked'],
    ['Paiement à la livraison', 'asked'], ['الدفع عند الاستلام', 'asked'],
    ['Comment payer à la livraison ?', 'left'], ['Conditions du paiement à la livraison', 'left'], ['Livraison gratuite', 'left'], ['Cash on delivery terms', 'left'],
  ])('%s : %s', (label, want) => expect(outcome(label)).toBe(want))

  it('sur un simple lien, ce peut être une page d’information : on demande', () => {
    expect(unsureButtons('<a href="#">Payer à la livraison</a>')).toEqual(['Payer à la livraison'])
  })
})

describe('textes qui se ressemblent', () => {
  it.each([
    ['اشتر الآن', 'linked'], ['اشترك الآن', 'left'], ['شراء بالجملة', 'left'], ['Compra al por mayor', 'left'], ['Achat en gros', 'left'],
    ['Acheter le lot', 'linked'], ['Je veux recevoir vos offres', 'asked'], ['Buy on Amazon', 'asked'], ['Trop hâte !', 'asked'], ['En profiter', 'asked'], ['Shop', 'asked'], ['Shop now', 'linked'],
  ])('%s : %s', (label, want) => expect(outcome(label)).toBe(want))

  it('« Offrir » : achat dans le gabarit qui l’écrit, doute ailleurs', () => {
    const html = '<button style="background:#111">Offrir</button>'
    expect(listButtons(html, ownBuyLabels({ _template_slug: 'etec-jewel' }))[0]!.buy).toBe(true)
    expect(unsureButtons(html, ownBuyLabels({ _template_slug: 'etec-blue' }))).toEqual(['Offrir'])
  })

  it('texte inconnu sans fond de bouton : ni relié ni signalé', () => expect(outcome('Trop hâte !', '')).toBe('left'))
})

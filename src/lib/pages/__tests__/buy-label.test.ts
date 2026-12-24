// Textes de boutons en français, anglais, espagnol et arabe. « reference » a
// servi à écrire les règles ; « control » a été écrit avant elles et sert à
// mesurer sur des textes qu'elles n'ont pas vus.
import { describe, it, expect } from 'vitest'
import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { renderStoredPage } from '../render-stored-page'
import fixture from '../__fixtures__/button-labels.json'
import { listButtons, unsureButtons } from '../buy-link'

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

describe.each(['fr', 'en', 'es', 'ar'])('pages de gabarit non retouchées dans leur texte (%s)', (language) => {
  // Boutons d'achat du gabarit au texte trop vague pour être reliés d'office.
  const VAGUE = ['Offrir', 'Offrir en cadeau', 'Get Started →', 'Start your ritual']

  it('chaque bouton d’achat est relié, aucune question inutile', () => {
    const cta = String(UI_LABELS['cta.orderNow']![language as 'fr'])
    for (const { id } of TEMPLATES) {
      const json = { ...mockLandingDataFull, language, cta, price: '149', _template_slug: id }
      const fresh = renderStoredPage({ html_content: null, json_content: json } as never)
      const buys = listButtons(fresh).filter((b) => b.locked).map((b) => b.label)
      const old = fresh.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/ data-cta(?:="[a-z]*")?| onclick="[^"]*"/g, '')
      const linked = listButtons(old, cta).filter((b) => b.buy).map((b) => b.label)
      expect([id, buys.filter((l) => !linked.includes(l) && !VAGUE.includes(l))]).toEqual([id, []])
      expect([id, unsureButtons(old, cta).filter((l) => !VAGUE.includes(l))]).toEqual([id, []])
      expect([id, linked.filter((l) => !buys.includes(l) && l !== 'Comprar')]).toEqual([id, []])
    }
  }, 60_000)
})

describe('textes qui se ressemblent', () => {
  it.each([
    ['اشتر الآن', 'linked'], ['اشترك الآن', 'left'], ['شراء بالجملة', 'left'], ['Compra al por mayor', 'left'], ['Achat en gros', 'left'],
    ['Acheter le lot', 'linked'], ['Je veux recevoir vos offres', 'asked'], ['Buy on Amazon', 'asked'], ['Trop hâte !', 'asked'], ['En profiter', 'asked'], ['Shop', 'asked'], ['Shop now', 'linked'],
  ])('%s : %s', (label, want) => expect(outcome(label)).toBe(want))

  it('texte inconnu sans fond de bouton : ni relié ni signalé', () => expect(outcome('Trop hâte !', '')).toBe('left'))
})

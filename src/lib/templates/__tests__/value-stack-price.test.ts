import { describe, it, expect } from 'vitest'
import { renderValueStack } from '../sections'
import { renderPageForExport } from '@/lib/pages/export-page'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'
import { PRICE_MISSING_LABEL, resolveDisplayPrices } from '@/lib/utils/price'
import type { SectionInstance } from '@/types/editor'

// QA prod 06/12 (page 73aae0f9) : hero « Prix à compléter », récapitulatif
// « Vous payez 199 € » écrit par l'IA. Les deux doivent lire le même prix.

const data = {
  ...mockLandingDataFull,
  language: 'fr',
  price: '149',
  original_price: '199',
  value_stack: {
    items: [{ label: 'Produit', value: '199€' }, { label: 'Bonus', value: '30€' }],
    total: '229€',
    you_pay: '199 €',
    savings: '30€',
  },
}

const heroPrice = resolveDisplayPrices(data.price, data.original_price, undefined, 'fr').price

describe('renderValueStack — même prix que le hero', () => {
  it('« Vous payez » affiche le prix réel, pas le montant IA', () => {
    const html = renderValueStack(data)
    expect(heroPrice).toBe('149,00 €')
    expect(html).toContain(heroPrice)
    expect(html).not.toContain('199 €')
  })

  it('l’économie est recalculée sur le prix réel', () => {
    expect(renderValueStack(data)).toContain('80,00 €')
  })

  it('sans prix : repère « Prix à compléter » (éditeur) et pas d’économie IA', () => {
    const html = renderValueStack({ ...data, price: '', value_stack: { ...data.value_stack, savings: '777€' } })
    expect(html).toContain(PRICE_MISSING_LABEL)
    expect(html).not.toContain('199 €')
    expect(html).not.toContain('777€')
  })

  it('page complète exportée : hero et récapitulatif au même prix', () => {
    const order: SectionInstance[] = [{ id: 'v', key: 'value_stack', visible: true }]
    const res = renderPageForExport({
      html_content: null,
      json_content: { ...data, buy_url: 'https://ma-boutique.fr/p', _template_slug: 'etec-pulse', _editor_state: { sectionOrder: order } },
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const recap = res.html.slice(res.html.indexOf('vls-wrap'))
    expect(recap).toContain(heroPrice)
    expect(res.html.slice(0, res.html.indexOf('vls-wrap'))).toContain(heroPrice)
    expect(res.html).not.toContain('199 €')
  })
})

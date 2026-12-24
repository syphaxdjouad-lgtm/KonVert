import { describe, it, expect } from 'vitest'
import { PRODUCT_PATHS } from '../../editors/product'
import { textFieldActs } from '../../editors/effective-fields'
import { TEMPLATES } from '@/lib/templates'
import { exported, open, withoutGalleryFlag } from './export-kit'

withoutGalleryFlag()

// Gabarits dont le haut de page n'a pas d'accroche : le champ « Titre » y est masqué.
const NO_HEADLINE = ['etec-beauty', 'etec-shopz', 'etec-luxe', 'etec-nordic']

describe('panneau Produit', () => {
  it.each(TEMPLATES.map(t => t.id))('%s : nom, titre, sous-titre, prix, devise, bouton, lien', (slug) => {
    const data = open(slug)
    const before = exported(data)
    const inert = Object.entries({
      product_name: 'Kvtprobe', headline: 'Kvtprobe', subtitle: 'Kvtprobe', price: '33', original_price: '99',
      currency: 'USD', cta: 'Kvtprobe', buy_url: 'https://shop.example.com/autre',
    }).filter(([key, value]) => exported({ ...data, sectionData: { _product: { [PRODUCT_PATHS[key as keyof typeof PRODUCT_PATHS]]: value } } }) === before)
      .map(([key]) => key)
    expect(inert).toEqual(NO_HEADLINE.includes(slug) ? ['headline'] : [])
    expect(textFieldActs(data, PRODUCT_PATHS.headline)).toBe(!NO_HEADLINE.includes(slug))
  })
})

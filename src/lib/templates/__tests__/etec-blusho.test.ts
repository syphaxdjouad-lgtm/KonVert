import { describe, it, expect } from 'vitest'
import { renderTemplate } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'

// QA prod 05/12 (page « Respire ») : faux catalogue pour un produit unique —
// caractéristiques déguisées en catégories (« Urée hydratante — 48 Produits »),
// 6 cartes produit identiques, 12 vignettes identiques en « Meilleures ventes ».

const images = [
  'https://cdn.shopify.com/s/files/a.jpg',
  'https://cdn.shopify.com/s/files/b.jpg',
  'https://cdn.shopify.com/s/files/c.jpg',
]
const html = renderTemplate('etec-blusho', { ...mockLandingDataFull, images, price: '35', original_price: '70' })

describe('etec-blusho — page mono-produit, pas de faux catalogue', () => {
  it('aucune catégorie ni nombre de produits inventé', () => {
    expect(html).not.toContain('class="categoriesb"')
    expect(html).not.toMatch(/\d+\+?\s*(?:<\/span>\s*<span[^>]*>\s*)?Produits/)
  })

  it('aucune grille « meilleures ventes » ni bandeau de vignettes dupliquées', () => {
    expect(html).not.toContain('class="bestsellersb"')
    expect(html).not.toContain('class="product-marqueeb"')
    expect(html).not.toContain('class="pcard-atcb"')
  })

  it('galerie des vraies images, chacune une seule fois', () => {
    for (const src of images) {
      expect(html.split(`src="${src}" alt="${mockLandingDataFull.product_name} —`).length - 1).toBe(1)
    }
  })

  it('prix réel et prix barré réel affichés', () => {
    expect(html).toMatch(/35,00\s€/)
    expect(html).toMatch(/70,00\s€/)
  })
})

// QA 05/12 à 390 px (mesuré au navigateur : header 428 px pour 390) : nom de
// produit long sur 3 lignes, barre CTA collante coupée par un libellé long.
describe('etec-blusho — mobile 390 px', () => {
  it('le logo tient sur une ligne et peut rétrécir', () => {
    expect(html).toMatch(/@media\(max-width:768px\)\{\.nav-leftb\{min-width:0;[^}]*\}[^@]*\.logob\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0/)
  })

  it('le bouton de la barre collante tronque un libellé long', () => {
    const btnCss = html.match(/#kvt-sticky-cta-btn \{[^}]*\}/)?.[0] ?? ''
    expect(btnCss).toContain('min-width: 0')
    expect(btnCss).toContain('text-overflow: ellipsis')
  })
})

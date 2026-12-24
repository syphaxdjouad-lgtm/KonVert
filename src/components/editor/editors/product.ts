import { isV3Style } from '@/lib/pages/v3-page'

// Champs du panneau « Produit » : ce qui s'affiche en haut de page, le prix et
// le lien d'achat. Mêmes conventions de clés que le registre des sections.

export type ProductFieldId =
  | 'product_name' | 'headline' | 'subtitle' | 'price' | 'original_price' | 'currency' | 'cta' | 'buy_url'

/** Champ mis en avant à l'ouverture du panneau. */
export type ProductFocus = ProductFieldId | 'buy_buttons'

export type ProductPaths = Record<ProductFieldId, string>

export const PRODUCT_PATHS: ProductPaths = {
  product_name:   'product_name',
  headline:       'headline',
  subtitle:       'subtitle',
  price:          'price',
  original_price: 'original_price',
  currency:       'currency',
  cta:            'cta',
  buy_url:        'buy_url',
}

const V3_PRODUCT_PATHS: ProductPaths = {
  product_name:   'product.title',
  headline:       'copy.hero.tagline',
  subtitle:       'copy.hero.subtagline',
  price:          'product.price',
  original_price: 'product.original_price',
  currency:       'currency',
  cta:            'copy.cta',
  buy_url:        'buy_url',
}

/** Emplacement des champs selon le moteur de la page. */
export function productPaths(templateId: string): ProductPaths {
  return isV3Style(templateId) ? V3_PRODUCT_PATHS : PRODUCT_PATHS
}

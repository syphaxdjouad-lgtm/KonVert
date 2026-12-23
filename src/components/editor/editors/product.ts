// Champs du panneau « Produit » : ce qui s'affiche en haut de page, le prix et
// le lien d'achat. Mêmes conventions de clés que le registre des sections.

export type ProductFieldId =
  | 'product_name' | 'headline' | 'subtitle' | 'price' | 'original_price' | 'currency' | 'cta' | 'buy_url'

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

/** Emplacement des champs selon le moteur de la page. */
export function productPaths(_templateId: string, _data: unknown): ProductPaths {
  return PRODUCT_PATHS
}

const PLATFORM_NAMES: Record<string, string> = { shopify: 'Shopify', woocommerce: 'WooCommerce', youcan: 'YouCan' }

export function addressTakenError(platform: string): string {
  return `Cette adresse est déjà connectée comme boutique ${PLATFORM_NAMES[platform] ?? platform}. Supprime-la dans « Boutiques », puis recommence.`
}

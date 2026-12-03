// Store Builder — prix + images scrapés transmis par /generate pour que
// /install puisse créer le produit sans saisie manuelle (logique PURE).
//
// Le formulaire manuel du dashboard ne s'affiche que pour ce qui manque
// (prix introuvable, aucune image valide).

import type { ScrapedProduct } from '@/types'

export interface ScrapedInstallDefaults {
  // Prix Shopify ("29.90"), null si le scrape n'a rien trouvé d'exploitable.
  price: string | null
  // Prix barré, seulement s'il est strictement supérieur au prix.
  compareAtPrice: string | null
  // URLs https absolues, dédupliquées, prêtes pour le schéma de /install.
  images: { src: string }[]
}

const MAX_IMAGES = 8

function toShopifyPrice(raw: string | null | undefined): string | null {
  if (!raw) return null
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  return n.toFixed(2)
}

function toHttpsUrl(raw: string): string | null {
  const value = raw.trim().startsWith('//') ? `https:${raw.trim()}` : raw.trim()
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    // Shopify télécharge l'image côté serveur : on force https.
    url.protocol = 'https:'
    return url.toString()
  } catch {
    return null
  }
}

export function buildInstallDefaults(
  product: Pick<ScrapedProduct, 'price' | 'original_price' | 'images'>,
): ScrapedInstallDefaults {
  const price = toShopifyPrice(product.price)
  const original = toShopifyPrice(product.original_price)
  const compareAtPrice = price && original && Number(original) > Number(price) ? original : null

  const seen = new Set<string>()
  const images: { src: string }[] = []
  for (const raw of product.images ?? []) {
    if (typeof raw !== 'string') continue
    const src = toHttpsUrl(raw)
    if (!src || seen.has(src)) continue
    seen.add(src)
    images.push({ src })
    if (images.length >= MAX_IMAGES) break
  }

  return { price, compareAtPrice, images }
}

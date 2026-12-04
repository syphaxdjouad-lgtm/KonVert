// Formatage prix unique pour les pages générées : fr-FR, 2 décimales,
// virgule décimale, symbole € (Intl gère espaces insécables et milliers).
// Les prix sont stockés en string numérique pure ("610", "659.95") par
// normalizePrice (generation/generate.ts).

import { parsePrice } from '@/lib/price/parse-price'

const EUR_FR = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// Parsing délégué au parseur partagé (#63) — une seule source de vérité.
export function toAmount(value: string | number | null | undefined): number | null {
  const parsed = parsePrice(value)
  return parsed == null ? null : Number(parsed)
}

/** "659.95" → "659,95 €" ; valeur invalide → "". */
export function formatPriceEur(value: string | number | null | undefined): string {
  const n = toAmount(value)
  return n == null ? '' : EUR_FR.format(n)
}

/** Économie arrondie au centime (évite 49.950000000000045), null si pas de remise. */
export function computeSavings(
  price: string | number | null | undefined,
  originalPrice: string | number | null | undefined,
): { amount: number; percent: number } | null {
  const p = toAmount(price)
  const o = toAmount(originalPrice)
  if (p == null || o == null || o <= p || o === 0) return null
  const amount = Math.round((o - p) * 100) / 100
  return { amount, percent: Math.round((amount / o) * 100) }
}

export interface DisplayPrices {
  /** Prix réel formaté ("20,90 €"), "" si inconnu (à compléter dans l'éditeur). */
  price: string
  /** Prix barré formaté, "" s'il n'est pas strictement supérieur au prix. */
  originalPrice: string
  /** Remise calculée sur les deux prix réellement affichés, 0 sinon. */
  percent: number
  /** true si le prix barré affiché vient du défaut du template (pas de l'IA/scrape). */
  originalIsDefault: boolean
}

/**
 * Source unique des prix affichés par un template (prod 05/12 : 89 € en haut,
 * 199 € plus bas, remise calculée sur un prix non affiché). Le prix n'a jamais
 * de valeur par défaut ; le prix barré par défaut du template est conservé
 * (décision founder) mais masqué s'il ne dépasse pas le prix réel.
 */
export function resolveDisplayPrices(
  price: string | number | null | undefined,
  originalPrice: string | number | null | undefined,
  defaultOriginal?: string,
): DisplayPrices {
  const p = toAmount(price)
  const realOrig = toAmount(originalPrice)
  const o = realOrig ?? toAmount(defaultOriginal)
  const showOrig = o != null && o > 0 && (p == null || o > p)
  const savings = showOrig ? computeSavings(p, o) : null
  return {
    price: p == null ? '' : EUR_FR.format(p),
    originalPrice: showOrig && o != null ? EUR_FR.format(o) : '',
    percent: savings?.percent ?? 0,
    originalIsDefault: showOrig && realOrig == null,
  }
}

// Formatage prix unique pour les pages générées : devise de la page (euro si
// absente), à la manière de sa langue (Intl gère espaces, milliers, décimales).
// Les prix sont stockés en string numérique pure ("610", "659.95") par
// normalizePrice (generation/generate.ts).

import { parsePrice } from '@/lib/price/parse-price'
import { currencyDecimals, normalizeCurrency } from '@/lib/price/currency'

const EUR_FR = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// Parsing délégué au parseur partagé (#63) — une seule source de vérité.
export function toAmount(value: string | number | null | undefined, currency?: string | null): number | null {
  const parsed = parsePrice(value, currency)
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
  currency?: string | null,
): { amount: number; percent: number } | null {
  const p = toAmount(price, currency)
  const o = toAmount(originalPrice, currency)
  if (p == null || o == null || o <= p || o === 0) return null
  const unit = 10 ** currencyDecimals(currency)
  const amount = Math.round((o - p) * unit) / unit
  return { amount, percent: Math.round((amount / o) * 100) }
}

// Devise absente ou EUR : rendu historique (« 20,90 € » en FR, « €20.90 » en
// EN, 2 décimales). Autre devise : nombre de décimales de la devise. L'arabe
// garde le format FR (chiffres latins).
function priceFormatter(lang?: string, currency?: string | null): Intl.NumberFormat {
  const code = normalizeCurrency(currency) ?? 'EUR'
  const locale = !lang || lang === 'fr' || lang === 'ar' ? 'fr-FR' : lang
  if (code === 'EUR') {
    if (locale === 'fr-FR') return EUR_FR
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2,
      })
    } catch {
      return EUR_FR
    }
  }
  const options = { style: 'currency', currency: code, currencyDisplay: symbolDisplay(code) } as const
  try {
    return new Intl.NumberFormat(locale, options)
  } catch {
    return new Intl.NumberFormat('fr-FR', options)
  }
}

// « 49,00 $ » plutôt que « 49,00 $US », mais jamais un symbole ambigu : un
// dollar canadien garde sa mention (« $CA », « CA$ »).
function symbolDisplay(code: string): 'narrowSymbol' | 'symbol' {
  return ['USD', 'GBP', 'JPY', 'KRW', 'INR', 'BRL', 'PLN', 'TRY', 'RUB'].includes(code) ? 'narrowSymbol' : 'symbol'
}

/** Montant dans la devise et la langue de la page (« 677,88 € » en FR), "" si invalide. */
export function formatPrice(value: string | number | null | undefined, lang?: string, currency?: string | null): string {
  const n = toAmount(value, currency)
  return n == null ? '' : priceFormatter(lang, currency).format(n)
}

/** Libellé affiché à la place d'un prix inconnu (repérable dans l'éditeur). */
export const PRICE_MISSING_LABEL = 'Prix à compléter'

/** Prix principal en HTML : le prix réel, ou le repère « Prix à compléter ». */
export function priceHtml(display: Pick<DisplayPrices, 'price'>): string {
  return display.price || `<span data-kvt-price-missing="true">${PRICE_MISSING_LABEL}</span>`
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
  lang?: string,
  currency?: string | null,
): DisplayPrices {
  const fmt = priceFormatter(lang, currency)
  const p = toAmount(price, currency)
  const realOrig = toAmount(originalPrice, currency)
  const o = realOrig ?? toAmount(defaultOriginal)
  const showOrig = o != null && o > 0 && (p == null || o > p)
  const savings = showOrig ? computeSavings(p, o, currency) : null
  return {
    price: p == null ? '' : fmt.format(p),
    originalPrice: showOrig && o != null ? fmt.format(o) : '',
    percent: savings?.percent ?? 0,
    originalIsDefault: showOrig && realOrig == null,
  }
}

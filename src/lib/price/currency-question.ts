import type { ScrapedProduct } from '@/types'
import { currencyFits, normalizeCurrency, readCurrency } from './currency'

export interface PriceSource {
  /** Prix tel que tapé, ou déjà nettoyé par le scraper. */
  price: string | null | undefined
  /** Devise choisie par le client, '' = automatique. */
  chosen?: string
  /** Lecture du scraper (absente en saisie manuelle). */
  scraped?: { currency?: string; currency_uncertain?: boolean }
}

export type CurrencyAnswer =
  | { ask: false; currency: string | undefined }
  | { ask: true; suggestion?: string }

/** Devise du prix, ou la question à poser au client si elle n'est pas sûre. */
export function resolveCurrency({ price, chosen, scraped }: PriceSource): CurrencyAnswer {
  const mine = normalizeCurrency(chosen)
  if (!price?.trim()) return { ask: false, currency: mine }
  const read = scraped && !scraped.currency_uncertain ? normalizeCurrency(scraped.currency) : undefined
  if (mine && read && read !== mine) return { ask: true, suggestion: read }
  if (mine) return currencyFits(price, mine) ? { ask: false, currency: mine } : { ask: true, suggestion: readCurrency(price).code ?? mine }
  if (scraped) {
    const code = normalizeCurrency(scraped.currency)
    return code && !scraped.currency_uncertain ? { ask: false, currency: code } : { ask: true, ...(code ? { suggestion: code } : {}) }
  }
  const { certain, code } = readCurrency(price)
  return certain ? { ask: false, currency: code } : { ask: true, ...(code ? { suggestion: code } : {}) }
}

/** Aperçu public, où personne ne peut confirmer : pas de prix plutôt qu'un prix
 *  dans une devise inventée. Le client le complète dans l'éditeur. */
export function withoutUncertainPrice(product: ScrapedProduct): ScrapedProduct {
  return product.currency_uncertain ? { ...product, price: null, original_price: null, currency: undefined } : product
}

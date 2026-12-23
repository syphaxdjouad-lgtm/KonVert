// Parseur de prix partagé par le scraper (cleanProduct) et la génération
// (sanitizeLandingPageData). Retourne une string numérique pure ("29.99",
// "1299") car tous les templates font parseFloat(price) : "€", "29,99" ou une
// fourchette produiraient NaN ou un prix faux.

import { CURRENCY_MARK, currencyDecimals } from './currency'

// Chiffres arabes (٠-٩), persans (۰-۹) et leurs séparateurs (٫ décimale,
// ٬ milliers) → chiffres latins. Les pages arabes affichent « ٢٩٩ ».
function toLatinDigits(s: string): string {
  return s
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, '.')
    .replace(/\u066c/g, '')
}

// Fourchette "12.99 - 24.99", "12,99 € – 24,99 €", "12.99 to 24.99",
// "12,99 à 24,99" → on garde le premier prix.
const RANGE_SPLIT = /\s*[-–—]\s*|\s+(?:to|à|a)\s+/i

// Nombre complet, séparateurs de milliers compris (« 1 299,90 », « 1,29,900 »).
const NUMBER = /\d{1,2}(?:,\d{2})+,\d{3}(?!\d)|\d{1,3}(?:[ \u00a0\u202f.,'’]\d{3})+(?:[.,]\d{1,3})?(?!\d)|\d+(?:[.,]\d+)?/g
const PERCENT = /[-−–+]?\s*\d+(?:[.,]\d+)?\s*%/g
const NEGATIVE = new RegExp(`^\\s*[-−]\\s*(?:${CURRENCY_MARK})?\\s*\\d`)
const MARK_AFTER = new RegExp(`^\\s*(?:${CURRENCY_MARK})`)
const MARK_BEFORE = new RegExp(`(?:${CURRENCY_MARK})\\s*$`)

// Mensualité ou lot : « 3 x 29,90 € », « 2 pour 29,90 € », « 9,99 €/mois ». Le
// montant affiché n'est pas le prix d'un exemplaire.
const PERIOD = '(?:\\/\\s*(?:mois|month|mo|mes|monat|an|year)|(?:par|per|por|pro|al)\\s+(?:mois|month|mes|monat|mese|an|year))(?![A-Za-z])'
const PARTIAL_AFTER = new RegExp(`^\\s*(?:${CURRENCY_MARK})?\\s*(?:[x×]\\s*\\d|${PERIOD})`, 'i')
const PARTIAL_BEFORE = new RegExp(`\\d\\s*(?:[x×]|pour|for|por|für|per)\\s*(?:${CURRENCY_MARK})?\\s*$`)

/** true si le montant situé entre ces deux textes n'est qu'une partie du prix. */
export function isPartialPrice(before: string, after: string): boolean {
  return PARTIAL_BEFORE.test(before) || PARTIAL_AFTER.test(after)
}

/** Le montant du texte, null s'il y en a plusieurs sans pouvoir trancher. */
function singleNumber(text: string): string | null {
  const numbers = [...text.matchAll(NUMBER)]
  const first = numbers[0]
  if (!first) return null
  if (numbers.some((m) => isPartialPrice(text.slice(0, m.index), text.slice(m.index + m[0].length)))) return null
  if (numbers.length === 1) return first[0]
  const marked = MARK_AFTER.test(text.slice(first.index + first[0].length)) || MARK_BEFORE.test(text.slice(0, first.index))
  return marked ? first[0] : null
}

function parseNumberToken(raw: string, decimals: number): string | null {
  const cleaned = raw.replace(/[^\d,.]/g, '').replace(/^[.,]+|[.,]+$/g, '')
  if (!cleaned || !/\d/.test(cleaned)) return null

  const lastSep = Math.max(cleaned.lastIndexOf('.'), cleaned.lastIndexOf(','))
  if (lastSep === -1) return cleaned

  const sepChar = cleaned[lastSep]
  const hasBothKinds = cleaned.includes('.') && cleaned.includes(',')
  const digitsAfter = cleaned.slice(lastSep + 1)
  const intPart = cleaned.slice(0, lastSep).replace(/[.,]/g, '')

  let normalized: string
  if (hasBothKinds) {
    // "1.299,99" / "1,299.99" : le dernier séparateur est la décimale.
    normalized = `${intPart}.${digitsAfter}`
  } else {
    const sepCount = cleaned.split(sepChar).length - 1
    // Un seul type de séparateur suivi d'exactement 3 chiffres → milliers
    // ("1.299", "1,299", "1.299.000"). Exception "0,999" : un groupe de
    // milliers ne commence jamais par 0. Devise à 3 décimales (KWD, TND…) :
    // « 12.500 » vaut 12,5.
    const looksLikeThousands =
      digitsAfter.length === 3 && !(sepCount === 1 && (/^0+$/.test(intPart) || decimals === 3))
    normalized = looksLikeThousands ? `${intPart}${digitsAfter}` : `${intPart}.${digitsAfter}`
  }
  return normalized
}

export function parsePrice(p: string | number | null | undefined, currency?: string | null): string | null {
  if (p == null) return null
  if (typeof p === 'number') {
    return Number.isFinite(p) && p >= 0 ? String(p) : null
  }
  const str = toLatinDigits(String(p))
    .replace(PERCENT, ' ')
    .replace(/(\d)\s?€(\d{2})(?![\d.,])/, '$1,$2 €') // « 29€90 »
    .trim()
  if (!str || NEGATIVE.test(str)) return null

  const firstWithDigit = str.split(RANGE_SPLIT).find((part) => /\d/.test(part))
  if (!firstWithDigit) return null

  const single = singleNumber(firstWithDigit)
  const token = single && parseNumberToken(single, currencyDecimals(currency))
  if (!token) return null
  const n = parseFloat(token)
  if (!Number.isFinite(n) || n < 0) return null
  return String(n)
}

/**
 * Prix de données structurées (JSON-LD, balises meta) : le point y est toujours
 * la décimale (« 12.500 » KWD = 12,5). Exception : une devise sans décimales,
 * où « 12.990 » ne peut être qu'un séparateur de milliers.
 */
export function parseMachinePrice(p: unknown, currency?: string | null): string | null {
  if (typeof p !== 'string' && typeof p !== 'number') return null
  const str = String(p).trim()
  if (/^\d+(?:\.\d+)?$/.test(str) && !(currencyDecimals(currency) === 0 && /\.\d{3}$/.test(str))) {
    return String(Number(str))
  }
  return parsePrice(str, currency)
}

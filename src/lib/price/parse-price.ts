// Parseur de prix partagé par le scraper (cleanProduct) et la génération
// (sanitizeLandingPageData). Retourne une string numérique pure ("29.99",
// "1299") car tous les templates font parseFloat(price) : "€", "29,99" ou une
// fourchette produiraient NaN ou un prix faux.

// Fourchette "12.99 - 24.99", "12,99 € – 24,99 €", "12.99 to 24.99",
// "12,99 à 24,99" → on garde le premier prix.
const RANGE_SPLIT = /\s*[-–—]\s*|\s+(?:to|à|a)\s+/i

function parseNumberToken(raw: string): string | null {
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
    // milliers ne commence jamais par 0.
    const looksLikeThousands =
      digitsAfter.length === 3 && !(sepCount === 1 && /^0+$/.test(intPart))
    normalized = looksLikeThousands ? `${intPart}${digitsAfter}` : `${intPart}.${digitsAfter}`
  }
  return normalized
}

export function parsePrice(p: string | number | null | undefined): string | null {
  if (p == null) return null
  if (typeof p === 'number') {
    return Number.isFinite(p) && p >= 0 ? String(p) : null
  }
  const str = String(p).trim()
  if (!str) return null

  const firstWithDigit = str.split(RANGE_SPLIT).find((part) => /\d/.test(part))
  if (!firstWithDigit) return null

  const token = parseNumberToken(firstWithDigit)
  if (token == null) return null
  const n = parseFloat(token)
  if (!Number.isFinite(n) || n < 0) return null
  return String(n)
}

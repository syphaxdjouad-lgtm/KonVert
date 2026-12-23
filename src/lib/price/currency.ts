// Devise d'une page : code ISO 4217 (« USD », « KWD »). Absente = page
// antérieure à ce champ → euros, rendu inchangé.

export interface CurrencyOption { code: string; label: string }

// Ordre du menu : France/Europe, puis Maghreb et Golfe, puis reste du monde.
// Tout autre code ISO valide reste accepté (cf normalizeCurrency).
export const CURRENCY_OPTIONS: readonly CurrencyOption[] = [
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'USD', label: 'Dollar américain ($)' },
  { code: 'GBP', label: 'Livre sterling (£)' },
  { code: 'CHF', label: 'Franc suisse (CHF)' },
  { code: 'CAD', label: 'Dollar canadien (CAD)' },
  { code: 'AUD', label: 'Dollar australien (AUD)' },
  { code: 'MAD', label: 'Dirham marocain (MAD)' },
  { code: 'DZD', label: 'Dinar algérien (DZD)' },
  { code: 'TND', label: 'Dinar tunisien (TND)' },
  { code: 'EGP', label: 'Livre égyptienne (EGP)' },
  { code: 'AED', label: 'Dirham des Émirats (AED)' },
  { code: 'SAR', label: 'Riyal saoudien (SAR)' },
  { code: 'KWD', label: 'Dinar koweïtien (KWD)' },
  { code: 'QAR', label: 'Riyal qatari (QAR)' },
  { code: 'BHD', label: 'Dinar bahreïni (BHD)' },
  { code: 'OMR', label: 'Rial omanais (OMR)' },
  { code: 'JOD', label: 'Dinar jordanien (JOD)' },
  { code: 'XOF', label: 'Franc CFA (XOF)' },
  { code: 'XAF', label: 'Franc CFA (XAF)' },
  { code: 'TRY', label: 'Livre turque (TRY)' },
  { code: 'SEK', label: 'Couronne suédoise (SEK)' },
  { code: 'NOK', label: 'Couronne norvégienne (NOK)' },
  { code: 'DKK', label: 'Couronne danoise (DKK)' },
  { code: 'PLN', label: 'Złoty polonais (PLN)' },
  { code: 'CZK', label: 'Couronne tchèque (CZK)' },
  { code: 'HUF', label: 'Forint hongrois (HUF)' },
  { code: 'RON', label: 'Leu roumain (RON)' },
  { code: 'RUB', label: 'Rouble russe (RUB)' },
  { code: 'JPY', label: 'Yen japonais (JPY)' },
  { code: 'CNY', label: 'Yuan chinois (CNY)' },
  { code: 'KRW', label: 'Won sud-coréen (KRW)' },
  { code: 'INR', label: 'Roupie indienne (INR)' },
  { code: 'BRL', label: 'Réal brésilien (BRL)' },
  { code: 'MXN', label: 'Peso mexicain (MXN)' },
]

const LISTED = new Set(CURRENCY_OPTIONS.map((c) => c.code))

function isIsoCurrency(code: string): boolean {
  if (LISTED.has(code)) return true
  try {
    return Intl.supportedValuesOf('currency').includes(code)
  } catch {
    return false // ancien moteur : liste ci-dessus seulement
  }
}

/** Code ISO valide (« usd » → « USD »), sinon undefined. */
export function normalizeCurrency(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined
  const code = input.trim().toUpperCase()
  return /^[A-Z]{3}$/.test(code) && isIsoCurrency(code) ? code : undefined
}

// Symboles et abréviations locales, du plus précis au plus général. Un « $ »
// ou un « ¥ » seul est ambigu : dollar américain et yen par défaut, le client
// peut corriger dans l'éditeur.
const SYMBOLS: readonly [RegExp, string][] = [
  [/€/, 'EUR'], [/£/, 'GBP'],
  [/(?:CA|C)\$|\$\s?CA/i, 'CAD'], [/(?:AU|A)\$/i, 'AUD'], [/R\$/, 'BRL'], [/MX\$/i, 'MXN'],
  [/(?:US)?\$/i, 'USD'],
  [/元|CN¥|RMB/i, 'CNY'], [/[¥￥円]/, 'JPY'], [/₩/, 'KRW'], [/₹/, 'INR'], [/₽/, 'RUB'], [/₺/, 'TRY'], [/zł/i, 'PLN'],
  [/د\.?\s?م\.?|درهم مغربي/, 'MAD'], [/د\.?\s?إ|درهم/, 'AED'], [/ر\.?\s?س|ريال سعودي/, 'SAR'],
  [/د\.?\s?ك/, 'KWD'], [/ر\.?\s?ق/, 'QAR'], [/د\.?\s?ج/, 'DZD'], [/د\.?\s?ت/, 'TND'], [/ج\.?\s?م/, 'EGP'],
  [/\b(?:DHS?)\b/i, 'MAD'], [/\bF\s?CFA\b/i, 'XOF'],
]

/** Devise lue dans un texte de prix (« 49 $ », « 299 MAD », « ¥4980 »). */
export function detectCurrency(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  for (const m of text.matchAll(/(?<![A-Za-z])[A-Za-z]{3}(?![A-Za-z])/g)) {
    // Codes du menu seulement : « TOP », « ALL » ou « CUP » sont aussi des codes.
    const code = m[0].toUpperCase()
    if (LISTED.has(code)) return code
  }
  return SYMBOLS.find(([re]) => re.test(text))?.[1]
}

/** Nombre de décimales d'une devise : 0 (JPY), 2 (EUR), 3 (KWD). */
export function currencyDecimals(currency: string | null | undefined): number {
  const code = normalizeCurrency(currency)
  if (!code) return 2
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

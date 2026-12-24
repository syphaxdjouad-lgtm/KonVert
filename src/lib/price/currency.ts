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
  { code: 'ARS', label: 'Peso argentin (ARS)' },
  { code: 'CLP', label: 'Peso chilien (CLP)' },
  { code: 'COP', label: 'Peso colombien (COP)' },
  { code: 'NZD', label: 'Dollar néo-zélandais (NZD)' },
  { code: 'SGD', label: 'Dollar de Singapour (SGD)' },
  { code: 'HKD', label: 'Dollar de Hong Kong (HKD)' },
  { code: 'TWD', label: 'Dollar de Taïwan (TWD)' },
  { code: 'ILS', label: 'Shekel israélien (ILS)' },
  { code: 'PKR', label: 'Roupie pakistanaise (PKR)' },
  { code: 'LKR', label: 'Roupie srilankaise (LKR)' },
  { code: 'THB', label: 'Baht thaïlandais (THB)' },
  { code: 'IDR', label: 'Roupie indonésienne (IDR)' },
  { code: 'MYR', label: 'Ringgit malaisien (MYR)' },
  { code: 'PHP', label: 'Peso philippin (PHP)' },
  { code: 'VND', label: 'Dong vietnamien (VND)' },
  { code: 'ZAR', label: 'Rand sud-africain (ZAR)' },
  { code: 'NGN', label: 'Naira nigérian (NGN)' },
  { code: 'GHS', label: 'Cedi ghanéen (GHS)' },
  { code: 'KES', label: 'Shilling kényan (KES)' },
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

// Marques de devise lues dans un texte de prix. Un seul code = certain.
// Plusieurs = ambigu (« $ » vaut une dizaine de dollars) : le premier n'est
// qu'une proposition, le client confirme. Aucun = inconnu, jamais deviné.
// `glued` : abréviation lue seulement contre un montant (« 12 000 DA »).
interface CurrencyMark { source: string; codes: readonly string[]; glued?: boolean }

const DOLLARS = ['USD', 'CAD', 'AUD', 'SGD', 'HKD', 'NZD', 'MXN', 'CLP', 'COP', 'ARS'] as const

// Mots courants en majuscules à côté d'un nombre (« 49 TOP qualité », « 50 GEL »).
const WORDS = new Set(['TOP', 'ALL', 'CUP', 'GEL', 'BAM', 'PEN', 'SOS', 'MOP'])

function isoCodes(): string[] {
  try {
    return [...new Set([...LISTED, ...Intl.supportedValuesOf('currency')])].filter((code) => !WORDS.has(code))
  } catch {
    return [...LISTED]
  }
}

const MARKS: readonly CurrencyMark[] = [
  { source: 'US ?\\$|\\$ ?US(?![A-Za-z])', codes: ['USD'] },
  { source: 'CA ?\\$|C\\$|\\$ ?CA(?![A-Za-z])', codes: ['CAD'] },
  { source: 'AU ?\\$|A\\$', codes: ['AUD'] },
  { source: 'HK ?\\$', codes: ['HKD'] },
  { source: 'SG ?\\$|S\\$', codes: ['SGD'] },
  { source: 'NZ ?\\$', codes: ['NZD'] },
  { source: 'NT ?\\$', codes: ['TWD'] },
  { source: 'MX ?\\$', codes: ['MXN'] },
  { source: 'R\\$', codes: ['BRL'] },
  { source: '[A-Za-z]{1,3}\\$', codes: [] },
  { source: '\\$', codes: DOLLARS },
  { source: 'E£', codes: ['EGP'] },
  { source: '€', codes: ['EUR'] }, { source: '£', codes: ['GBP'] },
  { source: 'CN¥|RMB|元', codes: ['CNY'] }, { source: '円', codes: ['JPY'] }, { source: '[¥￥]', codes: ['JPY', 'CNY'] },
  { source: '₩', codes: ['KRW'] }, { source: '₹', codes: ['INR'] }, { source: '₽|руб\\.?', codes: ['RUB'] }, { source: '₺', codes: ['TRY'] },
  { source: '₪', codes: ['ILS'] }, { source: '฿', codes: ['THB'] }, { source: '₫', codes: ['VND'] }, { source: '₱', codes: ['PHP'] },
  { source: '₦', codes: ['NGN'] }, { source: '₵', codes: ['GHS'] }, { source: '₴', codes: ['UAH'] }, { source: '₸', codes: ['KZT'] },
  { source: '[zZ]ł', codes: ['PLN'] }, { source: 'K[čČ]', codes: ['CZK'] },
  { source: '[\u20a0-\u20cf]', codes: [] },
  { source: 'DA', codes: ['DZD'], glued: true }, { source: 'DT', codes: ['TND'], glued: true },
  { source: 'D[Hh]|dh', codes: ['MAD'], glued: true }, { source: 'D[Hh][Ss]\\.?|dhs\\.?', codes: ['MAD', 'AED'], glued: true },
  { source: 'KD', codes: ['KWD'], glued: true }, { source: 'JD', codes: ['JOD'], glued: true }, { source: 'TL', codes: ['TRY'], glued: true },
  { source: 'R[Ss]\\.?|rs\\.?', codes: ['INR', 'PKR', 'LKR', 'NPR', 'MUR'], glued: true },
  { source: 'Rp\\.?', codes: ['IDR'], glued: true }, { source: 'RM', codes: ['MYR'], glued: true },
  { source: '[Kk][Rr]\\.?', codes: ['SEK', 'NOK', 'DKK', 'ISK'], glued: true },
  { source: 'Ft', codes: ['HUF'], glued: true }, { source: '[Ll]ei|LEI', codes: ['RON'], glued: true },
  { source: 'F ?CFA|CFA', codes: ['XOF', 'XAF'], glued: true },
  { source: 'د\\.? ?م\\.?|درهم مغربي', codes: ['MAD'], glued: true }, { source: 'د\\.? ?إ\\.?|درهم إماراتي', codes: ['AED'], glued: true },
  { source: 'درهم', codes: ['AED', 'MAD'], glued: true },
  { source: 'ر\\.? ?س\\.?|ريال سعودي', codes: ['SAR'], glued: true }, { source: 'ر\\.? ?ق\\.?|ريال قطري', codes: ['QAR'], glued: true },
  { source: 'ريال', codes: ['SAR', 'QAR', 'OMR', 'YER'], glued: true },
  { source: 'د\\.? ?ك\\.?|دينار كويتي', codes: ['KWD'], glued: true }, { source: 'د\\.? ?ج\\.?|دينار جزائري', codes: ['DZD'], glued: true },
  { source: 'د\\.? ?ت\\.?|دينار تونسي', codes: ['TND'], glued: true },
  { source: 'دينار', codes: ['KWD', 'DZD', 'TND', 'JOD', 'BHD', 'IQD', 'LYD'], glued: true },
  { source: 'ج\\.? ?م\\.?|جنيه مصري', codes: ['EGP'], glued: true }, { source: 'جنيه', codes: ['EGP', 'SDG'], glued: true },
  ...isoCodes().map((code) => ({ source: code, codes: [code], glued: true })),
]

const DIGIT = '[\\d\\u0660-\\u0669\\u06f0-\\u06f9]'
const LETTER = 'A-Za-z\\u0621-\\u064a'
const bounded = (source: string) => `(?<![${LETTER}])(?:${source})(?![${LETTER}])`

/** Toute marque de devise, à chercher contre un montant (sans groupe capturant). */
export const CURRENCY_MARK = MARKS.map(({ source, glued }) => (glued ? bounded(source) : `(?<![A-Za-z])(?:${source})`)).join('|')

const MARK_RES = MARKS.map(({ source, codes, glued }) => ({
  codes,
  re: new RegExp(glued ? `${bounded(source)}(?=\\s*${DIGIT})|(?<=${DIGIT}\\s*)${bounded(source)}` : `(?<![A-Za-z])(?:${source})`),
}))

export interface CurrencyReading {
  /** Une marque de devise a été lue. */
  found: boolean
  /** Une seule devise possible : rien à demander. */
  certain: boolean
  /** Devise, ou proposition si elle n'est pas certaine. */
  code?: string
}

/** Lit la devise d'un texte de prix (« 49 DT », « HK$ 120 », « Rs. 1,299 »). */
export function readCurrency(text: unknown): CurrencyReading {
  if (typeof text !== 'string') return { found: false, certain: false }
  // Code du menu écrit seul (« Devise : MAD ») : reconnu même loin du montant.
  for (const [code] of text.matchAll(/(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])/g)) {
    if (LISTED.has(code)) return { found: true, certain: true, code }
  }
  let first: { index: number; codes: readonly string[] } | null = null
  for (const { re, codes } of MARK_RES) {
    const index = text.search(re)
    if (index !== -1 && (!first || index < first.index)) first = { index, codes }
  }
  if (!first) {
    const lower = /(?<![A-Za-z])[a-z]{3}(?![A-Za-z])/i.exec(text)?.[0].toUpperCase()
    return lower && lower !== 'TRY' && LISTED.has(lower) ? { found: true, certain: true, code: lower } : { found: false, certain: false }
  }
  const [code] = first.codes
  return { found: true, certain: first.codes.length === 1, ...(code ? { code } : {}) }
}

/** Devises possibles d'une marque ambiguë, pour accepter celle déjà choisie. */
export function currencyFits(text: string, currency: string): boolean {
  const reading = readCurrency(text)
  if (!reading.found) return true
  if (reading.certain) return reading.code === currency
  return MARK_RES.some(({ re, codes }) => codes.length > 1 && codes.includes(currency) && re.test(text))
}

/** Devise lue dans un texte de prix, sinon undefined. Peut n'être qu'une
 *  proposition : voir `certain` dans readCurrency avant de l'appliquer. */
export function detectCurrency(text: unknown): string | undefined {
  return readCurrency(text).code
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

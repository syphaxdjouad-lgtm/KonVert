// Defense-in-depth contre le XSS stocké : les templates de landing page font
// du string-concat HTML pur (cf src/lib/templates/etec-blue.ts) et n'escapent
// pas les valeurs dynamiques. On neutralise donc les caractères dangereux à la
// source — au moment où la donnée entre (productInput utilisateur) et au
// moment où elle sort de DeepSeek (landingPageData) avant stockage en DB.

const HTML_ESCAPE_MAP: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

// Escape uniquement les chars qui permettent de breakout d'un attribut HTML
// ou d'ouvrir une balise. Volontairement NE PAS escape `&` pour éviter le
// double-encoding visible dans les titres légitimes ("Marshall & sons").
export function escapeHtmlText(input: unknown): string {
  if (input === null || input === undefined) return ''
  const str = String(input)
  return str.replace(/[<>"']/g, (c) => HTML_ESCAPE_MAP[c] ?? c)
}

// Valide qu'une URL d'image est exploitable dans un attribut `src=`.
// Refuse javascript:, data:, file:, et tout ce qui n'est pas http(s).
// Refuse aussi les caractères qui briseraient l'attribut HTML (`"`, `>`, espaces non-encodés).
export function safeImageUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed) return null
  if (/[\s"'<>`]/.test(trimmed)) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  return parsed.toString()
}

// Sanitize récursif d'un objet JSON arbitraire. Applique escapeHtmlText à
// toutes les strings, traverse arrays + objects. Utilisé sur landingPageData
// (sortie DeepSeek) avant stockage en DB pour neutraliser une éventuelle
// prompt injection qui aurait fait recopier du HTML dans headline/benefits/etc.
//
// Limite la profondeur pour éviter un stack overflow sur structures circulaires
// (théorique — JSON ne supporte pas, mais on est défensif).
export function sanitizeDeep<T>(value: T, depth = 0): T {
  if (depth > 32) return value
  if (typeof value === 'string') {
    return escapeHtmlText(value) as unknown as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDeep(item, depth + 1)) as unknown as T
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeDeep(v, depth + 1)
    }
    return out as unknown as T
  }
  return value
}

// Décode les entités HTML d'un texte scrapé ("Men&#39;s", "&amp;", "&eacute;")
// en texte brut. Appelé UNE fois, à l'entrée (cleanProduct), avant
// escapeHtmlText — sans ça l'entité source est ré-échappée en sortie et
// s'affiche telle quelle (« Men&#39;s Wool Runner »). QA 2026-12-05.
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç',
  ocirc: 'ô', ucirc: 'û', ugrave: 'ù', icirc: 'î', iuml: 'ï', euml: 'ë',
  rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c',
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', euro: '€',
  trade: '\u2122', reg: '\u00ae', copy: '\u00a9', deg: '°',
}

export function decodeHtmlEntities(input: unknown): string {
  if (input === null || input === undefined) return ''
  return String(input).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code = body[1]?.toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      // Refuse NUL, surrogates et hors plage Unicode
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match
      return String.fromCodePoint(code)
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match
  })
}

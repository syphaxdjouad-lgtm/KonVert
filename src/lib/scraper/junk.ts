// ─── Détection de texte « parasite » (widget, menu, anti-bot) ───────────────
// Cas prod 04/12/2026 : sur AliExpress, la description renvoyée était le lien
// d'accessibilité du header « - [I'm shopping for...](https://www.aliexpress.us/…#search-key) »
// et non le produit. Ce module dit si un texte vient de la page produit ou de
// son habillage (navigation, consentement, captcha).

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&apos;': "'", '&nbsp;': ' ',
}

/** Décode les entités HTML courantes (texte brut, jamais réinjecté en HTML). */
export function decodeBasicEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39|#x27);/gi, (m) => ENTITY_MAP[m.toLowerCase()] ?? m)
}

// Toujours parasite, quelle que soit la longueur du texte.
const STRONG_PATTERNS = [
  /i'?m shopping for/i,
  /robot check/i,
  /\bcaptcha\b/i,
  /enter the characters you see/i,
  /saisissez les caract[eè]res/i,
  /smarter shopping,? better living/i,
  /item temporarily unavailable/i,
  /page (?:not found|introuvable)/i,
  /sorry, we just need to make sure you'?re not a robot/i,
]

// Parasite seulement dans un texte court (un vrai descriptif peut les citer).
const WEAK_PATTERNS = [
  /\bsign in\b/i,
  /\bidentifiez-vous\b/i,
  /\bconnectez-vous\b/i,
  /accept(?:er)? (?:all |tous )?(?:les )?cookies/i,
  /skip to (?:main )?content/i,
  /aller au contenu principal/i,
]

const MD_LINK = /\[[^\]]*\]\([^)]*\)/g

export function isJunkText(raw: string | null | undefined): boolean {
  if (!raw) return false
  const text = decodeBasicEntities(raw).trim()
  if (!text) return false

  if (STRONG_PATTERNS.some((re) => re.test(text))) return true
  if (text.length < 120 && WEAK_PATTERNS.some((re) => re.test(text))) return true

  // Liste de liens markdown (menu, fil d'Ariane, footer).
  if (/^[-*]\s*\[/.test(text)) return true
  const links = text.match(MD_LINK) ?? []
  if (links.length >= 3) return true
  const linkChars = links.reduce((n, l) => n + l.length, 0)
  if (linkChars > 0 && linkChars / text.length > 0.5) return true

  return false
}

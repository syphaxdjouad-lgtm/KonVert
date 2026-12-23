import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { decodeHtmlEntities, escapeAttr } from '@/lib/utils/html'

// Lien d'achat de la page (json_content.buy_url), appliqué au rendu final
// (export, publication). Les gabarits marquent leurs boutons d'achat avec
// `data-cta` ; un <button> marqué devient un vrai lien, sans JavaScript, pour
// fonctionner aussi là où la boutique retire les scripts. Les liens de menu et
// les ancres ne portent pas `data-cta` : ils ne sont jamais touchés.

const MAX_URL_LENGTH = 2048

/** URL d'achat utilisable (https, vrai domaine, sans identifiants), sinon null. */
export function normalizeBuyUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const raw = input.trim()
  if (!raw || raw.length > MAX_URL_LENGTH || /[\s"'<>`\\]/.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (!/^[^.]+(\.[^.]+)+$/.test(url.hostname)) return null
  return url.href
}

export const BUY_URL_INVALID = 'Lien non valide : il doit commencer par https:// (ex. https://ta-boutique.com/products/…).'

/** Message d'erreur du champ, null si le lien est vide ou valide. */
export function buyUrlError(input: string | null | undefined): string | null {
  return input?.trim() && !normalizeBuyUrl(input) ? BUY_URL_INVALID : null
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

/**
 * Lien proposé au client : la page produit d'origine, seulement si elle est sur
 * une de SES boutiques connectées. Jamais une page fournisseur (AliExpress…).
 */
export function suggestBuyUrl(
  productUrl: string | null | undefined,
  storeUrls: readonly (string | null | undefined)[],
): string | null {
  const url = normalizeBuyUrl(productUrl)
  const host = hostOf(url)
  return host && storeUrls.some((store) => hostOf(store) === host) ? url : null
}

// Élément <a>/<button> complet ; les attributs peuvent contenir « > » entre
// guillemets (onclick="…j===0?…").
const CLICKABLE_RE = /<(a|button)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1\s*>/gi
const ATTR_RE = /([^\s"'=<>/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g
const CTA_CSS_ID = 'kvt-cta-css'

// Reprend le rendu par défaut d'un <button> (centrage, pas de soulignement).
// :where() = spécificité nulle : tout style du gabarit l'emporte.
const CTA_CSS = `<style id="${CTA_CSS_ID}">:where(a[data-cta="button"]){display:inline-flex;align-items:center;justify-content:center;gap:.35em;box-sizing:border-box;text-align:center;text-decoration:none;text-transform:none;letter-spacing:normal;line-height:normal;color:inherit;cursor:pointer}</style>`

function parseAttrs(raw: string): { name: string; value: string | null }[] {
  return [...raw.matchAll(ATTR_RE)].map((m) => ({ name: m[1].toLowerCase(), value: m[2] ?? null }))
}

function serializeAttrs(attrs: { name: string; value: string | null }[]): string {
  return attrs.map((a) => (a.value == null ? ` ${a.name}` : ` ${a.name}=${a.value}`)).join('')
}

/** Applique `fn` au balisage, en laissant scripts et styles intacts. */
function mapMarkup(html: string, fn: (chunk: string) => string): string {
  return html
    .split(/(<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>)/i)
    .map((chunk, i) => (i % 2 === 1 ? chunk : fn(chunk)))
    .join('')
}

function normalizeLabel(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' ').replace(/&(?:rarr|nbsp|#x2192);/gi, ' '))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

const BUY_LABEL_KEYS = ['cta.addToCart', 'cta.orderNow', 'cta.buyNow']
const KNOWN_BUY_LABELS = new Set(
  BUY_LABEL_KEYS.flatMap((key) => Object.values(UI_LABELS[key] ?? {})).map((label) => normalizeLabel(String(label))),
)

// Début d'un libellé d'achat écrit par le client (« Je veux mon sérum »).
const BUY_START_RE = /^(?:je (?:le |la |les )?(?:veux|commande|craque|prends)|j['’](?:en profite|ach[eè]te|en veux)|command(?:er|ez|e)\b|achet(?:er|ez)\b|ach[eè]te\b|ajout(?:er|ez|e) au panier|profite[rz]?\b|obten(?:ir|ez)\b|i want|i need|order\b|buy\b|shop now|get (?:it|mine|yours|my|your)\b|add to|(?:lo |la )?quiero|compr(?:ar|a|e)\b|pedir|p[ií]de|(?:jetzt )?(?:kaufen|bestellen)|ich will|(?:lo )?voglio|acquista|compra|ordina|eu quero|quero|encomendar|(?:nu )?(?:kopen|bestellen)|koop\b|bestel\b|ik wil|اشتر|اطلب|أريد|احصل|立即|购买|我要|下单)/
const MAX_BUY_LABEL = 60

/** Destination déjà posée par le client (ancien éditeur) : à respecter. */
function hasRealHref(attrs: { name: string; value: string | null }[]): boolean {
  const href = attrs.find((a) => a.name === 'href')?.value?.replace(/^["']|["']$/g, '').trim() ?? ''
  return /^(https?:|mailto:|tel:)/i.test(href)
}

/**
 * HTML enregistré avant l'arrivée de `data-cta` et non re-rendu (ancien
 * éditeur) : reconnaît les boutons d'achat à leur libellé (celui de la page ou
 * un libellé standard). Un bouton déjà relié par le client reste le sien.
 */
export function markBuyButtons(html: string, ctaLabel?: string | null): string {
  const own = ctaLabel ? normalizeLabel(ctaLabel) : ''
  const exact = markLabels(html, (label) => label === own || KNOWN_BUY_LABELS.has(label), own)
  const { inert, linked } = countBuyButtons(exact)
  if (inert + linked > 0) return exact
  // Aucun libellé connu : le client les a renommés dans l'ancien éditeur.
  return markLabels(html, (label) => label.length <= MAX_BUY_LABEL && BUY_START_RE.test(label), own)
}

function markLabels(html: string, isBuyLabel: (label: string) => boolean, own: string): string {
  return mapMarkup(html, (chunk) =>
    chunk.replace(CLICKABLE_RE, (match, tag: string, rawAttrs: string, inner: string) => {
      const attrs = parseAttrs(rawAttrs)
      if (attrs.some((a) => a.name === 'data-cta')) return match
      const label = normalizeLabel(inner)
      const knownId = attrs.some((a) => a.name === 'id' && /^"(?:kvt-sticky-cta-btn|main-cta)"$/.test(a.value ?? ''))
      if (!knownId && (!label || !isBuyLabel(label))) return match
      // Bouton d'envoi d'un formulaire (newsletter) : pas un achat.
      if (!knownId && label !== own && attrs.some((a) => a.name === 'type' && /submit/i.test(a.value ?? ''))) return match
      // « Commander » du menu qui descend vers une section : navigation.
      const href = attrs.find((a) => a.name === 'href')?.value ?? ''
      if (label !== own && /^["']?#(?!buy\b)[\w-]/.test(href)) return match
      const value = tag.toLowerCase() === 'a' && hasRealHref(attrs) ? '="own"' : ''
      return `<${tag} data-cta${value}${rawAttrs}>${inner}</${tag}>`
    }),
  )
}

export interface BuyButtonCount {
  /** Boutons d'achat sans destination. */
  inert: number
  /** Boutons d'achat qui mènent à une vraie page. */
  linked: number
}

export function countBuyButtons(html: string): BuyButtonCount {
  const count: BuyButtonCount = { inert: 0, linked: 0 }
  mapMarkup(html, (chunk) => {
    for (const m of chunk.matchAll(CLICKABLE_RE)) {
      const attrs = parseAttrs(m[2])
      if (!attrs.some((a) => a.name === 'data-cta')) continue
      if (m[1].toLowerCase() === 'a' && hasRealHref(attrs)) count.linked++
      else count.inert++
    }
    return chunk
  })
  return count
}

/**
 * Relie tous les boutons d'achat (`data-cta`) à `buyUrl`. URL invalide : aucun
 * bouton relié. `target="_top"` : une page posée dans une iframe laisse passer
 * le client au paiement (Shopify refuse d'être affiché dans une iframe).
 */
export function applyBuyLink(html: string, buyUrl: unknown): string {
  const url = normalizeBuyUrl(buyUrl)
  let converted = false
  const out = mapMarkup(html, (chunk) =>
    chunk.replace(CLICKABLE_RE, (match, tag: string, rawAttrs: string, inner: string) => {
      const attrs = parseAttrs(rawAttrs)
      const cta = attrs.find((a) => a.name === 'data-cta')
      if (cta?.value === '"own"' && !attrs.some((a) => a.name === 'target')) return `<${tag}${rawAttrs} target="_top">${inner}</${tag}>`
      if (!url || !cta || cta.value === '"own"') return match
      const isButton = tag.toLowerCase() === 'button' || cta.value === '"button"'
      if (isButton) converted = true
      const kept = attrs.filter(
        (a) => !['data-cta', 'href', 'onclick', 'type', 'target', 'rel', 'disabled', 'role'].includes(a.name),
      )
      return `<a data-cta="${isButton ? 'button' : 'link'}" href="${escapeAttr(url)}" target="_top"${serializeAttrs(kept)}>${inner}</a>`
    }),
  )
  if (!converted || out.includes(`id="${CTA_CSS_ID}"`)) return out
  const head = out.search(/<\/head>/i)
  return head === -1 ? CTA_CSS + out : out.slice(0, head) + CTA_CSS + out.slice(head)
}

import { UI_LABELS } from '@/lib/i18n/ui-labels'
import { decodeHtmlEntities, escapeAttr } from '@/lib/utils/html'
import { readScreen, SCREEN_WIDTHS } from './page-screen'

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
  if (!raw || raw.length > MAX_URL_LENGTH || /[\s"<>`\\]/.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (!/^[^.]+(\.[^.]+)+$/.test(url.hostname)) return null
  // Apostrophe encodée : sans risque dans un attribut entre apostrophes.
  return url.href.replace(/'/g, '%27')
}

/** Où saisir le lien d'achat dans l'éditeur affiché. */
export const BUY_URL_PLACE = process.env.NEXT_PUBLIC_KONVERT_NEW_EDITOR === 'true'
  ? 'dans l’éditeur (bouton Produit)'
  : 'dans le champ « Lien d’achat », en haut de l’éditeur,'

export const BUY_URL_INVALID = 'Lien non valide : il doit commencer par https:// (ex. https://ta-boutique.com/products/…).'

const BUY_URL_BROKEN = 'Lien non valide : il contient un espace, un caractère interdit ou une adresse incomplète. Recopie-le depuis la page de ta boutique.'

/** Message d'erreur du champ, null si le lien est vide ou valide. */
export function buyUrlError(input: string | null | undefined): string | null {
  const raw = input?.trim()
  if (!raw || normalizeBuyUrl(raw)) return null
  return /^https:\/\//i.test(raw) ? BUY_URL_BROKEN : BUY_URL_INVALID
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
const BUY_START_RE = /^(?:je (?:le |la |les )?(?:veux|commande|craque|prends)|je (?:l['’]|les )adopte|j['’](?:en profite|ach[eè]te|en veux)|command(?:er|ez|e)\b|achet(?:er|ez)\b|ach[eè]te\b|ajout(?:er|ez|e) au panier|mettre dans (?:mon|le) panier|(?:en )?profite[rz]?\b|r[ée]serve[rz]? (?:le|la|les|mon|ma|mes)\b|voir l['’]offre$|d[ée]couvrir maintenant$|offrir(?: en cadeau)?$|add$|obten(?:ir|ez)\b|(?:yes,? )?i want|i need|order\b|buy\b|shop now|check ?out(?: now)?$|(?:get|grab|claim|reserve) (?:it|mine|yours|my|your|the)\b|add to|(?:lo |la )?quiero|compr(?:ar|a|e)\b|pedir|p[ií]de|(?:jetzt )?(?:kaufen|bestellen)|in den warenkorb|ich will|(?:lo )?voglio|acquista|compra|ordina|eu quero|quero|encomendar|(?:nu )?(?:kopen|bestellen)|koop\b|bestel\b|in (?:de )?winkelwagen|ik wil|(?:hemen )?sat[ıi]n al|hemen al|sipari[şs] ver|sepete ekle|купить|заказать|оформить заказ|(?:добавить )?в корзину|kup(?: teraz)?$|zam[óo]w|(?:dodaj )?do koszyka|köp|beställ|lägg i|اشتر|شراء|اطلب|للطلب|اضغط هنا للطلب|أريد|احصل|立即|购买|我要|下单|カートに|購入|今すぐ購入|注文する|구매|주문하기|장바구니)/
// Même début, autre intention : information, compte, commande déjà passée.
const NOT_BUY_RE = /savoir plus|learn more|newsletter|guide|suivi|suivre|track|status|histor|avis\b|review|livraison|shipping|retour|return|condition|\bfaq\b|contact|en gros|wholesale|wishlist|favoris|liste d['’]envies|échantillon|comment |how to/
// Mot d'achat ou prix ailleurs dans le libellé : probable, à confirmer.
const MAYBE_BUY_RE = /^get started\b|^start your|panier|\bcart\b|command|achet|achat|\bbuy\b|\border|checkout|réserv|offre\b|\bpayer\b|warenkorb|carrito|comprar|carrello|winkelwagen|sepet|корзин|koszyk|السلة|للطلب|购物车|カート|장바구니|\d\s*(?:\p{Sc}|eur|usd|mad|dzd|tnd|dh|dt|da)(?![\p{L}])|\p{Sc}\s*\d/u
const PRICE_PREFIX_RE = /^(?:\p{Sc}\s*)?\d[\d\s.,]*(?:\p{Sc}|[a-z]{2,3}(?![\p{L}]))?[^\p{L}\p{N}]+/u
const MAX_BUY_LABEL = 60

function readsAsBuy(label: string): boolean {
  if (KNOWN_BUY_LABELS.has(label)) return true
  if (label.length > MAX_BUY_LABEL || NOT_BUY_RE.test(label)) return false
  return BUY_START_RE.test(label) || BUY_START_RE.test(label.replace(PRICE_PREFIX_RE, ''))
}

/** Choix du client, par libellé (`listButtons`) : bouton d'achat ou non. */
export type BuyButtonChoice = Record<string, boolean>

/** Destination déjà posée par le client (ancien éditeur) : à respecter. */
function hasRealHref(attrs: { name: string; value: string | null }[]): boolean {
  const href = attrs.find((a) => a.name === 'href')?.value?.replace(/^["']|["']$/g, '').trim() ?? ''
  return /^(https?:|mailto:|tel:)/i.test(href)
}

type Attrs = { name: string; value: string | null }[]
/** maybe = achat probable mais incertain : à signaler, jamais relié d'office. */
type ButtonKind = 'marked' | 'buy' | 'maybe' | 'other'

function labelOf(attrs: Attrs, inner: string): string {
  const shown = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (normalizeLabel(shown)) return decodeHtmlEntities(shown.replace(/&(?:rarr|#x2192);/gi, '→').replace(/&nbsp;/gi, ' '))
  const aria = attrs.find((a) => a.name === 'aria-label')?.value ?? ''
  return decodeHtmlEntities(aria.replace(/^["']|["']$/g, '')).trim()
}

function buttonKind(tag: string, attrs: Attrs, inner: string, own: string, choice: BuyButtonChoice): ButtonKind {
  if (attrs.some((a) => a.name === 'data-cta')) return 'marked'
  const label = normalizeLabel(labelOf(attrs, inner))
  if (label && Object.hasOwn(choice, label)) return choice[label] ? 'buy' : 'other'
  if (attrs.some((a) => a.name === 'id' && /^"(?:kvt-sticky-cta-btn|main-cta)"$/.test(a.value ?? ''))) return 'buy'
  if (!normalizeLabel(inner)) return 'other'
  if (label === own) return 'buy'
  const buy = readsAsBuy(label)
  // Bouton d'envoi d'un formulaire : souvent une newsletter, à confirmer.
  if (attrs.some((a) => a.name === 'type' && /submit/i.test(a.value ?? ''))) return buy ? 'maybe' : 'other'
  // « Commander » du menu qui descend vers une section : navigation. Un libellé
  // écrit par le client sur une ancre peut être son bouton : à confirmer.
  const href = attrs.find((a) => a.name === 'href')?.value ?? ''
  if (/^["']?#(?!buy\b)[\w-]/.test(href)) return buy && !KNOWN_BUY_LABELS.has(label) && label.includes(' ') ? 'maybe' : 'other'
  if (buy) return 'buy'
  const inert = !(tag.toLowerCase() === 'a' && hasRealHref(attrs)) &&
    !attrs.some((a) => a.name === 'onclick' && !/^["']?(?:event\.preventDefault\(\);?|return false;?)?["']?$/.test(a.value ?? ''))
  return inert && label.length <= MAX_BUY_LABEL && MAYBE_BUY_RE.test(labelOf(attrs, inner).toLowerCase()) && !NOT_BUY_RE.test(label) ? 'maybe' : 'other'
}

const SCRIPT_OR_STYLE_RE = /<(script|style)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi

interface FoundButton {
  /** Position de la balise ouvrante dans le HTML. */
  index: number
  tag: string
  rawAttrs: string
  key: string
  label: string
  kind: ButtonKind
  /** Vu par le visiteur, à chaque largeur de SCREEN_WIDTHS. */
  screens: boolean[]
}

/**
 * Boutons et liens de la page, dans l'ordre. Un texte relié à un endroit vaut
 * pour tous les boutons de même texte : le client raisonne par texte, et la
 * liste de choix aussi.
 */
function findButtons(html: string, ctaLabel: string | null | undefined, choice: BuyButtonChoice): FoundButton[] {
  const own = ctaLabel ? normalizeLabel(ctaLabel) : ''
  const screen = readScreen(html)
  // Même longueur : les positions restent celles du HTML d'origine.
  const markup = html.replace(SCRIPT_OR_STYLE_RE, (m) => ' '.repeat(m.length))
  const found = [...markup.matchAll(CLICKABLE_RE)].map((m): FoundButton => {
    const attrs = parseAttrs(m[2]!)
    const label = labelOf(attrs, m[3]!)
    return {
      index: m.index, tag: m[1]!, rawAttrs: m[2]!, label, key: normalizeLabel(label),
      kind: buttonKind(m[1]!, attrs, m[3]!, own, choice),
      screens: screen.get(m.index)?.visible ?? SCREEN_WIDTHS.map(() => false),
    }
  })
  const linked = new Set(found.filter((b) => b.kind === 'buy' || b.kind === 'marked').map((b) => b.key))
  for (const b of found) if (b.key && b.kind !== 'marked' && linked.has(b.key)) b.kind = 'buy'
  return found
}

/**
 * HTML enregistré avant l'arrivée de `data-cta` et non re-rendu (ancien
 * éditeur) : reconnaît les boutons d'achat au choix du client, sinon à leur
 * libellé. Un bouton déjà relié par le client reste le sien.
 */
export function markBuyButtons(html: string, ctaLabel?: string | null, choice: BuyButtonChoice = {}): string {
  let out = ''
  let from = 0
  for (const b of findButtons(html, ctaLabel, choice)) {
    if (b.kind !== 'buy') continue
    const at = b.index + 1 + b.tag.length
    const own = b.tag.toLowerCase() === 'a' && hasRealHref(parseAttrs(b.rawAttrs)) ? '="own"' : ''
    out += `${html.slice(from, at)} data-cta${own}`
    from = at
  }
  return out + html.slice(from)
}

export interface PageButton {
  key: string
  label: string
  buy: boolean
  /** Marqué par le gabarit : toujours un bouton d'achat. */
  locked: boolean
  /** Affiché sur au moins un écran (la barre collante a perdu son script). */
  visible: boolean
}

/** Boutons et liens de la page, une fois par libellé, pour que le client choisisse. */
export function listButtons(html: string, ctaLabel?: string | null, choice: BuyButtonChoice = {}): PageButton[] {
  const found = new Map<string, PageButton>()
  for (const { key, label, kind, screens } of findButtons(html, ctaLabel, choice)) {
    if (!key) continue
    const button = found.get(key) ?? { key, label, buy: false, locked: false, visible: false }
    button.buy ||= kind === 'buy' || kind === 'marked'
    button.locked ||= kind === 'marked'
    button.visible ||= screens.includes(true)
    found.set(key, button)
  }
  return [...found.values()]
}

/** Libellés probablement d'achat, ni reliés ni écartés par le client. */
export function unsureButtons(html: string, ctaLabel?: string | null, choice: BuyButtonChoice = {}): string[] {
  const labels = new Map<string, string>()
  for (const b of findButtons(html, ctaLabel, choice)) if (b.kind === 'maybe' && !labels.has(b.key)) labels.set(b.key, b.label)
  return [...labels.values()]
}

/**
 * true si le visiteur voit un bouton d'achat, sur téléphone comme sur
 * ordinateur. Choix déjà validé par le client : un des deux écrans suffit.
 */
export function showsBuyButton(html: string, ctaLabel?: string | null, choice: BuyButtonChoice = {}): boolean {
  const buys = findButtons(html, ctaLabel, choice).filter((b) => b.kind === 'buy' || b.kind === 'marked')
  const seen = SCREEN_WIDTHS.map((_, i) => buys.some((b) => b.screens[i]))
  return Object.keys(choice).length > 0 ? seen.includes(true) : seen.every(Boolean)
}

export const unsureButtonsMessage = (labels: string[]) =>
  `Ces boutons ressemblent à des boutons d’achat, mais ne mènent pas à ton lien : ${labels.map((l) => `« ${l} »`).join(', ')}.`

/** Lit un choix enregistré ; toute autre forme est ignorée. */
export function readBuyChoice(value: unknown): BuyButtonChoice {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter((e): e is [string, boolean] => typeof e[1] === 'boolean'))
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

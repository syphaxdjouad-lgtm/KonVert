import { EDITOR_STYLE_ID } from '@/lib/templates/example-marker'
import { PROMISE_STYLE_ID, PROMISE_SCRIPT_ID } from '@/lib/templates/promise-marker'
import { PRICE_MISSING_LABEL, toAmount } from '@/lib/utils/price'
import { applyBuyLink, countBuyButtons, listButtons, markBuyButtons, normalizeBuyUrl, readBuyChoice, unsureButtons } from './buy-link'
import { isGrapesHtml, renderPage, type StoredPage } from './render-stored-page'

// Sortie finale d'une page (export HTML, push Shopify / WooCommerce / YouCan,
// aperçu public) : aucune trace de l'éditeur ne doit partir chez le client
// (QA prod 06/12 : data-kvt-example et data-kvt-price-missing dans l'export).
//
// data-kvt-compat est conservé : c'est le marqueur d'idempotence de la
// feuille anti-débordement mobile (injectCompatCss), nécessaire au rendu.

/** Attributs posés pour l'éditeur uniquement (badges, repères, sélection). */
export const EDITOR_ONLY_ATTRS = [
  'data-kvt-example',
  'data-kvt-verify',
  'data-kvt-price-missing',
  'data-kvt-section-id',
  'data-kvt-visual-settings',
] as const

const EDITOR_ATTR_RE = new RegExp(
  `\\s(?:${EDITOR_ONLY_ATTRS.join('|')})(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+))?(?=[\\s/>])`,
  'g',
)

// Feuille + script des badges « Exemple — à remplacer » (withExampleBadges),
// au cas où un HTML d'aperçu éditeur aurait été enregistré tel quel.
const BADGE_STYLE_RE = new RegExp(`<style id="${EDITOR_STYLE_ID}">[\\s\\S]*?</style>\\s*`, 'g')
const BADGE_SCRIPT_RE = new RegExp(`<script id="${EDITOR_STYLE_ID}-anchor">[\\s\\S]*?</script>\\s*`, 'g')
// Repère « Promesse à vérifier » (withPromiseFlags) : feuille + script.
const PROMISE_STYLE_RE = new RegExp(`<style id="${PROMISE_STYLE_ID}">[\\s\\S]*?</style>\\s*`, 'g')
const PROMISE_SCRIPT_RE = new RegExp(`<script id="${PROMISE_SCRIPT_ID}">[\\s\\S]*?</script>\\s*`, 'g')

/** Retire tout le balisage propre à l'éditeur d'un HTML de page. */
export function stripEditorMarkup(html: string): string {
  return html
    .replace(BADGE_STYLE_RE, '')
    .replace(BADGE_SCRIPT_RE, '')
    .replace(PROMISE_STYLE_RE, '')
    .replace(PROMISE_SCRIPT_RE, '')
    .replace(EDITOR_ATTR_RE, '')
}

/** true si la page affiche encore le repère « Prix à compléter ». */
export function hasMissingPrice(html: string): boolean {
  return html.includes('data-kvt-price-missing') || html.includes(PRICE_MISSING_LABEL)
}

// Les messages citent ce que l'éditeur affiché propose vraiment.
const NEW_EDITOR = process.env.NEXT_PUBLIC_KONVERT_NEW_EDITOR === 'true'

export const PRICE_MISSING_EXPORT_ERROR = NEW_EDITOR
  ? 'Renseigne le prix du produit dans l’éditeur (bouton Produit) avant d’exporter ou de publier cette page.'
  : 'Cette page n’a pas de prix. Écris-le directement dans la page, clique sur « Sauvegarder », puis exporte-la ou publie-la.'

/** Où saisir le lien d'achat dans l'éditeur affiché. */
export const BUY_URL_PLACE = NEW_EDITOR ? 'dans l’éditeur (bouton Produit)' : 'dans le champ « Lien d’achat », en haut de l’éditeur,'

export const BUY_URL_MISSING_EXPORT_ERROR =
  `Ajoute le lien d’achat ${BUY_URL_PLACE} avant d’exporter ou de publier cette page : sans lui, ses boutons d’achat ne mènent nulle part.`

export const PRICE_MISSING_FROZEN_ERROR = !NEW_EDITOR ? PRICE_MISSING_EXPORT_ERROR :
  'Cette page n’affiche aucun prix, et son contenu ne peut plus être modifié ici. Génère-la de nouveau avant de l’exporter ou de la publier.'

export const BUY_BUTTON_MISSING_ERROR =
  'Aucun bouton d’achat n’a été reconnu sur cette page : tes visiteurs ne pourraient pas commander. Génère la page de nouveau.'

export const BUY_BUTTON_CHOICE_ERROR =
  'Aucun bouton d’achat n’a été reconnu sur cette page. Ouvre-la dans l’éditeur et choisis-le dans la liste de ses boutons.'

export type ExportBlockCode = 'PRICE_MISSING' | 'BUY_URL_MISSING' | 'BUY_BUTTON_MISSING' | 'BUY_BUTTON_CHOICE'

export type ExportResult =
  /** unsure : boutons d'achat probables non reliés, à montrer au client. */
  | { ok: true; html: string; unsure: string[] }
  | { ok: false; code: ExportBlockCode; message: string }

type SellableJson = {
  price?: string | null
  currency?: string | null
  cta?: string
  buy_url?: unknown
  buy_buttons?: unknown
  copy?: unknown
  product?: { price?: string | null }
}

function sellableJson(page: StoredPage): SellableJson | null {
  const json = page.json_content
  return json && typeof json === 'object' && !Array.isArray(json) ? (json as SellableJson) : null
}

// Montant affiché avec sa devise, dans un HTML conservé tel quel.
const SHOWN_PRICE_RE = /\d\s*(?:\p{Sc}|&euro;|(?:EUR|USD|GBP|CHF|MAD|DZD|TND|DH|DT|DA)\b)|(?:\p{Sc}|&euro;)\s*\d/u

/**
 * true si le prix manque dans les données : la plupart des gabarits masquent
 * alors le bloc prix, sans repère visible. Une page retouchée dans l'ancien
 * éditeur porte son prix dans le HTML : seul le repère affiché compte.
 */
function hasNoPriceData(page: StoredPage, json: SellableJson | null, kept: string | null): boolean {
  if (!json || isGrapesHtml(page.html_content)) return false
  if (kept !== null && SHOWN_PRICE_RE.test(kept.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>|<[^>]+>/gi, ' '))) return false
  const amount = toAmount(json.copy ? json.product?.price : json.price, json.currency)
  return amount == null || amount <= 0
}

/**
 * HTML prêt à partir chez le client. Bloque (au lieu de masquer) une page
 * sans prix ou sans lien d'achat : elle ne permettrait pas de vendre.
 */
export function renderPageForExport(page: StoredPage): ExportResult {
  const json = sellableJson(page)
  const { html: rendered, rerendered } = renderPage(page)
  if (hasMissingPrice(rendered) || hasNoPriceData(page, json, rerendered ? null : rendered)) {
    // Sans HTML stocké, un rendu en échec se corrige encore dans l'éditeur.
    const frozen = !rerendered && !!page.html_content
    return { ok: false, code: 'PRICE_MISSING', message: frozen ? PRICE_MISSING_FROZEN_ERROR : PRICE_MISSING_EXPORT_ERROR }
  }
  // HTML conservé tel quel : boutons reconnus à leur libellé.
  const choice = readBuyChoice(json?.buy_buttons)
  const html = rerendered ? rendered : markBuyButtons(rendered, json?.cta, choice)
  if (!rerendered) {
    const { inert, linked } = countBuyButtons(html)
    if (inert + linked === 0 && listButtons(html).length > 0) return { ok: false, code: 'BUY_BUTTON_CHOICE', message: BUY_BUTTON_CHOICE_ERROR }
  }
  const buyUrl = normalizeBuyUrl(json?.buy_url)
  if (!buyUrl) {
    const { inert, linked } = countBuyButtons(html)
    // Boutons déjà reliés à la main dans l'ancien éditeur : rien à compléter.
    if (inert > 0 || linked === 0) {
      return { ok: false, code: 'BUY_URL_MISSING', message: BUY_URL_MISSING_EXPORT_ERROR }
    }
  }
  const linkedHtml = applyBuyLink(html, buyUrl)
  if (countBuyButtons(linkedHtml).linked === 0) {
    return { ok: false, code: 'BUY_BUTTON_MISSING', message: BUY_BUTTON_MISSING_ERROR }
  }
  return { ok: true, html: stripEditorMarkup(linkedHtml), unsure: rerendered ? [] : unsureButtons(rendered, json?.cta, choice) }
}

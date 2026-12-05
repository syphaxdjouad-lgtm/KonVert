import { EDITOR_STYLE_ID } from '@/lib/templates/example-marker'
import { PROMISE_STYLE_ID, PROMISE_SCRIPT_ID } from '@/lib/templates/promise-marker'
import { PRICE_MISSING_LABEL } from '@/lib/utils/price'
import { renderStoredPage, type StoredPage } from './render-stored-page'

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

export const PRICE_MISSING_EXPORT_ERROR =
  'Renseigne le prix du produit dans l’éditeur avant d’exporter ou de publier cette page : elle affiche encore « Prix à compléter ».'

export type ExportResult =
  | { ok: true; html: string }
  | { ok: false; code: 'PRICE_MISSING'; message: string }

/**
 * HTML prêt à partir chez le client. Bloque (au lieu de masquer) une page
 * sans prix : une fiche produit publiée sans prix, ou avec un prix barré
 * seul, induirait l'acheteur en erreur — le client doit le renseigner.
 */
export function renderPageForExport(page: StoredPage): ExportResult {
  const html = renderStoredPage(page)
  if (hasMissingPrice(html)) {
    return { ok: false, code: 'PRICE_MISSING', message: PRICE_MISSING_EXPORT_ERROR }
  }
  return { ok: true, html: stripEditorMarkup(html) }
}

import type { LandingPageData } from '@/types'
import type { SectionInstance, VisualSettings, GlobalStyles } from '@/types/editor'
import { TEMPLATES, renderTemplate } from '@/lib/templates'
import { isV3Style, renderV3Json, v3Sections } from './v3-page'
import { upgradeLegacyHtml } from './upgrade-legacy-html'

// Chemin unique pour servir une page enregistrée (export HTML, push Shopify /
// WooCommerce / YouCan, aperçu public, ouverture dans l'éditeur).
//
// json_content contient les données de la page (LandingPageData), le gabarit
// (_template_slug), l'état de l'éditeur (_editor_state : ordre, sections
// masquées, réglages visuels, accent) et les textes modifiés (fusionnés par
// buildJsonForDb). Quand ces données suffisent, on RE-REND la page avec le
// moteur actuel : elle profite de tous les correctifs de gabarit. Sinon
// (page V3 sans ordre de sections connu, gabarit inconnu, page retouchée dans l'ancien éditeur
// GrapesJS dont les modifications ne vivent que dans le HTML), on garde le
// HTML et on lui applique la passe de mise à niveau idempotente.

export interface StoredPage {
  html_content: string | null
  json_content: unknown
}

type StoredJson = LandingPageData & {
  _template_slug?: string
  _engine?: string
  _solo_accent?: string
  _editor_state?: {
    sectionOrder?: SectionInstance[]
    visualSettings?: VisualSettings
    globalStyles?: GlobalStyles
  }
}

const RERENDERABLE = new Set(TEMPLATES.map((tpl) => tpl.id))

// Sortie de l'ancien éditeur GrapesJS (GrapesEditor.handleSave) : les
// retouches du client n'existent que dans ce HTML → jamais re-rendu.
const GRAPES_PREFIX = '<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>'

export function isGrapesHtml(html: string | null | undefined): boolean {
  return !!html && html.trimStart().startsWith(GRAPES_PREFIX)
}

function asJson(value: unknown): StoredJson | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as StoredJson) : null
}

// Données réduites au gabarit ou au lien d'achat (page enregistrée sans ses
// données) : les re-rendre produirait une page vide.
function hasContent(json: StoredJson): boolean {
  return [json.product_name, json.headline].some((text) => typeof text === 'string' && text.trim() !== '')
}

/** Mode de rendu retenu pour une page (exposé pour les tests et le rapport). */
export function storedPageMode(page: StoredPage): 'rerender' | 'upgrade' {
  const json = asJson(page.json_content)
  if (!json) return 'upgrade'
  if (isV3Style(json._template_slug)) {
    return !isGrapesHtml(page.html_content) && v3Sections(json, page.html_content) ? 'rerender' : 'upgrade'
  }
  if (json._engine === 'v3') return 'upgrade'
  if (!json._template_slug || !hasContent(json)) return 'upgrade'
  // Pas d'HTML (sauvegarde de l'éditeur) : renderTemplate gère aussi les alias.
  if (!page.html_content) return 'rerender'
  if (!RERENDERABLE.has(json._template_slug)) return 'upgrade'
  if (isGrapesHtml(page.html_content)) return 'upgrade'
  return 'rerender'
}

/** Rend le JSON d'une page exactement comme l'éditeur et la génération. */
export function renderPageFromJson(json: StoredJson, slug: string): string {
  const editor = json._editor_state
  const accent = editor?.globalStyles?.accent ?? json._solo_accent
  const globalStyles: GlobalStyles | undefined =
    editor?.globalStyles || accent ? { ...(editor?.globalStyles ?? {}), ...(accent ? { accent } : {}) } : undefined
  return renderTemplate(slug, json, {
    ...(editor?.sectionOrder ? { sectionOrder: editor.sectionOrder } : {}),
    ...(editor?.visualSettings ? { visualSettings: editor.visualSettings } : {}),
    ...(globalStyles ? { globalStyles } : {}),
  })
}

const upgradeContext = (json: StoredJson | null) => ({
  lang: json?.language,
  images: Array.isArray(json?.images) ? json.images : undefined,
  price: json?.price,
  originalPrice: json?.original_price,
  currency: json?.currency,
})

/** HTML recalculé depuis les données. Lève si la page ne peut pas l'être. */
export function rerenderPage(page: StoredPage): string {
  const json = asJson(page.json_content)
  if (!json || storedPageMode(page) !== 'rerender') throw new Error('Page non re-rendable depuis ses données')
  const html = renderV3Json(json, page.html_content) ?? renderPageFromJson(json, json._template_slug as string)
  if (!html) throw new Error('Rendu vide')
  return upgradeLegacyHtml(html, upgradeContext(json))
}

/** HTML stocké, mis à niveau sans être recalculé. */
export function keepStoredHtml(page: StoredPage): string {
  return upgradeLegacyHtml(page.html_content ?? '', upgradeContext(asJson(page.json_content)))
}

/** HTML à jour, et s'il vient des données (`rerendered`) ou du HTML stocké. */
export function renderPage(page: StoredPage): { html: string; rerendered: boolean } {
  if (storedPageMode(page) === 'rerender') {
    try {
      return { html: rerenderPage(page), rerendered: true }
    } catch (err) {
      console.error('[renderPage] re-render failed, using stored HTML', err)
    }
  }
  return { html: keepStoredHtml(page), rerendered: false }
}

/** HTML à jour d'une page enregistrée. Ne lève jamais : au pire, HTML stocké. */
export function renderStoredPage(page: StoredPage): string {
  return renderPage(page).html
}

/**
 * Page dont le contenu ne vit que dans son HTML (retouchée dans l'ancien
 * éditeur, trop ancienne, données absentes ou incomplètes) : la recalculer le
 * perdrait. L'éditeur garde ce HTML et ne propose que le titre et le lien.
 */
export function isFrozenPage(page: StoredPage): boolean {
  return !!page.html_content && !renderPage(page).rerendered
}

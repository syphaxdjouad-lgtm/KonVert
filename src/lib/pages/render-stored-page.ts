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

/** Mode de rendu retenu pour une page (exposé pour les tests et le rapport). */
export function storedPageMode(page: StoredPage): 'rerender' | 'upgrade' {
  const json = asJson(page.json_content)
  if (!json) return 'upgrade'
  if (isV3Style(json._template_slug)) {
    return !isGrapesHtml(page.html_content) && v3Sections(json, page.html_content) ? 'rerender' : 'upgrade'
  }
  if (json._engine === 'v3') return 'upgrade'
  if (!json._template_slug) return 'upgrade'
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

/** HTML à jour d'une page enregistrée. Ne lève jamais : au pire, HTML stocké. */
export function renderStoredPage(page: StoredPage): string {
  const json = asJson(page.json_content)
  const ctx = {
    lang: json?.language,
    images: Array.isArray(json?.images) ? json.images : undefined,
    price: json?.price,
    originalPrice: json?.original_price,
    currency: json?.currency,
  }
  if (json && storedPageMode(page) === 'rerender') {
    try {
      return upgradeLegacyHtml(renderV3Json(json, page.html_content) ?? renderPageFromJson(json, json._template_slug as string), ctx)
    } catch (err) {
      console.error('[renderStoredPage] re-render failed, using stored HTML', err)
    }
  }
  return upgradeLegacyHtml(page.html_content ?? '', ctx)
}

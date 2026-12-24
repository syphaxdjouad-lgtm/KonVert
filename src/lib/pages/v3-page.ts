import { STYLE_IDS } from '@/lib/styles'
import type { StyleId } from '@/lib/styles/types'
import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import { shouldRenderSection } from '@/lib/sections-v3/display-rules'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import type { V3PageData, V3SectionKey } from '@/types/v3'

// V3 pages (the ten "styles") store their data under product/copy instead of
// the flat LandingPageData. renderPageV3 is pure, so a stored page can be
// rendered again from its data, in the editor as well as at export.

export type V3Section = { id: string; key: V3SectionKey; visible: boolean }

type V3Json = V3PageData & {
  _template_slug: StyleId
  _editor_state?: { sectionOrder?: { id: string; key: string; visible: boolean }[] }
}

export function isV3Style(slug: unknown): slug is StyleId {
  return typeof slug === 'string' && (STYLE_IDS as readonly string[]).includes(slug)
}

const isV3Key = (key: string): key is V3SectionKey => (DEFAULT_SECTION_ORDER_V3 as readonly string[]).includes(key)

// The _engine marker is lost when a page is saved right after its generation:
// the style and the shape of the data are what identifies a V3 page.
function asV3(json: unknown): V3Json | null {
  if (!json || typeof json !== 'object') return null
  const { _template_slug, product, copy, images } = json as Partial<V3Json>
  return isV3Style(_template_slug) && !!product && typeof product === 'object' && typeof product.title === 'string'
    && !!copy && typeof copy === 'object' && Array.isArray(images)
    ? (json as V3Json)
    : null
}

/**
 * Sections of a V3 page, in order; null when the page cannot be rendered from
 * its data. The order comes from the editor, else from the stored HTML (older
 * saves carry an unrelated order, built for the other templates). Pages stored
 * before sections were tagged have neither: their HTML is kept as it is.
 */
export function v3Sections(json: unknown, storedHtml?: string | null): V3Section[] | null {
  const data = asV3(json)
  if (!data) return null
  const saved = data._editor_state?.sectionOrder
  if (saved?.length && saved.every(s => isV3Key(s.key))) return saved as V3Section[]

  const shown = [...(storedHtml ?? '').matchAll(/<section[^>]*\sdata-section-id="([a-z_]+)"/g)].map(m => m[1]!).filter(isV3Key)
  if (shown.length === 0) return null
  // Sections left out at generation stay available, hidden.
  const others = DEFAULT_SECTION_ORDER_V3.filter(key => !shown.includes(key) && shouldRenderSection(key, data))
  return [
    ...shown.map(key => ({ id: key, key, visible: true })),
    ...others.map(key => ({ id: key, key, visible: false })),
  ]
}

/** HTML of a V3 page from its data, or null when it cannot be rebuilt. */
export function renderV3Json(json: unknown, storedHtml?: string | null): string | null {
  const data = asV3(json)
  const sections = v3Sections(json, storedHtml)
  if (!data || !sections) return null
  return renderPageV3(data._template_slug, data, sections.filter(s => s.visible))
}

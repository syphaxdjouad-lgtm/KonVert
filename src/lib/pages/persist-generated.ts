import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { TEMPLATES } from '@/lib/templates'
import { STYLE_IDS } from '@/lib/styles'
import { decodeHtmlEntities } from '@/lib/utils/html'
import { normalizeBuyUrl } from './buy-link'
import { rerenderPage } from './render-stored-page'
import { newPageTarget, savePageRow } from './save-page'

// A generated page is stored by the server before it is delivered, so that a
// credit is never spent on a page that a closed tab or a cut connection loses.

const STYLES = new Set<string>([...TEMPLATES.map((tpl) => tpl.id), ...STYLE_IDS])
const ATTEMPT_TIMEOUT_MS = 4_000

/** Choices of the wizard that only matter to the stored page. */
export const generatedPageSchema = z.object({
  style: z.string().refine((id) => STYLES.has(id)),
  accent: z.string().max(40).nullish(),
  buy_url: z.string().nullish(),
  product_url: z.string().max(4096).nullish(),
  images: z.array(z.string().max(4096)).max(200).nullish(),
})
export type GeneratedPageInput = z.infer<typeof generatedPageSchema>

/** `html` is given by the V3 engine; other pages are rendered from their data. */
export type GeneratedContent = { data: object; html?: string }

// Postgres refuses NUL characters and unpaired surrogates in text and jsonb.
const UNSTORABLE_RE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
const storable = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value, (_key, v) => (typeof v === 'string' ? v.replace(UNSTORABLE_RE, '') : v))) as T

export function generatedPageRow(input: GeneratedPageInput, { data, html }: GeneratedContent) {
  const content = data as { product_name?: string; product?: { title?: string }; images?: string[] }
  const buyUrl = normalizeBuyUrl(input.buy_url)
  const json = {
    ...content,
    ...(buyUrl ? { buy_url: buyUrl } : {}),
    _template_slug: input.style,
    ...(html !== undefined
      ? { _engine: 'v3' }
      : {
          ...(input.images?.length ? { images: [...input.images, ...(content.images ?? [])] } : {}),
          ...(input.style === 'etec-solo' && input.accent ? { _solo_accent: input.accent } : {}),
        }),
  }
  return storable({
    title: decodeHtmlEntities((html === undefined ? content.product_name : content.product?.title) || '').trim() || 'Nouvelle page',
    html_content: html ?? rerenderPage({ html_content: null, json_content: json }),
    json_content: json as Record<string, unknown>,
  })
}

/** Stores the page, with one more attempt on failure. Returns its id. */
export async function persistGeneratedPage(
  supabase: SupabaseClient,
  userId: string,
  input: GeneratedPageInput,
  content: GeneratedContent,
): Promise<string> {
  const row = generatedPageRow(input, content)
  const target = newPageTarget() // same id for both attempts: never two pages
  const save = () => savePageRow(supabase, target, row, async () => ({ user_id: userId, product_url: storable(input.product_url || null) }), ATTEMPT_TIMEOUT_MS)
  try {
    return await save()
  } catch (err) {
    console.error('[persistGeneratedPage] first attempt failed', err)
    return save()
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { ShopifyClient, ShopifyUserError, decryptToken, isValidShopDomain } from '@/lib/shopify'
import { createClient } from '@/lib/supabase/server'
import { injectTracker } from '@/lib/analytics/tracker'
import { renderPageForExport } from '@/lib/pages/export-page'
import { getAppUrl } from '@/lib/env'
import { reusablePublishedId, updateOrRecreate } from '@/lib/pages/publish-target'
import { decodeHtmlEntities } from '@/lib/utils/html'
import { buyLinkWarning } from '@/lib/pages/buy-link-check'
import { readPushBody, reportPushSaveError, PUSH_SAVE_WARNING } from '@/lib/pages/push-helpers'

export const maxDuration = 30

// POST /api/shopify/push
// Body: { store_id, page_id } — publie une page KONVERT dans le store Shopify
export async function POST(req: NextRequest) {
  try {
    const body = await readPushBody(req)
    if (!body) {
      return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })
    }
    const { store_id, page_id } = body

    if (typeof store_id !== 'string' || typeof page_id !== 'string' || !store_id || !page_id) {
      return NextResponse.json({ error: 'store_id et page_id requis' }, { status: 400 })
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    // Récupérer le store (appartient bien à l'utilisateur)
    const { data: store, error: storeErr } = await supabase
      .from('stores')
      .select('*')
      .eq('id', store_id)
      .eq('user_id', user.id)
      .eq('platform', 'shopify')
      .single()

    if (storeErr || !store) {
      return NextResponse.json({ error: 'Store Shopify introuvable' }, { status: 404 })
    }

    const shopDomain = String(store.store_url).replace(/^https:\/\//, '').replace(/\/$/, '')
    if (!isValidShopDomain(shopDomain)) {
      return NextResponse.json({ error: 'Domaine Shopify invalide — reconnecte ta boutique' }, { status: 400 })
    }

    // Récupérer la page KONVERT
    const { data: page, error: pageErr } = await supabase
      .from('pages')
      .select('*')
      .eq('id', page_id)
      .eq('user_id', user.id)
      .single()

    if (pageErr || !page) {
      return NextResponse.json({ error: 'Page introuvable' }, { status: 404 })
    }

    if (!page.html_content) {
      return NextResponse.json({ error: 'Page sans contenu HTML — génère la landing page d\'abord' }, { status: 400 })
    }

    // Injecter le script de tracking dans le HTML
    // Sortie finale : sans balisage éditeur, et jamais sans prix.
    const exported = renderPageForExport(page)
    if (!exported.ok) {
      return NextResponse.json({ error: exported.message, code: exported.code }, { status: 422 })
    }
    const appUrl    = getAppUrl()
    const trackedHtml = injectTracker(exported.html, page_id, appUrl)

    // Décrypter le token et pusher sur Shopify
    const accessToken = decryptToken(store.access_token)
    const client      = new ShopifyClient(shopDomain, accessToken)

    let result: { id: number; url: string }

    // ID Shopify stocké dans une colonne dédiée — plus fiable que reparser
    // l'URL stockée (qui peut avoir été éditée dans le store).
    // published_id is text since 20261209 (number before): normalise.
    const existingId = Number(reusablePublishedId(page, store_id) ?? 0) || 0

    // Titles are stored HTML-escaped; stores expect plain text.
    const title  = decodeHtmlEntities(page.title || '')
    const create = () => client.createPage(title, trackedHtml)

    if (existingId) {
      const recreated = await updateOrRecreate(
        () => client.updatePage(existingId, title, trackedHtml),
        (err) => err instanceof Error && /^Shopify API 404:|\(code 404\)/.test(err.message),
        create,
      )
      result = recreated ?? { id: existingId, url: page.published_url || '' }
    } else {
      result = await create()
    }

    // Sauvegarder l'URL ET l'ID natif Shopify
    const { error: saveErr } = await supabase
      .from('pages')
      .update({ published_url: result.url, published_id: String(result.id), store_id, status: 'published' })
      .eq('id', page_id)
    if (saveErr) await reportPushSaveError('api/shopify/push', saveErr.message, page_id)

    const warning = saveErr ? PUSH_SAVE_WARNING : await buyLinkWarning(page)
    return NextResponse.json({
      success: true,
      ...(warning && { warning }),
      data: { shopify_page_id: result.id, url: result.url },
    })
  } catch (err) {
    console.error('[shopify/push]', err)
    const Sentry = await import('@sentry/nextjs').catch(() => null)
    Sentry?.captureException(err, { tags: { route: 'api/shopify/push' } })
    return NextResponse.json(
      { error: err instanceof ShopifyUserError ? err.message : 'Erreur Shopify. Réessaie ou contacte le support.' },
      { status: 500 }
    )
  }
}

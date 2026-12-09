import { NextRequest, NextResponse } from 'next/server'
import { WooCommerceClient, WooCommerceError, decryptCredentials } from '@/lib/woocommerce'
import { createClient } from '@/lib/supabase/server'
import { injectTracker } from '@/lib/analytics/tracker'
import { renderPageForExport } from '@/lib/pages/export-page'
import { getAppUrl } from '@/lib/env'
import { reusablePublishedId } from '@/lib/pages/publish-target'
import { readPushBody, reportPushSaveError, PUSH_SAVE_WARNING } from '@/lib/pages/push-helpers'

export const maxDuration = 30

// POST /api/woocommerce/push
// Body: { store_id, page_id }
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

    // Récupérer le store WooCommerce de l'utilisateur
    const { data: store, error: storeErr } = await supabase
      .from('stores')
      .select('*')
      .eq('id', store_id)
      .eq('user_id', user.id)
      .eq('platform', 'woocommerce')
      .single()

    if (storeErr || !store) {
      return NextResponse.json({ error: 'Store WooCommerce introuvable' }, { status: 404 })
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
      return NextResponse.json(
        { error: 'Page sans contenu HTML — génère la landing page d\'abord' },
        { status: 400 }
      )
    }

    // Injecter le script de tracking
    // Sortie finale : sans balisage éditeur, et jamais sans prix.
    const exported = renderPageForExport(page)
    if (!exported.ok) {
      return NextResponse.json({ error: exported.message, code: exported.code }, { status: 422 })
    }
    const appUrl      = getAppUrl()
    const trackedHtml = injectTracker(exported.html, page_id, appUrl)

    // Décrypter les credentials et pusher
    const { consumerKey, consumerSecret } = decryptCredentials(store.access_token)
    const client = new WooCommerceClient(store.store_url, consumerKey, consumerSecret)

    let result: { id: number; url: string }

    // ID WordPress stocké dans published_id — plus fiable que reparser l'URL.
    // published_id is text since 20261209 (number before): normalise.
    const existingId = Number(reusablePublishedId(page, store_id) ?? 0) || 0

    if (existingId) {
      await client.updatePage(existingId, page.title, trackedHtml)
      result = { id: existingId, url: page.published_url || '' }
    } else {
      result = await client.createPage(page.title, trackedHtml)
    }

    // Mettre à jour la page en DB (URL + ID natif)
    const { error: saveErr } = await supabase
      .from('pages')
      .update({ published_url: result.url, published_id: String(result.id), store_id, status: 'published' })
      .eq('id', page_id)
    if (saveErr) await reportPushSaveError('api/woocommerce/push', saveErr.message, page_id)

    return NextResponse.json({
      success: true,
      ...(saveErr && { warning: PUSH_SAVE_WARNING }),
      data: { wp_page_id: result.id, url: result.url },
    })
  } catch (err) {
    console.error('[woocommerce/push]', err)
    const Sentry = await import('@sentry/nextjs').catch(() => null)
    Sentry?.captureException(err, { tags: { route: 'api/woocommerce/push' } })
    if (err instanceof WooCommerceError) {
      return NextResponse.json({ error: err.publicMessage }, { status: 502 })
    }
    return NextResponse.json({ error: 'Erreur WooCommerce' }, { status: 500 })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { YouCanClient, YouCanNotFoundError, decryptYouCanToken } from '@/lib/youcan'
import { createClient } from '@/lib/supabase/server'
import { injectTracker } from '@/lib/analytics/tracker'
import { renderPageForExport } from '@/lib/pages/export-page'
import { getAppUrl } from '@/lib/env'
import { reusablePublishedId, updateOrRecreate } from '@/lib/pages/publish-target'
import { decodeHtmlEntities } from '@/lib/utils/html'
import { buyLinkWarning } from '@/lib/pages/buy-link-check'
import { readPushBody, reportPushSaveError, PUSH_SAVE_WARNING } from '@/lib/pages/push-helpers'

export const maxDuration = 30

// POST /api/youcan/push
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

    // Récupérer le store YouCan
    const { data: store, error: storeErr } = await supabase
      .from('stores')
      .select('*')
      .eq('id', store_id)
      .eq('user_id', user.id)
      .eq('platform', 'youcan')
      .single()

    if (storeErr || !store) {
      return NextResponse.json({ error: 'Store YouCan introuvable' }, { status: 404 })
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

    // Injecter le tracker analytics
    // Sortie finale : sans balisage éditeur, et jamais sans prix.
    const exported = renderPageForExport(page)
    if (!exported.ok) {
      return NextResponse.json({ error: exported.message, code: exported.code }, { status: 422 })
    }
    const appUrl      = getAppUrl()
    const trackedHtml = injectTracker(exported.html, page_id, appUrl)

    // Push vers YouCan
    const apiToken = decryptYouCanToken(store.access_token)
    const client   = new YouCanClient(apiToken)

    let result: { id: string; url: string }
    const existingId = reusablePublishedId(page, store_id)

    // Titles are stored HTML-escaped; stores expect plain text.
    const title  = decodeHtmlEntities(page.title || '')
    const create = () => client.createPage(title, trackedHtml)

    if (existingId) {
      const recreated = await updateOrRecreate(
        () => client.updatePage(String(existingId), title, trackedHtml),
        (err) => err instanceof YouCanNotFoundError,
        create,
      )
      result = recreated ?? { id: String(existingId), url: page.published_url || '' }
    } else {
      result = await create()
    }

    // Sauvegarder l'URL publiée
    const { error: saveErr } = await supabase
      .from('pages')
      .update({
        published_url: result.url,
        published_id:  result.id,
        store_id,
        status:        'published',
      })
      .eq('id', page_id)
    if (saveErr) await reportPushSaveError('api/youcan/push', saveErr.message, page_id)

    const warning = saveErr ? PUSH_SAVE_WARNING : await buyLinkWarning(page)
    return NextResponse.json({
      success: true,
      ...(warning && { warning }),
      data: { youcan_page_id: result.id, url: result.url },
    })
  } catch (err) {
    console.error('[youcan/push]', err)
    const Sentry = await import('@sentry/nextjs').catch(() => null)
    Sentry?.captureException(err, { tags: { route: 'api/youcan/push' } })
    return NextResponse.json({ error: 'Erreur YouCan — réessaie ou reconnecte la boutique' }, { status: 500 })
  }
}

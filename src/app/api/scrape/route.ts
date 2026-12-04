import { NextRequest, NextResponse } from 'next/server'
import { scrapeProduct, cleanProduct, ScrapeError, publicScrapeWarning, toPublicProduct } from '@/lib/scraper'
import { createClient } from '@/lib/supabase/server'
import { validateScrapeUrlWithShopify } from '@/lib/security/url-allow'
import { rateLimitAsync } from '@/lib/security/ratelimit'

// Vercel Pro + Fluid Compute = 90s — Bright Data AliExpress peut prendre 50-65s
export const maxDuration = 90

export async function POST(req: NextRequest) {
  try {
    // Auth obligatoire — pas de scraping sans compte
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
    }

    // Rate limit (10 scrapes / minute / user). Le scraper consomme du crédit
    // Firecrawl/Bright Data payant — sans throttle un user peut épuiser
    // accidentellement (ou volontairement) la facture en quelques minutes.
    const rl = await rateLimitAsync(`scrape:${user.id}`, 10, 60_000)
    if (!rl.allowed) {
      const retryAfter = Math.ceil(rl.retryAfterMs / 1000)
      return NextResponse.json(
        { error: `Trop de scrapes simultanés. Réessaie dans ${retryAfter}s.` },
        { status: 429, headers: { 'Retry-After': String(retryAfter) } }
      )
    }

    const body = await req.json()

    const check = await validateScrapeUrlWithShopify(body?.url)
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }
    const parsedUrl = check.parsed
    const url = parsedUrl.toString()

    const start = Date.now()

    // Timeout hard à 85s — laisse une marge à Bright Data (38s) + Firecrawl (22s)
    // + ScrapingBee (35s) en cascade, tout en restant sous maxDuration 90s.
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Scraping timeout — le site met trop de temps à répondre')), 85000)
    )

    const raw = await Promise.race([scrapeProduct(url), timeout])
    const product = cleanProduct(raw)
    const duration = Date.now() - start

    return NextResponse.json({
      success: true,
      data: toPublicProduct(product),
      // partial: true → l'extraction est incomplète, le front affiche un
      // warning et propose à l'user de compléter manuellement avant génération.
      partial: product.partial === true,
      warning: publicScrapeWarning(product),
      meta: {
        duration_ms: duration,
        platform: parsedUrl.hostname,
        images_count: product.images.length,
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur inconnue'
    const detail = err instanceof ScrapeError ? err.detail : undefined
    // Détail par fournisseur (noms, variables d'env) : log serveur + Sentry
    // uniquement, jamais dans la réponse.
    console.error('[/api/scrape]', msg, detail)
    try {
      const Sentry = await import('@sentry/nextjs').catch(() => null)
      Sentry?.captureMessage?.('Scraping échoué (scrape)', {
        level: 'warning',
        tags: { route: 'api/scrape', phase: 'scrape_failed' },
        extra: { message: msg, detail },
      })
    } catch { /* monitoring best-effort */ }
    const isTimeout = /timeout|aborted/i.test(msg)
    // Échec de récupération (anti-bot, page vide, délai) = résultat métier
    // attendu, pas une panne : 422/504 + needsManualInput pour que le wizard
    // bascule en saisie manuelle avec ce message.
    const isScrapeFailure = err instanceof ScrapeError || isTimeout
    return NextResponse.json(
      {
        error: isTimeout
          ? 'Le site a mis trop de temps à répondre. Réessaie ou complète la fiche manuellement.'
          : 'Impossible de récupérer cette fiche produit automatiquement (titre, description ou photos introuvables). Complète-la manuellement.',
        ...(isScrapeFailure ? { needsManualInput: true } : {}),
      },
      { status: isTimeout ? 504 : err instanceof ScrapeError ? 422 : 500 }
    )
  }
}

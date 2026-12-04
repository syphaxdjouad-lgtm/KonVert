import type { ScrapedProduct } from '@/types'
import { ProviderError, parseProductFromHtml } from './_shared'
import { isPublicHttpUrl } from '@/lib/security/url-allow'
import { safeFetch, readTextCapped } from '@/lib/security/safe-fetch'

const MAX_REDIRECTS = 3

// Fallback fetch natif (sans JS). Utilisé quand tous les providers premium
// échouent ou que les clés API sont absentes. JSON-LD prioritaire — Amazon
// expose le produit en JSON-LD même en réponse SSR sans JS.
export async function scrapeViaFetch(
  url: string,
  opts: { abortMs?: number; acceptLanguage?: string } = {},
): Promise<ScrapedProduct> {
  // Budget temps unique pour toute la chaîne de redirections (cf. #66).
  const signal = AbortSignal.timeout(opts.abortMs ?? 15000)
  // Redirections suivies à la main : chaque saut est revalidé (IP publique
  // uniquement) — anti-SSRF, une URL acceptée peut rediriger vers le réseau
  // interne (169.254.169.254, 10.x…).
  let current = new URL(url)
  let res: Response | null = null
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await isPublicHttpUrl(current))) throw new ProviderError('fetch — URL non autorisée')
    // safeFetch : l'IP est revalidée à la connexion (anti DNS rebinding)
    res = await safeFetch(current, {
      headers: {
        // UA Chrome desktop récent — moins de chances d'être servi un bot-page
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': opts.acceptLanguage ?? 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
      },
      signal,
      redirect: 'manual',
    })
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (!location) break
    await res.body?.cancel().catch(() => {})
    current = new URL(location, current)
    res = null
  }
  if (!res) throw new ProviderError('fetch — trop de redirections')

  if (!res.ok) throw new ProviderError(`fetch HTTP ${res.status} ${res.statusText}`)

  const html = await readTextCapped(res)
  const parsed = parseProductFromHtml(html, current.toString())
  if (!parsed) throw new ProviderError('fetch — aucun titre trouvé (page bloquée ou structure non reconnue)')
  return { ...parsed, source_url: url }
}

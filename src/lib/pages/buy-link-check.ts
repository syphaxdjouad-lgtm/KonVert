import { safeFetch } from '@/lib/security/safe-fetch'
import { normalizeBuyUrl } from './buy-link'
import { BUY_URL_PLACE } from './export-page'

const TIMEOUT_MS = 4_000

/**
 * Avertissement si le lien d'achat mène à une page supprimée. Seul un 404 ou un
 * 410 le prouve : une boutique qui bloque les robots, protégée par mot de passe
 * ou lente ne dit rien sur le produit, et la page reste publiée.
 */
export async function buyLinkWarning(page: { json_content: unknown }): Promise<string | null> {
  const url = normalizeBuyUrl((page.json_content as { buy_url?: unknown } | null | undefined)?.buy_url)
  if (!url) return null
  try {
    const res = await safeFetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    await res.body?.cancel().catch(() => {})
    if (res.status !== 404 && res.status !== 410) return null
    return `Page publiée, mais son lien d’achat mène à une page introuvable : le produit a peut-être été supprimé. Vérifie-le ${BUY_URL_PLACE.replace(/,$/, '')}, puis publie de nouveau.`
  } catch {
    return null
  }
}

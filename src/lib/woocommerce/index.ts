import { encryptToken, decryptToken } from '@/lib/shopify'
import { safeFetch, readTextCapped } from '@/lib/security/safe-fetch'
import { isPublicHttpUrl } from '@/lib/security/url-allow'

// ─── WooCommerce REST API client ──────────────────────────────────────────────
// Authentification via Consumer Key + Consumer Secret (Basic Auth)

type WooSystemStatus = {
  settings?: { title?: string }
  environment?: { version?: string }
}

const REQUEST_TIMEOUT_MS = 15000
const MAX_REDIRECTS = 3

// Erreur dont le message est sûr à afficher à l'utilisateur. Tout autre
// détail (statut, corps distant, erreur réseau) reste dans les logs serveur.
export class WooCommerceError extends Error {
  readonly publicMessage: string
  constructor(publicMessage: string, detail?: string) {
    super(detail ? `${publicMessage} (${detail})` : publicMessage)
    this.name = 'WooCommerceError'
    this.publicMessage = publicMessage
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function sameSite(a: URL, b: URL): boolean {
  const strip = (h: string) => h.toLowerCase().replace(/^www\./, '')
  return strip(a.hostname) === strip(b.hostname)
}

// Requête vers le store du client : chaque saut (URL initiale + redirections)
// est revalidé (IP publique uniquement), la connexion passe par safeFetch
// (contrôle de l'IP au moment du connect) et les redirections ne sortent
// jamais du domaine du store (les identifiants Basic Auth ne fuient pas).
export async function storeFetch(url: string, init: RequestInit): Promise<Response> {
  let current = new URL(url)
  const origin = current
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await isPublicHttpUrl(current))) {
      throw new WooCommerceError('URL du store invalide', `blocked ${current.hostname}`)
    }
    const res = await safeFetch(current, {
      ...(init as Parameters<typeof safeFetch>[1]),
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (res.status < 300 || res.status >= 400) return res
    const location = res.headers.get('location')
    await res.body?.cancel().catch(() => {})
    if (!location) return res
    const next = new URL(location, current)
    if (!sameSite(origin, next)) {
      throw new WooCommerceError(
        'Le store redirige vers un autre domaine — utilise l\'URL finale du store',
        `redirect to ${next.hostname}`,
      )
    }
    current = next
  }
  throw new WooCommerceError('Trop de redirections — utilise l\'URL finale du store')
}

async function remoteDetail(res: Response): Promise<string> {
  try {
    return `${res.status} ${(await readTextCapped(res, 4096)).slice(0, 200)}`
  } catch {
    return String(res.status)
  }
}

function wrapNetworkError(err: unknown, timeoutMessage: string): never {
  if (err instanceof WooCommerceError) throw err
  if (isAbortError(err)) throw new WooCommerceError(timeoutMessage)
  const message = errorMessage(err)
  if (message.includes('CERT') || message.includes('SSL')) {
    throw new WooCommerceError('Erreur SSL — si c\'est un site de dev, configure un certificat valide', message)
  }
  throw new WooCommerceError('Store WooCommerce injoignable', message)
}

export class WooCommerceClient {
  private baseUrl: string
  private auth:    string

  constructor(storeUrl: string, consumerKey: string, consumerSecret: string) {
    // Normaliser l'URL (enlever le slash final)
    this.baseUrl = storeUrl.replace(/\/$/, '')
    this.auth    = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64')
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}/wp-json/wc/v3${path}`
    let res: Response
    try {
      res = await storeFetch(url, {
        ...options,
        headers: {
          Authorization:  `Basic ${this.auth}`,
          'Content-Type': 'application/json',
          ...options.headers,
        },
      })
    } catch (err) {
      wrapNetworkError(err, 'Timeout WooCommerce — store trop lent ou URL incorrecte')
    }

    if (res.status === 401) throw new WooCommerceError('Clés WooCommerce invalides')
    if (res.status === 403) throw new WooCommerceError('Permissions insuffisantes — vérifie les droits Read/Write')
    if (res.status === 404) throw new WooCommerceError('API WooCommerce introuvable — vérifie que WooCommerce est installé et les permalinks configurés')
    if (!res.ok) throw new WooCommerceError('Erreur de l\'API WooCommerce', await remoteDetail(res))

    return JSON.parse(await readTextCapped(res)) as T
  }

  // Vérifier la connexion
  async ping(): Promise<{ name: string; url: string; version: string }> {
    const data = await this.request<WooSystemStatus>('/system_status')
    return {
      name:    data.settings?.title || this.baseUrl,
      url:     this.baseUrl,
      version: data.environment?.version || '?',
    }
  }

  // Créer une page WordPress via WC (utilise l'API WordPress Pages)
  async createPage(title: string, htmlContent: string): Promise<{ id: number; url: string }> {
    let res: Response
    try {
      res = await storeFetch(`${this.baseUrl}/wp-json/wp/v2/pages`, {
        method: 'POST',
        headers: {
          Authorization:  `Basic ${this.auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title, content: htmlContent, status: 'publish' }),
      })
    } catch (err) {
      wrapNetworkError(err, 'Timeout création page WordPress')
    }

    if (res.status === 401) throw new WooCommerceError('Clés WooCommerce sans accès WordPress Pages — génère une Application Password')
    if (!res.ok) throw new WooCommerceError('Création de la page WordPress échouée', await remoteDetail(res))

    const page = JSON.parse(await readTextCapped(res)) as { id: number; link: string }
    return { id: page.id, url: page.link }
  }

  // Mettre à jour une page existante
  async updatePage(pageId: number, title: string, htmlContent: string): Promise<void> {
    let res: Response
    try {
      res = await storeFetch(`${this.baseUrl}/wp-json/wp/v2/pages/${pageId}`, {
        method: 'PUT',
        headers: {
          Authorization:  `Basic ${this.auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title, content: htmlContent }),
      })
    } catch (err) {
      wrapNetworkError(err, 'Timeout mise à jour page WordPress')
    }

    if (!res.ok) throw new WooCommerceError('Mise à jour de la page WordPress échouée', await remoteDetail(res))
    await res.body?.cancel().catch(() => {})
  }
}

// ─── Helpers pour stocker les credentials ────────────────────────────────────

export function encryptCredentials(consumerKey: string, consumerSecret: string): string {
  // On chiffre "key:secret" ensemble
  return encryptToken(`${consumerKey}::${consumerSecret}`)
}

export function decryptCredentials(encrypted: string): { consumerKey: string; consumerSecret: string } {
  const decrypted = decryptToken(encrypted)
  const parts = decrypted.split('::')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error('Format de credentials WooCommerce invalide — reconnecte le store')
  }
  return { consumerKey: parts[0], consumerSecret: parts[1] }
}

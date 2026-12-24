import { encryptToken, decryptToken } from '@/lib/shopify'
import { safeFetch, readTextCapped } from '@/lib/security/safe-fetch'
import { isPublicHttpUrl } from '@/lib/security/url-allow'

// ─── WordPress REST API client (WooCommerce stores) ──────────────────────────
// Landing pages are WordPress pages: WooCommerce ck_/cs_ keys are only accepted
// on /wc/ routes, so we need a WordPress login and an application password.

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

export const LEGACY_WOO_KEYS_MESSAGE =
  'Cette boutique est connectée avec des clés WooCommerce, qui ne permettent pas de publier une page. Reconnecte-la dans « Boutiques » avec ton identifiant WordPress et un mot de passe d\'application.'

const LOGIN_REFUSED = 'Identifiant WordPress ou mot de passe d\'application refusé — reconnecte la boutique dans « Boutiques »'
const NO_PAGE_RIGHT = 'Ce compte WordPress n\'a pas le droit de publier des pages — utilise un compte administrateur ou éditeur'

// The page no longer exists in the store (deleted or in the bin).
export class WooPageGoneError extends WooCommerceError {
  constructor(detail: string) {
    super('Page supprimée dans la boutique', detail)
    this.name = 'WooPageGoneError'
  }
}

// No WordPress API at this address (it may live in another folder).
export class WooApiMissingError extends WooCommerceError {
  constructor(detail?: string) {
    super('API WordPress introuvable — vérifie l\'adresse du store et que les permaliens ne sont pas en mode « Simple »', detail)
    this.name = 'WooApiMissingError'
  }
}

/** Folders where the WordPress behind this address may live, closest first. */
export function wordpressBases(address: URL): string[] {
  const path = address.pathname.replace(/\/(?:wp-admin|wp-json|wp-login\.php)(?:\/.*)?$/, '').replace(/\/+$/, '')
  const first = path.split('/').slice(0, 2).join('/')
  return [...new Set([path, first, ''])].map((folder) => address.origin + folder)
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
// jamais du domaine du store ni du https, ni vers un port inhabituel : les identifiants Basic Auth
// partent à chaque saut, même en clair si le store redirige vers http.
export async function storeFetch(url: string, init: RequestInit): Promise<Response> {
  let current = new URL(url)
  const origin = current
  if (current.protocol !== 'https:') {
    throw new WooCommerceError('Cette boutique est enregistrée en http:// : reconnecte-la dans « Boutiques » avec son adresse https://')
  }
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
    if (next.protocol !== 'https:') {
      throw new WooCommerceError(
        'Le store redirige vers une adresse non sécurisée — active le https sur tout le site, puis utilise son URL finale',
        `redirect to ${next.protocol}//${next.host}`,
      )
    }
    // Port https standard, ou celui que le client a saisi.
    if (next.port !== '' && next.port !== origin.port) {
      throw new WooCommerceError(
        'Le store redirige vers un autre port — utilise l\'URL finale du store',
        `redirect to port ${next.port}`,
      )
    }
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

type WpPage = { id: number; link: string; status?: string }
type WpUser = { capabilities?: Record<string, boolean> }

export class WooCommerceClient {
  private baseUrl: string
  private auth:    string

  constructor(storeUrl: string, username: string, applicationPassword: string) {
    // Normaliser l'URL (enlever le slash final)
    this.baseUrl = storeUrl.replace(/\/$/, '')
    this.auth    = Buffer.from(`${username}:${applicationPassword}`).toString('base64')
  }

  private async send(path: string, timeoutMessage: string, method = 'GET', body?: unknown): Promise<Response> {
    try {
      return await storeFetch(`${this.baseUrl}/wp-json/wp/v2${path}`, {
        method,
        headers: { Authorization: `Basic ${this.auth}`, 'Content-Type': 'application/json' },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      })
    } catch (err) {
      wrapNetworkError(err, timeoutMessage)
    }
  }

  private async read<T>(res: Response, failure: string, unreadable = (detail: string) => new WooCommerceError(failure, detail)): Promise<T> {
    if (res.status === 401) throw new WooCommerceError(LOGIN_REFUSED, await remoteDetail(res))
    if (res.status === 403) throw new WooCommerceError(NO_PAGE_RIGHT, await remoteDetail(res))
    if (!res.ok) throw new WooCommerceError(failure, await remoteDetail(res))
    try {
      return JSON.parse(await readTextCapped(res)) as T
    } catch (err) {
      throw unreadable(errorMessage(err))
    }
  }

  // Checks the login AND the right to publish a page, without writing anything.
  async checkAccess(): Promise<void> {
    const res = await this.send('/users/me?context=edit', 'Timeout WordPress — store trop lent ou URL incorrecte')
    if (res.status === 404) {
      throw new WooApiMissingError()
    }
    if (res.status === 401) {
      const detail = await remoteDetail(res)
      throw new WooCommerceError(
        detail.includes('rest_not_logged_in')
          ? 'WordPress n\'a pas reçu tes identifiants — ton hébergeur ou un plugin de sécurité bloque les mots de passe d\'application'
          : 'Identifiant WordPress ou mot de passe d\'application incorrect',
        detail,
      )
    }
    // A web page instead of the API's answer: WordPress is not here.
    const me = await this.read<WpUser>(res, 'Erreur de l\'API WordPress', (detail) => new WooApiMissingError(detail))
    if (me?.capabilities?.publish_pages !== true) throw new WooCommerceError(NO_PAGE_RIGHT)
  }

  async createPage(title: string, htmlContent: string): Promise<{ id: number; url: string }> {
    const res = await this.send('/pages', 'Timeout création page WordPress', 'POST', { title, content: htmlContent, status: 'publish' })
    const page = await this.read<WpPage>(res, 'Création de la page WordPress échouée')
    return { id: page.id, url: page.link }
  }

  // Throws WooPageGoneError when the page was deleted or put in the bin
  // (WordPress accepts updates on binned pages without putting them back online).
  async updatePage(pageId: number, title: string, htmlContent: string): Promise<void> {
    const res = await this.send(`/pages/${pageId}`, 'Timeout mise à jour page WordPress', 'PUT', { title, content: htmlContent })
    if (res.status === 404 || res.status === 410) throw new WooPageGoneError(await remoteDetail(res))
    const page = await this.read<WpPage>(res, 'Mise à jour de la page WordPress échouée')
    if (page?.status === 'trash') throw new WooPageGoneError('trash')
    if (!page?.status || page.status === 'publish') return
    // Set back to draft in WordPress. Asked for separately: sent with the
    // content, it would also take a page out of the bin, with a broken address.
    const online = await this.read<WpPage>(
      await this.send(`/pages/${pageId}`, 'Timeout mise à jour page WordPress', 'PUT', { status: 'publish' }),
      'Mise en ligne de la page WordPress échouée',
    )
    if (online?.status !== 'publish') {
      throw new WooCommerceError('La page est à jour dans WordPress mais pas visible : publie-la depuis ton tableau de bord WordPress.')
    }
  }
}

// ─── Helpers pour stocker les credentials ────────────────────────────────────

export function encryptCredentials(username: string, applicationPassword: string): string {
  return encryptToken(`${username}::${applicationPassword}`)
}

export function decryptCredentials(encrypted: string): { username: string; applicationPassword: string } {
  const parts = decryptToken(encrypted).split('::')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new WooCommerceError('Identifiants de la boutique illisibles — reconnecte-la dans « Boutiques »')
  }
  return { username: parts[0], applicationPassword: parts[1] }
}

// Stores connected before application passwords were asked for.
export function isLegacyWooKey(username: string): boolean {
  return username.startsWith('ck_')
}

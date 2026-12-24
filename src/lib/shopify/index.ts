import crypto from 'crypto'
import { getAppUrl } from '@/lib/env'
import { readTextCapped, safeFetch } from '@/lib/security/safe-fetch'

// ─── Config ───────────────────────────────────────────────────────────────────

export const SHOPIFY_API_KEY    = process.env.SHOPIFY_API_KEY    || ''
export const SHOPIFY_API_SECRET = process.env.SHOPIFY_API_SECRET || ''
export const SHOPIFY_SCOPES     = 'write_pages,read_pages,write_content,read_content'
// Lazy via getter pour ne pas évaluer getAppUrl() au module-load (qui throw
// en prod si NEXT_PUBLIC_APP_URL absent — pendant "Collecting page data" Next
// 16 le ferait planter, cf bug supabaseAdmin du commit 4NCdqrSi9).
export function getShopifyAppUrl(): string {
  return getAppUrl()
}
// Backward-compat — ne plus l'utiliser, préférer getShopifyAppUrl().
// Sera retiré une fois tous les call sites migrés.
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

// Partagé par tous les flows OAuth Shopify de ce repo (page-builder ET
// Store Builder) — ne JAMAIS valider un shop domain avec un pattern plus
// permissif : un domaine arbitraire accepté ici pourrait être utilisé pour
// rediriger un échange de token vers un tiers.
export const SHOP_DOMAIN_REGEX = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/

export function isValidShopDomain(shop: string): boolean {
  return SHOP_DOMAIN_REGEX.test(shop)
}

// ─── OAuth helpers ────────────────────────────────────────────────────────────

export function buildOAuthUrl(shop: string, state: string): string {
  const redirectUri = `${APP_URL}/api/shopify/callback`
  const params = new URLSearchParams({
    client_id:    SHOPIFY_API_KEY,
    scope:        SHOPIFY_SCOPES,
    redirect_uri: redirectUri,
    state,
    // No 'grant_options[]=per-user': that returns an online token, which
    // expires after 24h or at admin logout. Pushes and crons run later.
  })
  return `https://${shop}/admin/oauth/authorize?${params}`
}

export function generateState(): string {
  return crypto.randomBytes(16).toString('hex')
}

export function verifyHmac(query: Record<string, string>, secret: string): boolean {
  const { hmac, ...rest } = query
  if (!hmac) return false

  const message = Object.keys(rest)
    .sort()
    .map((k) => `${k}=${rest[k]}`)
    .join('&')

  const digest = crypto.createHmac('sha256', secret).update(message).digest('hex')
  const a = Buffer.from(digest)
  const b = Buffer.from(hmac)
  // timingSafeEqual throws on different lengths: a forged hmac must be a
  // clean rejection, not an unhandled 500.
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// ─── Échange code → access token ─────────────────────────────────────────────

// Générique (paramétrable par client_id/secret) — utilisé par le flow
// page-builder ci-dessous ET par le flow OAuth dédié Store Builder
// (src/lib/shopify/store-builder/oauth.ts), qui a besoin de connaître le
// `scope` réellement accordé par Shopify (pas supposé côté app) pour le
// stocker en DB et détecter un scope manquant sans attendre un 403 API.
export async function exchangeCodeForTokenWithCredentials(
  shop: string,
  code: string,
  clientId: string,
  clientSecret: string
): Promise<{ accessToken: string; scope: string }> {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    redirect: 'manual', // le secret de l'application est dans le corps
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id:     clientId,
      client_secret: clientSecret,
      code,
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Shopify token exchange failed: ${err}`)
  }

  const data = await res.json()
  return { accessToken: data.access_token, scope: data.scope ?? '' }
}

// Backward-compat page-builder — identique au comportement précédent
// (mêmes identifiants, ne renvoie que le token). Ne pas toucher : c'est le
// flow OAuth déjà en prod.
export async function exchangeCodeForToken(shop: string, code: string): Promise<string> {
  const { accessToken } = await exchangeCodeForTokenWithCredentials(
    shop,
    code,
    SHOPIFY_API_KEY,
    SHOPIFY_API_SECRET
  )
  return accessToken
}

// ─── Chiffrement du token ─────────────────────────────────────────────────────

// Fail-fast en runtime serveur : sans ENCRYPTION_KEY stable, on régénérerait
// une clé à chaque cold-start → tous les access_tokens en DB deviendraient
// indéchiffrables. La clé doit être une env var permanente.
function getEncryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY
  if (!raw || raw.length < 32) {
    throw new Error(
      'ENCRYPTION_KEY manquante ou trop courte (min 32 caractères). ' +
        'Sans elle, les tokens Shopify chiffrés en DB deviennent illisibles.'
    )
  }
  return crypto.createHash('sha256').update(raw).digest()
}

export function encryptToken(token: string): string {
  const iv  = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [iv.toString('hex'), encrypted.toString('hex'), tag.toString('hex')].join(':')
}

export function decryptToken(encrypted: string): string {
  const [ivHex, dataHex, tagHex] = encrypted.split(':')
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(ivHex, 'hex'))
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ])
  return decrypted.toString('utf8')
}

// ─── Shopify API client ───────────────────────────────────────────────────────

type ShopifyShop = {
  myshopify_domain: string
  name: string
  email: string
}

type ShopifyPage = {
  id: number
  title: string
  handle: string
  body_html: string
  published: boolean
}

// Error whose message can be shown to the user as is.
export class ShopifyUserError extends Error {}

export class ShopifyClient {
  private shop:  string
  private token: string

  constructor(shop: string, accessToken: string) {
    this.shop  = shop
    this.token = accessToken
  }

  private async request<T>(
    path: string,
    options: { method?: string; body?: string; headers?: Record<string, string> } = {},
  ): Promise<T> {
    // The domain comes from a row the user can edit: checked on every call.
    if (!isValidShopDomain(this.shop)) throw new ShopifyUserError('Domaine Shopify invalide — reconnecte ta boutique')
    const res = await safeFetch(`https://${this.shop}/admin/api/2024-01${path}`, {
      ...options,
      headers: {
        'X-Shopify-Access-Token': this.token,
        'Content-Type': 'application/json',
        ...options.headers,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    })

    if (res.status === 401) throw new ShopifyUserError('Token Shopify expiré ou invalide')
    if (res.status === 402) throw new ShopifyUserError('Store Shopify inactif ou plan insuffisant')
    if (res.status === 429) throw new ShopifyUserError('Rate limit Shopify — réessaie dans quelques secondes')
    if (!res.ok) {
      // The remote body stays in our logs, never in the response.
      const body = await readTextCapped(res).catch(() => '')
      console.error(`[shopify] API ${res.status}:`, body.slice(0, 500))
      throw new ShopifyUserError(`Shopify a refusé la demande (code ${res.status}). Réessaie ou reconnecte ta boutique.`)
    }

    return res.json() as Promise<T>
  }

  // Vérifier que la connexion fonctionne
  async ping(): Promise<{ shop: string; name: string; email: string }> {
    const data = await this.request<{ shop: ShopifyShop }>('/shop.json')
    return {
      shop:  data.shop.myshopify_domain,
      name:  data.shop.name,
      email: data.shop.email,
    }
  }

  // Créer une page dans le store Shopify
  async createPage(title: string, htmlBody: string): Promise<{ id: number; url: string }> {
    const data = await this.request<{ page: ShopifyPage }>('/pages.json', {
      method: 'POST',
      body: JSON.stringify({
        page: {
          title,
          body_html: htmlBody,
          published: true,
        },
      }),
    })

    return {
      id:  data.page.id,
      url: `https://${this.shop}/pages/${data.page.handle}`,
    }
  }

  // Mettre à jour une page existante
  async updatePage(pageId: number, title: string, htmlBody: string): Promise<void> {
    await this.request(`/pages/${pageId}.json`, {
      method: 'PUT',
      body: JSON.stringify({
        page: { id: pageId, title, body_html: htmlBody },
      }),
    })
  }

  // Lister les pages du store
  async listPages(): Promise<{ id: number; title: string; handle: string }[]> {
    const data = await this.request<{ pages: ShopifyPage[] }>('/pages.json?limit=50')
    return data.pages.map((p) => ({ id: p.id, title: p.title, handle: p.handle }))
  }
}

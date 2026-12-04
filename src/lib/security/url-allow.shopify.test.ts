import { describe, it, expect, vi } from 'vitest'
import { validateScrapeUrlWithShopify, type ShopifyProbeDeps } from './url-allow'

function deps(opts: { ips?: string[]; rootHeaders?: Record<string, string>; json?: unknown; dnsFail?: boolean }): ShopifyProbeDeps {
  return {
    resolve: vi.fn(async () => {
      if (opts.dnsFail) throw new Error('ENOTFOUND')
      return opts.ips ?? ['23.227.38.65']
    }),
    fetch: vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('.json')) {
        return opts.json
          ? new Response(JSON.stringify(opts.json), { status: 200, headers: { 'content-type': 'application/json' } })
          : new Response('nope', { status: 429 })
      }
      return new Response('<html></html>', { status: 200, headers: opts.rootHeaders ?? {} })
    }) as unknown as typeof fetch,
  }
}

const allbirds = 'https://www.allbirds.com/products/mens-tree-runners'

describe('validateScrapeUrlWithShopify — domaines perso Shopify', () => {
  it('accepte une fiche produit sur domaine perso qui se déclare Shopify', async () => {
    const r = await validateScrapeUrlWithShopify(allbirds, deps({ rootHeaders: { 'powered-by': 'Shopify' } }))
    expect(r.ok).toBe(true)
  })

  it('accepte via le JSON produit quand la racine ne donne pas d\'en-tête', async () => {
    const r = await validateScrapeUrlWithShopify(allbirds, deps({ json: { product: { handle: 'mens-tree-runners' } } }))
    expect(r.ok).toBe(true)
  })

  it('refuse un domaine perso qui n\'est pas Shopify (403 inchangé)', async () => {
    const r = await validateScrapeUrlWithShopify(allbirds, deps({}))
    expect(r).toMatchObject({ ok: false, status: 403 })
  })

  it('refuse sans sonder si le path n\'est pas une fiche /products/<handle>', async () => {
    const d = deps({ rootHeaders: { 'powered-by': 'Shopify' } })
    const r = await validateScrapeUrlWithShopify('https://www.allbirds.com/pages/about', d)
    expect(r.ok).toBe(false)
    expect(d.fetch).not.toHaveBeenCalled()
  })

  it('anti-SSRF : refuse un domaine qui résout vers une IP privée, sans requête HTTP', async () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', '::ffff:192.168.1.1']) {
      const d = deps({ ips: [ip], rootHeaders: { 'powered-by': 'Shopify' } })
      const r = await validateScrapeUrlWithShopify(allbirds, d)
      expect(r.ok).toBe(false)
      expect(d.fetch).not.toHaveBeenCalled()
    }
  })

  it('anti-SSRF : refuse IP littérale, http, port custom, identifiants, localhost', async () => {
    const d = deps({ rootHeaders: { 'powered-by': 'Shopify' } })
    for (const u of [
      'https://93.184.216.34/products/x',
      'http://www.allbirds.com/products/x',
      'https://www.allbirds.com:8443/products/x',
      'https://user:pw@www.allbirds.com/products/x',
      'https://localhost/products/x',
      'https://shop.internal/products/x',
    ]) {
      expect((await validateScrapeUrlWithShopify(u, d)).ok).toBe(false)
    }
    expect(d.fetch).not.toHaveBeenCalled()
  })

  it('ne suit pas les redirections pendant la sonde', async () => {
    const d = deps({ rootHeaders: { 'powered-by': 'Shopify' } })
    await validateScrapeUrlWithShopify(allbirds, d)
    const init = (d.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as RequestInit
    expect(init.redirect).toBe('manual')
  })

  it('garde le comportement synchrone pour les domaines whitelistés', async () => {
    const d = deps({})
    const r = await validateScrapeUrlWithShopify('https://shop.myshopify.com/products/x', d)
    expect(r.ok).toBe(true)
    expect(d.resolve).not.toHaveBeenCalled()
  })
})

describe('isPublicHttpUrl — revalidation de chaque saut de redirection', () => {
  it('refuse une cible de redirection interne', async () => {
    const { isPublicHttpUrl } = await import('./url-allow')
    const pub = async () => ['23.227.38.65']
    expect(await isPublicHttpUrl(new URL('https://www.allbirds.com/x'), pub)).toBe(true)
    expect(await isPublicHttpUrl(new URL('http://169.254.169.254/latest/meta-data'), pub)).toBe(false)
    expect(await isPublicHttpUrl(new URL('http://[::1]/'), pub)).toBe(false)
    expect(await isPublicHttpUrl(new URL('https://rebind.example.com/'), async () => ['10.0.0.1'])).toBe(false)
    expect(await isPublicHttpUrl(new URL('file:///etc/passwd'), pub)).toBe(false)
  })
})

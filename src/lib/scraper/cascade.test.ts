import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { scrapeProduct, ScrapeError, scrapeLocale } from './index'
import { isJunkText } from './junk'
import { assessScrapedProduct } from './quality'
import { parseProductFromMarkdown } from './providers/_shared'

// Le repli « fetch » passe par undici (safeFetch), pas par le fetch global :
// sans ce branchement, stubNetwork le laissait joindre les vrais sites.
vi.mock('@/lib/security/safe-fetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/security/safe-fetch')>()),
  safeFetch: (url: string | URL, init?: RequestInit) => fetch(url, init),
}))
vi.mock('@/lib/security/url-allow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/security/url-allow')>()),
  isPublicHttpUrl: async () => true, // pas de résolution DNS
}))

// Reproduction du cas prod 04/12/2026 : AliExpress répondait 200 success:true
// avec title "" et la description = lien d'accessibilité du header.

const WIDGET_DESC = "- [I&#39;m shopping for...](https://www.aliexpress.us/item/1005006353487354.html#search-key)"
const WIDGET_MD = `- [I'm shopping for...](https://www.aliexpress.us/item/1005006353487354.html#search-key)\n\n![](https://ae01.alicdn.com/kf/S123.jpg)`

// Squelette CSR réel d'AliExpress (relevé le 04/12) : og:title vide, runParams vide.
const ALI_SKELETON = `<html><head><meta property="og:title" content="" /><meta property="og:image" content=""/>
<title></title></head><body><ul><li><a href="#search-key">I&#39;m shopping for...</a></li></ul>
<script>window.runParams = {};</script>${'x'.repeat(600)}</body></html>`

const GOOD_HTML = `<html><head><meta property="og:title" content="NICEHCK Rockies In Ear Monitor Hybrid - AliExpress 44" />
<meta property="og:image" content="https://ae-pic-a1.aliexpress-media.com/kf/S2ef3d0f0e1134379b7f6bfafececf2b3e.jpg"/>
<meta property="og:description" content="Écouteurs intra-auriculaires hybrides 5 drivers" /></head><body>${'x'.repeat(600)}</body></html>`

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>

function stubNetwork(routes: { brightdata?: Route; firecrawl?: Route; scrapingbee?: Route; site?: Route }) {
  const fallback = () => new Response('down', { status: 503, statusText: 'Service Unavailable' })
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('https://api.brightdata.com')) return (routes.brightdata ?? fallback)(url, init)
    if (url.startsWith('https://api.firecrawl.dev')) return (routes.firecrawl ?? fallback)(url, init)
    if (url.startsWith('https://app.scrapingbee.com')) return (routes.scrapingbee ?? fallback)(url, init)
    return (routes.site ?? fallback)(url, init)
  }))
}

const firecrawlJunk: Route = () => Response.json({
  data: {
    json: { title: '', description: WIDGET_DESC, images: ['https://ae01.alicdn.com/kf/S123.jpg'] },
    html: ALI_SKELETON,
    markdown: WIDGET_MD,
  },
})

beforeEach(() => {
  vi.stubEnv('FIRECRAWL_API_KEY', 'test-fc')
  vi.stubEnv('SCRAPINGBEE_API_KEY', 'test-sb')
  vi.stubEnv('BRIGHTDATA_API_TOKEN', 'test-bd')
  vi.stubEnv('BRIGHTDATA_ZONE', 'test-zone')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('scrapeProduct — contrôle qualité de la cascade', () => {
  it('cas prod : titre vide + widget partout → ScrapeError, jamais un succès vide', async () => {
    stubNetwork({
      brightdata: () => new Response(ALI_SKELETON, { status: 200 }),
      firecrawl: firecrawlJunk,
      scrapingbee: () => new Response('{"message":"no more credits"}', { status: 401, statusText: 'Unauthorized' }),
      site: () => new Response(ALI_SKELETON, { status: 200 }),
    })
    await expect(scrapeProduct('https://www.aliexpress.com/item/1005006353487354.html')).rejects.toBeInstanceOf(ScrapeError)
  })

  it('passe au fournisseur suivant quand une réponse 200 est rejetée', async () => {
    stubNetwork({
      brightdata: () => new Response(ALI_SKELETON, { status: 200 }),
      firecrawl: firecrawlJunk,
      scrapingbee: () => new Response(GOOD_HTML, { status: 200 }),
    })
    const p = await scrapeProduct('https://www.aliexpress.com/item/1005009682170066.html')
    expect(p.title).toBe('NICEHCK Rockies In Ear Monitor Hybrid')
    expect(p.partial).toBeUndefined()
  })

  it('rejette un titre correct accompagné d’une description widget, puis rend un partiel nettoyé', async () => {
    stubNetwork({
      firecrawl: () => Response.json({
        data: { json: { title: 'Echo Dot (modèle 2022)', description: WIDGET_DESC, images: ['https://m.media-amazon.com/images/I/61NxL-t-EFL._SS64_.jpg'] } },
      }),
    })
    const p = await scrapeProduct('https://www.amazon.fr/dp/B09B8RF4PY')
    expect(p.partial).toBe(true)
    expect(p.title).toBe('Echo Dot (modèle 2022)')
    expect(p.description).toBe('')
    expect(p.images).toEqual(['https://m.media-amazon.com/images/I/61NxL-t-EFL.jpg'])
  })
})

describe('scrapeProduct — pays et langue demandés', () => {
  it('amazon.fr : Firecrawl reçoit location FR / fr-FR', async () => {
    const bodies: Record<string, unknown>[] = []
    stubNetwork({
      firecrawl: (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Response.json({ data: { json: { title: 'Echo Dot (modèle 2022)', description: 'Enceinte connectée', images: ['https://m.media-amazon.com/images/I/61NxL-t-EFL.jpg'] } } })
      },
    })
    await scrapeProduct('https://www.amazon.fr/dp/B09B8RF4PY')
    expect(bodies[0]?.location).toEqual({ country: 'FR', languages: ['fr-FR'] })
  })

  it('AliExpress : Bright Data reçoit country fr (évite la redirection aliexpress.us)', async () => {
    const bodies: Record<string, unknown>[] = []
    stubNetwork({
      brightdata: (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)))
        return new Response(GOOD_HTML, { status: 200 })
      },
    })
    await scrapeProduct('https://www.aliexpress.com/item/1005009682170066.html')
    expect(bodies[0]?.country).toBe('fr')
  })

  it.each([
    ['https://www.amazon.fr/dp/B09B8RF4PY', 'fr-FR'],
    ['https://www.amazon.de/dp/B09B8RF4PY', 'de-DE'],
    ['https://www.amazon.co.uk/dp/B09B8RF4PY', 'en-GB'],
    ['https://www.aliexpress.us/item/1.html', 'fr-FR'],
  ])('scrapeLocale(%s) = %s', (url, lang) => {
    expect(scrapeLocale(url)?.language).toBe(lang)
  })

  it('domaine non géré : aucune langue imposée', () => {
    expect(scrapeLocale('https://shop.example.com/p/1')).toBeUndefined()
  })
})

describe('scrapeProduct — budget temps global', () => {
  it('coupe le fournisseur lent au budget et ne lance pas les suivants', async () => {
    const called: string[] = []
    const hang: Route = (url, init) => {
      called.push(new URL(url).hostname)
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('The operation was aborted due to timeout')))
      })
    }
    stubNetwork({ brightdata: hang, firecrawl: hang, scrapingbee: hang, site: hang })
    const started = Date.now()
    await expect(
      scrapeProduct('https://www.aliexpress.com/item/1005009682170066.html', { budgetMs: 5_500 }),
    ).rejects.toBeInstanceOf(ScrapeError)
    const elapsed = Date.now() - started
    expect(elapsed).toBeLessThan(7_000)
    expect(called).toEqual(['api.brightdata.com'])
  }, 10_000)
})

describe('isJunkText', () => {
  it.each([
    WIDGET_DESC,
    'Robot Check',
    'Enter the characters you see below',
    'Smarter Shopping, Better Living! Aliexpress.com',
    '- [Accueil](/) - [Mode](/mode)',
    'Sign in to see your orders',
  ])('« %s » = parasite', (t) => expect(isJunkText(t)).toBe(true))

  it.each([
    'Écouteurs hybrides 5 drivers, coque en résine, câble 2 pins détachable.',
    'Enceinte connectée au son puissant. Compatible avec l’application, sign in non requis pour l’usage de base, Wi-Fi et Bluetooth, design compact pour la chambre ou le salon.',
  ])('« %s » = texte produit', (t) => expect(isJunkText(t)).toBe(false))
})

describe('assessScrapedProduct', () => {
  const base = {
    title: 'Echo Dot (modèle 2022)', description: 'Enceinte connectée', price: null, original_price: null,
    variants: [], rating: null, reviews_count: null, source_url: 'https://www.amazon.fr/dp/B09B8RF4PY',
    images: ['https://m.media-amazon.com/images/I/61NxL-t-EFL.jpg'],
  }
  it('accepte un produit complet', () => expect(assessScrapedProduct(base)).toEqual({ ok: true }))
  it('refuse un titre vide', () => expect(assessScrapedProduct({ ...base, title: '' }).ok).toBe(false))
  it('refuse le titre générique de la plateforme', () => expect(assessScrapedProduct({ ...base, title: 'Amazon.fr' }).ok).toBe(false))
  it('refuse une page sans image pleine taille', () => expect(assessScrapedProduct({ ...base, images: ['https://cdn.com/a_50x50.jpg'] }).ok).toBe(false))
})

describe('parseProductFromMarkdown', () => {
  it('saute le lien d’accessibilité pour choisir la description', () => {
    const md = `# Écouteurs NICEHCK\n\n${WIDGET_MD}\n\nÉcouteurs intra-auriculaires hybrides, 5 drivers par oreille.`
    expect(parseProductFromMarkdown(md)?.description).toBe('Écouteurs intra-auriculaires hybrides, 5 drivers par oreille.')
  })
})

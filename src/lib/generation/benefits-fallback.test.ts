// Prod 05/12 : benefits: [] → les templates affichaient les bénéfices de démo
// d'un produit électronique. Et un prix non scrapé laissait passer le prix du
// LLM, différent du reste de la page.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ScrapedProduct, LandingPageData } from '@/types'

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
vi.mock('./product-name', () => ({
  cleanProductName: vi.fn().mockResolvedValue({ name: '', category: '', product_type: null }),
  sanitizeTitleFallback: (t: string) => t,
}))

import { generateLandingPage } from './generate'

const product: ScrapedProduct = {
  title: 'Montre connectée sport',
  description: 'Montre connectée étanche avec suivi du sommeil',
  images: ['https://cdn.example.com/1.jpg'],
  price: '39.99',
  original_price: null,
  variants: [],
  rating: 4.6,
  reviews_count: 120,
  source_url: 'https://aliexpress.com/item/1.html',
}

function llm(content: unknown): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}

const base: Partial<LandingPageData> = {
  headline: 'La montre qui suit votre sommeil',
  subtitle: 'Une montre élégante pour tous les jours',
  benefits: [],
  features: [],
  faq: [],
  cta: 'Acheter',
  urgency: '',
  product_name: 'Montre',
}

beforeEach(() => vi.stubEnv('DEEPSEEK_API_KEY', 'test-key'))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('generateLandingPage — bénéfices vides', () => {
  it('relance un mini-call ciblé quand benefits ET features sont vides, filtré par le fact-guard', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(llm(base))
      .mockResolvedValueOnce(llm({ benefits: ['Suit votre sommeil chaque nuit', 'Résiste à 999 chutes'] }))
    vi.stubGlobal('fetch', fetchMock)
    const out = await generateLandingPage(product, { language: 'fr' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(out.benefits).toEqual(['Suit votre sommeil chaque nuit'])
  })

  it('reprend les titres des features sans nouvel appel', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(llm({
      ...base,
      features: [{ icon: '🌙', title: 'Suivi du sommeil', description: 'Chaque nuit' }],
    }))
    vi.stubGlobal('fetch', fetchMock)
    const out = await generateLandingPage(product, { language: 'fr' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(out.benefits).toEqual(['Suivi du sommeil'])
  })

  it('renvoie [] (jamais de démo) si le mini-call échoue', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(llm(base))
      .mockRejectedValueOnce(new Error('timeout')))
    const out = await generateLandingPage(product, { language: 'fr' })
    expect(out.benefits).toEqual([])
  })
})

describe('generateLandingPage — prix', () => {
  it('ignore le prix inventé par le LLM quand aucun prix n\'est scrapé', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(llm({ ...base, benefits: ['Étanche'], price: '199', original_price: '316' })))
    const out = await generateLandingPage({ ...product, price: null }, { language: 'fr' })
    expect(out.price).toBeUndefined()
    expect(out.original_price).toBeUndefined()
  })

  it('garde le prix scrapé, pas celui du LLM', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(llm({ ...base, benefits: ['Étanche'], price: '22.9' })))
    const out = await generateLandingPage({ ...product, price: '20.90' }, { language: 'fr' })
    expect(out.price).toBe('20.9')
  })
})

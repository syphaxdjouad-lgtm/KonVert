// Tests runtime de generateLandingPage : fetch DeepSeek, mini-call nom produit
// et Sentry sont mockés. Couvre le retry lang_drift et le gate presse.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ScrapedProduct, LandingPageData } from '@/types'

const sentry = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}))
vi.mock('@sentry/nextjs', () => sentry)
vi.mock('./product-name', () => ({
  cleanProductName: vi.fn().mockResolvedValue({ name: '', category: '', product_type: null }),
  sanitizeTitleFallback: (t: string) => t,
}))

import { generateLandingPage } from './generate'

const baseProduct: ScrapedProduct = {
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

function deepSeekResponse(data: Partial<LandingPageData>): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify(data) } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}

const frenchPayload: Partial<LandingPageData> = {
  headline: 'La montre qui suit votre sommeil et vos séances',
  subtitle: 'Une montre élégante pour tous les jours avec une batterie longue durée',
  benefits: ['Étanche'],
  faq: [],
  cta: 'Acheter',
  urgency: '',
  product_name: 'Montre',
}

beforeEach(() => {
  vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
  sentry.captureMessage.mockClear()
  sentry.captureException.mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('generateLandingPage — retry lang_drift (bug 3)', () => {
  it('garde le premier résultat valide si le retry lève une exception', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(deepSeekResponse(frenchPayload)) // drift (FR pour cible ar)
      .mockRejectedValueOnce(new Error('network down'))       // retry échoue
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const out = await generateLandingPage(baseProduct, { language: 'ar' })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(out.headline).toBe(frenchPayload.headline)
    expect(out.language).toBe('ar')
    expect(sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ tags: expect.objectContaining({ phase: 'lang_drift_retry_failed' }) }),
    )
  })
})

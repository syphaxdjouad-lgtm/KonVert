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

import { generateLandingPage, stripDiscouragedSections, sanitizeLandingPageData } from './generate'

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

describe('generateLandingPage — deadline', () => {
  it('skips the lang-drift retry when too little time is left before maxDuration', async () => {
    const fetchMock = vi.fn().mockResolvedValue(deepSeekResponse(frenchPayload))
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const out = await generateLandingPage(baseProduct, { language: 'ar', deadlineMs: Date.now() + 10_000 })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(out.headline).toBe(frenchPayload.headline)
  })

  it('still retries on drift when time allows', async () => {
    const fetchMock = vi.fn().mockResolvedValue(deepSeekResponse(frenchPayload))
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await generateLandingPage(baseProduct, { language: 'ar', deadlineMs: Date.now() + 80_000 })

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('generateLandingPage — gate presse (bug 5)', () => {
  const pressPayload: Partial<LandingPageData> = {
    ...frenchPayload,
    press_logos: [{ publication: 'Vogue' }],
    press_mentions: ['Vogue'],
  }

  it('vide press_logos / press_mentions quand reviews_count est null (fail-closed)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(deepSeekResponse(pressPayload)))
    const out = await generateLandingPage(
      { ...baseProduct, reviews_count: null },
      { language: 'fr' },
    )
    expect(out.press_logos ?? []).toEqual([])
    expect(out.press_mentions ?? []).toEqual([])
  })

  it('vide la presse quand reviews_count < 5000', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(deepSeekResponse(pressPayload)))
    const out = await generateLandingPage({ ...baseProduct, reviews_count: 4999 }, { language: 'fr' })
    expect(out.press_logos ?? []).toEqual([])
    expect(out.press_mentions ?? []).toEqual([])
  })
})

describe('stripDiscouragedSections — presse (bug 5)', () => {
  it('retire press_logos ET press_mentions quand "press" est discouraged', () => {
    const data = {
      ...frenchPayload,
      press_logos: [{ publication: 'Vogue' }],
      press_mentions: ['Vogue'],
    } as LandingPageData
    stripDiscouragedSections(data, { recommended: [], discouraged: ['press'], min: 0, max: 10 })
    expect(data.press_logos).toBeUndefined()
    expect(data.press_mentions).toBeUndefined()
  })

  it('sanitizeLandingPageData ne réinjecte aucun champ strippé par la policy', () => {
    const allKeys = ['hero', 'social_proof', 'why', 'features', 'materials', 'how_it_works',
      'before_after', 'comparison', 'reviews', 'press', 'faq', 'guarantee', 'story', 'gallery'] as const
    const data = {
      ...frenchPayload,
      press_logos: [{ publication: 'Vogue' }],
      press_mentions: ['Vogue'],
      guarantee: { title: 'Garantie', description: '30 jours' },
    } as LandingPageData
    stripDiscouragedSections(data, { recommended: [], discouraged: [...allKeys], min: 0, max: 10 })
    const out = sanitizeLandingPageData(data) as unknown as Record<string, unknown>
    for (const k of ['press_logos', 'press_mentions', 'story', 'guarantee', 'testimonials', 'features']) {
      expect(out[k], k).toBeUndefined()
    }
  })
})

import { describe, it, expect } from 'vitest'
import { toFullSizeImageUrl, normalizeProductImages, isThumbnailUrl } from './images'
import { cleanProduct } from './index'

describe('toFullSizeImageUrl (Amazon)', () => {
  it.each([
    ['https://m.media-amazon.com/images/I/61NxL-t-EFL._SS64_.jpg', 'https://m.media-amazon.com/images/I/61NxL-t-EFL.jpg'],
    ['https://m.media-amazon.com/images/I/61ylC+RgqtL._AC_US40_.jpg', 'https://m.media-amazon.com/images/I/61ylC+RgqtL.jpg'],
    ['https://images-na.ssl-images-amazon.com/images/I/41abc._SX38_SY50_CR,0,0,38,50_.jpg', 'https://images-na.ssl-images-amazon.com/images/I/41abc.jpg'],
    ['https://m.media-amazon.com/images/I/71xyz._AC_SL1500_.jpg', 'https://m.media-amazon.com/images/I/71xyz.jpg'],
  ])('%s → pleine taille', (input, expected) => {
    expect(toFullSizeImageUrl(input)).toBe(expected)
  })

  it('ne touche pas aux autres CDN', () => {
    const url = 'https://ae-pic-a1.aliexpress-media.com/kf/S2ef3d0f0e1134379b7f6bfafececf2b3e.jpg'
    expect(toFullSizeImageUrl(url)).toBe(url)
  })
})

describe('normalizeProductImages', () => {
  it('agrandit et dédoublonne les vignettes Amazon (cas prod 04/12 : 3 vignettes _SS64_ sur 4)', () => {
    const out = normalizeProductImages([
      'https://m.media-amazon.com/images/I/61NxL-t-EFL._AC_SL1000_.jpg',
      'https://m.media-amazon.com/images/I/61NxL-t-EFL._SS64_.jpg',
      'https://m.media-amazon.com/images/I/61ylC+RgqtL._SS64_.jpg',
      'https://m.media-amazon.com/images/I/61GRR3Qi5jL._SS64_.jpg',
    ])
    expect(out).toEqual([
      'https://m.media-amazon.com/images/I/61NxL-t-EFL.jpg',
      'https://m.media-amazon.com/images/I/61ylC+RgqtL.jpg',
      'https://m.media-amazon.com/images/I/61GRR3Qi5jL.jpg',
    ])
  })

  it('retire les vignettes non agrandissables', () => {
    expect(isThumbnailUrl('https://ae01.alicdn.com/kf/abc.jpg_50x50.jpg')).toBe(true)
    expect(isThumbnailUrl('https://ae01.alicdn.com/kf/abc.jpg_220x220q75.jpg')).toBe(false)
    expect(normalizeProductImages(['https://cdn.com/a_80x80.jpg', 'https://cdn.com/b.jpg'])).toEqual(['https://cdn.com/b.jpg'])
  })
})

describe('cleanProduct — images', () => {
  it('sort des URLs pleine taille sans doublon', () => {
    const p = cleanProduct({
      title: 'Echo Dot', description: '', price: null, original_price: null, variants: [],
      rating: null, reviews_count: null, source_url: 'https://www.amazon.fr/dp/B09B8RF4PY',
      images: [
        'https://m.media-amazon.com/images/I/61NxL-t-EFL._SS64_.jpg',
        'https://m.media-amazon.com/images/I/61NxL-t-EFL._SS64_.jpg',
      ],
    })
    expect(p.images).toEqual(['https://m.media-amazon.com/images/I/61NxL-t-EFL.jpg'])
  })
})

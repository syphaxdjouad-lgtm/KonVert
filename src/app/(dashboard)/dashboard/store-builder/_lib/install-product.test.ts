import { describe, expect, it } from 'vitest'
import { resolveInstallProduct } from './format'

const scraped = {
  price: '29.90',
  compareAtPrice: '49.00',
  images: [{ src: 'https://cdn.example.com/a.jpg' }],
}

describe('resolveInstallProduct', () => {
  it('sans saisie manuelle : reprend prix, prix barré et images du scrape', () => {
    expect(resolveInstallProduct({ scraped, manualPrice: '', manualCompareAtPrice: '', manualImagesText: '' })).toEqual({
      price: '29.90',
      compareAtPrice: '49.00',
      images: [{ src: 'https://cdn.example.com/a.jpg' }],
    })
  })

  it('prix saisi à la main : il remplace le scrape et le prix barré scrapé est abandonné', () => {
    expect(resolveInstallProduct({ scraped, manualPrice: '39,90', manualCompareAtPrice: '', manualImagesText: '' })).toMatchObject({
      price: '39.90',
      compareAtPrice: undefined,
    })
  })

  it('images saisies à la main : elles remplacent celles du scrape', () => {
    const r = resolveInstallProduct({
      scraped,
      manualPrice: '',
      manualCompareAtPrice: '',
      manualImagesText: ' https://x.io/1.jpg \n\nhttps://x.io/2.jpg',
    })
    expect(r.images).toEqual([{ src: 'https://x.io/1.jpg' }, { src: 'https://x.io/2.jpg' }])
  })

  it('scrape vide et rien saisi : prix null (install bloquée)', () => {
    expect(
      resolveInstallProduct({
        scraped: { price: null, compareAtPrice: null, images: [] },
        manualPrice: ' ',
        manualCompareAtPrice: '',
        manualImagesText: '',
      }),
    ).toEqual({ price: null, compareAtPrice: undefined, images: [] })
  })
})

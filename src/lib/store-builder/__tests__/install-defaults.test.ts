import { describe, expect, it } from 'vitest'
import { buildInstallDefaults } from '../install-defaults'

describe('buildInstallDefaults', () => {
  it('formate le prix et garde le prix barré seulement s’il est supérieur', () => {
    expect(buildInstallDefaults({ price: '29.9', original_price: '49', images: [] })).toEqual({
      price: '29.90',
      compareAtPrice: '49.00',
      images: [],
    })
    expect(buildInstallDefaults({ price: '29.9', original_price: '19', images: [] }).compareAtPrice).toBeNull()
    expect(buildInstallDefaults({ price: '29.9', original_price: '29.9', images: [] }).compareAtPrice).toBeNull()
  })

  it('prix absent, nul ou illisible → null (formulaire manuel côté UI)', () => {
    expect(buildInstallDefaults({ price: null, original_price: '49', images: [] })).toEqual({
      price: null,
      compareAtPrice: null,
      images: [],
    })
    expect(buildInstallDefaults({ price: '0', original_price: null, images: [] }).price).toBeNull()
    expect(buildInstallDefaults({ price: 'abc', original_price: null, images: [] }).price).toBeNull()
  })

  it('normalise les images en https, ignore les invalides et les doublons', () => {
    const { images } = buildInstallDefaults({
      price: '10',
      original_price: null,
      images: [
        '//ae01.alicdn.com/kf/a.jpg',
        'http://cdn.example.com/b.png',
        'https://cdn.example.com/b.png',
        'data:image/png;base64,xxx',
        'pas une url',
        'javascript:alert(1)',
      ],
    })
    expect(images).toEqual([{ src: 'https://ae01.alicdn.com/kf/a.jpg' }, { src: 'https://cdn.example.com/b.png' }])
  })

  it('limite à 8 images', () => {
    const many = Array.from({ length: 12 }, (_, i) => `https://cdn.example.com/${i}.jpg`)
    expect(buildInstallDefaults({ price: '10', original_price: null, images: many }).images).toHaveLength(8)
  })
})

import { describe, it, expect } from 'vitest'
import { extractGalleryImages, isNonProductImageUrl } from './gallery'
import { toFullSizeImageUrl, normalizeProductImages } from './images'
import { parseProductFromHtml } from './providers/_shared'
import { cleanProduct } from './index'
import { assessScrapedProduct } from './quality'

const STORE = 'https://www.boutique-exemple.fr'

// Extrait d'une fiche produit thème Dawn (structure Shopify 2024-2026) :
// og:image en http, galerie product__media en srcset, logo dans le header.
const SHOPIFY_DAWN_HTML = `<html><head>
<meta property="og:title" content="Lot de 7 boxers Marius">
<meta property="og:image" content="http://www.boutique-exemple.fr/cdn/shop/files/lot7-packshot.jpg?v=1733300000">
<meta property="og:image:secure_url" content="https://www.boutique-exemple.fr/cdn/shop/files/lot7-packshot.jpg?v=1733300000">
<meta property="og:image:width" content="375">
</head><body>
<header><img src="//www.boutique-exemple.fr/cdn/shop/files/Logo-LSF-Dark-01.webp?v=1753715637&width=180" class="header__heading-logo" width="180" height="40"></header>
<div class="product__media media">
  <img src="//www.boutique-exemple.fr/cdn/shop/files/lot7-packshot.jpg?v=1733300000&width=375" srcset="//www.boutique-exemple.fr/cdn/shop/files/lot7-packshot.jpg?v=1733300000&width=375 375w, //www.boutique-exemple.fr/cdn/shop/files/lot7-packshot.jpg?v=1733300000&width=1946 1946w" class="product__media-img" width="1946" height="1946">
</div>
<li class="product__media-item"><img src="//www.boutique-exemple.fr/cdn/shop/files/lot7-porte_375x400.jpg?v=1733300000" class="product__media-img" width="375" height="400"></li>
<li class="product__media-item"><img src="//www.boutique-exemple.fr/cdn/shop/files/lot7-ceinture.jpg?v=1733300000&width=375&height=400&crop=center" class="product__media-img"></li>
<footer><img src="//www.boutique-exemple.fr/cdn/shop/files/payment-icons-visa.png" class="slider-payment"><img src="https://cdn.shopify.com/s/files/1/avatar-review-12.jpg" class="product-media-avatar"></footer>
</body></html>`

const ALI_HTML = `<html><head><meta property="og:title" content="Écouteurs hybrides 5 drivers - AliExpress 44" />
<meta property="og:image" content="https://ae-pic-a1.aliexpress-media.com/kf/S2ef3d0f0e1134379b7f6bfafececf2b3e.jpg_350x350.jpg"/></head>
<body><script>window.runParams = {"data":{"imageModule":{"imagePathList":["https://ae-pic-a1.aliexpress-media.com/kf/S2ef3d0f0e1134379b7f6bfafececf2b3e.jpg","https://ae-pic-a1.aliexpress-media.com/kf/Sa1.jpg","https://ae-pic-a1.aliexpress-media.com/kf/Sb2.jpg","https://ae-pic-a1.aliexpress-media.com/kf/Sc3.jpg"]}}};</script></body></html>`

describe('toFullSizeImageUrl (Shopify, AliExpress)', () => {
  it.each([
    [`${STORE}/cdn/shop/files/lot7-porte_375x400.jpg?v=1`, `${STORE}/cdn/shop/files/lot7-porte.jpg?v=1`],
    ['https://cdn.shopify.com/s/files/1/0123/products/bougie_small.jpg?v=1', 'https://cdn.shopify.com/s/files/1/0123/products/bougie.jpg?v=1'],
    ['https://cdn.shopify.com/s/files/1/0123/products/bougie_1024x1024@2x.png', 'https://cdn.shopify.com/s/files/1/0123/products/bougie.png'],
    ['https://cdn.shopify.com/s/files/1/0123/products/bougie_300x_crop_center.jpg', 'https://cdn.shopify.com/s/files/1/0123/products/bougie.jpg'],
    [`${STORE}/cdn/shop/files/a.jpg?v=1&width=375&height=400&crop=center`, `${STORE}/cdn/shop/files/a.jpg?v=1&width=1200`],
    [`${STORE}/cdn/shop/files/a.jpg?v=1&width=1946`, `${STORE}/cdn/shop/files/a.jpg?v=1&width=1946`],
    ['https://ae-pic-a1.aliexpress-media.com/kf/Sabc.jpg_220x220q75.jpg_.webp', 'https://ae-pic-a1.aliexpress-media.com/kf/Sabc.jpg'],
    ['https://ae01.alicdn.com/kf/Sabc.png_350x350.png', 'https://ae01.alicdn.com/kf/Sabc.png'],
  ])('%s → %s', (input, expected) => {
    expect(toFullSizeImageUrl(input)).toBe(expected)
  })

  it('ne touche pas un nom de fichier Shopify sans suffixe de taille', () => {
    const url = 'https://cdn.shopify.com/s/files/1/0123/products/boxer_2x.jpg'
    expect(toFullSizeImageUrl(url)).toBe(url)
  })

  it('dédoublonne une même image Shopify servie avec des tailles différentes', () => {
    expect(normalizeProductImages([
      `${STORE}/cdn/shop/files/a.jpg?v=1`,
      `${STORE}/cdn/shop/files/a.jpg?v=1&width=1946`,
      `${STORE}/cdn/shop/files/a_375x400.jpg?v=1`,
    ])).toHaveLength(1)
  })
})

describe('isNonProductImageUrl', () => {
  it.each([
    `${STORE}/cdn/shop/files/Logo-LSF-Dark-01.webp`,
    `${STORE}/cdn/shop/files/payment-icons-visa.png`,
    'https://cdn.shopify.com/s/files/1/avatar-review-12.jpg',
    'https://cdn.example.com/sprite.png',
    'https://cdn.example.com/a.svg',
    'https://cdn.example.com/loader.gif',
  ])('%s → exclu', (url) => {
    expect(isNonProductImageUrl(url)).toBe(true)
  })

  it.each([`${STORE}/cdn/shop/files/lot7-packshot.jpg`, 'https://ae01.alicdn.com/kf/Sabc.jpg', 'https://cdn.example.com/blogger-bag.jpg'])(
    '%s → gardé',
    (url) => {
      expect(isNonProductImageUrl(url)).toBe(false)
    },
  )
})

describe('extractGalleryImages', () => {
  it('Shopify : galerie complète pleine taille, sans logo, icônes de paiement ni avatar', () => {
    expect(extractGalleryImages(SHOPIFY_DAWN_HTML, { baseUrl: `${STORE}/products/lot-7` })).toEqual([
      `${STORE}/cdn/shop/files/lot7-packshot.jpg?v=1733300000`,
      `${STORE}/cdn/shop/files/lot7-porte.jpg?v=1733300000`,
      `${STORE}/cdn/shop/files/lot7-ceinture.jpg?v=1733300000&width=1200`,
    ])
  })

  it('AliExpress : og:image (vignette) + imagePathList → 4 images pleine taille, sans doublon', () => {
    const out = extractGalleryImages(ALI_HTML)
    expect(out).toEqual([
      'https://ae-pic-a1.aliexpress-media.com/kf/S2ef3d0f0e1134379b7f6bfafececf2b3e.jpg',
      'https://ae-pic-a1.aliexpress-media.com/kf/Sa1.jpg',
      'https://ae-pic-a1.aliexpress-media.com/kf/Sb2.jpg',
      'https://ae-pic-a1.aliexpress-media.com/kf/Sc3.jpg',
    ])
  })

  it('JSON-LD (images primaires) en tête, WooCommerce data-large_image, og:image multiples, plafond 8', () => {
    const html = `${Array.from({ length: 6 }, (_, i) => `<meta property="og:image" content="https://cdn.example.com/og-${i}.jpg">`).join('')}
<img class="wp-post-image" src="https://cdn.example.com/w-300x300.jpg" data-large_image="https://cdn.example.com/woo-full.jpg" width="600" height="600">
<img src="https://cdn.example.com/tiny.jpg" class="product-gallery__thumb" width="80" height="80">
<img src="https://cdn.example.com/banner.jpg" class="hero">`
    const out = extractGalleryImages(html, { primary: ['https://cdn.example.com/ld-1.jpg', 'https://cdn.example.com/ld-2.jpg'] })
    expect(out).toHaveLength(8)
    expect(out.slice(0, 3)).toEqual(['https://cdn.example.com/ld-1.jpg', 'https://cdn.example.com/ld-2.jpg', 'https://cdn.example.com/og-0.jpg'])
    expect(out).not.toContain('https://cdn.example.com/tiny.jpg')
    expect(out).not.toContain('https://cdn.example.com/banner.jpg')

    const few = extractGalleryImages(html.replace(/<meta[^>]+>/g, ''))
    expect(few).toEqual(['https://cdn.example.com/woo-full.jpg'])
  })
})

describe('parseProductFromHtml → cleanProduct → contrôle qualité', () => {
  it('fiche Shopify HTML : 3 images pleine taille au lieu d’une 375×400, résultat accepté', () => {
    const parsed = parseProductFromHtml(SHOPIFY_DAWN_HTML, `${STORE}/products/lot-7`)!
    expect(parsed.images).toHaveLength(3)
    const clean = cleanProduct({ ...parsed, source_url: `${STORE}/products/lot-7` })
    expect(clean.images).toHaveLength(3)
    expect(assessScrapedProduct(clean)).toEqual({ ok: true })
  })

  it('JSON-LD avec tableau image + og:image : tout est fusionné', () => {
    const html = `<script type="application/ld+json">{"@type":"Product","name":"Sac cabas en lin","description":"Lin lavé, anses cuir.","image":["https://cdn.example.com/sac-1.jpg","https://cdn.example.com/sac-2.jpg"],"offers":{"price":"49,90"}}</script>
<meta property="og:image" content="https://cdn.example.com/sac-3.jpg">`
    const parsed = parseProductFromHtml(html)!
    expect(parsed.images).toEqual(['https://cdn.example.com/sac-1.jpg', 'https://cdn.example.com/sac-2.jpg', 'https://cdn.example.com/sac-3.jpg'])
    expect(cleanProduct({ ...parsed, source_url: '' }).price).toBe('49.9')
  })
})

describe('JSON-LD : offre de la variante affichée (cas prod 05/12 Respire)', () => {
  const html = `<script type="application/ld+json">{"@type":"Product","name":"Lait Fluide Corps Relipidant","image":"https://cdn.example.com/lait.jpg",
"offers":[{"@type":"Offer","price":"22.90","availability":"http://schema.org/OutOfStock","url":"/products/lait?variant=501"},
{"@type":"Offer","price":"20.90","availability":"http://schema.org/InStock","url":"/products/lait?variant=502"}]}</script>`

  it('sans ?variant= : première offre en stock', () => {
    expect(parseProductFromHtml(html, 'https://respire.example.fr/products/lait')!.price).toBe('20.90')
  })

  it('avec ?variant= : l’offre de cette variante', () => {
    expect(parseProductFromHtml(html, 'https://respire.example.fr/products/lait?variant=501')!.price).toBe('22.90')
  })
})

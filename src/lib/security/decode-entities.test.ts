import { describe, it, expect } from 'vitest'
import { decodeHtmlEntities } from './sanitize'
import { cleanProduct } from '@/lib/scraper'
import { sanitizeLandingPageData } from '@/lib/generation/generate'
import { templateEtecBlue } from '@/lib/templates/etec-blue'
import type { ScrapedProduct } from '@/types'

describe('decodeHtmlEntities', () => {
  it('décode numériques, hexadécimales et nommées', () => {
    expect(decodeHtmlEntities('Men&#39;s Wool Runner NZ')).toBe("Men's Wool Runner NZ")
    expect(decodeHtmlEntities('Caf&eacute; &amp; th&#xE9; &rsquo;')).toBe('Café & thé ’')
  })
  it('laisse intactes les entités inconnues ou invalides', () => {
    expect(decodeHtmlEntities('&foo; &#0; &#xD800;')).toBe('&foo; &#0; &#xD800;')
  })
})

const base: ScrapedProduct = {
  title: 'Men&#39;s Wool Runner NZ', description: 'Soft &amp; warm', images: ['https://cdn.shopify.com/a.jpg'],
  price: '110', original_price: null, variants: [{ name: 'Size', values: ['10&frac12;', 'Men&#39;s 9'] }],
  rating: null, reviews_count: null, source_url: 'https://www.allbirds.com/products/mens-wool-runners',
}

describe('titre scrapé avec entités → affiché correctement (QA 2026-12-05)', () => {
  it('cleanProduct échappe une seule fois (pas de &amp;#39;)', () => {
    const p = cleanProduct(base)
    expect(p.title).toBe('Men&#39;s Wool Runner NZ')
    expect(p.description).toBe('Soft & warm')
    expect(p.variants[0]?.values[1]).toBe('Men&#39;s 9')
  })

  it('la page générée ne ré-échappe pas l\'entité', () => {
    const p = cleanProduct(base)
    const data = sanitizeLandingPageData({ headline: p.title, subtitle: '', benefits: [], faq: [], cta: '', urgency: '', product_name: p.title, language: 'fr' })
    const html = templateEtecBlue(data)
    expect(html).not.toContain('&amp;#39;')
    expect(html).toContain('Men&#39;s Wool Runner NZ')
  })

  it('cleanProduct neutralise toujours les balises', () => {
    expect(cleanProduct({ ...base, title: '&lt;script&gt;alert(1)&lt;/script&gt;Stylo' }).title)
      .toBe('&lt;script&gt;alert(1)&lt;/script&gt;Stylo')
  })
})

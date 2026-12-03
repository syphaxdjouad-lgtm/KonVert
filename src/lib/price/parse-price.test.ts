import { describe, it, expect } from 'vitest'
import { parsePrice } from './parse-price'
import { normalizePrice } from '@/lib/generation/generate'
import { cleanProduct } from '@/lib/scraper'
import type { ScrapedProduct } from '@/types'

describe('parsePrice — formats simples (non-régression)', () => {
  it.each([
    ['12,99 €', '12.99'],
    ['1 299,00 €', '1299'],
    ['1 299,00 €', '1299'],
    ['1.299,99 €', '1299.99'],
    ['1,299.99 $', '1299.99'],
    ['US $12.99', '12.99'],
    ['€24,99', '24.99'],
    ['29.99', '29.99'],
    ['1499', '1499'],
    ['0.99', '0.99'],
    ['0,999', '0.999'],
  ])('%s → %s', (input, expected) => {
    expect(parsePrice(input)).toBe(expected)
  })

  it('retourne null pour vide / non numérique / négatif', () => {
    expect(parsePrice('')).toBeNull()
    expect(parsePrice(null)).toBeNull()
    expect(parsePrice(undefined)).toBeNull()
    expect(parsePrice('Prix sur demande')).toBeNull()
  })

  it('accepte un number tel quel (pas d’heuristique milliers sur un number)', () => {
    expect(parsePrice(1.299)).toBe('1.299')
    expect(parsePrice(29.99)).toBe('29.99')
    expect(parsePrice(-3)).toBeNull()
  })
})

describe('parsePrice — fourchettes (bug 1)', () => {
  it.each([
    ['12.99 - 24.99 €', '12.99'],
    ['12,99 € – 24,99 €', '12.99'],
    ['€12,99—€24,99', '12.99'],
    ['US $12.99 to 24.99', '12.99'],
    ['12,99 à 24,99 €', '12.99'],
    ['12.99-24.99', '12.99'],
  ])('%s → premier prix %s', (input, expected) => {
    expect(parsePrice(input)).toBe(expected)
  })
})

describe('parsePrice — séparateur de milliers (bug 2)', () => {
  it.each([
    ['1.299 €', '1299'],
    ['1,299 €', '1299'],
    ['1.299.000 €', '1299000'],
    ['12,990 €', '12990'],
  ])('%s → %s', (input, expected) => {
    expect(parsePrice(input)).toBe(expected)
  })

  // Choix documenté : sans devise, "1.299" (exactement 3 chiffres après
  // l'unique séparateur, partie entière ≠ 0) est lu comme un séparateur de
  // milliers. Un prix e-commerce à 3 décimales n'existe pas ; un prix > 1 000
  // écrit "1.299" (DE/IT/ES) ou "1,299" (US/UK) est courant.
  it('cas ambigu "1.299" sans devise → milliers (1299)', () => {
    expect(parsePrice('1.299')).toBe('1299')
  })
})

describe('les deux points d’entrée utilisent le parseur partagé', () => {
  it('normalizePrice (génération)', () => {
    expect(normalizePrice('12.99 - 24.99 €')).toBe('12.99')
    expect(normalizePrice('1.299 €')).toBe('1299')
    expect(normalizePrice('')).toBeUndefined()
  })

  it('cleanProduct (scraper)', () => {
    const p = cleanProduct({
      title: 'X',
      description: 'Y',
      images: [],
      price: '12.99 - 24.99 €',
      original_price: '1,299 €',
      variants: [],
      rating: 4.5,
      reviews_count: 10,
      source_url: 'https://aliexpress.com/item/1.html',
    } as ScrapedProduct)
    expect(p.price).toBe('12.99')
    expect(p.original_price).toBe('1299')
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { getStoreBuilderPricingLines } from '../pricing-copy'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('getStoreBuilderPricingLines', () => {
  it('flag OFF → rien à afficher', () => {
    vi.stubEnv('STORE_BUILDER_ENABLED', 'false')
    expect(getStoreBuilderPricingLines()).toBeNull()
  })

  it('flag OFF même avec un admin configuré → rien (la page prix est publique)', () => {
    vi.stubEnv('STORE_BUILDER_ENABLED', '')
    vi.stubEnv('STORE_BUILDER_ADMIN_EMAILS', 'founder@example.com')
    expect(getStoreBuilderPricingLines()).toBeNull()
  })

  it('flag ON → lignes alignées sur PLAN_LIMITS (Pro 1, Agency 99)', () => {
    vi.stubEnv('STORE_BUILDER_ENABLED', 'true')
    expect(getStoreBuilderPricingLines()).toEqual({
      pro: '1 boutique Shopify complète',
      agency: "Jusqu'à 99 boutiques Shopify",
    })
  })

  it('aucune promesse chiffrée de résultat ni "illimité"', () => {
    vi.stubEnv('STORE_BUILDER_ENABLED', 'true')
    const text = Object.values(getStoreBuilderPricingLines() ?? {}).join(' ')
    expect(text).not.toMatch(/illimit|%|conversion|vente|CA\b|chiffre/i)
  })
})

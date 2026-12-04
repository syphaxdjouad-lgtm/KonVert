import { test, expect } from '@playwright/test'
import { TEMPLATES, renderTemplate } from '../src/lib/templates/index'
import { mockLandingDataFull } from '../src/lib/templates/__fixtures__/mock-landing-data-full'

// Rendu local (page.setContent) : ne dépend pas de la prod. Vérifie qu'aucun
// template ne déborde horizontalement sur un mobile de 390 px avec un titre
// produit long (cas réel d'un import AliExpress).
const LONG_TITLE = 'Écouteurs intra-auriculaires HiFi NICEHCK Rockies 1DD + 2 Knowles BA'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

for (const t of TEMPLATES) {
  test(`${t.id} : pas de débordement horizontal à 390 px`, async ({ page }) => {
    // Aucune ressource réseau : on mesure la mise en page, pas les CDN.
    await page.route(/^https?:/, (r) => r.abort())
    const html = renderTemplate(t.id, {
      ...mockLandingDataFull,
      product_name: LONG_TITLE,
      price: '677.88',
      original_price: '684.88',
      language: 'fr',
    })
    await page.setContent(html, { waitUntil: 'domcontentloaded' })
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(390)
  })
}

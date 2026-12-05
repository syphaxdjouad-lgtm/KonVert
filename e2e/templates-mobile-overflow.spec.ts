import { test, expect } from '@playwright/test'
import { TEMPLATES, renderTemplate } from '../src/lib/templates/index'
import { renderCompetitorComparison } from '../src/lib/templates/sections'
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

// QA B8 : le tableau comparatif (competitor_comparison) faisait 815 px dans un
// conteneur de 350 px. Il doit tenir dans son conteneur à 390 px.
test('tableau comparatif : tient dans son conteneur à 390 px', async ({ page }) => {
  await page.route(/^https?:/, (r) => r.abort())
  const section = renderCompetitorComparison({
    ...mockLandingDataFull,
    competitor_comparison: {
      criteria: ['Origine naturelle certifiée', 'Étude clinique indépendante', 'Prix par cure de 3 mois', 'Sans parfum ajouté'],
      us: { name: 'Sérum Renaissance', values: ['100%', 'Oui (87 femmes)', '49€', 'Oui'] },
      them: [
        { name: 'Marque A (luxe)', values: ['60%', 'Non', '180€', 'Non'] },
        { name: 'Marque B (pharma)', values: ['40%', 'Oui', '35€', 'Oui'] },
      ],
    },
  })
  await page.setContent(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${section}</body></html>`,
    { waitUntil: 'domcontentloaded' },
  )
  const sizes = await page.evaluate(() => {
    const table = document.querySelector('.cmpv-table') as HTMLElement
    const scroller = document.querySelector('.cmpv-scroll') as HTMLElement
    return { table: table.scrollWidth, box: scroller.clientWidth }
  })
  expect(sizes.table).toBeLessThanOrEqual(sizes.box)
})

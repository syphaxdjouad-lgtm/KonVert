import { describe, it, expect } from 'vitest'
import { renderTemplate } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'

// QA prod 05/12 (page AliExpress) : le logo du header affichait le titre
// produit complet sur 2 à 4 lignes à 390 px (et débordait de 455 px sur
// etec-beauty). Pas de champ « marque » dans LandingPageData : le titre reste,
// mais sur une seule ligne tronquée. Mesuré dans Chromium à 390 et 1440 px :
// 1 ligne sur les 8 templates dont le logo est le titre produit.
const LONG = 'Écouteurs intra-auriculaires HiFi NICEHCK Rockies 1DD + 2 Knowles BA'

const LOGO_CSS: Record<string, RegExp> = {
  'etec-natural': /\.nat-nav-brand \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/,
  'etec-blusho': /\.logob\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis;/,
  'etec-aura': /<a [^>]*style="[^"]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis;[^"]*">Écouteurs/,
  'etec-beauty': /<a [^>]*style="[^"]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis;[^"]*">Écouteurs/,
}

describe('logo = titre produit → une seule ligne', () => {
  for (const [id, re] of Object.entries(LOGO_CSS)) {
    it(id, () => {
      expect(renderTemplate(id, { ...mockLandingDataFull, product_name: LONG })).toMatch(re)
    })
  }
})

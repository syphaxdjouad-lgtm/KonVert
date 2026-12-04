import { describe, it, expect } from 'vitest'
import { TEMPLATES, renderTemplate } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'

// Un commentaire HTML fermé trop tôt (`<!-- ═══ -->` suivi du texte du
// commentaire) affiche ce texte sur la page. Sur etec-velvety, la ligne de
// « ═ » insécable faisait 1 335 px de large et cassait la page mobile.
describe('templates : aucun texte de commentaire HTML visible', () => {
  for (const t of TEMPLATES) {
    it(`${t.id} n'a pas de "-->" orphelin`, () => {
      const html = renderTemplate(t.id, { ...mockLandingDataFull, language: 'fr' })
      const stripped = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '')
      expect(stripped).not.toContain('-->')
    })
  }
})

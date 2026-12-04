import { describe, it, expect } from 'vitest'
import { renderTemplate } from '../index'
import { mockLandingDataFull } from '../__fixtures__/mock-landing-data-full'

// QA prod 05/12 (T-shirt Miami, etec-style). Mesures Chromium avant/après dans
// la PR ; ici on verrouille les règles CSS qui portent la correction.
const html = renderTemplate('etec-style', { ...mockLandingDataFull, cta: 'Ajoutez Miami à votre panier' })
const mobile = html.slice(html.indexOf('@media (max-width: 768px)'))

describe('etec-style — hero', () => {
  it('1440 px : header + hero bornés à ~90 % de la fenêtre', () => {
    expect(html).toMatch(/\.hero \{[^}]*max-height: calc\(90vh - 72px\)/)
    expect(html).not.toMatch(/\.hero \{[^}]*min-height: calc\(100vh/)
  })

  it('390 px : boutons empilés pleine largeur, plus de pilule écrasée', () => {
    expect(mobile).toMatch(/\.hero-btns \{ flex-direction: column; align-items: stretch/)
    expect(mobile).toMatch(/\.hero-left-bottom \{\s*position: static;/)
  })

  it('puce « Nos experts » : plus de chevauchement avec la note de coin', () => {
    expect(html).toMatch(/\.hero-corner-note \{[^}]*top: 32px;/)
    expect(mobile).toMatch(/\.hero-corner-note \{ display: none; \}/)
    expect(html).toMatch(/\.hero-left-bottom \{[^}]*flex-wrap: wrap;/)
  })
})
